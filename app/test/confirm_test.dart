import 'package:flutter_test/flutter_test.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/computer.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('a power action needs a second tap in time', (tester) async {
    final done = <String>[];
    await tester.pumpWidget(MaterialApp(
      theme: haloTheme(Brightness.dark),
      home: Scaffold(body: Column(children: [for (final a in ['Lock', 'Restart']) ConfirmButton(a, onTap: () => done.add(a))])),
    ));
    await tester.tap(find.text('Lock'));
    await tester.pump();
    expect(find.text('Confirm'), findsOneWidget);
    expect(done, isEmpty);

    await tester.pump(const Duration(milliseconds: 4100));
    await tester.pump();
    expect(find.text('Confirm'), findsNothing, reason: 'it cancels by itself');

    await tester.tap(find.text('Lock'));
    await tester.pump();
    await tester.tap(find.text('Restart'));
    await tester.pump();
    expect(find.text('Confirm'), findsOneWidget, reason: 'only one asks at a time');
    expect(find.text('Lock'), findsOneWidget);
    await tester.tap(find.text('Confirm'));
    await tester.pump();
    expect(done, ['Restart']);
    expect(find.text('Confirm'), findsNothing);
  });
}
