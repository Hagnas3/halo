import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'live_session.dart';
import 'pc_link.dart';

/// One live view of the PC: frames in, input out.
class RemoteSession extends LiveSession {
  RemoteSession(this.link);
  final PcLink link;
  DateTime _lastMove = DateTime(0);

  /// The PC's own pointer. Null until it arrives, or if it can't be read.
  ({ui.Image image, ui.Size size, ui.Offset hot})? pointer;
  bool pointerHidden = false;
  int _shapes = 0;
  ui.Offset cursor = const ui.Offset(.5, .5);
  int monitor = 0, monitors = 1, maxWidth = 1600;

  @override
  Future<WebSocket> connect() => link.stream('/v1/ws');

  @override
  void onOpen() => _view();

  @override
  void onMessage(Map<String, dynamic> m) {
    switch (m['t']) {
      case 'cur':
        // Our own moves are drawn at once, so ignore their echo.
        if (DateTime.now().difference(_lastMove) > const Duration(milliseconds: 300)) {
          cursor = ui.Offset((m['x'] as num).toDouble(), (m['y'] as num).toDouble());
        }
      case 'shape':
        pointerHidden = m['hidden'] == true;
        if (m['png'] != null) _decodePointer(m);
      case 'info':
        screen = ui.Size((m['w'] as num).toDouble(), (m['h'] as num).toDouble());
        monitor = m['mon'];
        monitors = m['monitors'];
      case 'err':
        problem = m['s'];
    }
  }

  Future<void> _decodePointer(Map<String, dynamic> m) async {
    final turn = ++_shapes;
    try {
      final codec = await ui.instantiateImageCodec(base64Decode(m['png']));
      final img = (await codec.getNextFrame()).image;
      codec.dispose();
      if (closed || turn != _shapes) return img.dispose();
      final old = pointer;
      double d(String k) => (m[k] as num).toDouble();
      pointer = (image: img, size: ui.Size(d('w'), d('h')), hot: ui.Offset(d('hx'), d('hy')));
      old?.image.dispose();
      notifyListeners();
    } catch (_) {}
  }

  void _view() => send({'t': 'view', 'maxw': maxWidth, 'mon': monitor});

  void setView({int? mon, int? width}) {
    monitor = mon ?? monitor;
    maxWidth = width ?? maxWidth;
    _view();
    notifyListeners();
  }

  void moveTo(ui.Offset p) {
    cursor = ui.Offset(p.dx.clamp(0, 1), p.dy.clamp(0, 1));
    _lastMove = DateTime.now();
    send({'t': 'move', 'x': cursor.dx, 'y': cursor.dy});
    notifyListeners();
  }

  void button(String b, bool down) => send({'t': 'btn', 'b': b, 'd': down});
  void click(String b) {
    button(b, true);
    button(b, false);
  }

  void wheel(double dx, double dy) => send({'t': 'wheel', 'x': dx.roundToDouble(), 'y': dy.roundToDouble()});
  void text(String s) => send({'t': 'text', 's': s});
  void combo(List<String> keys) => send({'t': 'combo', 'k': keys});
  void hold(String key, bool down) => send({'t': 'key', 'k': [key], 'd': down});

  @override
  void dispose() {
    pointer?.image.dispose();
    super.dispose();
  }
}
