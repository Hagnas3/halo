import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'pc_link.dart';

enum SharePhase { off, connecting, on }

/// The Android side of showing this phone on a paired PC. The sharing itself
/// runs in Android, so it carries on while other apps are open.
class ShareLink extends ChangeNotifier {
  ShareLink() {
    _android.setMethodCallHandler((call) async {
      if (call.method == 'state') _take(call.arguments);
    });
    refresh();
  }
  static const _android = MethodChannel('halo/share');

  SharePhase phase = SharePhase.off;
  bool watched = false, control = false, _gone = false;
  String? error;

  String get note => switch (phase) {
        SharePhase.off => 'See and control it from your PC',
        SharePhase.connecting => 'Connecting',
        SharePhase.on => watched ? 'Your PC is watching' : 'Shared with your PC',
      };

  void _take(dynamic m) {
    if (_gone || m is! Map) return;
    phase = SharePhase.values.asNameMap()[m['phase']] ?? SharePhase.off;
    watched = m['watched'] == true;
    control = m['control'] == true;
    error = m['error'] as String?;
    notifyListeners();
  }

  Future<void> refresh() async {
    try {
      _take(await _android.invokeMethod('state'));
    } catch (_) {} // not on Android
  }

  /// Android asks the user for permission every time.
  Future<void> start(PcLink link) async {
    error = null;
    notifyListeners();
    try {
      final addrs = await link.addresses();
      await _android.invokeMethod('start', {'addrs': addrs, 'port': link.pc.port, 'fingerprint': link.pc.fingerprint, 'token': link.pc.token, 'name': link.pc.shown});
    } catch (e) {
      if (_gone) return;
      error = e is HostError ? e.message : 'Sharing didn\'t start. Try again.';
      notifyListeners();
    }
  }

  /// The name the user gave this phone. Null when not on Android.
  static Future<String?> phoneName() async {
    try {
      return await _android.invokeMethod<String>('name');
    } catch (_) {
      return null;
    }
  }

  Future<void> stop() => _android.invokeMethod('stop');
  Future<void> allowControl() => _android.invokeMethod('allowControl');
  Future<void> appInfo() => _android.invokeMethod('appInfo');

  @override
  void dispose() {
    _gone = true;
    super.dispose();
  }
}
