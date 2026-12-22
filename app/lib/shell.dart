import 'package:material_ui/material_ui.dart';

import 'motion.dart';
import 'net/updater.dart';
import 'sections.dart';
import 'store.dart';
import 'theme.dart';

/// The start screen: one card for each section.
class Shell extends StatefulWidget {
  const Shell(this.store, {super.key});
  final Store store;

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> with SingleTickerProviderStateMixin {
  late final _enter = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..forward();
  late final AppLifecycleListener _life;

  @override
  void initState() {
    super.initState();
    if (Updater.supported) widget.store.updater.check(quiet: true);
    _life = AppLifecycleListener(onShow: () => widget.store.setActive(true), onHide: () => widget.store.setActive(false));
  }

  @override
  void dispose() {
    _life.dispose();
    _enter.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PageBody(
        child: ListenableBuilder(
          listenable: Listenable.merge([widget.store, widget.store.updater]),
          builder: (context, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            MorphText('Halo', style: Type.state(context)),
            const SizedBox(height: 28),
            for (final (i, s) in sections.indexed)
              _Rise(
                _enter,
                i / sections.length * .5,
                child: Padding(padding: const EdgeInsets.only(bottom: 14), child: OpenCard(icon: s.icon, title: s.name, note: s.note(widget.store), page: () => s.build(widget.store))),
              ),
          ]),
        ),
      );
}

class _Rise extends StatelessWidget {
  const _Rise(this.enter, this.from, {required this.child});
  final Animation<double> enter;
  final double from;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (stillMotion(context)) return child;
    final a = CurvedAnimation(parent: enter, curve: Interval(from, from + .5, curve: kEase));
    return FadeTransition(opacity: a, child: SlideTransition(position: Tween(begin: const Offset(0, .18), end: Offset.zero).animate(a), child: child));
  }
}

/// A card that grows into the page it opens.
class OpenCard extends StatelessWidget {
  const OpenCard({super.key, this.icon, this.lit = false, required this.title, required this.note, required this.page, this.onTap});
  final IconData? icon;
  final bool lit;
  final String title, note;
  final Widget Function() page;

  /// Replaces opening [page], for example to open the remote view.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    return Press(
      onTap: onTap ??
          () {
            final box = context.findRenderObject()! as RenderBox;
            Navigator.of(context).push(growRoute(box.localToGlobal(Offset.zero) & box.size, page()));
          },
      child: AnimatedContainer(
        duration: kCalm,
        width: double.infinity,
        padding: const EdgeInsets.all(22),
        decoration: BoxDecoration(color: t.raised, borderRadius: BorderRadius.circular(16), border: Border.all(color: t.line)),
        child: Row(children: [
          if (icon != null)
            Icon(icon, size: 26, color: t.ink)
          else
            AnimatedContainer(
              duration: kCalm,
              width: 12,
              height: 12,
              margin: const EdgeInsets.all(5),
              decoration: BoxDecoration(shape: BoxShape.circle, color: lit ? t.lamp : Colors.transparent, border: Border.all(width: 2, color: lit ? t.lamp : t.dim)),
            ),
          const SizedBox(width: 20),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: Type.body(context).copyWith(fontSize: 18, fontWeight: FontWeight.w500)),
              const SizedBox(height: 2),
              MorphText(note, style: Type.note(context)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Opens a page by growing it out of [from], and folds it back on return.
Route<T> growRoute<T>(Rect from, Widget page) => PageRouteBuilder<T>(
      transitionDuration: const Duration(milliseconds: 460),
      reverseTransitionDuration: const Duration(milliseconds: 340),
      pageBuilder: (_, _, _) => PageBody(back: true, child: page),
      transitionsBuilder: (context, a, _, w) {
        if (stillMotion(context)) return FadeTransition(opacity: a, child: w);
        final e = CurvedAnimation(parent: a, curve: kEase, reverseCurve: Curves.easeInOutCubic);
        return AnimatedBuilder(
          animation: e,
          child: w,
          builder: (context, w) {
            final r = Rect.lerp(from, Offset.zero & MediaQuery.sizeOf(context), e.value)!;
            return ClipRRect(
              clipper: _Window(RRect.fromRectAndRadius(r, Radius.circular(16 * (1 - e.value)))),
              child: Opacity(opacity: (e.value * 2.5).clamp(0, 1), child: Transform.translate(offset: Offset(0, r.top * .35), child: w)),
            );
          },
        );
      },
    );

class _Window extends CustomClipper<RRect> {
  _Window(this.r);
  final RRect r;
  @override
  RRect getClip(Size size) => r;
  @override
  bool shouldReclip(_Window o) => o.r != r;
}

/// The frame of every page: centred, scrollable, with an optional way back.
class PageBody extends StatelessWidget {
  const PageBody({super.key, this.back = false, required this.child});
  final bool back;
  final Widget child;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (back)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
                child: Press(
                  label: 'Back',
                  onTap: () => Navigator.of(context).maybePop(),
                  child: SizedBox.square(dimension: 48, child: Icon(Icons.arrow_back, color: Tone.of(context).ink)),
                ),
              ),
            Expanded(
              child: LayoutBuilder(
                builder: (_, box) => SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(24, 24, 24, 32),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(minHeight: (box.maxHeight - 56).clamp(0, double.infinity), minWidth: double.infinity),
                    child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 460), child: child)),
                  ),
                ),
              ),
            ),
          ]),
        ),
      );
}
