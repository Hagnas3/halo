import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../motion.dart';
import '../net/pairing.dart';
import '../store.dart';
import '../theme.dart';

class PairView extends StatefulWidget {
  const PairView(this.store, {super.key, required this.onPaired});
  final Store store;
  final void Function(Pc pc) onPaired;

  @override
  State<PairView> createState() => _PairViewState();
}

class _PairViewState extends State<PairView> {
  final _code = TextEditingController();
  bool _typing = !(Platform.isAndroid || Platform.isIOS), _bad = false;

  bool _done = false;

  Future<void> _try(String s) async {
    final p = Pairing.parse(s);
    if (p == null) return setState(() => _bad = true);
    if (_done) return; // the camera reports the same code many times
    _done = true;
    final pc = await widget.store.pair(p);
    if (mounted) widget.onPaired(pc);
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        MorphText('Pair a PC', style: Type.state(context)),
        const SizedBox(height: 12),
        Text(_typing ? 'Open Halo on your PC, go to Settings, then Pair a phone, and choose Copy code. Paste it here.' : 'Open Halo on your PC, go to Settings, then Pair a phone. Point the camera at the code.', style: Type.note(context).copyWith(fontSize: 16)),
        const SizedBox(height: 28),
        SoftSwitch(
          child: _typing
              ? Column(key: const ValueKey('type'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Field('Pairing code', controller: _code, lines: 4, hint: 'halo:…'),
                  const SizedBox(height: 16),
                  HaloButton('Pair', primary: true, onTap: () => _try(_code.text)),
                ])
              : ClipRRect(
                  key: const ValueKey('scan'),
                  borderRadius: BorderRadius.circular(24),
                  child: AspectRatio(aspectRatio: 1, child: MobileScanner(onDetect: (c) => c.barcodes.map((b) => b.rawValue).whereType<String>().where((v) => v.startsWith('halo:')).take(1).forEach(_try))),
                ),
        ),
        if (_bad) Padding(padding: const EdgeInsets.only(top: 14), child: Text('That isn\'t a complete Halo code. Copy it again from your PC.', style: Type.note(context).copyWith(color: Tone.of(context).alert))),
        const SizedBox(height: 16),
        Row(children: [
          if (Platform.isAndroid || Platform.isIOS) HaloButton(_typing ? 'Scan instead' : 'Paste a code', onTap: () => setState(() => _typing = !_typing)),
        ]),
      ]);
}
