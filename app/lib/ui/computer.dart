import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../store.dart';
import '../theme.dart';
import 'power_ring.dart';
import 'remote.dart';

/// The power screen of one PC.
class PcView extends StatelessWidget {
  const PcView(this.pc, {super.key});
  final Pc pc;

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: pc, builder: (context, _) => _body(context, pc));

  Widget _body(BuildContext context, Pc store) {
    final t = Tone.of(context), s = store.state, sw = store.power;
    final title = switch (s) { PcState.looking => 'Looking', PcState.off => 'Off', PcState.waking => 'Waking up', PcState.on => store.locked ? 'Locked' : 'On' };
    final note = store.message ??
        switch (s) {
          PcState.looking => 'Finding ${store.info.shown}.',
          PcState.off => sw == null ? 'Tap the ring to turn it on over Wi-Fi.' : 'Tap the ring to turn it on.',
          PcState.waking => 'This usually takes under a minute.',
          PcState.on => store.locked ? 'Open the screen to sign in.' : 'Ready to control.',
        };
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Text(store.info.shown, style: Type.note(context)),
      const SizedBox(height: 8),
      PowerRing(state: s, onTap: s == PcState.off ? store.turnOn : null),
      const SizedBox(height: 4),
      MorphText(title, style: Type.state(context), align: TextAlign.center),
      const SizedBox(height: 10),
      ConstrainedBox(constraints: const BoxConstraints(minHeight: 44), child: MorphText(note, style: Type.note(context).copyWith(fontSize: 15), align: TextAlign.center)),
      const SizedBox(height: 24),
      AnimatedSize(
        duration: kCalm,
        curve: kEase,
        alignment: Alignment.topCenter,
        child: SoftSwitch(
          child: s == PcState.on
              ? Column(key: const ValueKey('on'), children: [
                  SizedBox(
                    width: double.infinity,
                    child: HaloButton('Control', icon: Icons.mouse_outlined, primary: true, onTap: () => Navigator.of(context).push(RemoteView.route(store))),
                  ),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: HaloButton('Lock', onTap: () => store.command('lock'))),
                    const SizedBox(width: 12),
                    Expanded(child: HaloButton('Sleep', onTap: () => store.command('sleep'))),
                  ]),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: ConfirmButton('Restart', onTap: () => store.command('restart'))),
                    const SizedBox(width: 12),
                    Expanded(child: ConfirmButton('Shut down', onTap: () => store.command('shutdown'))),
                  ]),
                ])
              : s == PcState.off && (sw?.sw.button ?? false)
                  ? ConfirmButton('Hold power button', key: const ValueKey('off'), onTap: store.forceOff)
                  : const SizedBox(key: ValueKey('none'), width: double.infinity),
        ),
      ),
      if (sw != null) ...[
        const SizedBox(height: 24),
        Row(mainAxisSize: MainAxisSize.min, children: [
          AnimatedContainer(duration: kCalm, width: 7, height: 7, decoration: BoxDecoration(shape: BoxShape.circle, color: sw.online ? t.lamp : t.line)),
          const SizedBox(width: 8),
          Text(sw.online ? 'Power switch connected' : 'Power switch not connected', style: Type.note(context)),
        ]),
      ],
    ]);
  }
}

/// Asks for a second tap before doing something that closes programs.
class ConfirmButton extends StatefulWidget {
  const ConfirmButton(this.text, {super.key, required this.onTap});
  final String text;
  final VoidCallback onTap;

  @override
  State<ConfirmButton> createState() => _ConfirmButtonState();
}

class _ConfirmButtonState extends State<ConfirmButton> {
  Timer? _armed;

  @override
  void dispose() {
    _armed?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => HaloButton(
        _armed != null ? 'Tap again' : widget.text,
        onTap: () {
          if (_armed != null) {
            _armed!.cancel();
            setState(() => _armed = null);
            widget.onTap();
          } else {
            setState(() => _armed = Timer(const Duration(seconds: 3), () => setState(() => _armed = null)));
          }
        },
      );
}
