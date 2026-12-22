import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../store.dart';
import '../theme.dart';
import 'computer.dart';

class SettingsView extends StatefulWidget {
  const SettingsView(this.store, {super.key});
  final Store store;

  @override
  State<SettingsView> createState() => _SettingsViewState();
}

class _SettingsViewState extends State<SettingsView> {
  final _addr = TextEditingController();

  @override
  void dispose() {
    _addr.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pc = widget.store.pc;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      MorphText('Settings', style: Type.state(context)),
      const SizedBox(height: 28),
      if (pc == null)
        Text('Nothing to change yet. Pair a PC in the Computer section first.', style: Type.note(context).copyWith(fontSize: 16))
      else ...[
        Text(pc.name, style: Type.title(context)),
        const SizedBox(height: 6),
        Text('Reached at ${pc.addrs.join(', ')}', style: Type.note(context)),
        const SizedBox(height: 28),
        Field('Another address, such as its Tailscale name', controller: _addr, hint: 'my-pc.tailnet.ts.net'),
        const SizedBox(height: 12),
        HaloButton('Add address', onTap: () {
          final a = _addr.text.trim();
          if (a.isEmpty || a.contains(RegExp(r'[\s/:]'))) return;
          widget.store.addAddress(a);
          _addr.clear();
        }),
        const SizedBox(height: 40),
        ConfirmButton('Remove this PC', onTap: widget.store.unpair),
      ],
    ]);
  }
}
