import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/shell.dart';
import 'package:halo/store.dart';
import 'package:halo/theme.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('renames a PC, and asks before removing it', skip: Platform.isWindows, (tester) async {
    late Store store;
    late Directory dir;
    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('halo');
      store = Store(File('${dir.path}/pairing.json'));
      await store.pair(Pairing.fromJson({'v': 1, 'id': 'a', 'n': 'Tower', 'a': <String>[], 'p': 1, 'f': 'ab' * 32, 't': 'cd' * 32, 'm': <String>[]})!);
    });
    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(disableAnimations: true),
      child: MaterialApp(theme: haloTheme(Brightness.dark), home: Shell(store)),
    ));
    Future<void> tap(Finder f) async {
      await tester.ensureVisible(f);
      await tester.tap(f);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }

    expect(find.text('Settings'), findsNothing, reason: 'settings are behind the gear, not on a card');
    await tap(find.bySemanticsLabel('Settings'));
    await tap(find.text('Tower'));
    await tap(find.text('Rename'));
    await tester.enterText(find.byType(TextField), 'Desk');
    await tap(find.text('Save'));
    // Saving goes through several real file steps.
    for (var i = 0; i < 10; i++) {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
    }
    expect(store.pcs.single.info.shown, 'Desk');
    expect(find.text('Desk'), findsWidgets);
    expect(find.text('Tower'), findsWidgets, reason: 'the original name stays in small text');
    expect(Pairing.fromJson(jsonDecode(jsonEncode(store.pcs.single.info)))!.shown, 'Desk');

    await tap(find.text('Remove'));
    expect(find.text('Remove Desk?'), findsOneWidget);
    await tap(find.text('Keep'));
    expect(store.pcs.length, 1);
    await tap(find.text('Remove'));
    await tap(find.text('Remove').last);
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
    expect(store.pcs, isEmpty);
    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() async {
      store.dispose();
      await dir.delete(recursive: true);
    });
    await tester.pump(const Duration(minutes: 2));
  });
}
