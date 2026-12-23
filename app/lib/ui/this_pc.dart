import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../host.dart';
import '../motion.dart';
import '../theme.dart';
import 'remote_on.dart';
import 'settings_kit.dart';

/// The desktop app's part of Settings: the background helper, pairing a phone,
/// and turning this PC on from a phone.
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

  Widget _ready(BuildContext context) => Column(key: const ValueKey('ready'), children: [
        PairedPhones(host, key: ObjectKey(host.link)),
        SettingsGroup(
          title: 'Set up PC remote turn on',
          footer: 'Lets your phone turn on a PC that is off, from anywhere.',
          children: [
            SettingsRow(
              icon: Icons.power_settings_new,
              title: host.link!.pc.name,
              note: !host.espReady ? 'Not set up yet' : host.espStale ? 'Save it once more to shut out the phone you removed' : 'Set up',
              page: () => RemoteOnView(host),
            ),
          ],
        ),
      ]);
}

/// Who this PC is paired with, kept up to date while the page is open.
class PairedPhones extends StatefulWidget {
  const PairedPhones(this.host, {super.key});
  final HostModel host;

  @override
  State<PairedPhones> createState() => _PairedPhonesState();
}

class _PairedPhonesState extends State<PairedPhones> {
  List<Map<String, dynamic>> _phones = [];
  bool _loaded = false;
  Timer? _again;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    _again?.cancel();
    try {
      final l = await widget.host.link!.phones();
      l.sort((a, b) => (a['ago'] as int).compareTo(b['ago'] as int));
      if (mounted) {
        setState(() {
          _phones = l;
          _loaded = true;
        });
      }
    } catch (_) {} // the helper may be restarting
    if (mounted) _again = Timer(const Duration(seconds: 4), _load);
  }

  @override
  void dispose() {
    _again?.cancel();
    super.dispose();
  }

  Widget _page(Map<String, dynamic> p) {
    final id = p['id'] as String, label = p['label'] as String? ?? '';
    return DevicePage(
      name: p['name'] as String,
      label: label.isEmpty ? null : label,
      removeText: widget.host.espReady
          ? 'It can\'t see or control this PC any more until you pair it again. It could still turn the PC on until you open Set up PC remote turn on and save it again.'
          : 'It can\'t see or control this PC any more until you pair it again.',
      onRename: (name) async {
        await widget.host.link!.renamePhone(id, name);
        await _load();
      },
      onRemove: () async {
        await widget.host.link!.removePhone(id);
        await widget.host.load(); // the PC has a new pairing code now
      },
    );
  }

  @override
  Widget build(BuildContext context) => SettingsGroup(title: 'Paired phones', footer: _loaded && _phones.isEmpty ? 'No phone yet. One you paired earlier shows up once it has the newest Halo.' : null, children: [
        for (final p in _phones)
          SettingsRow(
            key: ValueKey(p['id']),
            icon: Icons.smartphone,
            title: (p['label'] as String? ?? '').isEmpty ? p['name'] as String : p['label'] as String,
            note: (p['label'] as String? ?? '').isEmpty ? null : p['name'] as String,
            value: seenNote(p['ago'] as int),
            page: () => _page(p),
          ),
        SettingsRow(icon: Icons.add, title: 'Pair a phone', page: () => PairingCode(widget.host)),
      ]);
}

String seenNote(int seconds) => switch (seconds) {
      < 20 => 'Connected',
      < 3600 => '${seconds ~/ 60 < 1 ? 1 : seconds ~/ 60} min ago',
      < 86400 => '${seconds ~/ 3600} h ago',
      < 172800 => 'Yesterday',
      _ => '${seconds ~/ 86400} days ago',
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
