// Browses files over a real helper, from the phone's side and the PC's:
//   HALO_HOST_BIN=/path/to/halo-host flutter test test/files_test.dart
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:halo/motion.dart';
import 'package:halo/net/files.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/net/pc_link.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/files.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  final bin = Platform.environment['HALO_HOST_BIN'];

  test('names and sizes', () {
    expect(safeName(r'..\..\a:b?.txt'), '.._.._a_b_.txt');
    expect(safeName('..'), 'File');
    expect(safeName('notes. '), 'notes');
    expect(sizeText(999), '999 B');
    expect(sizeText(1500), '1.5 KB');
    expect(sizeText(999999), '1.0 MB');
    expect(sizeText(52000000), '52 MB');
  });

  testWidgets('browses, copies and deletes the PC\'s files', skip: bin == null || Platform.isWindows, (tester) async {
    HttpOverrides.global = null;
    late Process host;
    late Directory dir, home;
    late PcLink link;
    late RemoteFiles files;
    await tester.runAsync(() async {
      dir = await Directory.systemTemp.createTemp('halo');
      home = await Directory('${dir.path}/home/Pictures').create(recursive: true);
      await File('${home.path}/b.txt').writeAsString('hello');
      await Directory('${home.path}/Trip/Day 1').create(recursive: true);
      await File('${home.path}/Trip/Day 1/x.bin').writeAsBytes(List.filled(300000, 7));
      final env = {'HALO_DATA': '${dir.path}/data', 'HALO_FILES': '${dir.path}/home'};
      final code = (await Process.run(bin!, ['pair'], environment: env)).stdout as String;
      final cfg = File('${dir.path}/data/config.json');
      await cfg.writeAsString((await cfg.readAsString()).replaceFirst('47800', '47991'));
      host = await Process.start(bin, ['run'], environment: env);
      host.stderr.drain<void>();
      host.stdout.drain<void>();
      await Future<void>.delayed(const Duration(milliseconds: 500));
      link = PcLink(Pairing.fromJson(Pairing.parse(code)!.toJson()..['p'] = 47991..['a'] = ['127.0.0.1'])!);
      files = RemoteFiles.pc(link);

      final l = await files.list(home.path);
      expect([for (final f in l.items) f.name], ['Trip', 'b.txt'], reason: 'folders come first');
      var moved = 0;
      final to = File('${dir.path}/got');
      final big = (await files.list('${home.path}/Trip/Day 1')).items.single;
      await files.download(big, to, (n) => (moved += n) > 0);
      expect(moved, 300000);
      expect(await to.length(), 300000);
      expect(files.download(big, to, (_) => false), throwsA(isA<Stopped>()));
      await files.upload(home.path, 'b.txt', Stream.value(utf8.encode('again')), 5, (_) => true);
      expect(await File('${home.path}/b (2).txt').readAsString(), 'again', reason: 'nothing is overwritten');
      await expectLater(files.list('${dir.path}/data'), throwsA(isA<HostError>()), reason: 'Halo\'s keys stay private');
    });

    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(disableAnimations: true),
      child: MaterialApp(theme: haloTheme(Brightness.dark), home: FileBrowser(files)),
    ));
    Future<void> settle() async {
      for (var i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 60));
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 40)));
      }
      await tester.pump(const Duration(seconds: 1));
    }

    Future<void> tap(Finder f) async {
      await tester.tap(f);
      await settle();
    }

    await settle();
    expect(find.text('Copy files here'), findsNothing, reason: 'the first page lists places, not files');
    await tap(find.byType(Press).at(1)); // the home folder
    if (find.text('Pictures').evaluate().isNotEmpty) await tap(find.text('Pictures').last);
    expect(find.text('b.txt'), findsOneWidget);
    await tap(find.text('Trip'));
    expect(find.text('Day 1'), findsOneWidget);
    await tap(find.bySemanticsLabel('Back'));
    await tap(find.bySemanticsLabel('Select b.txt'));
    expect(find.text('1 selected'), findsOneWidget);
    await tap(find.text('Delete'));
    expect(find.text('Delete b.txt?'), findsOneWidget);
    await tap(find.text('Keep'));
    expect(find.text('1 selected'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.runAsync(() async {
      link.close();
      host.kill();
      await host.exitCode;
      await dir.delete(recursive: true);
    });
    await tester.pump(const Duration(minutes: 3));
  });
}
