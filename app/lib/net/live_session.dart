import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';

/// A live picture from another device, over a connection that repairs itself.
abstract class LiveSession extends ChangeNotifier {
  WebSocket? _ws;
  Timer? _retry;
  bool _closed = false, _decoding = false;
  Uint8List? _next;

  ui.Image? frame;
  ui.Size screen = const ui.Size(16, 9);
  bool live = false;
  String? problem;

  @protected
  bool get closed => _closed;

  @protected
  Future<WebSocket> connect();
  @protected
  void onOpen() {}
  @protected
  void onLost() {}
  @protected
  void onMessage(Map<String, dynamic> m);

  Future<void> open() async {
    try {
      final ws = await connect();
      if (_closed) {
        await ws.close();
        return;
      }
      _ws = ws..pingInterval = const Duration(seconds: 5);
      live = true;
      problem = null;
      onOpen();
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
    onLost();
    notifyListeners();
    _retry = Timer(const Duration(seconds: 2), open);
  }

  void _onData(dynamic d) {
    if (d is String) {
      onMessage(jsonDecode(d) as Map<String, dynamic>);
      notifyListeners();
    } else if (d is Uint8List) {
      // Only the newest frame matters, but the sender counts the skipped ones too.
      if (_next case final skipped?) send({'t': 'ack', 'seq': ByteData.sublistView(skipped).getUint32(0)});
      _next = d;
      if (!_decoding) _decode();
    }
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
      send({'t': 'ack', 'seq': seq});
    }
    _decoding = false;
  }

  @protected
  void send(Map<String, dynamic> m) => _ws?.add(jsonEncode(m));

  @override
  void dispose() {
    _closed = true;
    _retry?.cancel();
    _ws?.close();
    frame?.dispose();
    super.dispose();
  }
}
