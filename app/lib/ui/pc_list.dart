import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'computer.dart';
import 'pair.dart';
import 'remote.dart';

/// Opens the power screen: straight away for one PC, or after picking one.
class TurnOnView extends StatelessWidget {
  const TurnOnView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => SoftSwitch(
          alignment: Alignment.center,
          child: switch (store.pcs) {
            [] => PairView(store, key: const ValueKey('pair'), onPaired: (_) {}),
            [final pc] => PcView(pc, key: ObjectKey(pc)),
            _ => _PcList(store, key: const ValueKey('list'), title: 'Turn on which PC?', card: _powerCard),
          },
        ),
      );
}

/// Picks a paired PC and opens its screen.
class ControlView extends StatelessWidget {
  const ControlView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => SoftSwitch(
          alignment: Alignment.center,
          child: store.pcs.isEmpty
              ? PairView(store, key: const ValueKey('pair'), onPaired: (_) {})
              : _PcList(
                  store,
                  key: const ValueKey('list'),
                  title: 'Control which PC?',
                  // A PC that is off opens its power screen instead.
                  card: (context, pc) => _powerCard(context, pc, onTap: pc.state == PcState.on ? () => Navigator.of(context).push(RemoteView.route(pc)) : null),
                ),
        ),
      );
}

OpenCard _powerCard(BuildContext context, Pc pc, {VoidCallback? onTap}) => OpenCard(
      key: ObjectKey(pc),
      lit: pc.state == PcState.on,
      title: pc.info.name,
      note: switch (pc.state) {
        PcState.looking => 'Looking for it',
        PcState.off => 'Off. Tap to turn it on',
        PcState.waking => 'Waking up',
        PcState.on => pc.locked ? 'On, at the sign-in screen' : 'On',
      },
      page: () => PcView(pc),
      onTap: onTap,
    );

class _PcList extends StatelessWidget {
  const _PcList(this.store, {super.key, required this.title, required this.card});
  final Store store;
  final String title;
  final Widget Function(BuildContext context, Pc pc) card;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        MorphText(title, style: Type.title(context)),
        const SizedBox(height: 24),
        for (final pc in store.pcs) Padding(padding: const EdgeInsets.only(bottom: 14), child: card(context, pc)),
        const SizedBox(height: 10),
        Builder(
          builder: (context) => HaloButton('Pair another PC', icon: Icons.add, onTap: () {
            final box = context.findRenderObject()! as RenderBox;
            Navigator.of(context).push(growRoute(box.localToGlobal(Offset.zero) & box.size, Builder(builder: (page) => PairView(store, onPaired: (_) => Navigator.of(page).pop()))));
          }),
        ),
      ]);
}
