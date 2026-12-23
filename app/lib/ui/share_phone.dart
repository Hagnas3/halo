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
    _refresh();
  }

  void _refresh() {
    widget.store.share.refresh();
    widget.store.files.refresh();
  }

  // Back from Android's settings.
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) _refresh();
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
    final s = widget.store.share, f = widget.store.files, off = s.phase == SharePhase.off;
    return Column(key: const ValueKey('share'), crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Text('Share this phone', style: Type.title(context).copyWith(fontSize: 32)),
      const SizedBox(height: 28),
      SettingsGroup(title: 'See this phone on your PC', children: [
        if (!off)
          SettingsStep(
            icon: Icons.screen_share_outlined,
            title: s.phase == SharePhase.connecting ? 'Connecting to your PC' : s.watched ? 'Your PC is watching' : 'Sharing is on',
            text: 'On the PC, open Halo and choose Phone control to see this screen. You can leave Halo and use other apps.',
            button: SmallButton('Stop sharing', primary: true, onTap: s.stop),
          )
        else
          for (final pc in widget.store.pcs)
            SettingsStep(
              key: ObjectKey(pc),
              icon: Icons.screen_share_outlined,
              title: 'Show this screen on ${pc.info.shown}',
              text: 'The PC gets a live picture of everything on this phone, also messages and passwords, until you stop.',
              button: SmallButton('Start sharing', primary: true, onTap: () => s.start(pc.link)),
            ),
        if (s.error != null) Padding(padding: const EdgeInsets.fromLTRB(18, 14, 18, 14), child: Align(alignment: Alignment.centerLeft, child: Text(s.error!, style: Type.note(context).copyWith(color: Tone.of(context).alert)))),
      ]),
      if (s.control)
        SettingsGroup(title: 'Control this phone from your PC', children: [
          SettingsStep(
            icon: Icons.touch_app_outlined,
            title: 'Control is on',
            text: 'While you share the screen, the PC\'s mouse and keyboard work on this phone. To turn it off, open Accessibility, then Installed apps, and switch off "Halo: control from your PC".',
            button: SmallButton('Open Accessibility', onTap: s.allowControl),
          ),
        ])
      else
        SettingsGroup(
          title: 'Control this phone from your PC',
          footer: 'Without this, the PC can only look. You do these steps once.',
          children: [
            SettingsStep(
              number: 1,
              title: 'Switch control on',
              text: 'Open Accessibility, tap Installed apps, then "Halo: control from your PC", and switch it on. If that works, you are done.',
              button: SmallButton('Open Accessibility', onTap: s.allowControl),
            ),
            SettingsStep(
              number: 2,
              title: 'If it says "App was denied access"',
              text: 'Android blocks this for apps from outside the Play Store. To unblock Halo, open its app info, tap the three dots at the top right, then Allow restricted settings, and confirm with your PIN or fingerprint.',
              button: SmallButton('Open app info', onTap: s.appInfo),
            ),
            const SettingsStep(
              number: 3,
              title: 'Do step 1 again',
              text: 'This time Android lets you switch it on.',
            ),
          ],
        ),
      SettingsGroup(title: 'This phone\'s files on your PC', children: [
        if (f.on && f.allowed)
          SettingsStep(
            icon: Icons.folder_outlined,
            title: 'Files are on',
            text: 'On the PC, open Halo and choose Files. A paired PC can open, copy and delete files here until you turn this off.',
            button: SmallButton('Turn off', onTap: f.stop),
          )
        else ...[
          SettingsStep(
            number: 1,
            title: 'Allow access to files',
            text: f.allowed ? 'Done.' : 'Android opens a page for Halo. Switch on access to all files there, then come back.',
            button: f.allowed ? null : SmallButton('Allow access', primary: true, onTap: f.allow),
          ),
          SettingsStep(
            number: 2,
            title: 'Turn it on',
            text: 'Your paired PCs can then open, copy and delete files on this phone until you turn it off.',
            button: SmallButton('Turn on', primary: f.allowed, onTap: f.allowed ? () => f.start(widget.store.pcs) : null),
          ),
        ],
      ]),
    ]);
  }
}
