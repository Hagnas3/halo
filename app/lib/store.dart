import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import 'net/pairing.dart';
import 'net/pc_link.dart';
import 'net/switch_link.dart';

enum PcState { looking, off, waking, on }

/// The app's state: one paired PC, how to reach it, and what it is doing.
class Store extends ChangeNotifier {
  Store(this._file);
  final File _file;

  Pairing? pc;
  PcLink? link;
  SwitchLink? power;
  PcState state = PcState.looking;
  bool locked = false;
  String? message; // one line under the state, shown until something changes
  DateTime? _wakeUntil;
  Timer? _poll;
  bool _busy = false, _active = true;
  int _misses = 0;

  static Future<Store> open() async {
    final dir = Platform.environment['HALO_APP_DATA'] ?? (await getApplicationSupportDirectory()).path;
    final s = Store(File('$dir/pairing.json'));
    try {
      final p = Pairing.fromJson(jsonDecode(await s._file.readAsString()));
      if (p != null) s._use(p);
    } catch (_) {}
    return s;
  }

  void _use(Pairing p) {
    pc = p;
    link = PcLink(p);
    if (p.power case final sw?) power = SwitchLink(sw)..addListener(notifyListeners)..connect();
    state = PcState.looking;
    _tick();
  }

  Future<void> pair(Pairing p) async {
    _drop();
    _use(p);
    await _save();
    notifyListeners();
  }

  Future<void> addAddress(String a) async {
    pc!.addrs = [a, ...pc!.addrs.where((x) => x != a)];
    await _save();
    notifyListeners();
    refresh();
  }

  Future<void> unpair() async {
    _drop();
    pc = null;
    if (await _file.exists()) await _file.delete();
    notifyListeners();
  }

  Future<void> _save() async {
    await _file.parent.create(recursive: true);
    await _file.writeAsString(jsonEncode(pc!.toJson()), flush: true);
  }

  void _drop() {
    _poll?.cancel();
    link?.close();
    power?.dispose();
    link = null;
    power = null;
    message = null;
    _wakeUntil = null;
    _misses = 0;
  }

  void setActive(bool v) {
    _active = v;
    if (v) {
      refresh();
    } else {
      _poll?.cancel();
    }
  }

  void refresh() {
    _poll?.cancel();
    if (link != null) _tick();
  }

  Future<void> _tick() async {
    final l = link;
    if (l == null || _busy) return;
    _busy = true;
    final before = l.pc.addrs.length;
    final s = await l.status();
    _busy = false;
    if (l != link) return refresh(); // paired with another PC meanwhile
    if (l.pc.addrs.length != before) unawaited(_save());
    final waking = _wakeUntil != null;
    if (s != null) {
      _misses = 0;
      locked = s['locked'] == true;
      if (state != PcState.on) message = null;
      _wakeUntil = null;
      state = PcState.on;
    } else if (waking && DateTime.now().isBefore(_wakeUntil!)) {
      state = PcState.waking;
    } else {
      if (waking) message = 'It didn\'t answer after two minutes. Check that the PC started and that this device can reach it.';
      _wakeUntil = null;
      // One lost reply on a moving phone isn't the PC turning off.
      if (++_misses > 1 || state != PcState.on) state = PcState.off;
    }
    notifyListeners();
    if (_active) _poll = Timer(Duration(seconds: _wakeUntil != null || _misses == 1 ? 2 : 5), _tick);
  }

  Future<void> turnOn() async {
    if (state == PcState.on || state == PcState.waking) return;
    _wakeUntil = DateTime.now().add(const Duration(minutes: 2));
    state = PcState.waking;
    message = null;
    notifyListeners();
    unawaited(link!.wakeDirect());
    final sw = power;
    if (sw != null) {
      final r = await sw.send('on');
      if (_wakeUntil == null) return;
      if (r == 'already') {
        _wakeUntil = null;
        state = PcState.off;
        message = 'The PC is already on, but this device can\'t reach it. Join the same Wi-Fi, or turn on Tailscale.';
      } else if (r == 'fail') {
        message = 'The power switch couldn\'t send the signal.';
      } else if (r == 'silent') {
        message = 'The power switch didn\'t answer. Trying directly over Wi-Fi.';
      } else {
        message = 'Signal sent. Waiting for the PC to start.';
      }
      notifyListeners();
    }
    refresh();
  }

  Future<void> forceOff() async {
    message = 'Holding the power button for six seconds.';
    notifyListeners();
    final r = await power!.send('off');
    message = r == 'done' ? 'The power button was held. The PC should be off.' : 'The power switch didn\'t answer.';
    notifyListeners();
  }

  Future<void> command(String action) async {
    const said = {'lock': 'Locking', 'sleep': 'Going to sleep', 'restart': 'Restarting', 'shutdown': 'Shutting down'};
    try {
      await link!.power(action);
      message = '${said[action]}.';
      if (action == 'restart') _wakeUntil = DateTime.now().add(const Duration(minutes: 3));
    } catch (e) {
      message = e is HostError ? e.message : 'Your PC didn\'t get that. Try again.';
    }
    notifyListeners();
  }

  @override
  void dispose() {
    _drop();
    super.dispose();
  }
}
