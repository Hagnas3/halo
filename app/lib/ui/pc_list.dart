import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'computer.dart';
import 'pair.dart';
import 'remote.dart';

/// Behind the "PC Control" card: which PC, and then what to do with it.
class PcControlView extends StatelessWidget {
  const PcControlView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => PcPicker(store, title: 'PC Control', page: (pc) => _PcActions(store, pc));
}

class _PcActions extends StatelessWidget {
  const _PcActions(this.store, this.pc);
  final Store store;
  final Pc pc;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: pc,
        builder: (context, _) {
          final on = pc.state == PcState.on;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            MorphText('PC Control', style: Type.state(context)),
            const SizedBox(height: 28),
            OpenCard(icon: Icons.power_settings_new, title: on ? 'Power' : 'Turn on', note: pcNote(pc), top: false, page: () => PcView(store, pc)),
            const SizedBox(height: 14),
            OpenCard(
              icon: Icons.mouse_outlined,
              title: 'Remote control',
              note: on ? 'Ready' : 'Turn the PC on first',
              top: false,
              page: () => PcView(store, pc),
              onTap: on ? () => Navigator.of(context).push(RemoteView.route(pc)) : null,
            ),
          ]);
        },
      );
}

String pcNote(Pc pc) => switch (pc.state) {
      PcState.looking => 'Looking for it',
      PcState.off => 'Off',
      PcState.waking => 'Waking up',
      PcState.on => pc.locked ? 'On, at the sign-in screen' : 'On',
    };

String controlNote(Store s) {
  if (s.pcs.isEmpty) return 'Pair a PC to begin';
  return switch (s.pcs.where((p) => p.state == PcState.on).toList()) {
    [] => 'No PC is ready yet',
    [final pc] => '${pc.info.shown} is ready',
    final l => '${l.length} PCs are ready',
  };
}

/// Asks which PC, and opens [page] for it. Without a PC it pairs one first.
class PcPicker extends StatelessWidget {
  const PcPicker(this.store, {super.key, required this.title, required this.page, this.whole = false});
  final Store store;
  final String title;
  final Widget Function(Pc pc) page;
  final bool whole;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => SoftSwitch(
          alignment: Alignment.topCenter,
          child: store.pcs.isEmpty
              ? PairView(store, key: const ValueKey('pair'), onPaired: (_) {})
              : Column(key: const ValueKey('list'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  MorphText(title, style: Type.state(context)),
                  const SizedBox(height: 10),
                  Text('Which PC?', style: Type.note(context).copyWith(fontSize: 15)),
                  const SizedBox(height: 24),
                  for (final pc in store.pcs)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 14),
                      child: OpenCard(key: ObjectKey(pc), lit: pc.state == PcState.on, title: pc.info.shown, note: pcNote(pc), whole: whole, page: () => page(pc)),
                    ),
                  const SizedBox(height: 10),
                  PairButton(store),
                ]),
        ),
      );
}

class PairButton extends StatelessWidget {
  const PairButton(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => HaloButton(store.pcs.isEmpty ? 'Pair a PC' : 'Pair another PC', icon: Icons.add, onTap: () {
        final box = context.findRenderObject()! as RenderBox;
        Navigator.of(context).push(growRoute(box.localToGlobal(Offset.zero) & box.size, Builder(builder: (page) => PairView(store, onPaired: (_) => Navigator.of(page).pop())), top: true));
      });
}
