import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../motion.dart';
import '../net/pairing.dart';
import '../net/pc_link.dart';
import '../net/updater.dart';
import '../theme.dart';
import '../version.dart';

/// Connects to the helper on this same PC, using its own settings file.
Future<({PcLink link, bool old})?> localHelper() async {
  try {
    final dir = Platform.environment['HALO_DATA'] ?? '${Platform.environment['ProgramData']}\\Halo';
    final j = jsonDecode(await File('$dir${Platform.pathSeparator}config.json').readAsString());
    final pem = (j['cert'] as String).split('\n').where((l) => !l.startsWith('---')).join();
    final link = PcLink(Pairing(id: j['id'], name: Platform.localHostname, addrs: ['127.0.0.1'], port: j['port'], fingerprint: sha256.convert(base64.decode(pem)).toString(), token: j['token'], macs: []));
    final status = await link.status();
    if (status != null) return (link: link, old: isNewer(appVersion, '${status['version']}'));
    link.close();
  } catch (_) {}
  return null;
}

enum _Page { phone, power }

/// What Halo shows on the PC being controlled: the code for the phone, and the
/// set-up of the ESP32.
class ThisPcView extends StatefulWidget {
  const ThisPcView({super.key});

  @override
  State<ThisPcView> createState() => _ThisPcViewState();
}

class _ThisPcViewState extends State<ThisPcView> {
  PcLink? _link;
  String? _code, _error;
  bool _checked = false, _old = false, _installing = false, _copied = false;
  _Page _page = _Page.phone;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _link?.close();
    super.dispose();
  }

  Future<bool> _load() async {
    final found = await localHelper(), l = found?.link;
    final code = await l?.pairingCode();
    if (!mounted) {
      l?.close();
      return false;
    }
    _link?.close();
    setState(() {
      _link = l;
      _old = found?.old ?? false;
      _code = code;
      _checked = true;
    });
    return l != null && !_old;
  }

  Future<void> _install() async {
    setState(() {
      _installing = true;
      _error = null;
    });
    final exe = File('${File(Platform.resolvedExecutable).parent.path}${Platform.pathSeparator}halo-host.exe');
    var ok = false;
    try {
      await Process.run(exe.path, ['install']);
      for (var i = 0; i < 30 && !ok && mounted; i++) {
        await Future<void>.delayed(const Duration(seconds: 1));
        ok = await _load(); // the old helper still answers for a moment
      }
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _installing = false;
      if (!ok) _error = 'That didn\'t finish. Allow the Windows permission prompt, then try again.';
    });
  }

  @override
  Widget build(BuildContext context) => SoftSwitch(
        alignment: Alignment.center,
        child: !_checked
            ? const SizedBox(key: ValueKey('wait'), height: 200)
            : switch (_page) {
                _Page.power => EspSetup(_link!, key: const ValueKey('power'), onDone: () {
                    setState(() => _page = _Page.phone);
                    _load();
                  }),
                _Page.phone => _link == null ? _start(context) : _phone(context),
              },
      );

  Widget _start(BuildContext context) => Column(key: const ValueKey('start'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        MorphText('Control this PC from your phone', style: Type.state(context)),
        const SizedBox(height: 12),
        Text('Halo runs quietly in the background, so your phone can reach this PC even at the sign-in screen. Windows will ask for permission once.', style: Type.note(context).copyWith(fontSize: 16)),
        const SizedBox(height: 28),
        HaloButton(_installing ? 'Setting up' : 'Set up this PC', primary: true, busy: _installing, onTap: _install),
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 14), child: Text(_error!, style: Type.note(context).copyWith(color: Tone.of(context).alert))),
      ]);

  Widget _phone(BuildContext context) => Column(key: const ValueKey('phone'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        AnimatedSize(
          duration: kCalm,
          curve: kEase,
          alignment: Alignment.topLeft,
          child: !_old
              ? const SizedBox(width: double.infinity)
              : Padding(
                  padding: const EdgeInsets.only(bottom: 36),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    MorphText('Update this PC', style: Type.title(context)),
                    const SizedBox(height: 8),
                    Text('The part of Halo that runs in the background is older than this app. Your pairing stays, and a connected phone drops for a moment.', style: Type.note(context)),
                    const SizedBox(height: 16),
                    HaloButton(_installing ? 'Updating' : 'Update', primary: true, busy: _installing, onTap: _install),
                    if (_error != null) Padding(padding: const EdgeInsets.only(top: 14), child: Text(_error!, style: Type.note(context).copyWith(color: Tone.of(context).alert))),
                  ]),
                ),
        ),
        MorphText('Scan with your phone', style: Type.title(context)),
        const SizedBox(height: 8),
        Text('Open Halo on your phone and scan this. Anyone with this code can control the PC, so don\'t share it.', style: Type.note(context)),
        const SizedBox(height: 24),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24)),
          child: QrImageView(data: _code!, size: 280, padding: EdgeInsets.zero, errorCorrectionLevel: QrErrorCorrectLevel.L),
        ),
        const SizedBox(height: 24),
        Wrap(spacing: 12, runSpacing: 12, children: [
          HaloButton(_copied ? 'Copied' : 'Copy code', onTap: () {
            Clipboard.setData(ClipboardData(text: _code!));
            setState(() => _copied = true);
          }),
          HaloButton(Pairing.parse(_code!)?.power == null ? 'Set up the ESP32' : 'Change the ESP32', onTap: () => setState(() => _page = _Page.power)),
        ]),
      ]);
}

/// Sends Wi-Fi and power settings to the ESP32 over USB.
class EspSetup extends StatefulWidget {
  const EspSetup(this.link, {super.key, required this.onDone});
  final PcLink link;
  final VoidCallback onDone;

  @override
  State<EspSetup> createState() => _EspSetupState();
}

class _EspSetupState extends State<EspSetup> {
  final _ssid = TextEditingController(), _pass = TextEditingController(), _pin = TextEditingController(text: '4');
  List<Map<String, dynamic>> _ports = [];
  String? _port, _error;
  bool _button = false, _busy = false;

  @override
  void initState() {
    super.initState();
    _scan();
  }

  @override
  void dispose() {
    _ssid.dispose();
    _pass.dispose();
    _pin.dispose();
    super.dispose();
  }

  Future<void> _scan() async {
    try {
      final p = await widget.link.espPorts();
      if (!mounted) return;
      setState(() {
        _ports = p;
        _port = p.any((x) => x['port'] == _port) ? _port : p.firstOrNull?['port'];
      });
    } catch (_) {}
  }

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.link.espSetup({'port': _port, 'ssid': _ssid.text, 'pass': _pass.text, 'method': _button ? 'button' : 'wol', 'pin': int.tryParse(_pin.text) ?? -1});
      if (mounted) widget.onDone();
    } catch (e) {
      if (mounted) setState(() => _error = e is HostError ? e.message : 'The ESP32 didn\'t answer. Unplug it, plug it back in, and try again.');
    }
    if (mounted) setState(() => _busy = false);
  }

  Widget _choice(String text, bool on, VoidCallback tap) {
    final t = Tone.of(context);
    return Press(
      onTap: tap,
      child: AnimatedContainer(
        duration: kQuick,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
        decoration: BoxDecoration(color: t.raised, borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? t.lamp : t.line, width: on ? 2 : 1)),
        child: Semantics(selected: on, child: Text(text, style: Type.label(context))),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        MorphText('Set up the ESP32', style: Type.title(context)),
        const SizedBox(height: 8),
        Text('Keep it plugged in by USB. It needs your 2.4 GHz Wi-Fi so your phone can reach it while the PC is off.', style: Type.note(context)),
        const SizedBox(height: 24),
        if (_ports.isEmpty)
          HaloButton('No ESP32 found. Look again', icon: Icons.refresh, onTap: _scan)
        else
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final p in _ports) _choice([p['port'], if ('${p['name']}'.isNotEmpty) p['name']].join('  '), p['port'] == _port, () => setState(() => _port = p['port'])),
          ]),
        const SizedBox(height: 20),
        Field('Wi-Fi name', controller: _ssid),
        const SizedBox(height: 14),
        Field('Wi-Fi password', controller: _pass, obscure: true),
        const SizedBox(height: 20),
        Text('How it turns the PC on', style: Type.note(context)),
        const SizedBox(height: 8),
        Wrap(spacing: 10, runSpacing: 10, children: [
          _choice('Network signal', !_button, () => setState(() => _button = false)),
          _choice('Power button wire', _button, () => setState(() => _button = true)),
        ]),
        const SizedBox(height: 10),
        MorphText(_button ? 'The ESP32 presses the power button through a relay or optocoupler.' : 'No wiring. The PC needs a network cable and Wake-on-LAN turned on.', style: Type.note(context)),
        AnimatedSize(
          duration: kQuick,
          curve: kEase,
          alignment: Alignment.topLeft,
          child: _button ? Padding(padding: const EdgeInsets.only(top: 14), child: Field('ESP32 pin number (for D4, enter 4)', controller: _pin, number: true)) : const SizedBox(width: double.infinity),
        ),
        const SizedBox(height: 24),
        if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(_error!, style: Type.note(context).copyWith(color: Tone.of(context).alert))),
        Row(children: [
          HaloButton(_busy ? 'Connecting' : 'Save to ESP32', primary: true, busy: _busy, onTap: _port == null ? null : _send),
          const SizedBox(width: 12),
          HaloButton('Back', onTap: _busy ? null : widget.onDone),
        ]),
      ]);
}
