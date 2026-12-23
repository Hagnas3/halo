import 'dart:io';

import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../store.dart';
import '../theme.dart';
import 'pair.dart';
import 'settings_kit.dart';
import 'share_app.dart';
import 'share_phone.dart';
import 'this_pc.dart';
import 'update_card.dart';

class SettingsView extends StatelessWidget {
  const SettingsView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          MorphText('Settings', style: Type.state(context)),
          const SizedBox(height: 28),
          UpdateCard(store),
          SettingsGroup(children: [VersionRow(store)]),
          if (store.host case final h?) HostSettings(h) else ..._phone(context),
          SettingsGroup(children: [
            SettingsRow(icon: Icons.ios_share, title: 'Share Halo', note: 'Let others download the app', page: () => const ShareAppView()),
          ]),
        ]),
      );

  List<Widget> _phone(BuildContext context) => [
        SettingsGroup(title: 'Paired PCs', children: [
          for (final pc in store.pcs)
            SettingsRow(
              key: ObjectKey(pc),
              icon: Icons.desktop_windows_outlined,
              title: pc.info.shown,
              note: pc.info.label == null ? null : pc.info.name,
              value: pc.unpaired ? 'Not paired' : pc.state == PcState.on ? 'On' : null,
              page: () => DevicePage(
                name: pc.info.name,
                label: pc.info.label,
                removeText: 'This phone can\'t turn it on or control it until you scan its code again.',
                onRename: pc.rename,
                onRemove: () => store.remove(pc),
              ),
            ),
          SettingsRow(
            icon: Icons.add,
            title: store.pcs.isEmpty ? 'Pair a PC' : 'Pair another PC',
            page: () => Builder(builder: (page) => PairView(store, onPaired: (_) => Navigator.of(page).pop())),
          ),
        ]),
        if (Platform.isAndroid)
          SettingsGroup(title: 'This phone', children: [
            SettingsRow(icon: Icons.screen_share_outlined, title: 'Share this phone', note: store.share.note, page: () => SharePhoneView(store)),
          ]),
      ];
}
