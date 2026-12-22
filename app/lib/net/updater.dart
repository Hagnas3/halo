import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import '../version.dart';

enum UpdateState { idle, checking, current, available, downloading, installing, failed }

class Release {
  Release(this.version, this.url, this.sha256, this.size);
  final String version, sha256;
  final Uri url;
  final int size;

  /// Reads GitHub's "latest release" answer. Null if it has no usable app.
  static Release? parse(dynamic j) {
    if (j is! Map) return null;
    final version = '${j['tag_name']}'.replaceFirst('v', '');
    for (final a in (j['assets'] as List? ?? const [])) {
      final digest = '${a['digest']}';
      final url = Uri.tryParse('${a['browser_download_url']}');
      if (a['name'] == 'Halo.apk' && digest.startsWith('sha256:') && url != null && url.isScheme('https')) {
        return Release(version, url, digest.substring(7), a['size']);
      }
    }
    return null;
  }
}

/// True if version [a] is newer than [b]. Versions look like 1.10.2.
bool isNewer(String a, String b) {
  List<int> parts(String v) => [for (final p in v.split('.')) int.tryParse(p) ?? 0, 0, 0, 0];
  final x = parts(a), y = parts(b);
  for (var i = 0; i < 3; i++) {
    if (x[i] != y[i]) return x[i] > y[i];
  }
  return false;
}

/// Finds, downloads and installs a newer Halo on Android. The file must match
/// the checksum GitHub lists, and Android itself refuses an app that isn't
/// signed with the same key as the installed one.
class Updater extends ChangeNotifier {
  Updater() {
    if (supported) _channel.setMethodCallHandler(_fromAndroid);
  }
  static const _channel = MethodChannel('halo/update');
  static bool get supported => Platform.isAndroid;

  UpdateState state = UpdateState.idle;
  Release? release;
  double progress = 0;
  String? problem;
  bool _gone = false;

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
    if (state == UpdateState.checking || state == UpdateState.downloading) return;
    if (!quiet) _set(UpdateState.checking);
    final c = HttpClient();
    try {
      final res = await _get(c, Uri.https('api.github.com', '/repos/$updateRepo/releases/latest'));
      final body = await utf8.decodeStream(res).timeout(const Duration(seconds: 15));
      if (res.statusCode != 200) throw HttpException('${res.statusCode}');
      final r = Release.parse(jsonDecode(body));
      if (r != null && isNewer(r.version, appVersion)) {
        release = r;
        _set(UpdateState.available);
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
    if (r == null || state == UpdateState.downloading) return;
    if (await _channel.invokeMethod('allowed') != true) {
      await _channel.invokeMethod('allow');
      return _set(UpdateState.available, 'Allow Halo to install updates, then come back and tap Update.');
    }
    progress = 0;
    _set(UpdateState.downloading);
    final c = HttpClient();
    try {
      final file = File('${(await getTemporaryDirectory()).path}/Halo.apk');
      await download(await _get(c, r.url), file, r, (p) {
        progress = p;
        if (!_gone) notifyListeners();
      });
      _set(UpdateState.installing);
      await _channel.invokeMethod('install', file.path);
    } catch (_) {
      _set(UpdateState.available, 'The download didn\'t finish. Try again.');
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
    super.dispose();
  }
}
