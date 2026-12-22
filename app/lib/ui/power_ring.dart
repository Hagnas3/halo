import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../store.dart';
import '../theme.dart';

/// The power symbol itself is the status. Off: the open symbol. Waking: the
/// arc goes round. On: the symbol closes into a lit ring.
class PowerRing extends StatefulWidget {
  const PowerRing({super.key, required this.state, required this.onTap});
  final PcState state;
  final VoidCallback? onTap;

  @override
  State<PowerRing> createState() => _PowerRingState();
}

class _PowerRingState extends State<PowerRing> with TickerProviderStateMixin {
  late final _on = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100), value: widget.state == PcState.on ? 1 : 0);
  late final _wait = AnimationController(vsync: this, duration: const Duration(milliseconds: 500), value: _waiting ? 1 : 0);
  late final _spin = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400));

  bool get _waiting => widget.state == PcState.waking || widget.state == PcState.looking;

  void _sync() {
    widget.state == PcState.on ? _on.forward() : _on.reverse();
    if (_waiting) {
      _wait.forward();
      if (!stillMotion(context) && !_spin.isAnimating) _spin.repeat();
    } else {
      // Finish the turn, so the arc comes to rest where the symbol belongs.
      _wait.reverse();
      if (_spin.isAnimating) _spin.animateTo(1, curve: Curves.easeOut, duration: const Duration(milliseconds: 600)).then((_) => mounted && !_waiting ? _spin.value = 0 : null);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(PowerRing old) {
    super.didUpdateWidget(old);
    if (old.state != widget.state) _sync();
  }

  @override
  void dispose() {
    _on.dispose();
    _wait.dispose();
    _spin.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    return Press(
      onTap: widget.onTap,
      label: widget.state == PcState.off ? 'Turn on the PC' : null,
      child: RepaintBoundary(
        child: AnimatedBuilder(
          animation: Listenable.merge([_on, _wait, _spin]),
          builder: (_, _) => CustomPaint(
            size: const Size.square(232),
            painter: _Ring(on: Curves.easeInOutCubic.transform(_on.value), wait: Curves.easeInOut.transform(_wait.value), spin: _spin.value, tone: t, warm: widget.state == PcState.waking),
          ),
        ),
      ),
    );
  }
}

class _Ring extends CustomPainter {
  _Ring({required this.on, required this.wait, required this.spin, required this.tone, required this.warm});
  final double on, wait, spin;
  final Tone tone;
  final bool warm;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero), r = size.width / 2 - 34;
    final box = Rect.fromCircle(center: c, radius: r);
    final color = Color.lerp(Color.lerp(tone.ink, warm ? tone.lamp : tone.dim, wait)!, tone.lamp, on)!;
    final p = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 7
      ..color = color;

    final gap = (.95 + wait * 2.6) * (1 - on); // radians left open at the top
    final start = -pi / 2 + gap / 2 + spin * 2 * pi * (1 - on);
    if (wait > 0) canvas.drawCircle(c, r, Paint()..style = PaintingStyle.stroke..strokeWidth = 7..color = tone.line.withValues(alpha: wait * (1 - on)));
    if (on > 0) {
      canvas.drawCircle(c, r, Paint()..style = PaintingStyle.stroke..strokeWidth = 16..color = tone.lamp.withValues(alpha: .42 * on)..maskFilter = const MaskFilter.blur(BlurStyle.normal, 14));
      canvas.drawCircle(c, r - 2, Paint()..color = tone.lamp.withValues(alpha: .07 * on));
    }
    canvas.drawArc(box, start, 2 * pi - gap, false, p);

    final stem = (1 - on) * (1 - wait);
    if (stem > .01) {
      final top = c.dy - r - 4, len = r * .82 * stem;
      canvas.drawLine(Offset(c.dx, top), Offset(c.dx, top + len), p..color = color.withValues(alpha: stem));
    }
  }

  @override
  bool shouldRepaint(_Ring o) => o.on != on || o.wait != wait || o.spin != spin || o.tone != tone || o.warm != warm;
}
