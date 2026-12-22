import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';

import 'pc_link.dart';

/// One live view of the PC: frames in, input out.
class RemoteSession extends ChangeNotifier {
  RemoteSession(this.link);
  final PcLink link;
  WebSocket? _ws;
  Timer? _retry;
  bool _closed = false, _decoding = false;
  Uint8List? _next;
  DateTime _lastMove = DateTime(0);

  ui.Image? frame;

  /// The PC's own pointer. Null until it arrives, or if it can't be read.
  ({ui.Image image, ui.Size size, ui.Offset hot})? pointer;
  bool pointerHidden = false;
  int _shapes = 0;
  ui.Offset cursor = const ui.Offset(.5, .5);
  ui.Size screen = const ui.Size(16, 9);
  int monitor = 0, monitors = 1, maxWidth = 1600;
  bool live = false;
  String? problem;

  Future<void> open() async {
    try {
      final ws = await link.stream();
      if (_closed) {
        await ws.close();
        return;
      }
      _ws = ws..pingInterval = const Duration(seconds: 5);
      live = true;
      problem = null;
      _view();
      notifyListeners();
      ws.listen(_onData, onDone: _lost, onError: (_) => _lost(), cancelOnError: true);
    } catch (_) {
      _lost();
    }
  }

  void _lost() {
    if (_closed || (_retry?.isActive ?? false)) return;
    _next = null;
    _ws = null;
    live = false;
    notifyListeners();
    _retry = Timer(const Duration(seconds: 2), open);
  }

  void _onData(dynamic d) {
    if (d is String) {
      final m = jsonDecode(d) as Map<String, dynamic>;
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
      notifyListeners();
    } else if (d is Uint8List) {
      // Only the newest frame matters, but the PC counts the skipped ones too.
      if (_next case final skipped?) _send({'t': 'ack', 'seq': ByteData.sublistView(skipped).getUint32(0)});
      _next = d;
      if (!_decoding) _decode();
    }
  }

  Future<void> _decodePointer(Map<String, dynamic> m) async {
    final turn = ++_shapes;
    try {
      final codec = await ui.instantiateImageCodec(base64Decode(m['png']));
      final img = (await codec.getNextFrame()).image;
      codec.dispose();
      if (_closed || turn != _shapes) return img.dispose();
      final old = pointer;
      double d(String k) => (m[k] as num).toDouble();
      pointer = (image: img, size: ui.Size(d('w'), d('h')), hot: ui.Offset(d('hx'), d('hy')));
      old?.image.dispose();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> _decode() async {
    _decoding = true;
    while (_next != null && !_closed) {
      final d = _next!;
      _next = null;
      final seq = ByteData.sublistView(d).getUint32(0);
      try {
        final codec = await ui.instantiateImageCodec(Uint8List.sublistView(d, 8));
        final img = (await codec.getNextFrame()).image;
        codec.dispose();
        if (_closed) {
          img.dispose();
          break;
        }
        final old = frame;
        frame = img;
        problem = null;
        old?.dispose();
        notifyListeners();
      } catch (_) {}
      _send({'t': 'ack', 'seq': seq});
    }
    _decoding = false;
  }

  void _send(Map<String, dynamic> m) => _ws?.add(jsonEncode(m));
  void _view() => _send({'t': 'view', 'maxw': maxWidth, 'mon': monitor});

  void setView({int? mon, int? width}) {
    monitor = mon ?? monitor;
    maxWidth = width ?? maxWidth;
    _view();
    notifyListeners();
  }

  void moveTo(ui.Offset p) {
    cursor = ui.Offset(p.dx.clamp(0, 1), p.dy.clamp(0, 1));
    _lastMove = DateTime.now();
    _send({'t': 'move', 'x': cursor.dx, 'y': cursor.dy});
    notifyListeners();
  }

  void button(String b, bool down) => _send({'t': 'btn', 'b': b, 'd': down});
  void click(String b) {
    button(b, true);
    button(b, false);
  }

  void wheel(double dx, double dy) => _send({'t': 'wheel', 'x': dx.roundToDouble(), 'y': dy.roundToDouble()});
  void text(String s) => _send({'t': 'text', 's': s});
  void combo(List<String> keys) => _send({'t': 'combo', 'k': keys});
  void hold(String key, bool down) => _send({'t': 'key', 'k': [key], 'd': down});

  @override
  void dispose() {
    _closed = true;
    _retry?.cancel();
    _ws?.close();
    frame?.dispose();
    pointer?.image.dispose();
    super.dispose();
  }
}
