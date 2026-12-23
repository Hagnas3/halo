import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/store.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/share_phone.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('sharing follows what Android reports', skip: Platform.isWindows, (tester) async {
    const channel = MethodChannel('halo/share');
    final asked = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (c) async {
      asked.add(c.method);
      return c.method == 'state' ? {'phase': 'off', 'watched': false, 'control': false, 'error': null} : null;
    });
    late Store store;
    late Directory dir;
    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('halo');
      store = Store(File('${dir.path}/pairing.json'));
      await store.pair(Pairing.fromJson({'v': 1, 'id': 'a', 'n': 'Tower', 'a': <String>[], 'p': 1, 'f': 'ab' * 32, 't': 'cd' * 32, 'm': <String>[]})!);
    });
    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(disableAnimations: true),
      child: MaterialApp(theme: haloTheme(Brightness.dark), home: Scaffold(body: SingleChildScrollView(child: SharePhoneView(store)))),
    ));
    Future<void> say(Map<String, Object?> state) async {
      await tester.binding.defaultBinaryMessenger.handlePlatformMessage('halo/share', const StandardMethodCodec().encodeMethodCall(MethodCall('state', state)), (_) {});
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }

    expect(find.text('Start sharing'), findsOneWidget);
    expect(find.text('Switch control on'), findsOneWidget);
    expect(find.text('Open Accessibility'), findsOneWidget);
    expect(find.text('Open app info'), findsOneWidget);
    await say({'phase': 'on', 'watched': true, 'control': true, 'error': null});
    expect(store.share.note, 'Your PC is watching');
    expect(find.text('Control is on'), findsOneWidget);
    await tester.tap(find.text('Stop sharing'));
    expect(asked, contains('stop'));
    await say({'phase': 'off', 'watched': false, 'control': true, 'error': 'Update Halo on the PC first.'});
    expect(find.text('Update Halo on the PC first.'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() async {
      store.dispose();
      await dir.delete(recursive: true);
    });
    await tester.pump(const Duration(minutes: 2));
  });
}
