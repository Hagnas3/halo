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
    await File('${app.path}\\HaloApp.exe').writeAsString('old');
    await File('${app.path}\\mine.txt').writeAsString('not part of Halo');
    // A small real program that leaves a note when it is started.
    final src = File('${root.path}\\note.go');
    await src.writeAsString('''
package main
import ("os"; "path/filepath"; "strings")
func main() { exe, _ := os.Executable(); os.WriteFile(filepath.Join(filepath.Dir(exe), "started.txt"), []byte(strings.Join(os.Args[1:], " ")), 0o600) }
''');
    final built = await Process.run('go', ['build', '-o', '${build.path}\\HaloApp.exe', src.path]);
    expect(built.exitCode, 0, reason: '${built.stderr}');
    for (final f in ['halo-host.exe', 'flutter_windows.dll', 'new.txt']) {
      await File('${build.path}\\$f').writeAsString('new');
    }
    final zip = '${root.path}\\Halo-Windows.zip';
    final made = await Process.run('powershell', ['-NoProfile', '-Command', r'Compress-Archive -Path (Get-ChildItem -LiteralPath $env:SRC).FullName -DestinationPath $env:ZIP'], environment: {'SRC': build.path, 'ZIP': zip});
    if (made.exitCode != 0) {
      final r = await Process.run('${Platform.environment['SystemRoot']}\\System32\\tar.exe', ['-a', '-cf', zip, '-C', build.path, '.']);
      expect(r.exitCode, 0, reason: '${r.stderr}');
    }

    final from = await unpackWindowsApp(File(zip));
    final ping = '${Platform.environment['SystemRoot']}\\System32\\ping.exe';
    // A program working in the folder locks it, as File Explorer can.
    final lock = await Process.start(ping, ['-n', '60', '127.0.0.1'], workingDirectory: app.path);
    addTearDown(lock.kill);
    final running = await Process.start(ping, ['-n', '4', '127.0.0.1']);
    await swapWindowsApp(from, app, running.pid);
    await Future<void>.delayed(const Duration(seconds: 1));
    expect(await File('${app.path}\\HaloApp.exe').length(), 3, reason: 'waits for the app to close');
    final started = File('${app.path}\\started.txt');
    for (var i = 0; i < 80 && !await started.exists(); i++) {
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    final log = File('${Directory.systemTemp.path}\\halo-update.log');
    expect(await started.exists(), true, reason: await log.exists() ? await log.readAsString() : 'the script never ran');
    await Future<void>.delayed(const Duration(milliseconds: 300));
    expect(await started.readAsString(), '--updated', reason: await log.readAsString());
    expect(await File('${app.path}\\new.txt').readAsString(), 'new');
    expect(await File('${app.path}\\mine.txt').exists(), true);
    expect(await root.list().where((e) => e.path.contains('.old') || e.path.endsWith('.new')).toList(), isEmpty);
  }, timeout: const Timeout(Duration(minutes: 2)));

  test('refuses an incomplete download', skip: !Platform.isWindows, () async {
    final dir = await Directory.systemTemp.createTemp('halo');
    final f = File('${dir.path}\\Halo-Windows.zip');
    await f.writeAsString('not a zip');
    await expectLater(unpackWindowsApp(f), throwsFormatException);
  });
}
