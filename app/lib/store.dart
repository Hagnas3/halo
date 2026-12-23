import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import 'host.dart';
import 'net/pairing.dart';
import 'net/pc_link.dart';
import 'net/share_link.dart';
import 'net/switch_link.dart';
import 'net/updater.dart';

enum PcState { looking, off, waking, on }

/// Every paired PC. Older versions kept a single one in the same file.
class Store extends ChangeNotifier {
  Store(this._file);
  final File _file;
  final pcs = <Pc>[];
  final updater = Updater();
  ShareLink? _share;
  ShareLink get share => _share ??= ShareLink()..addListener(notifyListeners);

  /// The helper on this same computer. Null on phones.
  final HostModel? host = HostModel.isHost ? HostModel() : null;

  static Future<Store> open() async {
    final dir = Platform.environment['HALO_APP_DATA'] ?? (await getApplicationSupportDirectory()).path;
    final s = Store(File('$dir/pairing.json'));
    if (!HostModel.isHost) await s._introduce(File('$dir/device'));
    try {
      final j = jsonDecode(await s._file.readAsString());
      for (final x in j is List ? j : [j]) {
        if (Pairing.fromJson(x) case final p?) s._add(p);
      }
    } catch (_) {}
    return s;
  }

  /// Gives this phone a lasting random id, which only its paired PCs see.
  Future<void> _introduce(File f) async {
    var id = '';
    try {
      id = (await f.readAsString()).trim();
    } catch (_) {}
    if (!RegExp(r'^[0-9a-f]{16}$').hasMatch(id)) {
      final r = Random.secure();
      id = [for (var i = 0; i < 8; i++) r.nextInt(256).toRadixString(16).padLeft(2, '0')].join();
      try {
        await f.parent.create(recursive: true);
        await f.writeAsString(id, flush: true);
      } catch (_) {}
    }
    var name = await ShareLink.phoneName() ?? 'Phone';
    if (name.length > 30) name = name.substring(0, 30);
    PcLink.me = {'x-halo-device': id, 'x-halo-name': Uri.encodeComponent(name)};
  }

  Pc _add(Pairing p) {
    final pc = Pc(p, save)..addListener(notifyListeners);
    final at = pcs.indexWhere((x) => x.info.id == p.id);
    if (at < 0) {
      pcs.add(pc);
    } else {
      final old = pcs[at];
      pcs[at] = pc;
      old.dispose();
    }
    return pc;
  }

  /// Adds a PC, or replaces it when it was paired before.
  Future<Pc> pair(Pairing p) async {
    final pc = _add(p);
    await save();
    notifyListeners();
    return pc;
  }

  Future<void> remove(Pc pc) async {
    pcs.remove(pc);
    pc.dispose();
    await save();
    notifyListeners();
  }

  Future<void> save() async {
    await _file.parent.create(recursive: true);
    final tmp = File('${_file.path}.tmp');
    await tmp.writeAsString(jsonEncode([for (final p in pcs) p.info]), flush: true);
    await tmp.rename(_file.path);
  }

  void setActive(bool v) {
    for (final p in pcs) {
      p.setActive(v);
    }
  }

  @override
  void dispose() {
    for (final p in pcs) {
      p.dispose();
    }
    updater.dispose();
    _share?.dispose();
    host?.dispose();
    super.dispose();
  }
}

/// One paired PC: how to reach it, and what it is doing.
class Pc extends ChangeNotifier {
  Pc(this.info, this._save) : link = PcLink(info) {
    if (info.power case final sw?) power = SwitchLink(sw)..addListener(notifyListeners)..connect();
    _tick();
  }
  final Pairing info;
  final PcLink link;
  final Future<void> Function() _save;
  SwitchLink? power;
  PcState state = PcState.looking;
  bool locked = false;
  String? message; // one line under the state, shown until something changes
  DateTime? _wakeUntil;
  Timer? _poll;
  bool _busy = false, _active = true, _gone = false;
  int _misses = 0;

  Future<void> addAddress(String a) async {
    info.addrs = [a, ...info.addrs.where((x) => x != a)];
    await _save();
    notifyListeners();
    refresh();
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
    if (!_gone) _tick();
  }

  Future<void> _tick() async {
    if (_busy || _gone) return;
    _busy = true;
    final before = info.addrs.length;
    final s = await link.status();
    _busy = false;
    if (_gone) return;
    if (info.addrs.length != before) unawaited(_save());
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
    unawaited(link.wakeDirect());
    final sw = power;
    if (sw != null) {
      final r = await sw.send('on');
      if (_wakeUntil == null || _gone) return;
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
      await link.power(action);
      message = '${said[action]}.';
      if (action == 'restart') _wakeUntil = DateTime.now().add(const Duration(minutes: 3));
    } catch (e) {
      message = e is HostError ? e.message : 'Your PC didn\'t get that. Try again.';
    }
    notifyListeners();
  }

  @override
  void notifyListeners() {
    if (!_gone) super.notifyListeners();
  }

  @override
  void dispose() {
    _gone = true;
    _poll?.cancel();
    link.close();
    power?.dispose();
    super.dispose();
  }
}
