import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/net/switch_link.dart';

void main() {
  final hex = 'ab' * 32;
  Map<String, dynamic> code() => {'v': 1, 'id': 'x', 'n': 'PC', 'a': ['10.0.0.2'], 'p': 47800, 'f': hex, 't': hex, 'm': ['a1:b2:c3:d4:e5:f6'], 'e': {'i': 'e1', 'k': 'k', 'b': 'h:8883', 'w': 'button'}};
  String wrap(Object j) => 'halo:${base64Url.encode(utf8.encode(jsonEncode(j))).replaceAll('=', '')}';

  test('signs commands exactly like the firmware checks them', () {
    // Same line as the vector printed by firmware/test/protocol_test.cpp.
    expect(signLine('00ff', 'cmd|on|1800000000|0011223344556677'),
        'cmd|on|1800000000|0011223344556677|c7e943cfcb9bf5b1621fcbbe454ab71258ff361669f051652efa829196173df1');
  });

  test('ignores state lines that are forged or malformed', () {
    final ok = signLine('k', 'state|done|1800000000|abc');
    expect(readState('k', ok), (what: 'done', time: 1800000000, nonce: 'abc'));
    expect(readState('other', ok), isNull);
    expect(readState('k', ok.replaceFirst('done', 'fail')), isNull);
    expect(readState('k', signLine('k', 'cmd|on|1800000000|abc')), isNull);
    expect(readState('k', ''), isNull);
  });

  test('reads a pairing code, even with line breaks in it', () {
    final c = wrap(code());
    final p = Pairing.parse('  ${c.substring(0, 40)}\n${c.substring(40)} ')!;
    expect(p.power!.button, true);
    expect(Pairing.fromJson(jsonDecode(jsonEncode(p)))!.toJson(), p.toJson());
  });

  test('rejects codes that are cut short or not from Halo', () {
    final c = wrap(code());
    for (final bad in ['', 'halo:', 'https://x', c.substring(0, c.length - 30), wrap(code()..['f'] = 'short'), wrap([1])]) {
      expect(Pairing.parse(bad), isNull, reason: bad);
    }
  });
}
