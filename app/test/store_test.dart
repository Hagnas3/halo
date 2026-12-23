import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/net/updater.dart';
import 'package:halo/store.dart';
import 'package:halo/version.dart';

Pairing pc(String id, String name) => Pairing.fromJson({'v': 1, 'id': id, 'n': name, 'a': ['127.0.0.1'], 'p': 1, 'f': 'ab' * 32, 't': 'cd' * 32, 'm': <String>[]})!;

void main() {
  test('keeps several PCs, and pairing again replaces the old entry', () async {
    final dir = await Directory.systemTemp.createTemp('halo');
    final f = File('${dir.path}/pairing.json');
    final s = Store(f);
    await s.pair(pc('a', 'One'));
    await s.pair(pc('b', 'Two'));
    await s.pair(pc('a', 'One again'));
    expect(s.pcs.map((p) => p.info.name), ['One again', 'Two']);
    expect((jsonDecode(await f.readAsString()) as List).length, 2);
    await s.remove(s.pcs.first);
    expect((jsonDecode(await f.readAsString()) as List).single['id'], 'b');
    s.dispose();
    await dir.delete(recursive: true);
  });

  test('compares versions by number', () {
    expect(isNewer('1.10.0', '1.9.9'), true);
    expect(isNewer('1.1', '1.1.0'), false);
    expect(isNewer('1.0.9', '1.1.0'), false);
    expect(isNewer('garbage', '1.0.0'), false);
  });

  test('takes only a complete update description', () {
    final good = {'version': '1.2.0', 'sha256': 'ab' * 32, 'size': 5};
    expect(Release.parse(good)!.url.toString(), 'https://raw.githubusercontent.com/$updateRepo/${Platform.isWindows ? 'updates-windows/Halo-Windows.zip' : 'updates/Halo.apk'}');
    for (final k in good.keys) {
      expect(Release.parse({...good}..remove(k)), isNull, reason: k);
    }
    expect(Release.parse({...good, 'sha256': 'short'}), isNull);
  });

  test('an update that does not match its checksum is thrown away', () async {
    final dir = await Directory.systemTemp.createTemp('halo');
    final server = await HttpServer.bind('127.0.0.1', 0);
    server.listen((r) => r.response..add(utf8.encode('hello'))..close());
    Future<void> get(String sum) async {
      final c = HttpClient();
      final res = await (await c.getUrl(Uri.parse('http://127.0.0.1:${server.port}/'))).close();
      await Updater.download(res, File('${dir.path}/a.apk'), Release('2', Uri(), sum, 5), (_) {});
    }

    await get(sha256.convert(utf8.encode('hello')).toString());
    expect(await File('${dir.path}/a.apk').readAsString(), 'hello');
    await expectLater(get('00' * 32), throwsFormatException);
    expect(await File('${dir.path}/a.apk').exists(), false);
    await server.close(force: true);
    await dir.delete(recursive: true);
  });

  test('the version shown is the version built', () async {
    expect(await File('pubspec.yaml').readAsString(), contains('version: $appVersion+'));
    expect(await File('../host/version.go').readAsString(), contains('version = "$appVersion"'));
  });
}
