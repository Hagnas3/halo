import 'dart:io';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../theme.dart';
import '../version.dart';
import 'settings_kit.dart';

const projectPage = 'https://github.com/$updateRepo';
const androidDownload = '$projectPage/raw/updates/Halo.apk';
const windowsDownload = '$projectPage/raw/updates-windows/Halo-Windows.zip';

/// An easy way to give Halo to someone else.
class ShareAppView extends StatefulWidget {
  const ShareAppView({super.key});

  @override
  State<ShareAppView> createState() => _ShareAppViewState();
}

class _ShareAppViewState extends State<ShareAppView> {
  static const _channel = MethodChannel('halo/share');
  bool _copied = false;

  Future<void> _copy() async {
    await Clipboard.setData(const ClipboardData(text: projectPage));
    if (mounted) setState(() => _copied = true);
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Text('Share Halo', style: Type.title(context).copyWith(fontSize: 32)),
        const SizedBox(height: 6),
        Text('It is free and works on Android phones and Windows PCs. Nothing of yours is shared: they set up their own phone and PC.', style: Type.note(context)),
        const SizedBox(height: 28),
        SettingsGroup(title: 'Send a link', children: [
          SettingsStep(
            icon: Icons.link,
            title: 'Halo\'s download page',
            text: 'It has the app for the phone and for the PC, and how to install each.',
            button: Wrap(spacing: 10, runSpacing: 10, children: [
              if (Platform.isAndroid) SmallButton('Send link', primary: true, onTap: () => _channel.invokeMethod('send', 'Halo turns your PC on and controls it from your phone. Get it here: $projectPage')),
              SmallButton(_copied ? 'Copied' : 'Copy link', primary: !Platform.isAndroid, onTap: _copy),
            ]),
          ),
        ]),
        SettingsGroup(title: 'On an Android phone', children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 18, 18, 6),
            child: Center(
              child: Semantics(
                label: 'Code that downloads Halo for Android',
                child: Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
                  child: QrImageView(data: androidDownload, size: 180, padding: EdgeInsets.zero, errorCorrectionLevel: QrErrorCorrectLevel.M),
                ),
              ),
            ),
          ),
          const SettingsStep(number: 1, title: 'Scan this code', text: 'Use the other phone\'s camera and open the link. It downloads Halo.apk.'),
          const SettingsStep(number: 2, title: 'Open Halo.apk', text: 'Android asks whether the browser may install apps. Allow it, go back, and choose Install.'),
        ]),
        const SettingsGroup(title: 'On a Windows PC', children: [
          SettingsStep(number: 1, title: 'Download it', text: 'Open github.com/$updateRepo on that PC and choose Halo for Windows.'),
          SettingsStep(number: 2, title: 'Unpack it', text: 'Right-click the downloaded file, choose Extract All, and keep the folder somewhere it can stay.'),
          SettingsStep(number: 3, title: 'Open HaloApp', text: 'If Windows says it protected your PC, choose More info, then Run anyway. Windows says that about every app it doesn\'t know yet.'),
        ]),
      ]);
}
