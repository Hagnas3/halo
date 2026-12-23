import 'dart:ui' show ImageFilter;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

const kEase = Cubic(.2, .8, .2, 1);
const kQuick = Duration(milliseconds: 220);
const kCalm = Duration(milliseconds: 520);

bool stillMotion(BuildContext c) => MediaQuery.disableAnimationsOf(c);

/// Text that changes piece by piece: old letters drift up and blur away while
/// the new ones settle in from below. Short text moves by letter, long by word.
class MorphText extends StatefulWidget {
  const MorphText(this.text, {super.key, required this.style, this.align = TextAlign.start});
  final String text;
  final TextStyle style;
  final TextAlign align;

  @override
  State<MorphText> createState() => _MorphTextState();
}

class _MorphTextState extends State<MorphText> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 640))..forward();
  String? _old;

  @override
  void didUpdateWidget(MorphText w) {
    super.didUpdateWidget(w);
    if (w.text != widget.text) {
      _old = w.text;
      _c.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Widget _pieces(String text, bool entering) {
    final byWord = text.length > 18, words = text.split(' ');
    final n = byWord ? words.length : text.characters.length;
    Widget piece(String part, int i) {
      final start = (n < 2 ? 0.0 : i / (n - 1)) * (entering ? .38 : .2) + (entering ? .16 : 0);
      final t = Interval(start, start + (entering ? .46 : .3), curve: entering ? kEase : Curves.easeIn).transform(_c.value);
      final show = entering ? t : 1 - t;
      Widget w = Text(part, style: widget.style);
      if (show >= 1) return w;
      if (show > 0) w = ImageFiltered(imageFilter: ImageFilter.blur(sigmaX: (1 - show) * 6, sigmaY: (1 - show) * 6, tileMode: TileMode.decal), child: w);
      return Opacity(opacity: show, child: Transform.translate(offset: Offset(0, (entering ? 1 : -1) * (1 - show) * widget.style.fontSize! * .45), child: w));
    }

    var at = 0;
    final parts = <Widget>[];
    for (final (i, word) in words.indexed) {
      final whole = i < words.length - 1 ? '$word ' : word;
      // Letters move one by one, but a line breaks between words, unless one
      // word alone is too long.
      parts.add(byWord ? piece(whole, i) : Wrap(children: [for (final c in whole.characters) piece(c, at++)]));
    }
    return Wrap(alignment: widget.align == TextAlign.center ? WrapAlignment.center : WrapAlignment.start, children: parts);
  }

  @override
  Widget build(BuildContext context) {
    final center = widget.align == TextAlign.center;
    if (stillMotion(context)) return Text(widget.text, style: widget.style, textAlign: widget.align);
    return Semantics(
      label: widget.text,
      liveRegion: true,
      child: ExcludeSemantics(
        child: AnimatedSize(
          duration: kQuick,
          curve: kEase,
          alignment: center ? Alignment.topCenter : Alignment.topLeft,
          child: AnimatedBuilder(
            animation: _c,
            builder: (_, _) => Stack(
              alignment: center ? Alignment.topCenter : Alignment.topLeft,
              children: [
                if (_old != null && _c.value < .55) Positioned(left: 0, right: 0, top: 0, child: _pieces(_old!, false)),
                SizedBox(width: center ? double.infinity : null, child: _pieces(widget.text, true)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Cross-fades between whole views with a small rise.
class SoftSwitch extends StatelessWidget {
  const SoftSwitch({super.key, required this.child, this.alignment = Alignment.topCenter});
  final Widget child;
  final Alignment alignment;

  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
        duration: stillMotion(context) ? Duration.zero : kCalm,
        switchInCurve: const Interval(.25, 1, curve: kEase),
        switchOutCurve: const Interval(.6, 1, curve: Curves.easeIn),
        layoutBuilder: (cur, prev) => Stack(alignment: alignment, children: [...prev, ?cur]),
        transitionBuilder: (w, a) => FadeTransition(
          opacity: a,
          child: SlideTransition(position: Tween(begin: const Offset(0, .025), end: Offset.zero).animate(a), child: w),
        ),
        child: child,
      );
}

/// The one button used everywhere. It gives a little under the finger.
class Press extends StatefulWidget {
  const Press({super.key, required this.child, required this.onTap, this.label, this.onLongPress});
  final Widget child;
  final VoidCallback? onTap, onLongPress;
  final String? label;

  @override
  State<Press> createState() => _PressState();
}

class _PressState extends State<Press> {
  bool _down = false, _focus = false;

  @override
  Widget build(BuildContext context) {
    final on = widget.onTap != null;
    return Semantics(
      button: true,
      enabled: on,
      label: widget.label,
      child: FocusableActionDetector(
        enabled: on,
        mouseCursor: on ? SystemMouseCursors.click : SystemMouseCursors.basic,
        onShowFocusHighlight: (v) => setState(() => _focus = v),
        actions: {ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => widget.onTap?.call())},
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: on ? (_) => setState(() => _down = true) : null,
          onTapUp: on ? (_) => setState(() => _down = false) : null,
          onTapCancel: on ? () => setState(() => _down = false) : null,
          onTap: widget.onTap,
          onLongPress: widget.onLongPress,
          child: AnimatedScale(
            scale: _down ? .965 : 1,
            duration: const Duration(milliseconds: 140),
            curve: Curves.easeOut,
            child: DecoratedBox(
              position: DecorationPosition.foreground,
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(width: 2, color: _focus ? Tone.of(context).lamp : Colors.transparent)),
              child: widget.child,
            ),
          ),
        ),
      ),
    );
  }
}

class HaloButton extends StatelessWidget {
  const HaloButton(this.text, {super.key, required this.onTap, this.icon, this.primary = false, this.busy = false});
  final String text;
  final IconData? icon;
  final VoidCallback? onTap;
  final bool primary, busy;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    final fg = primary ? t.onLamp : t.ink;
    return AnimatedOpacity(
      duration: kQuick,
      opacity: onTap == null && !busy ? .4 : 1,
      child: Press(
        onTap: busy ? null : onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          decoration: BoxDecoration(color: primary ? t.lamp : t.raised, borderRadius: BorderRadius.circular(16), border: Border.all(color: primary ? t.lamp : t.line)),
          child: Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
            if (busy) ...[SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: fg)), const SizedBox(width: 10)]
            else if (icon != null) ...[Icon(icon, size: 19, color: fg), const SizedBox(width: 10)],
            Flexible(child: Text(text, style: Type.label(context).copyWith(color: fg), textAlign: TextAlign.center)),
          ]),
        ),
      ),
    );
  }
}

class Field extends StatelessWidget {
  const Field(this.label, {super.key, required this.controller, this.obscure = false, this.lines = 1, this.number = false, this.hint, this.autofocus = false, this.max, this.onDone, this.onChanged});
  final String label;
  final String? hint;
  final TextEditingController controller;
  final bool obscure, number, autofocus;
  final int lines;
  final int? max;
  final VoidCallback? onDone;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    OutlineInputBorder edge(Color c) => OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: c));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label, style: Type.note(context)),
      const SizedBox(height: 6),
      TextField(
        controller: controller,
        onChanged: onChanged,
        obscureText: obscure,
        autofocus: autofocus,
        inputFormatters: [if (max != null) LengthLimitingTextInputFormatter(max)],
        onSubmitted: onDone == null ? null : (_) => onDone!(),
        autocorrect: false,
        enableSuggestions: false,
        maxLines: lines,
        keyboardType: number ? TextInputType.number : null,
        style: Type.body(context),
        decoration: InputDecoration(
          hintText: hint, hintStyle: Type.body(context).copyWith(color: t.dim), filled: true, fillColor: t.raised,
          contentPadding: const EdgeInsets.all(16), enabledBorder: edge(t.line), focusedBorder: edge(t.lamp)),
      ),
    ]);
  }
}

/// Asks before something that can't be undone with a tap. True means yes.
Future<bool> confirm(BuildContext context, {required String title, required String text, required String yes, required String no}) async =>
    await _dialog<bool>(
      context,
      no,
      (context) => [
        Text(title, style: Type.title(context)),
        const SizedBox(height: 8),
        Text(text, style: Type.note(context)),
        const SizedBox(height: 24),
        Wrap(spacing: 12, runSpacing: 12, children: [
          HaloButton(yes, primary: true, onTap: () => Navigator.of(context).pop(true)),
          HaloButton(no, onTap: () => Navigator.of(context).pop(false)),
        ]),
      ],
    ) ??
    false;

/// Asks for a device's new name. An empty name brings [original] back. Null
/// means that nothing should change.
Future<String?> askName(BuildContext context, String now, String original, {String title = 'Rename', int max = 40}) async {
  // The ending of a file name stays out of the selection.
  final dot = max > 40 ? now.lastIndexOf('.') : 0;
  final name = TextEditingController(text: now)..selection = TextSelection(baseOffset: 0, extentOffset: dot > 0 ? dot : now.length);
  return _dialog<String>(
    context,
    'Cancel',
    (context) => [
      Text(title, style: Type.title(context)),
      const SizedBox(height: 16),
      Field('Name', controller: name, hint: original, autofocus: true, max: max, onDone: () => Navigator.of(context).pop(name.text)),
      const SizedBox(height: 20),
      Wrap(spacing: 12, runSpacing: 12, children: [
        HaloButton('Save', primary: true, onTap: () => Navigator.of(context).pop(name.text)),
        HaloButton('Cancel', onTap: () => Navigator.of(context).pop()),
      ]),
    ],
  );
}

Future<T?> _dialog<T>(BuildContext context, String dismiss, List<Widget> Function(BuildContext context) content) => showGeneralDialog<T>(
      context: context,
      barrierDismissible: true,
      barrierLabel: dismiss,
      barrierColor: Colors.black.withValues(alpha: .55),
      transitionDuration: const Duration(milliseconds: 280),
      transitionBuilder: (c, a, _, w) {
        final e = CurvedAnimation(parent: a, curve: kEase, reverseCurve: Curves.easeIn);
        return FadeTransition(opacity: e, child: ScaleTransition(scale: Tween(begin: stillMotion(c) ? 1.0 : .95, end: 1.0).animate(e), child: w));
      },
      pageBuilder: (context, _, _) => SafeArea(
        child: Padding(
          padding: MediaQuery.viewInsetsOf(context), // stay above the keyboard
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 400),
                child: Material(
                  color: Tone.of(context).raised,
                  borderRadius: BorderRadius.circular(24),
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: content(context)),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
