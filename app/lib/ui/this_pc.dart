import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../host.dart';
import '../motion.dart';
import '../net/pc_link.dart';
import '../shell.dart';
import '../theme.dart';

/// The desktop app's part of Settings: the background helper, pairing a phone,
/// and how this PC gets turned on.
class HostSettings extends StatelessWidget {
  const HostSettings(this.host, {super.key});
  final HostModel host;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: host,
        builder: (context, _) => AnimatedSize(
          duration: kCalm,
          curve: kEase,
          alignment: Alignment.topLeft,
          child: SoftSwitch(
            alignment: Alignment.topLeft,
            child: !host.checked
                ? const SizedBox(key: ValueKey('wait'), width: double.infinity, height: 120)
                : host.link == null
                    ? _setUp(context, 'Set up this PC', 'Halo runs quietly in the background, so your phone can reach this PC even at the sign-in screen. Windows asks for permission once.', host.installing ? 'Setting up' : 'Set up')
                    : _ready(context),
          ),
        ),
      );

  Widget _setUp(BuildContext context, String title, String text, String button) => Column(key: ValueKey(title), crossAxisAlignment: CrossAxisAlignment.start, children: [
        MorphText(title, style: Type.title(context)),
        const SizedBox(height: 6),
        Text(text, style: Type.note(context)),
        const SizedBox(height: 16),
        HaloButton(button, primary: true, busy: host.installing, onTap: host.install),
        if (host.error != null) Padding(padding: const EdgeInsets.only(top: 14), child: Text(host.error!, style: Type.note(context).copyWith(color: Tone.of(context).alert))),
      ]);

  Widget _ready(BuildContext context) => Column(key: const ValueKey('ready'), crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Paired phones', style: Type.title(context)),
        const SizedBox(height: 14),
        PairedPhones(host.link!, key: ObjectKey(host.link)),
        OpenCard(icon: Icons.qr_code_2, title: 'Pair a phone', note: 'Show the code to scan', page: () => PairingCode(host)),
        const SizedBox(height: 36),
        Text('This PC', style: Type.title(context)),
        const SizedBox(height: 14),
        OpenCard(
          icon: Icons.power_settings_new,
          title: 'Turning on',
          note: host.espReady ? 'The ESP32 is set up' : 'Set up the ESP32',
          page: () => Builder(
            builder: (context) => EspSetup(host.link!, onDone: () {
              host.load();
              Navigator.of(context).pop();
            }),
          ),
        ),
      ]);
}

/// Who this PC is paired with, kept up to date while the page is open.
class PairedPhones extends StatefulWidget {
  const PairedPhones(this.link, {super.key});
  final PcLink link;

  @override
  State<PairedPhones> createState() => _PairedPhonesState();
}

class _PairedPhonesState extends State<PairedPhones> {
  List<Map<String, dynamic>>? _phones;
  Timer? _again;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final l = await widget.link.phones();
      l.sort((a, b) => (a['ago'] as int).compareTo(b['ago'] as int));
      if (mounted) setState(() => _phones = l);
    } catch (_) {} // the helper may be restarting
    if (mounted) _again = Timer(const Duration(seconds: 4), _load);
  }

  @override
  void dispose() {
    _again?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context), phones = _phones;
    return AnimatedSize(
      duration: kQuick,
      curve: kEase,
      alignment: Alignment.topLeft,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const SizedBox(width: double.infinity),
        if (phones != null && phones.isEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 18),
            child: Text('None seen yet. A phone you paired earlier shows up once it has the newest Halo.', style: Type.note(context)),
          ),
        for (final p in phones ?? const <Map<String, dynamic>>[])
          Padding(
            key: ValueKey(p['id']),
            padding: const EdgeInsets.only(bottom: 18),
            child: Row(children: [
              Icon(Icons.smartphone, size: 26, color: t.ink),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(p['name'] as String, style: Type.body(context).copyWith(fontSize: 18, fontWeight: FontWeight.w500)),
                  MorphText(seenNote(p['ago'] as int), style: Type.note(context)),
                ]),
              ),
            ]),
          ),
      ]),
    );
  }
}

String seenNote(int seconds) => switch (seconds) {
      < 20 => 'Connected now',
      < 3600 => 'Last connected ${seconds ~/ 60 < 2 ? 'a minute' : '${seconds ~/ 60} minutes'} ago',
      < 86400 => 'Last connected ${seconds ~/ 3600 < 2 ? 'an hour' : '${seconds ~/ 3600} hours'} ago',
      < 172800 => 'Last connected yesterday',
      _ => 'Last connected ${seconds ~/ 86400} days ago',
    };

class PairingCode extends StatefulWidget {
  const PairingCode(this.host, {super.key});
  final HostModel host;

  @override
  State<PairingCode> createState() => _PairingCodeState();
}

class _PairingCodeState extends State<PairingCode> {
  bool _copied = false;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        MorphText('Scan with your phone', style: Type.title(context)),
        const SizedBox(height: 8),
        Text('Open Halo on your phone and scan this. Anyone with this code can control the PC, so don\'t share it.', style: Type.note(context)),
        const SizedBox(height: 24),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24)),
          child: QrImageView(data: widget.host.code!, size: 280, padding: EdgeInsets.zero, errorCorrectionLevel: QrErrorCorrectLevel.L),
        ),
        const SizedBox(height: 24),
        HaloButton(_copied ? 'Copied' : 'Copy code', onTap: () {
          Clipboard.setData(ClipboardData(text: widget.host.code!));
          setState(() => _copied = true);
        }),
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
        ]),
      ]);
}
