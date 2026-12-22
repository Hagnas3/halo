import 'dart:io';

/// Unpacks a downloaded Windows build and checks that it is complete.
Future<Directory> unpackWindowsApp(File zip) async {
  final to = Directory('${zip.parent.path}\\halo-update');
  if (await to.exists()) await to.delete(recursive: true);
  await to.create();
  // Windows 10 and later come with tar, which also reads zip files.
  final r = await Process.run('${Platform.environment['SystemRoot']}\\System32\\tar.exe', ['-xf', zip.path, '-C', to.path]);
  for (final f in ['halo.exe', 'halo-host.exe', 'flutter_windows.dll']) {
    if (r.exitCode != 0 || !await File('${to.path}\\$f').exists()) throw const FormatException('incomplete update');
  }
  return to;
}

/// Replaces the app's folder once it has closed, then starts it again. The old
/// folder is put back if anything goes wrong on the way.
const _swap = r'''
$ErrorActionPreference = 'Stop'
$app = $env:HALO_TO; $new = "$app.new"; $old = "$app.old"
try {
  Wait-Process -Id $env:HALO_PID -Timeout 30 -ErrorAction SilentlyContinue
  foreach ($d in $new, $old) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
  Copy-Item -LiteralPath $env:HALO_FROM -Destination $new -Recurse -Force
  for ($i = 0; ; $i++) {
    try { [IO.Directory]::Move($app, $old); break } catch { if ($i -ge 20) { throw }; Start-Sleep -Milliseconds 500 }
  }
  try { [IO.Directory]::Move($new, $app) } catch { [IO.Directory]::Move($old, $app); throw }
  Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue
} finally {
  Start-Process -FilePath (Join-Path $app 'halo.exe') -ArgumentList '--updated' -WorkingDirectory $env:TEMP
}
''';

Future<void> swapWindowsApp(Directory from, Directory to, int waitFor) => Process.start(
      '${Platform.environment['SystemRoot']}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', _swap],
      environment: {'HALO_FROM': from.path, 'HALO_TO': to.path, 'HALO_PID': '$waitFor'},
      workingDirectory: Directory.systemTemp.path, // must not be the folder that gets replaced
      mode: ProcessStartMode.detached,
    );
