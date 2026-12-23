// Drives the real remote view against a real helper:
//   HALO_HOST_BIN=/path/to/halo-host flutter test test/live_test.dart
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/net/pc_link.dart';
import 'package:halo/store.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/remote.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  final bin = Platform.environment['HALO_HOST_BIN'];
  testWidgets('touch gestures reach the PC', skip: bin == null, (tester) async {
    HttpOverrides.global = null;
    phoneOverride = true;
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    final log = StringBuffer();
    late Process host;
    late Store store;
    late Pc pc;
    late Directory dir;
    Future<void> settle([int ms = 150]) async {
      // Socket writes start in the test's fake time and finish in real time.
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 5));
        await tester.runAsync(() => Future<void>.delayed(Duration(milliseconds: ms ~/ 5)));
      }
    }

    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('halo');
      final env = {'HALO_DATA': dir.path};
      final code = (await Process.run(bin!, ['pair'], environment: env)).stdout as String;
      final cfg = File('${dir.path}/config.json');
      await cfg.writeAsString((await cfg.readAsString()).replaceFirst('47800', '47990'));
      host = await Process.start(bin, ['run'], environment: env);
      host.stderr.transform(utf8.decoder).listen(log.write);
      await Future<void>.delayed(const Duration(milliseconds: 500));
      final j = Pairing.parse(code)!.toJson()..['p'] = 47990..['a'] = ['127.0.0.1'];

      final wrong = PcLink(Pairing.fromJson({...j, 'f': 'ab' * 32})!);
      expect(await wrong.status(), isNull, reason: 'a different certificate must be refused');
      wrong.close();

      PcLink.me = {'x-halo-device': '0123456789abcdef', 'x-halo-name': 'Pixel'};
      store = Store(File('${dir.path}/app.json'));
      pc = await store.pair(Pairing.fromJson(j)!);
      await Future<void>.delayed(const Duration(milliseconds: 800));
      expect(pc.state, PcState.on);
      expect(pc.info.token, isNot(j['t']), reason: 'the phone trades the shared key for its own');
    });

    await tester.pumpWidget(MaterialApp(theme: haloTheme(Brightness.dark), home: RemoteView(pc)));
    for (var i = 0; i < 10; i++) {
      await settle();
    }
    expect(find.text('Connecting'), findsNothing);

    Future<String> during(Future<void> Function() act) async {
      final from = log.length;
      await act();
      await settle(250);
      return log.toString().substring(from);
    }

    const c = Offset(195, 500);
    final l = RegExp('B:l D:true.*\n.*B:l D:false'), r = RegExp('B:r D:true.*\n.*B:r D:false');
    expect(await during(() => tester.tapAt(c)), matches(l));
    await settle(400);
    expect(await during(() => tester.dragFrom(c, const Offset(60, 20))), isNot(contains('btn')), reason: 'one finger only moves the pointer');
    expect(await during(() async {
      final g = await tester.startGesture(c);
      await tester.pump(const Duration(milliseconds: 600));
      await g.up();
    }), allOf(matches(r), isNot(contains('B:l'))));
    expect(await during(() async {
      final a = await tester.startGesture(c, pointer: 7), b = await tester.startGesture(c + const Offset(80, 0), pointer: 8);
      await a.up();
      await b.up();
    }), matches(r));
    expect(await during(() async {
      final a = await tester.startGesture(c, pointer: 9), b = await tester.startGesture(c + const Offset(80, 0), pointer: 10);
      for (var i = 0; i < 6; i++) {
        await a.moveBy(const Offset(0, -12));
        await b.moveBy(const Offset(0, -12));
      }
      await a.up();
      await b.up();
    }), allOf(contains('T:wheel'), isNot(contains('btn'))));
    expect(await during(() async {
      await tester.tapAt(c);
      final g = await tester.startGesture(c);
      await g.moveBy(const Offset(30, 0));
      await g.moveBy(const Offset(30, 0));
      await g.up();
    }), matches(RegExp('D:true.*\n.*D:false.*\n.*B:l D:true.*\n.*B:l D:false')), reason: 'tap, then drag');

    // The phone keyboard, a backspace and a sticky Ctrl.
    await tester.tap(find.byIcon(Icons.keyboard_outlined));
    await tester.pump(const Duration(milliseconds: 400));
    expect(await during(() async => tester.testTextInput.enterText('\u200b\u200bhé')), contains('S:hé'));
    expect(await during(() async => tester.testTextInput.enterText('\u200b')), contains('K:[backspace]'));
    await tester.tap(find.text('Ctrl'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(await during(() async => tester.testTextInput.enterText('\u200b\u200bc')), contains('K:[ctrl c]'));

    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() async {
      // What the desktop app does: rename the phone, then remove it.
      final me = PcLink.me;
      PcLink.me = {};
      final desk = PcLink(Pairing.fromJson({...pc.info.toJson(), 't': jsonDecode(await File('${dir.path}/config.json').readAsString())['token']})!);
      final id = (await desk.phones()).single['id'] as String;
      await desk.renamePhone(id, 'Mine');
      final phone = (await desk.phones()).single;
      expect([phone['name'], phone['label']], ['Pixel', 'Mine']);
      await desk.removePhone(id);
      desk.close();
      PcLink.me = me;
      pc.refresh();
      await Future<void>.delayed(const Duration(milliseconds: 800));
      expect(pc.unpaired, true, reason: 'a removed phone is shut out');
      PcLink.me = {};
      store.dispose();
      host.kill();
      await host.exitCode;
      await dir.delete(recursive: true);
    });
    await tester.pump(const Duration(seconds: 90));
    tester.view.reset();
  });
}
