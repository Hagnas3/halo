import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import '../version.dart';
import 'windows_update.dart';

enum UpdateState { idle, checking, current, available, downloading, installing, failed }

class Release {
  Release(this.version, this.url, this.sha256, this.size);
  final String version, sha256;
  final Uri url;
  final int size;

  /// Reads latest.json. Null if it doesn't describe a usable app.
  static Release? parse(dynamic j) {
    if (j is! Map) return null;
    final (version, sum, size) = (j['version'], j['sha256'], j['size']);
    if (version is! String || sum is! String || size is! int || !RegExp(r'^[0-9a-f]{64}$').hasMatch(sum)) return null;
    return Release(version, updateFile(Platform.isWindows ? 'Halo-Windows.zip' : 'Halo.apk'), sum, size);
  }
}

/// A file on the branch that holds only the newest app for this system.
Uri updateFile(String name) => Uri.https('raw.githubusercontent.com', '/$updateRepo/${Platform.isWindows ? 'updates-windows' : 'updates'}/$name');

/// True if version [a] is newer than [b]. Versions look like 1.10.2.
bool isNewer(String a, String b) {
  List<int> parts(String v) => [for (final p in v.split('.')) int.tryParse(p) ?? 0, 0, 0, 0];
  final x = parts(a), y = parts(b);
  for (var i = 0; i < 3; i++) {
    if (x[i] != y[i]) return x[i] > y[i];
  }
  return false;
}

/// Finds, downloads and installs a newer Halo on Android and Windows. The file
/// must match the checksum listed beside it. Android also refuses an app that
/// isn't signed with the same key as the installed one.
class Updater extends ChangeNotifier {
  Updater() {
    if (Platform.isAndroid) _channel.setMethodCallHandler(_fromAndroid);
  }
  static const _channel = MethodChannel('halo/update');
  @visibleForTesting
  static bool? supportedOverride;
  static bool get supported => supportedOverride ?? (Platform.isAndroid || Platform.isWindows);

  UpdateState state = UpdateState.idle;
  Release? release;
  double progress = 0;
  String? problem;

  /// Set at start when the last update had to be undone.
  String? undone;
  bool _gone = false;
  Timer? _watch;
  DateTime _checked = DateTime(0);

  /// Looks for a new version now, and again while Halo stays open.
  void watch() {
    look();
    _watch ??= Timer.periodic(const Duration(hours: 1), (_) => look());
  }

  /// A quiet check, at most every ten minutes.
  void look() {
    if (DateTime.now().difference(_checked) > const Duration(minutes: 10)) check(quiet: true);
  }

  bool get working => state == UpdateState.checking || state == UpdateState.downloading || state == UpdateState.installing;

  void _set(UpdateState s, [String? why]) {
    if (_gone) return;
    state = s;
    problem = why;
    notifyListeners();
  }

  Future<HttpClientResponse> _get(HttpClient c, Uri url) async {
    final r = await c.getUrl(url).timeout(const Duration(seconds: 15));
    r.headers.set('user-agent', 'halo-app');
    return r.close().timeout(const Duration(seconds: 15));
  }

  /// [quiet] checks say nothing when they fail, for the check at start.
  Future<void> check({bool quiet = false}) async {
    if (working) return;
    _checked = DateTime.now();
    if (!quiet) _set(UpdateState.checking);
    final c = HttpClient();
    try {
      final res = await _get(c, updateFile('latest.json'));
      final body = await utf8.decodeStream(res).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) throw HttpException('${res.statusCode}');
      final r = Release.parse(jsonDecode(body));
      if (working && state != UpdateState.checking) return; // an install began meanwhile
      if (r != null && isNewer(r.version, appVersion)) {
        release = r;
        _set(UpdateState.available, undone);
      } else {
        _set(UpdateState.current);
      }
    } catch (_) {
      if (!quiet) _set(UpdateState.failed, 'Couldn\'t check for updates. Check your connection and try again.');
    } finally {
      c.close(force: true);
    }
  }

  Future<void> install() async {
    final r = release;
    if (r == null || working) return;
    if (Platform.isAndroid && await _channel.invokeMethod('allowed') != true) {
      await _channel.invokeMethod('allow');
      return _set(UpdateState.available, 'Allow Halo to install updates, then come back and tap Update.');
    }
    progress = 0;
    undone = null;
    _set(UpdateState.downloading);
    final c = HttpClient();
    try {
      final file = File('${(await getTemporaryDirectory()).path}/${r.url.pathSegments.last}');
      await download(await _get(c, r.url), file, r, (p) {
        progress = p;
        if (!_gone) notifyListeners();
      });
      _set(UpdateState.installing);
      if (Platform.isWindows) {
        await swapWindowsApp(await unpackWindowsApp(file), File(Platform.resolvedExecutable).parent, pid);
        exit(0); // the new version starts by itself
      }
      await _channel.invokeMethod('install', file.path);
    } catch (_) {
      _set(UpdateState.available, 'The update didn\'t finish. Try again.');
    } finally {
      c.close(force: true);
    }
  }

  /// Saves the update and checks it. Throws, and leaves no file, if it is wrong.
  @visibleForTesting
  static Future<void> download(HttpClientResponse res, File file, Release r, void Function(double) onProgress) async {
    if (res.statusCode != 200) throw HttpException('${res.statusCode}');
    final out = file.openWrite();
    var got = 0;
    try {
      await out.addStream(res.timeout(const Duration(seconds: 30)).map((b) {
        got += b.length;
        onProgress((got / r.size).clamp(0, 1));
        return b;
      }));
      await out.close();
      if ((await sha256.bind(file.openRead()).first).toString() != r.sha256) throw const FormatException('checksum');
    } catch (_) {
      await out.close().catchError((_) {});
      if (await file.exists()) await file.delete();
      rethrow;
    }
  }

  Future<void> _fromAndroid(MethodCall m) async {
    if (m.method == 'cancelled') _set(UpdateState.available);
    if (m.method == 'failed') _set(UpdateState.available, 'Android couldn\'t install it: ${m.arguments}');
  }

  @override
  void dispose() {
    _gone = true;
    _watch?.cancel();
    super.dispose();
  }
}
