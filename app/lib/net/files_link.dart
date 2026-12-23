import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../store.dart';

/// The Android side of letting a paired PC browse this phone's files, and of
/// keeping and opening files that were copied here.
class FilesLink extends ChangeNotifier {
  FilesLink() {
    _android.setMethodCallHandler((call) async {
      if (call.method == 'state') _take(call.arguments);
    });
  }
  static const _android = MethodChannel('halo/files');

  /// Android lets Halo see files, the user wants the PC to, and it runs.
  bool allowed = false, wanted = false, on = false, _gone = false;
  String _told = '';

  void _take(dynamic m) {
    if (_gone || m is! Map) return;
    allowed = m['allowed'] == true;
    wanted = m['wanted'] == true;
    on = m['on'] == true;
    notifyListeners();
  }

  Future<void> refresh() async {
    try {
      _take(await _android.invokeMethod('state'));
    } catch (_) {} // not on Android
  }

  Future<void> allow() => _android.invokeMethod('allow');

  static String _describe(List<Pc> pcs) => jsonEncode([
        for (final p in pcs)
          if (!p.unpaired) {'id': p.info.id, 'addrs': p.info.addrs, 'port': p.info.port, 'fingerprint': p.info.fingerprint, 'token': p.info.token},
      ]);

  Future<void> start(List<Pc> pcs) async {
    _told = _describe(pcs);
    await _android.invokeMethod('start', _told);
    await refresh();
  }

  Future<void> stop() async {
    await _android.invokeMethod('stop');
    await refresh();
  }

  /// Tells the running service about PCs that were added, removed or moved.
  Future<void> follow(List<Pc> pcs) async {
    if (!wanted || !allowed || (on && _describe(pcs) == _told)) return;
    try {
      pcs.isEmpty ? await stop() : await start(pcs);
    } catch (_) {} // Android refuses this while Halo is in the background
  }

  /// Moves a finished copy to Downloads/Halo.
  static Future<void> keep(File f, String name, String folder) => _android.invokeMethod('keep', {'file': f.path, 'name': name, 'folder': folder});

  /// False when no app opens this kind of file.
  static Future<bool> open(File f) async => await _android.invokeMethod<bool>('open', f.path) ?? false;

  @override
  void dispose() {
    _gone = true;
    super.dispose();
  }
}
