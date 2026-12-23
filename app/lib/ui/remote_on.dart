import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../host.dart';
import '../motion.dart';
import '../net/pc_link.dart';
import '../theme.dart';
import 'settings_kit.dart';

/// Everything it takes to turn this PC on from a phone: the PC's own settings,
/// a microcontroller that stays awake, and the Wi-Fi it uses.
class RemoteOnView extends StatefulWidget {
  const RemoteOnView(this.host, {super.key});
  final HostModel host;

  @override
  State<RemoteOnView> createState() => _RemoteOnViewState();
}

class _RemoteOnViewState extends State<RemoteOnView> {
  final _ssid = TextEditingController(), _pass = TextEditingController();
  List<Map<String, dynamic>>? _checks, _boards;
  Map<String, dynamic>? _found; // what is on the chosen port
  String? _port, _boardError, _saveError, _savedSsid;
  bool _hasPass = false, _looking = false, _installing = false, _saving = false, _saved = false, _checking = false;
  int _percent = 0;

  PcLink? get _link => widget.host.link;
  bool get _busy => _looking || _installing || _saving;

  @override
  void initState() {
    super.initState();
    _load();
    _check();
    _scan();
  }

  @override
  void dispose() {
    _ssid.dispose();
    _pass.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final s = await _link!.espSaved();
      if (!mounted) return;
      setState(() {
        _savedSsid = s['ssid'];
        _hasPass = s['hasPass'] == true;
        if (_ssid.text.isEmpty) _ssid.text = _savedSsid ?? '';
      });
    } catch (_) {}
  }

  Future<void> _check() async {
    setState(() => _checking = true);
    try {
      final c = await _link!.wakeCheck();
      if (mounted) setState(() => _checks = c);
    } catch (_) {}
    if (mounted) setState(() => _checking = false);
  }

  Future<void> _scan() async {
    try {
      final b = await _link!.espPorts();
      if (!mounted) return;
      setState(() {
        _boards = b;
        if (!b.any((x) => x['port'] == _port)) _choose(b.where((x) => x['fits'] != 'no').firstOrNull?['port']);
      });
    } catch (_) {
      if (mounted) setState(() => _boards ??= []);
    }
  }

  void _choose(String? port) {
    _port = port;
    _found = null;
    _boardError = null;
  }

  Future<void> _look() async {
    setState(() {
      _looking = true;
      _boardError = null;
      _found = null;
    });
    try {
      final f = await _link!.espLook(_port!);
      if (!mounted) return;
      setState(() {
        _found = f;
        if (_ssid.text.isEmpty) _ssid.text = f['ssid'] ?? '';
      });
    } catch (e) {
      if (mounted) setState(() => _boardError = e is HostError ? e.message : 'The microcontroller didn\'t answer. Unplug it, plug it back in, and look again.');
    }
    if (mounted) setState(() => _looking = false);
  }

  Future<void> _install() async {
    final yes = await confirm(
      context,
      title: 'Put Halo\'s program on it?',
      text: 'This replaces the program that is on the microcontroller now. Keep it plugged in until it is done, about a minute.',
      yes: 'Install',
      no: 'Cancel',
    );
    if (!yes || !mounted) return;
    setState(() {
      _installing = true;
      _percent = 0;
      _boardError = null;
    });
    try {
      await _link!.espInstall(_port!);
      var missed = 0;
      while (mounted) {
        await Future<void>.delayed(const Duration(milliseconds: 500));
        final Map<String, dynamic> j;
        try {
          j = await _link!.espInstalling();
          missed = 0;
        } catch (_) {
          if (++missed > 10) rethrow;
          continue;
        }
        if (!mounted) return;
        setState(() => _percent = j['percent']);
        if (j['state'] == 'working') continue;
        if (j['state'] == 'failed') throw HostError(j['error']);
        await _scan(); // its port can have a new name
        if (mounted) setState(() => _choose(j['port']));
        break;
      }
      if (!mounted) return;
      setState(() => _installing = false);
      await _look();
    } catch (e) {
      if (mounted) {
        setState(() {
          _installing = false;
          _boardError = e is HostError ? e.message : 'Halo lost track of the installation. Look again to see if it worked.';
        });
      }
    }
  }

  bool get _keepsPass => _hasPass && _pass.text.isEmpty && _ssid.text == _savedSsid;

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _saved = false;
      _saveError = null;
    });
    try {
      await _link!.espSetup(port: _port!, ssid: _ssid.text, pass: _keepsPass ? null : _pass.text);
      await widget.host.load(); // the pairing code now holds the microcontroller too
      if (!mounted) return;
      _pass.clear();
      setState(() => _saved = true);
      await _load();
    } catch (e) {
      if (mounted) setState(() => _saveError = e is HostError ? e.message : 'The microcontroller didn\'t answer. Unplug it, plug it back in, and try again.');
    }
    if (mounted) setState(() => _saving = false);
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Text('Set up PC remote turn on', style: Type.title(context).copyWith(fontSize: 32)),
        const SizedBox(height: 6),
        Text('For ${_link?.pc.name ?? 'this PC'}', style: Type.note(context)),
        const SizedBox(height: 28),
        const SettingsGroup(title: 'How it works', children: [
          SettingsStep(
            icon: Icons.wifi_tethering,
            title: 'A small helper wakes the PC',
            text: 'A microcontroller, such as an ESP32, stays on while the PC is off. When you tap the ring on your phone, it sends the PC a signal over your home network and the PC starts. Nothing is wired to the motherboard.',
          ),
          SettingsStep(
            icon: Icons.checklist,
            title: 'What you need',
            text: 'A microcontroller with Wi-Fi: an ESP32, ESP32-S2, S3, C3, C5 or C6 board, or an Arduino Nano ESP32. A USB cable that also carries data. A network cable from the PC to the router. A 2.4 GHz Wi-Fi on the same router. The PC itself may use 5 GHz or a cable.',
          ),
        ]),
        _pcGroup(context),
        _boardGroup(context),
        _wifiGroup(context),
        const SettingsGroup(title: '4. Try it', children: [
          SettingsStep(
            icon: Icons.power_outlined,
            title: 'Give the microcontroller power',
            text: 'It has to stay on while the PC is off. The safest is a phone charger near the router. A USB port of the PC works only if it keeps its power when the PC is off.',
          ),
          SettingsStep(
            icon: Icons.smartphone,
            title: 'Turn the PC on from your phone',
            text: 'Shut the PC down and wait half a minute. On the phone, open Halo, then PC Control and Turn on, and tap the ring. A phone you paired before learns about this by itself the next time it reaches the PC, so open Halo on it once while the PC is on.',
          ),
          SettingsStep(
            icon: Icons.help_outline,
            title: 'If the PC stays off',
            text: 'Look at the socket of the network cable while the PC is off. If its light is off too, the BIOS settings in step 1 aren\'t right yet. Also try once from sleep: if that works, but from off doesn\'t, check Fast Startup and the BIOS again.',
          ),
        ]),
      ]);

  Widget _pcGroup(BuildContext context) => SettingsGroup(title: '1. Get this PC ready', children: [
        if (_checks == null)
          SettingsStep(icon: Icons.search, title: _checking ? 'Checking this PC' : 'Halo couldn\'t check this PC', text: 'Halo looks at the motherboard, the network card and Windows.')
        else
          for (final c in _checks!) _CheckRow(c, key: ValueKey('${c['id']} ${c['state']}')),
        _Foot(child: SmallButton('Check again', busy: _checking, onTap: _check)),
      ]);

  Widget _boardGroup(BuildContext context) {
    final boards = _boards;
    return SettingsGroup(title: '2. Connect the microcontroller', children: [
      if (boards == null || boards.isEmpty)
        SettingsStep(
          icon: Icons.usb,
          title: boards == null ? 'Looking' : 'No microcontroller found',
          text: 'Plug it into this PC by USB. If it doesn\'t show up, try another cable, because many only charge. Some boards also need a driver for their USB chip, usually CP210x or CH340.',
        )
      else
        for (final b in boards) _boardRow(b),
      if (_found != null || _boardError != null || _installing) _boardResult(context),
      _Foot(
        child: Wrap(spacing: 10, runSpacing: 10, children: [
          if (_port != null && !_installing && (_found == null || _found!['state'] == 'silent')) SmallButton(_looking ? 'Checking' : 'Check it', primary: _found == null, busy: _looking, onTap: _busy ? null : _look),
          if (!_installing && const ['empty', 'old', 'silent'].contains(_found?['state'])) SmallButton(_found!['state'] == 'old' ? 'Update Halo\'s program' : 'Install Halo\'s program', primary: true, onTap: _busy ? null : _install),
          SmallButton('Look again', onTap: _busy ? null : _scan),
        ]),
      ),
    ]);
  }

  Widget _boardRow(Map<String, dynamic> b) {
    final t = Tone.of(context), on = b['port'] == _port, no = b['fits'] == 'no';
    return Semantics(
      key: ValueKey(b['port']),
      selected: on,
      child: SettingsRow(
        icon: Icons.memory,
        color: no ? t.dim : null,
        title: on && _found?['name'] != null ? _found!['name'] : b['name'],
        note: no ? 'Halo doesn\'t work on this one' : b['port'],
        trailing: no ? null : Icon(on ? Icons.radio_button_checked : Icons.radio_button_off, size: 22, color: on ? t.lamp : t.dim),
        onTap: no || _busy || on ? null : () => setState(() => _choose(b['port'])),
      ),
    );
  }

  Widget _boardResult(BuildContext context) {
    if (_installing) {
      return SettingsStep(icon: Icons.downloading, title: 'Installing, $_percent%', text: _percent < 100 ? 'Keep it plugged in.' : 'Waiting for it to start.');
    }
    if (_boardError != null) return SettingsStep(icon: Icons.error_outline, title: 'That didn\'t work', text: _boardError!);
    final f = _found!;
    final (icon, title, text) = switch (f['state']) {
      'ready' => (
          Icons.check_circle_outline,
          'Halo\'s program is on it',
          f['mine'] == true && f['wifi'] == true ? 'It is set up for this PC and connected to ${f['ssid']}.' : 'Go on with step 3.',
        ),
      'old' => (Icons.update, 'It has an older version of Halo\'s program', 'The update takes about a minute and keeps its Wi-Fi.'),
      'empty' => (
          Icons.download_outlined,
          'It needs Halo\'s program',
          widget.host.espReady ? 'If you already use it with Halo, it has the first version of the program. That still works. Installing the new one keeps its Wi-Fi.' : 'Halo can put it on for you. It replaces the program that is on it now.',
        ),
      'silent' => (
          Icons.touch_app_outlined,
          'It didn\'t answer',
          'Hold the BOOT button on the board, press and let go of RESET, let go of BOOT, then choose Check it. If the board has no RESET button, hold BOOT while you plug it in. If this never helps, it probably isn\'t an ESP32.',
        ),
      _ => (Icons.block, 'Halo doesn\'t work on this one', 'It needs an ESP32, ESP32-S2, S3, C3, C5 or C6 board, or an Arduino Nano ESP32.'),
    };
    return SettingsStep(icon: icon, title: title, text: text);
  }

  Widget _wifiGroup(BuildContext context) {
    final same = _hasPass && _ssid.text == _savedSsid;
    return SettingsGroup(title: '3. Connect it to your Wi-Fi', children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(18, 18, 18, 18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Use the 2.4 GHz Wi-Fi of the router this PC is connected to. The microcontroller can\'t use 5 GHz.', style: Type.note(context).copyWith(fontSize: 13)),
          const SizedBox(height: 18),
          Field('Wi-Fi name', controller: _ssid, onChanged: (_) => setState(() => _saved = false)),
          const SizedBox(height: 14),
          Field('Wi-Fi password', controller: _pass, obscure: true, hint: same ? '••••••••' : null, onChanged: (_) => setState(() => _saved = false)),
          if (same) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Saved on this PC. Type only to change it.', style: Type.note(context).copyWith(fontSize: 13))),
          const SizedBox(height: 20),
          if (_saveError != null) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(_saveError!, style: Type.note(context).copyWith(color: Tone.of(context).alert))),
          if (_saved) Padding(padding: const EdgeInsets.only(bottom: 14), child: MorphText('Saved. The microcontroller is on your Wi-Fi.', style: Type.note(context).copyWith(color: Tone.of(context).ink))),
          if (_port == null) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text('Plug in the microcontroller to save.', style: Type.note(context).copyWith(fontSize: 13))),
          HaloButton(_saving ? 'Saving' : 'Save', primary: true, busy: _saving, onTap: _port == null || _ssid.text.isEmpty || _busy ? null : _save),
        ]),
      ),
    ]);
  }
}

class _Foot extends StatelessWidget {
  const _Foot({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.fromLTRB(18, 12, 18, 14), child: Align(alignment: Alignment.centerLeft, child: child));
}

/// One thing the PC needs. What still has to be done is open from the start.
class _CheckRow extends StatefulWidget {
  const _CheckRow(this.check, {super.key});
  final Map<String, dynamic> check;

  @override
  State<_CheckRow> createState() => _CheckRowState();
}

class _CheckRowState extends State<_CheckRow> {
  late bool _open = widget.check['state'] != 'ok';

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context), c = widget.check, small = Type.note(context).copyWith(fontSize: 13);
    final steps = ((c['steps'] as List?) ?? const []).cast<String>();
    final (icon, color, word) = switch (c['state']) {
      'ok' => (Icons.check_circle, t.lamp, 'Ready'),
      'todo' => (Icons.error_outline, t.alert, 'To do'),
      _ => (Icons.visibility_outlined, t.dim, 'Check yourself'),
    };
    final list = Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Column(children: [
        for (final (i, s) in steps.indexed)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(width: 22, child: Text('${i + 1}', style: small.copyWith(color: t.lamp, fontWeight: FontWeight.w600))),
              Expanded(child: Text(s, style: small.copyWith(color: t.ink))),
            ]),
          ),
      ]),
    );
    final body = _open && steps.isNotEmpty ? list : const SizedBox(width: double.infinity);
    final row = Padding(
      padding: const EdgeInsets.fromLTRB(18, 16, 14, 16),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 22, color: color),
        const SizedBox(width: 20),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(c['title'], style: Type.body(context).copyWith(height: 1.3)),
            Text(word, style: small.copyWith(color: color)),
            const SizedBox(height: 4),
            Text(c['text'], style: small),
            stillMotion(context) ? body : AnimatedSize(duration: kCalm, curve: kEase, alignment: Alignment.topLeft, child: body),
          ]),
        ),
        if (steps.isNotEmpty)
          AnimatedRotation(turns: _open ? .5 : 0, duration: stillMotion(context) ? Duration.zero : kQuick, child: Icon(Icons.expand_more, size: 22, color: t.dim)),
      ]),
    );
    return steps.isEmpty ? row : Press(onTap: () => setState(() => _open = !_open), child: row);
  }
}
