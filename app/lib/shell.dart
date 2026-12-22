import 'package:material_ui/material_ui.dart';

import 'motion.dart';
import 'sections.dart';
import 'store.dart';
import 'theme.dart';

class Shell extends StatefulWidget {
  const Shell(this.store, {super.key});
  final Store store;

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int _at = 0;
  late final _life = AppLifecycleListener(onShow: () => widget.store.setActive(true), onHide: () => widget.store.setActive(false));

  @override
  void initState() {
    super.initState();
    _life;
  }

  @override
  void dispose() {
    _life.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 760;
    final view = SoftSwitch(
      child: KeyedSubtree(
        key: ValueKey(_at),
        child: ListenableBuilder(
          listenable: widget.store,
          builder: (context, _) => LayoutBuilder(
            builder: (_, box) => SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 32),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: (box.maxHeight - 64).clamp(0, double.infinity), minWidth: double.infinity),
                child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 460), child: sections[_at].build(widget.store))),
              ),
            ),
          ),
        ),
      ),
    );
    final items = [for (var i = 0; i < sections.length; i++) _item(i, wide)];
    return Scaffold(
      body: SafeArea(
        child: wide
            ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 200, child: Padding(padding: const EdgeInsets.fromLTRB(20, 40, 0, 0), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: items))),
                Expanded(child: view),
              ])
            : Column(children: [
                Expanded(child: view),
                Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: items)),
              ]),
      ),
    );
  }

  Widget _item(int i, bool wide) {
    final t = Tone.of(context), on = i == _at;
    return Semantics(
      selected: on,
      child: Press(
        onTap: () => setState(() => _at = i),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: AnimatedDefaultTextStyle(
            duration: kQuick,
            curve: kEase,
            style: Type.label(context).copyWith(fontSize: 16, color: on ? t.ink : t.dim),
            child: Text(sections[i].name),
          ),
        ),
      ),
    );
  }
}
