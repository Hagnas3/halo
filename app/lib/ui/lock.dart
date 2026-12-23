import 'dart:io';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../store.dart';
import '../theme.dart';
import 'settings_kit.dart';

const _android = MethodChannel('halo/lock');

/// Asks for the fingerprint, or the phone's PIN when that doesn't work.
Future<bool> _ask(String title) async {
  try {
    return await _android.invokeMethod<bool>('ask', title) ?? false;
  } on PlatformException {
    return false;
  }
}

/// Keeps the app closed until the person who launched it is known. Coming back
/// to Halo while it is still open doesn't ask again.
class LockGate extends StatefulWidget {
  const LockGate(this.store, {super.key, required this.child, this.locked});
  final Store store;
  final Widget child;

  /// For tests. Otherwise the lock is for Android phones.
  final bool? locked;

  @override
  State<LockGate> createState() => _LockGateState();
}

class _LockGateState extends State<LockGate> {
  late bool _open = !(widget.locked ?? (Platform.isAndroid && widget.store.locks));
  bool _asking = false;

  @override
  void initState() {
    super.initState();
    if (!_open) WidgetsBinding.instance.addPostFrameCallback((_) => _unlock());
  }

  Future<void> _unlock() async {
    if (_asking || !mounted) return;
    setState(() => _asking = true);
    final yes = await _ask('Open Halo');
    if (!mounted) return;
    setState(() {
      _asking = false;
      _open = yes;
    });
  }

  @override
  Widget build(BuildContext context) => SoftSwitch(
        child: _open
            ? widget.child
            : Scaffold(
                key: const ValueKey('locked'),
                body: Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Icon(Icons.fingerprint, size: 56, color: Tone.of(context).lamp),
                    const SizedBox(height: 20),
                    Text('Halo is locked', style: Type.title(context)),
                    const SizedBox(height: 28),
                    AnimatedOpacity(duration: kCalm, opacity: _asking ? 0 : 1, child: HaloButton('Unlock', primary: true, onTap: _asking ? null : _unlock)),
                  ]),
                ),
              ),
      );
}

/// Switches the lock on or off. Switching it off needs the fingerprint too.
class LockRow extends StatefulWidget {
  const LockRow(this.store, {super.key});
  final Store store;

  @override
  State<LockRow> createState() => _LockRowState();
}

class _LockRowState extends State<LockRow> {
  bool _ready = true;

  @override
  void initState() {
    super.initState();
    _android.invokeMethod<bool>('ready').then((v) {
      if (mounted) setState(() => _ready = v ?? false);
    }, onError: (_) {});
  }

  Future<void> _change(bool on) async {
    if (!on && !await _ask('Turn off the fingerprint lock')) return;
    await widget.store.setLocks(on);
  }

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context), on = _ready && widget.store.locks;
    return SettingsRow(
      icon: Icons.fingerprint,
      title: 'Fingerprint lock',
      note: _ready ? 'Asks when you launch Halo' : 'Set up a screen lock on this phone first',
      trailing: Switch(value: on, activeThumbColor: t.onLamp, activeTrackColor: t.lamp, onChanged: _ready ? _change : null),
    );
  }
}
