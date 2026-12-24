import 'dart:io';

import 'package:flutter/foundation.dart';

/// Gravelight, a game in a program of its own (game/ in the project). Halo only
/// opens it. The first time, and after an update, the game puts itself in its own
/// folder and in the Start menu, so it also runs without Halo. To remove it, see "The game" in the README.
class Game {
  static const _about = 'An action RPG to play on this PC';
  static final note = ValueNotifier(_about);

  static String get _program => '${File(Platform.resolvedExecutable).parent.path}${Platform.pathSeparator}Gravelight.exe';

  /// The game is only there on a PC, and only when it came with this build.
  static final here = Platform.isWindows && File(_program).existsSync();

  /// Opens the game, or brings it to the front if it is already open.
  static Future<void> open() async {
    if (note.value == _opening) return;
    note.value = _opening;
    try {
      // Working in the app's folder would lock it when Halo updates.
      final p = await Process.start(_program, const ['-install'], workingDirectory: Directory.systemTemp.path, mode: ProcessStartMode.detached);
      debugPrint('Game started: ${p.pid}');
      // What the game was called until 1.13.0. Updates leave files behind that they don't know.
      final old = File('${File(_program).parent.path}${Platform.pathSeparator}halo-game.exe');
      if (await old.exists()) await old.delete().then((_) {}, onError: (_) {});
      await Future<void>.delayed(const Duration(seconds: 3));
      note.value = _about;
    } on ProcessException {
      note.value = 'It couldn\'t start. Your antivirus may be blocking Gravelight.exe in Halo\'s folder.';
    }
  }

  static const _opening = 'Opening…';
}
