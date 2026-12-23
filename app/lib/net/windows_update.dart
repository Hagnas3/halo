import 'dart:io';

/// The program itself. halo.exe beside it only starts this one.
const windowsApp = 'HaloApp.exe';

/// Unpacks a downloaded Windows build and checks that it is complete.
Future<Directory> unpackWindowsApp(File zip) async {
  final to = Directory('${zip.parent.path}\\halo-update');
  if (await to.exists()) await to.delete(recursive: true);
  await to.create();
  // Windows 10 and later come with tar, which also reads zip files. It gets
  // plain names, because it can't open every letter a user name can hold.
  final r = await Process.run('${Platform.environment['SystemRoot']}\\System32\\tar.exe', ['-xf', zip.uri.pathSegments.last, '-C', 'halo-update'], workingDirectory: zip.parent.path);
  for (final f in [windowsApp, 'halo-host.exe', 'flutter_windows.dll']) {
    if (r.exitCode != 0 || !await File('${to.path}\\$f').exists()) throw const FormatException('incomplete update');
  }
  return to;
}

/// Replaces the app's files once it has closed, then starts it again. Files are
/// moved one by one, because the folder itself can't move while File Explorer
/// shows it. The old files are put back if anything goes wrong on the way.
const _swap = r'''
$ErrorActionPreference = 'Stop'
$app = $env:HALO_TO; $new = "$app.new"; $old = "$app.old-$PID"; $log = Join-Path $env:TEMP 'halo-update.log'
$result = '--update-failed'; $kept = @(); $added = @()
function Move-Patiently($from, $to) {
  for ($i = 0; ; $i++) {
    try { Move-Item -LiteralPath $from -Destination $to -Force; return } catch { if ($i -ge 20) { throw }; Start-Sleep -Milliseconds 500 }
  }
}
try {
  "Update started $(Get-Date -Format o)" | Out-File -LiteralPath $log -Encoding utf8
  Wait-Process -Id $env:HALO_PID -Timeout 30 -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force }
  Copy-Item -LiteralPath $env:HALO_FROM -Destination $new -Recurse -Force
  New-Item -ItemType Directory -Path $old | Out-Null
  try {
    foreach ($item in Get-ChildItem -LiteralPath $new -Force) {
      $here = Join-Path $app $item.Name
      if (Test-Path -LiteralPath $here) { Move-Patiently $here (Join-Path $old $item.Name); $kept += $item.Name }
      Move-Patiently $item.FullName $here; $added += $item.Name
    }
  } catch {
    foreach ($name in $added) { Remove-Item -LiteralPath (Join-Path $app $name) -Recurse -Force -ErrorAction SilentlyContinue }
    foreach ($name in $kept) { Move-Item -LiteralPath (Join-Path $old $name) -Destination (Join-Path $app $name) -Force -ErrorAction SilentlyContinue }
    throw
  }
  $result = '--updated'
  Remove-Item -LiteralPath $old, $new -Recurse -Force -ErrorAction SilentlyContinue
  'Done' | Out-File -LiteralPath $log -Append -Encoding utf8
} catch {
  $_ | Out-String | Out-File -LiteralPath $log -Append -Encoding utf8
} finally {
  $exe = Join-Path $app 'HaloApp.exe'
  if (-not (Test-Path -LiteralPath $exe)) { $exe = Join-Path $app 'halo.exe' }
  Start-Process -FilePath $exe -ArgumentList $result -WorkingDirectory $env:TEMP
}
''';

/// The script outlives this program. It must not be started as detached: then
/// PowerShell has no console, and on some PCs it ends at once without a word.
Future<void> swapWindowsApp(Directory from, Directory to, int waitFor) => Process.start(
      '${Platform.environment['SystemRoot']}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', _swap],
      environment: {'HALO_FROM': from.path, 'HALO_TO': to.path, 'HALO_PID': '$waitFor'},
      workingDirectory: Directory.systemTemp.path, // must not be the folder that gets replaced
    );
