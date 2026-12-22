import 'package:material_ui/material_ui.dart';

import '../host.dart';
import '../motion.dart';
import '../store.dart';
import '../theme.dart';
import 'power_ring.dart';

String hostNote(HostModel h) => !h.checked
    ? 'Checking'
    : h.link == null
        ? 'Not set up yet. Open Settings'
        : h.old
            ? 'Finish updating in Settings'
            : 'Ready for your phone';

/// What the desktop app says about the PC it runs on.
class HostHome extends StatelessWidget {
  const HostHome(this.host, {super.key});
  final HostModel host;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: host,
        builder: (context, _) {
          final ready = host.link != null;
          return Column(mainAxisSize: MainAxisSize.min, children: [
            PowerRing(state: !host.checked ? PcState.looking : ready ? PcState.on : PcState.off, onTap: null),
            const SizedBox(height: 4),
            MorphText(!host.checked ? 'Checking' : ready ? 'Ready' : 'Not set up', style: Type.state(context), align: TextAlign.center),
            const SizedBox(height: 10),
            MorphText(
              !ready
                  ? 'Set up this PC in Settings, behind the gear on the start screen.'
                  : host.espReady
                      ? 'Your paired phone can turn this PC on and control it.'
                      : 'Your paired phone can control this PC. Set up the ESP32 in Settings to turn it on from the phone too.',
              style: Type.note(context).copyWith(fontSize: 15),
              align: TextAlign.center,
            ),
          ]);
        },
      );
}
