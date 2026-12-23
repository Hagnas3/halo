import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'computer.dart';
import 'pair.dart';
import 'remote.dart';

/// The page behind the "PC Control" card.
class PcControlView extends StatelessWidget {
  const PcControlView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          MorphText('PC Control', style: Type.state(context)),
          const SizedBox(height: 28),
          OpenCard(icon: Icons.power_settings_new, title: 'Turn on', note: _powerNote(store), top: store.pcs.length != 1, page: () => TurnOnView(store)),
          const SizedBox(height: 14),
          OpenCard(icon: Icons.mouse_outlined, title: 'Remote control', note: controlNote(store), page: () => ControlView(store)),
        ]),
      );
}

String _powerNote(Store s) => switch (s.pcs) {
      [] => 'Pair a PC to begin',
      [final pc] => switch (pc.state) {
          PcState.looking => 'Finding ${pc.info.shown}',
          PcState.off => '${pc.info.shown} is off',
          PcState.waking => '${pc.info.shown} is waking up',
          PcState.on => '${pc.info.shown} is on',
        },
      _ => '${s.pcs.where((p) => p.state == PcState.on).length} of ${s.pcs.length} are on',
    };

String controlNote(Store s) {
  if (s.pcs.isEmpty) return 'Pair a PC to begin';
  return switch (s.pcs.where((p) => p.state == PcState.on).toList()) {
    [] => 'No PC is ready yet',
    [final pc] => '${pc.info.shown} is ready',
    final l => '${l.length} PCs are ready',
  };
}

/// Opens the power screen: straight away for one PC, or after picking one.
class TurnOnView extends StatelessWidget {
  const TurnOnView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => SoftSwitch(
          alignment: Alignment.topCenter,
          child: switch (store.pcs) {
            [] => PairView(store, key: const ValueKey('pair'), onPaired: (_) {}),
            [final pc] => PcView(store, pc, key: ObjectKey(pc)),
            _ => _PcList(store, key: const ValueKey('list'), title: 'Turn on which PC?', card: (context, pc) => _powerCard(context, store, pc)),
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
          alignment: Alignment.topCenter,
          child: store.pcs.isEmpty
              ? PairView(store, key: const ValueKey('pair'), onPaired: (_) {})
              : _PcList(
                  store,
                  key: const ValueKey('list'),
                  title: 'Control which PC?',
                  // A PC that is off opens its power screen instead.
                  card: (context, pc) => _powerCard(context, store, pc, onTap: pc.state == PcState.on ? () => Navigator.of(context).push(RemoteView.route(pc)) : null),
                ),
        ),
      );
}

OpenCard _powerCard(BuildContext context, Store store, Pc pc, {VoidCallback? onTap}) => OpenCard(
      key: ObjectKey(pc),
      lit: pc.state == PcState.on,
      title: pc.info.shown,
      note: switch (pc.state) {
        PcState.looking => 'Looking for it',
        PcState.off => 'Off. Tap to turn it on',
        PcState.waking => 'Waking up',
        PcState.on => pc.locked ? 'On, at the sign-in screen' : 'On',
      },
      top: false, // the power ring
      page: () => PcView(store, pc),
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
        PairButton(store),
      ]);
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
