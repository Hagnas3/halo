import 'package:material_ui/material_ui.dart';

import 'store.dart';
import 'ui/computer.dart';
import 'ui/settings.dart';

/// One part of the app. To add a section, add an entry to [sections]: the
/// navigation on phone and desktop follows this list.
class Section {
  const Section(this.name, this.build);
  final String name;
  final Widget Function(Store store) build;
}

final sections = <Section>[
  Section('Computer', (s) => ComputerView(s)),
  Section('Settings', (s) => SettingsView(s)),
];
