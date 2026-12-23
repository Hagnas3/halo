import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';

import 'pairing.dart';

/// The PC answered, but it doesn't know this phone's key any more.
class NotPaired extends HostError {
  NotPaired() : super('This PC no longer accepts the pairing. Pair again.');
}

class HostError implements Exception {
  HostError(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Talks to the helper on the PC. Every connection checks the certificate from
/// the pairing code, so another device can't pretend to be the PC.
class PcLink {
  PcLink(this.pc);
  final Pairing pc;
  String? _good; // the address that worked last

  late final HttpClient client = HttpClient(context: SecurityContext(withTrustedRoots: false))
    ..connectionTimeout = const Duration(seconds: 3)
    ..badCertificateCallback = (cert, _, _) => sha256.convert(cert.der).toString() == pc.fingerprint;

  /// How this phone introduces itself, so the PC can list who is paired. Empty
  /// on the PC itself.
  static Map<String, String> me = {};

  Map<String, String> get _auth => {'authorization': 'Bearer ${pc.token}', ...me};

  Future<dynamic> _call(String addr, String method, String path, [Object? body, Duration limit = const Duration(seconds: 5)]) async {
    final r = await client.openUrl(method, Uri(scheme: 'https', host: addr, port: pc.port, path: path)).timeout(limit);
    _auth.forEach(r.headers.set);
    if (body != null) {
      r.headers.contentType = ContentType.json;
      r.write(jsonEncode(body));
    }
    final res = await r.close().timeout(limit);
    final text = await utf8.decodeStream(res).timeout(limit);
    if (res.statusCode == 401) throw NotPaired();
    if (res.statusCode != 200) throw HostError(text.trim());
    return jsonDecode(text);
  }

  /// Tries every known address at once and returns the first status, or null.
  /// Throws [NotPaired] when the PC has removed this phone.
  Future<Map<String, dynamic>?> status() async {
    final good = _good;
    if (good != null) {
      try {
        return await _call(good, 'GET', '/v1/status', null, const Duration(seconds: 3));
      } on NotPaired {
        rethrow;
      } catch (_) {
        _good = null;
      }
    }
    final won = Completer<Map<String, dynamic>?>();
    Future<void> attempt(String a) async {
      try {
        final s = await _call(a, 'GET', '/v1/status', null, const Duration(seconds: 3));
        if (!won.isCompleted) {
          _good = a;
          won.complete(s);
        }
      } on NotPaired catch (e) {
        if (!won.isCompleted) won.completeError(e);
      } catch (_) {}
    }

    unawaited(Future.wait([
      for (final a in pc.addrs) attempt(a),
      discover().then((a) async {
        if (a == null || pc.addrs.contains(a)) return;
        await attempt(a);
        if (_good == a) pc.addrs = [a, ...pc.addrs];
      }),
    ]).then((_) {
      if (!won.isCompleted) won.complete(null);
    }));
    return won.future;
  }

  /// Finds the PC on this network after its address has changed.
  Future<String?> discover() async {
    RawDatagramSocket? s;
    try {
      s = await RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
      s.broadcastEnabled = true;
      final found = Completer<String?>();
      s.listen((_) {
        final d = s?.receive();
        if (d != null && !found.isCompleted && utf8.decode(d.data, allowMalformed: true) == 'halo!${pc.id}') found.complete(d.address.address);
      }, onError: (_) {});
      s.send(utf8.encode('halo?${pc.id}'), InternetAddress('255.255.255.255'), pc.port);
      return await found.future.timeout(const Duration(milliseconds: 1200), onTimeout: () => null);
    } catch (_) {
      return null;
    } finally {
      s?.close();
    }
  }

  Future<String> _address() async {
    if (_good == null) await status();
    return _good ?? (throw HostError('Your PC isn\'t reachable from here.'));
  }

  /// Trades the shared key from the pairing code for one of this phone's own.
  Future<String> enroll() async => (await _call(await _address(), 'POST', '/v1/enroll'))['token'];

  /// Tells the PC that this phone has removed it.
  Future<void> leave() async => _call(await _address(), 'POST', '/v1/leave');

  Future<void> renamePhone(String id, String label) async => _call(await _address(), 'POST', '/v1/phones/$id', {'label': label});
  Future<void> removePhone(String id) async => _call(await _address(), 'DELETE', '/v1/phones/$id');

  /// The phones that have used this PC's pairing.
  Future<List<Map<String, dynamic>>> phones() async => ((await _call(await _address(), 'GET', '/v1/phones')) as List).cast();
  Future<void> power(String action) async => _call(await _address(), 'POST', '/v1/power', {'action': action});
  Future<String> pairingCode() async => (await _call(await _address(), 'GET', '/v1/pairing'))['code'];

  // Turning this PC on: the microcontroller on USB, and what Windows is set to.
  Future<Map<String, dynamic>> espSaved() async => await _call(await _address(), 'GET', '/v1/esp/saved');
  Future<List<Map<String, dynamic>>> espPorts() async => ((await _call(await _address(), 'GET', '/v1/esp/ports')) as List).cast();
  Future<Map<String, dynamic>> espLook(String port) async => await _call(await _address(), 'POST', '/v1/esp/look', {'port': port}, const Duration(seconds: 70));
  Future<void> espInstall(String port) async => _call(await _address(), 'POST', '/v1/esp/install', {'port': port});
  Future<Map<String, dynamic>> espInstalling() async => await _call(await _address(), 'GET', '/v1/esp/install');

  /// Without [pass] the saved password stays.
  Future<void> espSetup({required String port, required String ssid, String? pass}) async =>
      _call(await _address(), 'POST', '/v1/esp/setup', {'port': port, 'ssid': ssid, 'pass': ?pass}, const Duration(seconds: 50));
  Future<List<Map<String, dynamic>>> wakeCheck() async => ((await _call(await _address(), 'GET', '/v1/wake')) as List).cast();

  /// The address that answers now, first in a list of all known ones.
  Future<List<String>> addresses() async {
    final a = await _address();
    return [a, ...pc.addrs.where((x) => x != a)];
  }

  /// A request that the caller sends and reads, for files of any size.
  Future<HttpClientRequest> request(String method, String path, Map<String, String> query) async {
    final r = await client.openUrl(method, Uri(scheme: 'https', host: await _address(), port: pc.port, path: path, queryParameters: query)).timeout(const Duration(seconds: 6));
    _auth.forEach(r.headers.set);
    return r;
  }

  Future<WebSocket> stream(String path) async {
    final a = await _address();
    return WebSocket.connect('wss://$a:${pc.port}$path', headers: _auth, customClient: client, compression: CompressionOptions.compressionOff).timeout(const Duration(seconds: 6));
  }

  /// Sends Wake-on-LAN straight from this device. It only helps at home, and
  /// costs nothing when it doesn't.
  Future<void> wakeDirect() async {
    try {
      final s = await RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
      s.broadcastEnabled = true;
      for (final m in pc.macs) {
        final b = m.split(':').map((x) => int.parse(x, radix: 16)).toList();
        if (b.length == 6) s.send([...List.filled(6, 255), for (var i = 0; i < 16; i++) ...b], InternetAddress('255.255.255.255'), 9);
      }
      await Future<void>.delayed(const Duration(milliseconds: 100));
      s.close();
    } catch (_) {}
  }

  void close() => client.close(force: true);
}
