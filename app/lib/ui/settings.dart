import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../net/updater.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import '../version.dart';
import 'pc_list.dart';
import 'this_pc.dart';

class SettingsView extends StatelessWidget {
  const SettingsView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          MorphText('Settings', style: Type.state(context)),
          const SizedBox(height: 32),
          if (Updater.supported) UpdatePanel(store.updater) else Text('Version $appVersion', style: Type.note(context)),
          const SizedBox(height: 40),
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
      ];
}

class UpdatePanel extends StatelessWidget {
  const UpdatePanel(this.u, {super.key});
  final Updater u;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: u,
        builder: (context, _) {
          final t = Tone.of(context), v = u.release?.version;
          final (note, button) = switch (u.state) {
            UpdateState.idle || UpdateState.failed => ('You have version $appVersion.', 'Check for updates'),
            UpdateState.checking => ('Checking for a newer version.', 'Checking'),
            UpdateState.current => ('Version $appVersion is the newest.', 'Check again'),
            UpdateState.available => ('Version $v is ready. You have $appVersion.', 'Update'),
            UpdateState.downloading => ('Downloading version $v, ${(u.progress * 100).round()}%', 'Downloading'),
            UpdateState.installing => ('Installing version $v. Halo closes for a moment.', 'Installing'),
          };
          final ready = u.state == UpdateState.available;
          final busy = u.state == UpdateState.checking || u.state == UpdateState.downloading || u.state == UpdateState.installing;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Updates', style: Type.title(context)),
            const SizedBox(height: 6),
            // The percentage changes too often to animate each time.
            u.state == UpdateState.downloading ? Text(note, style: Type.note(context)) : MorphText(note, style: Type.note(context)),
            AnimatedSize(
              duration: kQuick,
              curve: kEase,
              child: u.state != UpdateState.downloading
                  ? const SizedBox(width: double.infinity)
                  : Padding(
                      padding: const EdgeInsets.only(top: 14),
                      child: ClipRRect(borderRadius: BorderRadius.circular(3), child: LinearProgressIndicator(value: u.progress, minHeight: 6, color: t.lamp, backgroundColor: t.line)),
                    ),
            ),
            if (u.problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(u.problem!, style: Type.note(context).copyWith(color: t.alert))),
            const SizedBox(height: 14),
            HaloButton(button, primary: ready, busy: busy, onTap: ready ? u.install : u.check),
          ]);
        },
      );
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
