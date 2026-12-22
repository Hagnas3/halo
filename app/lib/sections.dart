import 'dart:io';

import 'package:material_ui/material_ui.dart';

import 'store.dart';
import 'ui/pc_list.dart';
import 'ui/settings.dart';
import 'ui/this_pc.dart';

/// One card on the start screen. To add a section, add an entry to [sections].
class Section {
  const Section(this.icon, this.name, this.note, this.build);
  final IconData icon;
  final String name;
  final String Function(Store store) note;
  final Widget Function(Store store) build;
}

/// True on the PC being controlled, where the pairing code is shown.
bool get _isHost => Platform.isWindows || Platform.environment.containsKey('HALO_DATA');

final sections = <Section>[
  Section(Icons.power_settings_new, 'Turn on PC', _powerNote, (s) => TurnOnView(s)),
  Section(Icons.mouse_outlined, 'Control PC', _controlNote, (s) => ControlView(s)),
  if (_isHost) Section(Icons.qr_code_2, 'This PC', (_) => 'Pair a phone or set up the ESP32', (_) => const ThisPcView()),
  Section(Icons.tune, 'Settings', (s) => s.updater.release != null ? 'An update is ready' : 'Paired PCs and updates', (s) => SettingsView(s)),
];

String _powerNote(Store s) => switch (s.pcs) {
      [] => 'Pair a PC to begin',
      [final pc] => switch (pc.state) {
          PcState.looking => 'Finding ${pc.info.name}',
          PcState.off => '${pc.info.name} is off',
          PcState.waking => '${pc.info.name} is waking up',
          PcState.on => '${pc.info.name} is on',
        },
      _ => '${s.pcs.where((p) => p.state == PcState.on).length} of ${s.pcs.length} are on',
    };

String _controlNote(Store s) {
  if (s.pcs.isEmpty) return 'Pair a PC to begin';
  return switch (s.pcs.where((p) => p.state == PcState.on).toList()) {
    [] => 'No PC is ready yet',
    [final pc] => '${pc.info.name} is ready',
    final l => '${l.length} PCs are ready',
  };
}
