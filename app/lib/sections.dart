import 'dart:io';

import 'package:material_ui/material_ui.dart';

import 'host.dart';
import 'store.dart';
import 'ui/host_home.dart';
import 'ui/pc_list.dart';
import 'ui/phone.dart';
import 'ui/share_phone.dart';

/// One card on the start screen. To add a section, add an entry to [sections].
class Section {
  const Section(this.icon, this.name, this.note, this.build);
  final IconData icon;
  final String name;
  final String Function(Store store) note;
  final Widget Function(Store store) build;
}

final sections = <Section>[
  if (HostModel.isHost)
    Section(Icons.desktop_windows_outlined, 'This PC', (s) => hostNote(s.host!), (s) => HostHome(s.host!))
  else
    Section(Icons.desktop_windows_outlined, 'PC Control', controlNote, (s) => PcControlView(s)),
  if (HostModel.isHost)
    Section(Icons.smartphone, 'Phone', (_) => 'See and control your phone', (s) => PhoneView(s.host!))
  else if (Platform.isAndroid)
    Section(Icons.screen_share_outlined, 'Share this phone', (s) => s.share.note, (s) => SharePhoneView(s)),
];
