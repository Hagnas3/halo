import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:halo/motion.dart';
import 'package:halo/net/updater.dart';
import 'package:halo/store.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/this_pc.dart';
import 'package:halo/ui/update_card.dart';
import 'package:halo/version.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('suggests a new version with one button', (tester) async {
    final store = Store(File('unused'));
    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(disableAnimations: true),
      child: MaterialApp(theme: haloTheme(Brightness.dark), home: Scaffold(body: Column(children: [UpdateCard(store), VersionLine(store)]))),
    ));
    expect(find.text('Version $appVersion'), findsOneWidget);
    expect(find.byType(HaloButton), findsNothing);

    store.updater
      ..release = Release('99.0.0', Uri(), 'ab' * 32, 1)
      ..state = UpdateState.available
      ..notifyListeners();
    await tester.pump();
    expect(find.text('Halo 99.0.0 is ready'), findsOneWidget);
    expect(find.byType(HaloButton), findsOneWidget);
    expect(find.text('Version $appVersion'), findsNothing);

    store.updater
      ..state = UpdateState.downloading
      ..progress = .42
      ..notifyListeners();
    await tester.pump();
    expect(find.text('Downloading, 42%'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    store.dispose();
  });

  test('says when a phone was last here', () {
    expect(seenNote(3), 'Connected now');
    expect(seenNote(65), 'Last connected a minute ago');
    expect(seenNote(7300), 'Last connected 2 hours ago');
    expect(seenNote(90000), 'Last connected yesterday');
  });
}
