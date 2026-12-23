import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:halo/store.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/lock.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('stays closed until the fingerprint fits, and asks once', (tester) async {
    var answer = false, asked = 0;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(const MethodChannel('halo/lock'), (c) async {
      asked++;
      return answer;
    });
    final store = Store(File('unused'));
    await tester.pumpWidget(MaterialApp(theme: haloTheme(Brightness.dark), home: LockGate(store, locked: true, child: const Text('inside'))));
    await tester.pumpAndSettle();
    expect(asked, 1, reason: 'it asks by itself');
    expect(find.text('inside'), findsNothing);
    answer = true;
    await tester.tap(find.text('Unlock'));
    await tester.pumpAndSettle();
    expect(find.text('inside'), findsOneWidget);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();
    expect(find.text('inside'), findsOneWidget);
    expect(asked, 2, reason: 'coming back is not a launch');
    await tester.pumpWidget(const SizedBox());
    store.dispose();
  });
}
