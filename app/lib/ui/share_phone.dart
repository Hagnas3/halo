import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../net/share_link.dart';
import '../store.dart';
import '../theme.dart';
import 'pair.dart';
import 'settings_kit.dart';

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
          alignment: Alignment.topLeft,
          child: widget.store.pcs.isEmpty ? PairView(widget.store, key: const ValueKey('pair'), onPaired: (_) {}) : _body(context),
        ),
      );

  Widget _body(BuildContext context) {
    final s = widget.store.share, off = s.phase == SharePhase.off, one = widget.store.pcs.length == 1;
    // A row with its explanation and button below, so that it fits narrow phones.
    Widget step(IconData icon, String title, String text, Widget button) => Column(children: [
          SettingsRow(icon: icon, title: title, minHeight: 44),
          Padding(
            padding: const EdgeInsets.fromLTRB(60, 0, 18, 16),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text, style: Type.note(context).copyWith(fontSize: 13)),
                const SizedBox(height: 12),
                button,
              ]),
            ),
          ),
        ]);
    return Column(key: const ValueKey('share'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Text('Share this phone', style: Type.title(context).copyWith(fontSize: 32)),
      const SizedBox(height: 28),
      SettingsGroup(
        title: 'Screen',
        footer: off
            ? 'Your PC sees everything on this screen until you stop, messages and passwords too. Android asks you each time.'
            : 'Open Halo on your PC and choose Phone control. You can use other apps meanwhile.',
        children: [
          if (!off)
            SettingsRow(icon: Icons.screen_share_outlined, title: s.phase == SharePhase.on ? 'Sharing' : 'Connecting', note: s.phase == SharePhase.on ? s.note : 'Looking for your PC', trailing: SmallButton('Stop sharing', primary: true, onTap: s.stop))
          else
            for (final pc in widget.store.pcs)
              SettingsRow(
                key: ObjectKey(pc),
                icon: Icons.screen_share_outlined,
                title: one ? 'Show on ${pc.info.shown}' : pc.info.shown,
                trailing: SmallButton('Start sharing', primary: true, onTap: () => s.start(pc.link)),
              ),
          if (s.error != null) Padding(padding: const EdgeInsets.fromLTRB(18, 14, 18, 14), child: Align(alignment: Alignment.centerLeft, child: Text(s.error!, style: Type.note(context).copyWith(color: Tone.of(context).alert)))),
        ],
      ),
      SettingsGroup(title: 'Control from the PC', children: [
        step(
          Icons.touch_app_outlined,
          s.control ? 'Allowed' : 'Not allowed yet',
          s.control
              ? 'The PC can tap, scroll and type here while you share. To stop that, switch Halo off in Accessibility.'
              : 'In Accessibility, open Installed apps or Downloaded apps, choose "Halo: control from your PC", and switch it on.',
          SmallButton('Open Accessibility', onTap: s.allowControl),
        ),
        step(
          Icons.lock_outline,
          'If the setting is restricted',
          'In the app info, tap the three dots at the top right and choose Allow restricted settings. Then open Accessibility again.',
          SmallButton('Open app info', onTap: s.appInfo),
        ),
      ]),
    ]);
  }
}
