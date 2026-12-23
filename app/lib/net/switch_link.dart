import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:mqtt_client/mqtt_client.dart';
import 'package:mqtt_client/mqtt_server_client.dart';

import 'pairing.dart';

String signLine(String key, String body) => '$body|${Hmac(sha256, utf8.encode(key)).convert(utf8.encode(body))}';

/// A state line from the microcontroller, or null if it wasn't signed with our key.
({String what, int time, String nonce})? readState(String key, String line) {
  final cut = line.lastIndexOf('|');
  if (cut < 0 || signLine(key, line.substring(0, cut)) != line) return null;
  final p = line.substring(0, cut).split('|');
  if (p.length != 4 || p[0] != 'state') return null;
  return (what: p[1], time: int.tryParse(p[2]) ?? 0, nonce: p[3]);
}

/// Reaches the microcontroller through an MQTT broker, so it works away from home.
class SwitchLink extends ChangeNotifier {
  SwitchLink(this.sw);
  final PowerSwitch sw;
  MqttServerClient? _c;
  Timer? _retry, _stale;
  DateTime? _seen;
  bool _closed = false;
  final _waiting = <String, Completer<String>>{};

  bool get online => _seen != null && DateTime.now().difference(_seen!) < const Duration(seconds: 80);

  Future<void> connect() async {
    if (_closed || _c != null) return;
    final i = sw.broker.lastIndexOf(':');
    final host = i < 0 ? sw.broker : sw.broker.substring(0, i);
    final port = i < 0 ? 8883 : int.parse(sw.broker.substring(i + 1));
    final c = _c = MqttServerClient.withPort(host, 'halo-app-${_hex(8)}', port, maxConnectionAttempts: 1)
      ..secure = port != 1883
      ..keepAlivePeriod = 30
      ..connectTimeoutPeriod = 8000
      ..logging(on: false)
      ..onDisconnected = _dropped;
    try {
      await c.connect();
      if (_closed) return c.disconnect();
      c.updates?.listen((batch) {
        for (final m in batch) {
          final p = m.payload;
          if (p is MqttPublishMessage) _onState(utf8.decode(p.payload.message, allowMalformed: true));
        }
      });
      c.subscribe('halo/${sw.id}/state', MqttQos.atLeastOnce);
    } catch (_) {
      _dropped();
    }
  }

  void _dropped() {
    _c = null;
    if (_closed) return;
    _retry?.cancel();
    _retry = Timer(const Duration(seconds: 5), connect);
  }

  void _onState(String line) {
    final s = readState(sw.key, line);
    if (s == null) return;
    final at = DateTime.fromMillisecondsSinceEpoch(s.time * 1000);
    if (_seen == null || at.isAfter(_seen!)) _seen = at;
    _waiting.remove(s.nonce)?.complete(s.what);
    _stale?.cancel();
    _stale = Timer(const Duration(seconds: 81), notifyListeners);
    notifyListeners();
  }

  /// Returns done, already, fail, or silent when nothing answered.
  Future<String> send(String action) async {
    final until = DateTime.now().add(const Duration(seconds: 10));
    while (_c?.connectionStatus?.state != MqttConnectionState.connected) {
      if (_closed || DateTime.now().isAfter(until)) return 'silent';
      unawaited(connect());
      await Future<void>.delayed(const Duration(milliseconds: 200));
    }
    final nonce = _hex(8);
    final line = signLine(sw.key, 'cmd|$action|${DateTime.now().millisecondsSinceEpoch ~/ 1000}|$nonce');
    final done = _waiting[nonce] = Completer<String>();
    _c!.publishMessage('halo/${sw.id}/cmd', MqttQos.atLeastOnce, MqttClientPayloadBuilder().addUTF8String(line).payload!);
    return done.future.timeout(const Duration(seconds: 12), onTimeout: () {
      _waiting.remove(nonce);
      return 'silent';
    });
  }

  static String _hex(int bytes) {
    final r = Random.secure();
    return [for (var i = 0; i < bytes; i++) r.nextInt(256).toRadixString(16).padLeft(2, '0')].join();
  }

  @override
  void dispose() {
    _closed = true;
    _retry?.cancel();
    _stale?.cancel();
    _c?.disconnect();
    super.dispose();
  }
}
