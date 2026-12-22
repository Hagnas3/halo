// Runs only on Windows, where it swaps a stand-in app folder for real.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/windows_update.dart';

void main() {
  test('replaces the app folder and starts the new version', skip: !Platform.isWindows, () async {
    final root = await Directory.systemTemp.createTemp('halo ē [x] ');
    final app = Directory('${root.path}\\Halo for Windows'), build = Directory('${root.path}\\build');
    await app.create();
    await build.create();
    await File('${app.path}\\old.txt').writeAsString('old');
    // A small real program, so that starting halo.exe works.
    for (final f in ['halo.exe', 'halo-host.exe', 'flutter_windows.dll']) {
      await File('${Platform.environment['SystemRoot']}\\System32\\whoami.exe').copy('${build.path}\\$f');
    }
    await File('${build.path}\\new.txt').writeAsString('new');
    final zip = '${root.path}\\Halo-Windows.zip';
    final made = await Process.run('powershell', ['-NoProfile', '-Command', r'Compress-Archive -Path (Get-ChildItem -LiteralPath $env:SRC).FullName -DestinationPath $env:ZIP'], environment: {'SRC': build.path, 'ZIP': zip});
    if (made.exitCode != 0) {
      final r = await Process.run('${Platform.environment['SystemRoot']}\\System32\\tar.exe', ['-a', '-cf', zip, '-C', build.path, '.']);
      expect(r.exitCode, 0, reason: '${r.stderr}');
    }

    final from = await unpackWindowsApp(File(zip));
    final running = await Process.start('${Platform.environment['SystemRoot']}\\System32\\ping.exe', ['-n', '4', '127.0.0.1']);
    await swapWindowsApp(from, app, running.pid);
    await Future<void>.delayed(const Duration(seconds: 1));
    expect(await File('${app.path}\\old.txt').exists(), true, reason: 'waits for the app to close');
    for (var i = 0; i < 60 && !await File('${app.path}\\new.txt').exists(); i++) {
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    expect(await File('${app.path}\\new.txt').readAsString(), 'new');
    expect(await File('${app.path}\\old.txt').exists(), false);
  }, timeout: const Timeout(Duration(minutes: 2)));

  test('refuses an incomplete download', skip: !Platform.isWindows, () async {
    final dir = await Directory.systemTemp.createTemp('halo');
    final f = File('${dir.path}\\Halo-Windows.zip');
    await f.writeAsString('not a zip');
    await expectLater(unpackWindowsApp(f), throwsFormatException);
  });
}
