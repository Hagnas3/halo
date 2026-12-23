import 'dart:convert';

/// Everything the app needs to reach one PC. It comes from the pairing code.
class Pairing {
  Pairing({required this.id, required this.name, required this.addrs, required this.port, required this.fingerprint, required this.token, required this.macs, this.power, this.label});
  final String id, name, fingerprint;
  String token;

  /// The name the user gave this PC. [name] stays what the PC calls itself.
  String? label;
  String get shown => label ?? name;
  List<String> addrs;
  final int port;
  final List<String> macs;
  PowerSwitch? power;

  static Pairing? parse(String code) {
    try {
      final c = code.trim().replaceAll(RegExp(r'\s'), '');
      if (!c.startsWith('halo:')) return null;
      return fromJson(jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(c.substring(5))))));
    } catch (_) {
      return null;
    }
  }

  static Pairing? fromJson(dynamic j) {
    final hex64 = RegExp(r'^[0-9a-f]{64}$');
    if (j is! Map || j['v'] != 1 || !hex64.hasMatch(j['f']) || !hex64.hasMatch(j['t'])) return null;
    return Pairing(
      id: j['id'], name: j['n'], port: j['p'], fingerprint: j['f'], token: j['t'],
      addrs: [...?(j['a'] as List?)?.cast<String>()],
      macs: [...?(j['m'] as List?)?.cast<String>()],
      power: PowerSwitch.fromJson(j['e']),
      label: j['l'],
    );
  }

  Map<String, dynamic> toJson() => {
        'v': 1, 'id': id, 'n': name, 'a': addrs, 'p': port, 'f': fingerprint, 't': token, 'm': macs,
        'e': ?power?.toJson(),
        'l': ?label,
      };
}

class PowerSwitch {
  PowerSwitch({required this.id, required this.key, required this.broker, required this.button});
  final String id, key, broker;
  final bool button;

  static PowerSwitch? fromJson(dynamic e) => e is Map ? PowerSwitch(id: e['i'], key: e['k'], broker: e['b'], button: e['w'] == 'button') : null;
  Map<String, String> toJson() => {'i': id, 'k': key, 'b': broker, 'w': button ? 'button' : 'wol'};
}
