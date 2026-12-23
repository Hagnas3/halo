import 'package:material_ui/material_ui.dart';

import 'host.dart';
import 'store.dart';
import 'ui/files.dart';
import 'ui/pc_list.dart';
import 'ui/phone.dart';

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
    ...[
    Section(Icons.smartphone, 'Phone control', (s) => phoneNote(s.host!), (s) => PhoneView(s.host!)),
    Section(Icons.folder_outlined, 'Files', (_) => 'Browse your phone\'s files', (s) => PhoneFilesView(s.host!)),
  ] else ...[
    Section(Icons.desktop_windows_outlined, 'PC Control', controlNote, (s) => PcControlView(s)),
    Section(Icons.folder_outlined, 'Files', (_) => 'Browse your PC\'s files', (s) => PcFilesView(s)),
  ],
];
