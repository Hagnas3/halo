import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../shell.dart';
import '../theme.dart';

/// A titled block of rows, the way a phone's own settings group them.
class SettingsGroup extends StatelessWidget {
  const SettingsGroup({super.key, this.title, this.footer, required this.children});
  final String? title, footer;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 28),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (title != null) Padding(padding: const EdgeInsets.only(left: 18, bottom: 8), child: Text(title!, style: Type.note(context).copyWith(fontWeight: FontWeight.w500))),
        Container(
          width: double.infinity,
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(color: t.raised, borderRadius: BorderRadius.circular(20)),
          child: Column(children: [
            for (final (i, w) in children.indexed) ...[
              if (i > 0) Padding(padding: const EdgeInsets.only(left: 60), child: Container(height: 1, color: t.line.withValues(alpha: .7))),
              w,
            ],
          ]),
        ),
        if (footer != null) Padding(padding: const EdgeInsets.fromLTRB(18, 8, 18, 0), child: Text(footer!, style: Type.note(context).copyWith(fontSize: 13))),
      ]),
    );
  }
}

/// One line in a group. With [page] it opens that page and shows an arrow.
class SettingsRow extends StatelessWidget {
  const SettingsRow({super.key, required this.icon, required this.title, this.note, this.value, this.trailing, this.page, this.onTap, this.color, this.lit = false, this.still = false});
  final IconData icon;
  final String title;
  final String? note, value;
  final Widget? trailing;
  final Widget Function()? page;
  final VoidCallback? onTap;
  final Color? color;

  /// The note stands out, or changes too often to animate.
  final bool lit, still;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context), ink = color ?? t.ink;
    final small = Type.note(context).copyWith(fontSize: 13, color: lit ? t.lamp : null);
    final row = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 60),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(18, 11, 14, 11),
        child: Row(children: [
          Icon(icon, size: 22, color: color ?? t.dim),
          const SizedBox(width: 20),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: Type.body(context).copyWith(height: 1.3, color: ink)),
              if (note != null) still ? Text(note!, style: small) : MorphText(note!, style: small),
            ]),
          ),
          if (value != null) Padding(padding: const EdgeInsets.only(left: 12), child: Text(value!, style: Type.note(context))),
          if (trailing != null) Padding(padding: const EdgeInsets.only(left: 12), child: trailing),
          if (page != null) Padding(padding: const EdgeInsets.only(left: 6), child: Icon(Icons.chevron_right, size: 22, color: t.dim)),
        ]),
      ),
    );
    if (page == null && onTap == null) return row;
    return Press(
      onTap: onTap ??
          () {
            final box = context.findRenderObject()! as RenderBox;
            Navigator.of(context).push(growRoute(box.localToGlobal(Offset.zero) & box.size, page!(), top: true));
          },
      child: row,
    );
  }
}

/// A row with an explanation, and what to press, under its title.
class SettingsStep extends StatelessWidget {
  const SettingsStep({super.key, this.icon, this.number, required this.title, required this.text, this.button});
  final IconData? icon;
  final int? number;
  final String title, text;
  final Widget? button;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(
          width: 22,
          child: number == null
              ? Icon(icon, size: 22, color: t.dim)
              : Text('$number', textAlign: TextAlign.center, style: Type.body(context).copyWith(height: 1.3, fontWeight: FontWeight.w600, color: t.lamp)),
        ),
        const SizedBox(width: 20),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: Type.body(context).copyWith(height: 1.3)),
            const SizedBox(height: 4),
            Text(text, style: Type.note(context).copyWith(fontSize: 13)),
            if (button != null) Padding(padding: const EdgeInsets.only(top: 12), child: button),
          ]),
        ),
      ]),
    );
  }
}

/// A button small enough to sit in a row.
class SmallButton extends StatelessWidget {
  const SmallButton(this.text, {super.key, required this.onTap, this.primary = false, this.busy = false});
  final String text;
  final VoidCallback? onTap;
  final bool primary, busy;

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context), fg = primary ? t.onLamp : t.ink;
    return Press(
      onTap: busy ? null : onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 40),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
        decoration: BoxDecoration(color: primary ? t.lamp : t.bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: primary ? t.lamp : t.line)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (busy) ...[SizedBox.square(dimension: 13, child: CircularProgressIndicator(strokeWidth: 2, color: fg)), const SizedBox(width: 8)],
          Text(text, style: Type.label(context).copyWith(fontSize: 14, color: fg)),
        ]),
      ),
    );
  }
}

/// The page of one paired device: rename it, or remove it.
class DevicePage extends StatefulWidget {
  const DevicePage({super.key, required this.name, required this.label, required this.removeText, required this.onRename, required this.onRemove});
  /// What the device calls itself, and the name the user gave it, if any.
  final String name;
  final String? label;
  final String removeText;
  final Future<void> Function(String label) onRename;
  final Future<void> Function() onRemove;

  @override
  State<DevicePage> createState() => _DevicePageState();
}

class _DevicePageState extends State<DevicePage> {
  late String? _label = widget.label;
  String? _error;
  bool _busy = false;

  String get _shown => _label ?? widget.name;

  Future<bool> _try(Future<void> Function() act) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await act();
      if (mounted) setState(() => _busy = false);
      return true;
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'That didn\'t work. Try again.';
        });
      }
      return false;
    }
  }

  Future<void> _rename() async {
    final typed = await askName(context, _shown, widget.name);
    if (typed == null || !mounted) return;
    final label = typed.trim() == widget.name ? '' : typed.trim();
    if (await _try(() => widget.onRename(label)) && mounted) setState(() => _label = label.isEmpty ? null : label);
  }

  Future<void> _remove() async {
    final nav = Navigator.of(context);
    if (!await confirm(context, title: 'Remove $_shown?', text: widget.removeText, yes: 'Remove', no: 'Keep') || !mounted) return;
    if (await _try(widget.onRemove)) nav.pop();
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        MorphText(_shown, style: Type.title(context).copyWith(fontSize: 32)),
        if (_label != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(widget.name, style: Type.note(context))),
        const SizedBox(height: 28),
        SettingsGroup(children: [
          SettingsRow(icon: Icons.edit_outlined, title: 'Rename', onTap: _busy ? null : _rename),
          SettingsRow(icon: Icons.delete_outline, title: 'Remove', color: Tone.of(context).alert, onTap: _busy ? null : _remove),
        ]),
        if (_error != null) Text(_error!, style: Type.note(context).copyWith(color: Tone.of(context).alert)),
      ]);
}
