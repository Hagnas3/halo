import 'dart:io';

import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'pc_list.dart';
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
          const SizedBox(height: 32),
          UpdateCard(store),
          VersionLine(store),
          const SizedBox(height: 36),
          if (store.host case final h?) HostSettings(h) else ..._pcs(context),
        ]),
      );

  List<Widget> _pcs(BuildContext context) => [
        Text('Paired PCs', style: Type.title(context)),
        const SizedBox(height: 14),
        if (store.pcs.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text('None yet.', style: Type.note(context))),
        for (final pc in store.pcs)
          Padding(
            key: ObjectKey(pc),
            padding: const EdgeInsets.only(bottom: 14),
            child: OpenCard(lit: pc.state == PcState.on, title: pc.info.name, note: 'Address and removal', page: () => _PcSettings(store, pc)),
          ),
        PairButton(store),
        if (Platform.isAndroid) ...[
          const SizedBox(height: 36),
          Text('This phone', style: Type.title(context)),
          const SizedBox(height: 14),
          OpenCard(icon: Icons.screen_share_outlined, title: 'Share this phone', note: store.share.note, page: () => SharePhoneView(store)),
        ],
      ];
}

class _PcSettings extends StatefulWidget {
  const _PcSettings(this.store, this.pc);
  final Store store;
  final Pc pc;

  @override
  State<_PcSettings> createState() => _PcSettingsState();
}

class _PcSettingsState extends State<_PcSettings> {
  final _addr = TextEditingController();

  @override
  void dispose() {
    _addr.dispose();
    super.dispose();
  }

  Future<void> _remove() async {
    final name = widget.pc.info.name, nav = Navigator.of(context);
    if (!await confirm(context, title: 'Remove $name?', text: 'This phone can\'t turn it on or control it until you scan its code again.', yes: 'Remove', no: 'Keep')) return;
    nav.pop();
    await widget.store.remove(widget.pc);
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(widget.pc.info.name, style: Type.title(context)),
        const SizedBox(height: 6),
        Text('Reached at ${widget.pc.info.addrs.join(', ')}', style: Type.note(context)),
        const SizedBox(height: 18),
        Field('Another address, such as its Tailscale name', controller: _addr, hint: 'my-pc.tailnet.ts.net'),
        const SizedBox(height: 12),
        Wrap(spacing: 12, runSpacing: 12, children: [
          HaloButton('Add address', onTap: () {
            final a = _addr.text.trim();
            if (a.isEmpty || a.contains(RegExp(r'[\s/:]'))) return;
            widget.pc.addAddress(a);
            _addr.clear();
          }),
          HaloButton('Remove this PC', onTap: _remove),
        ]),
      ]);
}
