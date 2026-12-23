import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';

import 'net/pairing.dart';
import 'net/pc_link.dart';
import 'net/updater.dart';
import 'version.dart';

/// The background helper on this same PC, reached through its own settings file.
class HostModel extends ChangeNotifier {
  /// True where Halo is the desktop app of the PC being controlled. HALO_DATA
  /// gives the same view on other systems, for development.
  static bool get isHost => Platform.isWindows || Platform.environment.containsKey('HALO_DATA');

  PcLink? link;
  String? code, error;
  bool espStale = false; // a removed phone still knows the microcontroller's key
  bool checked = false, old = false, installing = false, _gone = false;

  bool get espReady => code != null && Pairing.parse(code!)?.power != null;

  static Future<({PcLink link, bool old, bool stale, String code})?> _find() async {
    PcLink? link;
    try {
      final dir = Platform.environment['HALO_DATA'] ?? '${Platform.environment['ProgramData']}\\Halo';
      final j = jsonDecode(await File('$dir${Platform.pathSeparator}config.json').readAsString());
      final pem = (j['cert'] as String).split('\n').where((l) => !l.startsWith('---')).join();
      link = PcLink(Pairing(id: j['id'], name: Platform.localHostname, addrs: ['127.0.0.1'], port: j['port'], fingerprint: sha256.convert(base64.decode(pem)).toString(), token: j['token'], macs: []));
      final status = await link.status();
      if (status != null) {
        final old = isNewer(appVersion, '${status['version']}');
        return (link: link, old: old, stale: !old && (await link.espSaved())['stale'] == true, code: await link.pairingCode());
      }
    } catch (_) {}
    link?.close();
    return null;
  }

  /// True when the helper runs and matches this app.
  Future<bool> load() async {
    final f = await _find();
    if (_gone) {
      f?.link.close();
      return false;
    }
    // While the helper restarts, keep showing what was there.
    if (f == null && installing && link != null) return false;
    link?.close();
    link = f?.link;
    old = f?.old ?? false;
    espStale = f?.stale ?? false;
    code = f?.code;
    checked = true;
    notifyListeners();
    return link != null && !old;
  }

  /// Installs or updates the helper. Windows asks for permission.
  Future<void> install() async {
    if (installing) return;
    installing = true;
    error = null;
    notifyListeners();
    final exe = '${File(Platform.resolvedExecutable).parent.path}${Platform.pathSeparator}halo-host.exe';
    var ok = false;
    try {
      await Process.run(exe, ['install']);
      for (var i = 0; i < 30 && !ok && !_gone; i++) {
        await Future<void>.delayed(const Duration(seconds: 1));
        ok = await load(); // the old helper still answers for a moment
      }
    } catch (_) {}
    if (_gone) return;
    installing = false;
    if (!ok) error = 'That didn\'t finish. Allow the Windows permission prompt, then try again.';
    notifyListeners();
  }

  @override
  void dispose() {
    _gone = true;
    link?.close();
    super.dispose();
  }
}
