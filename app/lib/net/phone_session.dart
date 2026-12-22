import 'dart:io';
import 'dart:ui' as ui;

import 'live_session.dart';
import 'pc_link.dart';

/// The phone that shares its screen with this PC: frames in, touches out.
class PhoneSession extends LiveSession {
  PhoneSession(this.link);
  final PcLink link;

  /// Whether the phone lets this PC touch it. Null until the phone has said.
  bool? control;

  @override
  Future<WebSocket> connect() => link.stream('/v1/phone/view');

  @override
  void onLost() => problem = 'Your phone stopped sharing.';

  @override
  void onMessage(Map<String, dynamic> m) {
    if (m['t'] != 'info') return;
    screen = ui.Size((m['w'] as num).toDouble(), (m['h'] as num).toDouble());
    control = m['control'] == true;
  }

  void touch(String step, ui.Offset p) => send({'t': step, 'x': p.dx, 'y': p.dy});
  void wheel(ui.Offset p, double dy) => send({'t': 'wheel', 'x': p.dx, 'y': p.dy, 'dy': dy});
  void text(String s) => send({'t': 'text', 's': s});
  void key(String k) => send({'t': 'key', 'k': k});
}
