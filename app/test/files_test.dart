// Browses files over a real helper, from the phone's side and the PC's:
//   HALO_HOST_BIN=/path/to/halo-host flutter test test/files_test.dart
import 'dart:convert';
import 'dart:io';

import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/files.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/net/pc_link.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/file_browser.dart';
import 'package:material_ui/material_ui.dart';

/// A phone with two folders, some files and something in its bin.
class _Phone extends RemoteFiles {
  _Phone(PcLink link) : super.phone(link, 'x');
  final did = <String>[];
  static FileItem item(String path, {bool dir = false, int size = 1}) => FileItem(path.split('/').last, path, dir, size, DateTime(2026, 5, size));

  @override
  Future<FileListing> list(String path) async => switch (path) {
        '' => FileListing([item('/Camera', dir: true), FileItem('Bin', 'bin:', true, 0, DateTime(1970))]),
        '/Camera' => FileListing([item('/Camera/b', size: 1), item('/Camera/a', size: 3), item('/Camera/c', size: 2), item('/Camera/Trip', dir: true)], bin: true),
        'bin:' => FileListing([item('/gone.txt')], trash: true),
        _ => FileListing([], bin: true),
      };
  @override
  Future<void> delete(FileItem f) async => did.add('delete ${f.path}');
  @override
  Future<void> move(FileItem f, String name, String to) async => did.add('move ${f.path} to $to as $name');
  @override
  Future<void> restore(FileItem f) async => did.add('restore ${f.path}');
  @override
  Future<void> empty() async => did.add('empty');
  @override
  Future<Uint8List> thumb(FileItem f) => throw HostError('none');
}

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

  test('orders files', () {
    final l = [_Phone.item('/b', size: 1), _Phone.item('/A', size: 3), _Phone.item('/c', size: 2), _Phone.item('/z', dir: true)];
    String by(FileOrder o, bool down) => arrange(l, o, down).map((f) => f.name).join();
    expect(by(FileOrder.name, false), 'zAbc');
    expect(by(FileOrder.name, true), 'zcbA');
    expect(by(FileOrder.size, true), 'zAcb');
    expect(by(FileOrder.date, false), 'zbcA');
  });

  testWidgets('works like a file browser on the PC', (tester) async {
    tester.view.physicalSize = const Size(1000, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final link = PcLink(Pairing.fromJson({'v': 1, 'id': 'a', 'n': 'T', 'a': <String>[], 'p': 1, 'f': 'ab' * 32, 't': 'cd' * 32, 'm': <String>[]})!);
    final phone = _Phone(link);
    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(disableAnimations: true),
      child: MaterialApp(theme: haloTheme(Brightness.dark), home: FileBrowser(phone)),
    ));
    Future<void> rest() async {
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 500));
      }
    }

    Future<void> click(String name, {LogicalKeyboardKey? holding, int buttons = kPrimaryButton}) async {
      if (holding != null) await tester.sendKeyDownEvent(holding);
      await tester.tap(find.text(name), buttons: buttons);
      if (holding != null) await tester.sendKeyUpEvent(holding);
      await rest();
    }

    await rest();
    await click('Camera');
    expect(find.text('Trip'), findsOneWidget);
    await click('a');
    await click('c', holding: LogicalKeyboardKey.shiftLeft);
    expect(find.text('3 selected, 6 B'), findsOneWidget);
    await click('b', holding: LogicalKeyboardKey.controlLeft);
    expect(find.text('2 selected, 5 B'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.delete);
    await rest();
    expect(find.text('It goes to the bin on the phone, where you can restore it.'), findsOneWidget);
    await tester.tap(find.text('Delete').last);
    await rest();
    expect(phone.did, ['delete /Camera/a', 'delete /Camera/c']);

    // Cut here, paste in the folder that a double click opens.
    await click('b');
    await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.keyX);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    await rest();
    await tester.tap(find.text('Trip'));
    await tester.pump(const Duration(milliseconds: 50));
    await tester.tap(find.text('Trip'));
    await rest();
    await tester.tap(find.text('Move here'));
    await rest();
    expect(phone.did.last, 'move /Camera/b to /Camera/Trip as b');
    await tester.sendKeyEvent(LogicalKeyboardKey.backspace);
    await rest();

    await click('a', buttons: kSecondaryButton);
    await tester.tap(find.text('Rename').last);
    await rest();
    await tester.enterText(find.byType(TextField), 'new');
    await tester.tap(find.text('Save'));
    await rest();
    expect(phone.did.last, 'move /Camera/a to /Camera as new');

    await tester.tap(find.bySemanticsLabel('Back'));
    await rest();
    await click('Bin');
    await tester.tap(find.text('Empty bin'));
    await rest();
    expect(find.text('Everything in it is deleted from the phone for good.'), findsOneWidget);
    await tester.tap(find.text('Keep'));
    await rest();
    await click('gone.txt');
    await tester.tap(find.text('Restore'));
    await rest();
    expect(phone.did.last, 'restore /gone.txt');
    await tester.pumpWidget(const SizedBox());
    link.close();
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
      expect([for (final f in arrange(l.items, FileOrder.name, true)) f.name], ['Trip', 'b.txt'], reason: 'folders come first');
      final note = l.items.firstWhere((f) => f.name == 'b.txt');
      await files.move(note, 'c.txt', home.path);
      expect(await File('${home.path}/c.txt').exists(), isTrue);
      await files.move((await files.list(home.path)).items.firstWhere((f) => f.name == 'c.txt'), 'b.txt', home.path);
      await expectLater(files.thumb(note), throwsA(isA<HostError>()), reason: 'text has no picture');
      final dot = File('${home.path}/dot.png');
      await dot.writeAsBytes(base64.decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));
      expect((await files.thumb((await files.list(home.path)).items.firstWhere((f) => f.name == 'dot.png'))).take(2), [0xff, 0xd8]);
      await dot.delete();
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
    await tap(find.text('Home'));
    if (find.text('Pictures').evaluate().isNotEmpty) await tap(find.text('Pictures').last);
    expect(find.text('b.txt'), findsOneWidget);
    await tap(find.text('Trip'));
    expect(find.text('Day 1'), findsOneWidget);
    await tap(find.bySemanticsLabel('Back'));
    await tester.longPress(find.text('b.txt'));
    await settle();
    expect(find.text('1 selected, 5 B'), findsOneWidget);
    await tap(find.text('Delete'));
    expect(find.text('Delete b.txt?'), findsOneWidget);
    await tap(find.text('Keep'));
    expect(find.text('1 selected, 5 B'), findsOneWidget);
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
