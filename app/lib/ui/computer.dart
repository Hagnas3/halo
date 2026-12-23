import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'pc_list.dart';
import 'power_ring.dart';

/// The power screen of one PC.
class PcView extends StatelessWidget {
  const PcView(this.store, this.pc, {super.key});
  final Store store;
  final Pc pc;

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: pc, builder: _body);

  Widget _body(BuildContext context, Widget? _) {
    final t = Tone.of(context), s = pc.state, sw = pc.power;
    final title = switch (s) { PcState.looking => 'Looking', PcState.off => 'Off', PcState.waking => 'Waking up', PcState.on => pc.locked ? 'Locked' : 'On' };
    final note = pc.message ??
        switch (s) {
          PcState.looking => 'Finding ${pc.info.shown}.',
          PcState.off => sw == null ? 'Tap the ring to turn it on over Wi-Fi.' : 'Tap the ring to turn it on.',
          PcState.waking => 'This usually takes under a minute.',
          PcState.on => pc.locked ? 'Open the screen to sign in.' : 'Ready to control.',
        };
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Text(pc.info.shown, style: Type.note(context)),
      const SizedBox(height: 8),
      PowerRing(state: s, onTap: s == PcState.off ? pc.turnOn : null),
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
                  OpenCard(icon: Icons.mouse_outlined, title: 'Remote control', note: '${pc.info.shown} is ready', page: () => ControlView(store)),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: ConfirmButton('Lock', onTap: () => pc.command('lock'))),
                    const SizedBox(width: 12),
                    Expanded(child: ConfirmButton('Sleep', onTap: () => pc.command('sleep'))),
                  ]),
                  const SizedBox(height: 12),
                  Row(children: [
                    Expanded(child: ConfirmButton('Restart', onTap: () => pc.command('restart'))),
                    const SizedBox(width: 12),
                    Expanded(child: ConfirmButton('Shut down', onTap: () => pc.command('shutdown'))),
                  ]),
                ])
              : s == PcState.off && (sw?.sw.button ?? false)
                  ? ConfirmButton('Hold power button', key: const ValueKey('off'), onTap: pc.forceOff)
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

/// Asks for a second tap. The border runs out meanwhile, and then nothing
/// happens. Only one button asks at a time.
class ConfirmButton extends StatefulWidget {
  const ConfirmButton(this.text, {super.key, required this.onTap});
  final String text;
  final VoidCallback onTap;

  @override
  State<ConfirmButton> createState() => _ConfirmButtonState();
}

class _ConfirmButtonState extends State<ConfirmButton> with SingleTickerProviderStateMixin {
  static _ConfirmButtonState? _asking;

  // It is a time limit, not decoration, so it also runs when animations are off.
  late final _left = AnimationController(vsync: this, duration: const Duration(seconds: 4), animationBehavior: AnimationBehavior.preserve)
    ..addStatusListener((s) {
      if (s == AnimationStatus.completed) _cancel();
    });

  bool get _asks => _asking == this;

  void _cancel() {
    if (!_asks) return;
    _asking = null;
    _left.reset();
    if (mounted) setState(() {});
  }

  void _tap() {
    if (_asks) {
      _cancel();
      widget.onTap();
      return;
    }
    _asking?._cancel();
    setState(() => _asking = this);
    _left.forward(from: 0);
  }

  @override
  void dispose() {
    if (_asks) _asking = null;
    _left.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => CustomPaint(
        foregroundPainter: _asks ? _TimeLeft(_left, Tone.of(context).lamp) : null,
        child: HaloButton(_asks ? 'Confirm' : widget.text, onTap: _tap),
      );
}

/// A border that shortens from full to nothing, starting at the top middle.
class _TimeLeft extends CustomPainter {
  _TimeLeft(this.used, this.color) : super(repaint: used);
  final Animation<double> used;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    const r = Radius.circular(15);
    final w = size.width - 2, h = size.height - 2;
    final border = Path()
      ..moveTo(1 + w / 2, 1)
      ..lineTo(1 + w - r.x, 1)
      ..arcToPoint(Offset(1 + w, 1 + r.y), radius: r)
      ..lineTo(1 + w, 1 + h - r.y)
      ..arcToPoint(Offset(1 + w - r.x, 1 + h), radius: r)
      ..lineTo(1 + r.x, 1 + h)
      ..arcToPoint(Offset(1, 1 + h - r.y), radius: r)
      ..lineTo(1, 1 + r.y)
      ..arcToPoint(Offset(1 + r.x, 1), radius: r)
      ..close();
    final line = border.computeMetrics().first;
    canvas.drawPath(
      line.extractPath(line.length * used.value, line.length),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round
        ..color = color,
    );
  }

  @override
  bool shouldRepaint(_TimeLeft o) => o.color != color;
}
