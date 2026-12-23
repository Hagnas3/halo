import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../net/share_link.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'pair.dart';

/// On the phone: show this screen on a paired PC.
class SharePhoneView extends StatefulWidget {
  const SharePhoneView(this.store, {super.key});
  final Store store;

  @override
  State<SharePhoneView> createState() => _SharePhoneViewState();
}

class _SharePhoneViewState extends State<SharePhoneView> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.store.share.refresh();
  }

  // Back from Android's settings.
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) widget.store.share.refresh();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.store,
        builder: (context, _) => SoftSwitch(
          alignment: Alignment.center,
          child: widget.store.pcs.isEmpty ? PairView(widget.store, key: const ValueKey('pair'), onPaired: (_) {}) : _body(context),
        ),
      );

  Widget _body(BuildContext context) {
    final s = widget.store.share, off = s.phase == SharePhase.off;
    return Column(key: const ValueKey('share'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      SizedBox(width: double.infinity, child: MorphText(off ? 'Share this phone' : s.phase == SharePhase.on ? 'Sharing' : 'Connecting', style: Type.state(context))),
      const SizedBox(height: 10),
      MorphText(
        off
            ? 'Your PC sees everything on this screen until you stop, messages and passwords too. Android asks you each time.'
            : s.phase == SharePhase.on
                ? 'Open Halo on your PC and choose Phone control. You can use other apps meanwhile.'
                : 'Looking for your PC.',
        style: Type.note(context).copyWith(fontSize: 15),
      ),
      const SizedBox(height: 24),
      if (!off)
        HaloButton('Stop sharing', primary: true, onTap: s.stop)
      else
        for (final pc in widget.store.pcs)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: HaloButton(widget.store.pcs.length == 1 ? 'Start sharing' : 'Share with ${pc.info.name}', primary: true, onTap: () => s.start(pc.link)),
          ),
      if (s.error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(s.error!, style: Type.note(context).copyWith(color: Tone.of(context).alert))),
      const SizedBox(height: 24),
      OpenCard(
        icon: Icons.touch_app_outlined,
        title: 'Control from the PC',
        note: s.control ? 'Allowed while you share' : 'Off. The PC can only look',
        page: () => AllowControlView(widget.store),
      ),
    ]);
  }
}

/// Walks through the Android setting that lets the PC tap and type.
class AllowControlView extends StatelessWidget {
  const AllowControlView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: store,
        builder: (context, _) {
          final s = store.share;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            MorphText(s.control ? 'Control is allowed' : 'Allow control', style: Type.title(context)),
            const SizedBox(height: 10),
            Text(
              s.control
                  ? 'Your PC can tap, scroll and type here while you share the screen. To turn it off, switch Halo off in Accessibility.'
                  : 'Android calls this an accessibility service. In Accessibility, open Installed apps or Downloaded apps, choose "Halo: control from your PC", and switch it on.',
              style: Type.note(context).copyWith(fontSize: 15),
            ),
            const SizedBox(height: 20),
            HaloButton('Open Accessibility', primary: !s.control, onTap: s.allowControl),
            if (!s.control) ...[
              const SizedBox(height: 28),
              Text('If Android says the setting is restricted, open the app info, tap the three dots at the top right, and choose Allow restricted settings. Then come back and try again.', style: Type.note(context)),
              const SizedBox(height: 16),
              HaloButton('Open app info', onTap: s.appInfo),
            ],
          ]);
        },
      );
}
