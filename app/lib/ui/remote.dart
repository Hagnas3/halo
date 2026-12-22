import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../motion.dart';
import '../net/remote_session.dart';
import '../store.dart';
import '../theme.dart';

@visibleForTesting
bool? phoneOverride;
bool get _phone => phoneOverride ?? (Platform.isAndroid || Platform.isIOS);

/// The PC's screen, full size. Fingers work like a laptop trackpad, or touch
/// the screen directly. A real mouse and keyboard pass straight through.
class RemoteView extends StatefulWidget {
  const RemoteView(this.pc, {super.key});
  final Pc pc;

  static Route<void> route(Pc s) => PageRouteBuilder(
        transitionDuration: kCalm,
        reverseTransitionDuration: const Duration(milliseconds: 320),
        pageBuilder: (_, _, _) => RemoteView(s),
        transitionsBuilder: (c, a, _, w) {
          final e = CurvedAnimation(parent: a, curve: kEase, reverseCurve: Curves.easeIn);
          return FadeTransition(opacity: e, child: ScaleTransition(scale: Tween(begin: stillMotion(c) ? 1.0 : .94, end: 1.0).animate(e), child: w));
        },
      );

  @override
  State<RemoteView> createState() => _RemoteViewState();
}

class _RemoteViewState extends State<RemoteView> {
  late final RemoteSession s = RemoteSession(widget.pc.link)..open();
  final _keys = FocusNode(), _typeFocus = FocusNode();
  final _type = TextEditingController(text: _blank);
  bool _direct = !_phone, _typing = false;
  String _hint = '';
  bool _hintOn = false;
  Timer? _hintOff;

  void _say(String text) {
    _hintOff?.cancel();
    _hintOff = Timer(const Duration(seconds: 6), () => setState(() => _hintOn = false));
    setState(() {
      _hint = text;
      _hintOn = true;
    });
  }

  String get _touchHelp => _direct ? 'Tap to click. Hold for a right click.' : 'Slide to move, tap to click. Two fingers scroll, pinch zooms.';
  final Set<String> _sticky = {};

  // Two invisible characters, so a backspace on the phone always has
  // something to delete and can be noticed.
  static const _blank = '\u200b\u200b';

  double _zoom = 1;
  Offset _center = const Offset(.5, .5); // the point of the PC screen in the middle
  Size _area = Size.zero;

  @override
  void initState() {
    super.initState();
    if (_phone) {
      _say(_touchHelp);
      WakelockPlus.enable().ignore();
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    }
  }

  @override
  void dispose() {
    if (_phone) {
      WakelockPlus.disable().ignore();
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    }
    _press?.cancel();
    _hintOff?.cancel();
    s.dispose();
    _keys.dispose();
    _typeFocus.dispose();
    _type.dispose();
    super.dispose();
  }

  // Geometry: where the PC screen sits in this view.

  Rect get _rect {
    final k = min(_area.width / s.screen.width, _area.height / s.screen.height) * _zoom;
    final w = s.screen.width * k, h = s.screen.height * k;
    double place(double full, double view, double c) => full <= view ? (view - full) / 2 : (view / 2 - c * full).clamp(view - full, 0.0);
    return Rect.fromLTWH(place(w, _area.width, _center.dx), place(h, _area.height, _center.dy), w, h);
  }

  Offset _toPc(Offset p) {
    final r = _rect;
    return Offset((p.dx - r.left) / r.width, (p.dy - r.top) / r.height);
  }

  void _follow() {
    if (_zoom <= 1) return;
    // Move the view only when the pointer nears its edge.
    final r = _rect, c = Offset(r.left + s.cursor.dx * r.width, r.top + s.cursor.dy * r.height);
    final mx = _area.width * .22, my = _area.height * .22;
    final dx = c.dx < mx ? c.dx - mx : max(0.0, c.dx - (_area.width - mx));
    final dy = c.dy < my ? c.dy - my : max(0.0, c.dy - (_area.height - my));
    if (dx == 0 && dy == 0) return;
    final mid = _toPc(_area.center(Offset.zero));
    _center = Offset((mid.dx + dx / r.width).clamp(0, 1), (mid.dy + dy / r.height).clamp(0, 1));
  }

  // Touch.

  final Map<int, Offset> _down = {}, _start = {};
  DateTime _touchAt = DateTime(0), _tapAt = DateTime(0);
  Timer? _press;
  int _most = 0;
  bool _moved = false, _drag = false, _used = false;
  double _spread = 0, _zoomFrom = 1, _scrollX = 0, _scrollY = 0;
  int _pair = 0; // two fingers: 0 undecided, 1 scroll, 2 zoom

  void _onDown(PointerDownEvent e) {
    if (e.kind == PointerDeviceKind.mouse) {
      _keys.requestFocus();
      s.moveTo(_toPc(e.localPosition));
      _mouse(e.buttons);
      return;
    }
    if (_down.isEmpty) {
      _touchAt = DateTime.now();
      _most = 0;
      _moved = _drag = _used = false;
      if (_direct) s.moveTo(_toPc(e.localPosition));
      _press = Timer(const Duration(milliseconds: 520), () {
        if (_moved || _down.length != 1) return;
        _used = true;
        HapticFeedback.mediumImpact();
        s.click('r');
      });
    }
    _down[e.pointer] = _start[e.pointer] = e.localPosition;
    _most = max(_most, _down.length);
    if (_down.length == 2) {
      _press?.cancel();
      _pair = 0;
      final p = _down.values.toList();
      _spread = (p[0] - p[1]).distance;
      _zoomFrom = _zoom;
      _scrollX = _scrollY = 0;
    }
  }

  void _onMove(PointerMoveEvent e) {
    if (e.kind == PointerDeviceKind.mouse) {
      s.moveTo(_toPc(e.localPosition));
      _mouse(e.buttons);
      return;
    }
    if (!_down.containsKey(e.pointer)) return;
    _down[e.pointer] = e.localPosition;
    if (!_moved && (e.localPosition - _start[e.pointer]!).distance > 8) {
      _moved = true;
      _press?.cancel();
      // Tap, then touch again and move: drag, like a laptop trackpad.
      if (_most == 1 && !_used && (_direct || _touchAt.difference(_tapAt) < const Duration(milliseconds: 280))) {
        _drag = true;
        s.button('l', true);
      }
    }
    if (!_moved || _used) return;
    if (_down.length == 1 && _most == 1) {
      if (_direct) {
        s.moveTo(_toPc(e.localPosition));
      } else {
        // Slow moves are precise, fast ones cross the screen.
        final speed = e.delta.distance, gain = 1.1 + min(speed / 9, 1.9);
        final base = min(_area.width / s.screen.width, _area.height / s.screen.height);
        final unit = max(base * _zoom, .32);
        s.moveTo(s.cursor + Offset(e.delta.dx * gain / unit / s.screen.width, e.delta.dy * gain / unit / s.screen.height));
      }
      setState(_follow);
    } else if (_down.length == 2) {
      final p = _down.values.toList(), d = (p[0] - p[1]).distance;
      if (_pair == 0) {
        final slid = _down.keys.map((k) => (_down[k]! - _start[k]!).distance).reduce(min);
        if ((d - _spread).abs() > 28) {
          _pair = 2;
        } else if (slid > 10) {
          _pair = 1;
        }
      }
      if (_pair == 2 && _spread > 0) {
        final mid = _toPc((p[0] + p[1]) / 2);
        setState(() {
          _zoom = (_zoomFrom * d / _spread).clamp(1.0, 6.0);
          _center = Offset.lerp(_toPc(_area.center(Offset.zero)), mid, _zoom > 1 ? .06 : 0)!;
        });
      } else if (_pair == 1) {
        _scrollX -= e.delta.dx * 1.6;
        _scrollY += e.delta.dy * 1.6;
        if (_scrollX.abs() + _scrollY.abs() >= 12) {
          s.wheel(_scrollX, _scrollY);
          _scrollX = _scrollY = 0;
        }
      }
    }
  }

  void _onUp(PointerEvent e) {
    if (e.kind == PointerDeviceKind.mouse) {
      _mouse(0);
      return;
    }
    _down.remove(e.pointer);
    _start.remove(e.pointer);
    if (_down.isNotEmpty) return;
    _press?.cancel();
    if (_drag) {
      s.button('l', false);
    } else if (!_moved && !_used && e is PointerUpEvent) {
      if (_most == 1) {
        s.click('l');
        _tapAt = DateTime.now();
      } else if (_most == 2) {
        s.click('r');
      }
    }
  }

  int _buttons = 0;
  void _mouse(int now) {
    for (final (bit, b) in [(kPrimaryMouseButton, 'l'), (kSecondaryMouseButton, 'r'), (kMiddleMouseButton, 'm')]) {
      if ((now ^ _buttons) & bit != 0) s.button(b, now & bit != 0);
    }
    _buttons = now;
  }

  // Keyboard.

  void _onType(String v) {
    if (_type.value.composing.isValid && !_type.value.composing.isCollapsed && v.length > _blank.length) return;
    if (v.length < _blank.length) {
      _key('backspace');
    } else if (v != _blank) {
      final text = v.replaceAll('\u200b', '');
      if (_sticky.isNotEmpty && text.length == 1 && RegExp(r'[a-zA-Z0-9]').hasMatch(text)) {
        _key(text.toLowerCase());
      } else {
        s.text(text);
      }
    }
    _type.value = const TextEditingValue(text: _blank, selection: TextSelection.collapsed(offset: 2));
  }

  void _key(String k) {
    s.combo([..._sticky, k]);
    if (_sticky.isNotEmpty) setState(_sticky.clear);
  }

  static final _named = {
    LogicalKeyboardKey.enter: 'enter', LogicalKeyboardKey.numpadEnter: 'enter', LogicalKeyboardKey.escape: 'esc', LogicalKeyboardKey.backspace: 'backspace',
    LogicalKeyboardKey.tab: 'tab', LogicalKeyboardKey.space: 'space', LogicalKeyboardKey.delete: 'delete', LogicalKeyboardKey.insert: 'insert',
    LogicalKeyboardKey.home: 'home', LogicalKeyboardKey.end: 'end', LogicalKeyboardKey.pageUp: 'pageup', LogicalKeyboardKey.pageDown: 'pagedown',
    LogicalKeyboardKey.arrowLeft: 'left', LogicalKeyboardKey.arrowRight: 'right', LogicalKeyboardKey.arrowUp: 'up', LogicalKeyboardKey.arrowDown: 'down',
    LogicalKeyboardKey.shiftLeft: 'shift', LogicalKeyboardKey.shiftRight: 'shift', LogicalKeyboardKey.controlLeft: 'ctrl', LogicalKeyboardKey.controlRight: 'ctrl',
    LogicalKeyboardKey.altLeft: 'alt', LogicalKeyboardKey.metaLeft: 'win', LogicalKeyboardKey.metaRight: 'win',
  };

  KeyEventResult _onKey(FocusNode _, KeyEvent e) {
    if (_typeFocus.hasFocus) return KeyEventResult.ignored;
    final label = e.logicalKey.keyLabel.toLowerCase();
    final name = _named[e.logicalKey] ?? (RegExp(r'^([a-z0-9]|f[0-9]{1,2})$').hasMatch(label) ? label : null);
    if (name != null) {
      s.hold(name, e is! KeyUpEvent);
    } else if (e is! KeyUpEvent && e.character != null) {
      s.text(e.character!);
    }
    return KeyEventResult.handled;
  }

  void _toggleTyping() {
    setState(() => _typing = !_typing);
    _typing ? _typeFocus.requestFocus() : _typeFocus.unfocus();
  }

  @override
  Widget build(BuildContext context) {
    final t = Tone.dark;
    return Theme(
      data: haloTheme(Brightness.dark),
      child: Scaffold(
        backgroundColor: Colors.black,
        body: Builder(
          builder: (context) => Column(children: [
            Expanded(
              child: LayoutBuilder(builder: (context, box) {
                _area = box.biggest;
                return ListenableBuilder(
                  listenable: s,
                  builder: (context, _) => Stack(fit: StackFit.expand, children: [
                    Focus(
                      focusNode: _keys,
                      autofocus: !_phone,
                      onKeyEvent: _onKey,
                      child: MouseRegion(
                        cursor: s.live && !_phone ? SystemMouseCursors.none : MouseCursor.defer,
                        child: Listener(
                          behavior: HitTestBehavior.opaque,
                          onPointerDown: _onDown,
                          onPointerMove: _onMove,
                          onPointerUp: _onUp,
                          onPointerCancel: _onUp,
                          onPointerHover: (e) => s.moveTo(_toPc(e.localPosition)),
                          onPointerSignal: (e) {
                            if (e is PointerScrollEvent) s.wheel(e.scrollDelta.dx, -e.scrollDelta.dy * 1.2);
                          },
                          child: CustomPaint(painter: _ScreenPainter(s, _rect), size: Size.infinite),
                        ),
                      ),
                    ),
                    IgnorePointer(
                      child: AnimatedOpacity(
                        duration: kCalm,
                        opacity: s.live && s.frame != null && s.problem == null ? 0 : 1,
                        child: Container(
                          color: Colors.black.withValues(alpha: s.frame == null ? 1 : .6),
                          alignment: Alignment.center,
                          padding: const EdgeInsets.all(32),
                          child: MorphText(s.problem ?? (s.frame == null ? 'Connecting' : 'Reconnecting'), style: Type.title(context), align: TextAlign.center),
                        ),
                      ),
                    ),
                    SafeArea(child: Align(alignment: Alignment.topCenter, child: Padding(padding: const EdgeInsets.all(12), child: _bar(context, t)))),
                    IgnorePointer(
                      child: AnimatedOpacity(
                        duration: kCalm,
                        opacity: _hintOn && s.frame != null ? 1 : 0,
                        child: Align(
                          alignment: Alignment.bottomCenter,
                          child: Padding(
                            padding: const EdgeInsets.all(28),
                            child: DecoratedBox(
                              decoration: BoxDecoration(color: t.raised.withValues(alpha: .92), borderRadius: BorderRadius.circular(16)),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                                child: Text(_hint, style: Type.note(context).copyWith(color: t.ink), textAlign: TextAlign.center),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    // The phone's keyboard needs a real field to type into.
                    if (_phone)
                      Positioned(
                        left: 0, bottom: 0, width: 1, height: 1,
                        child: Opacity(
                          opacity: 0,
                          child: TextField(
                            controller: _type, focusNode: _typeFocus, onChanged: _onType, autocorrect: false, enableSuggestions: false,
                            keyboardType: TextInputType.visiblePassword, textInputAction: TextInputAction.newline, onEditingComplete: () => _key('enter')),
                        ),
                      ),
                  ]),
                );
              }),
            ),
            AnimatedSize(duration: kQuick, curve: kEase, alignment: Alignment.topCenter, child: _typing ? _keyRow(context, t) : const SizedBox(width: double.infinity)),
          ]),
        ),
      ),
    );
  }

  Widget _tool(IconData i, String label, VoidCallback tap, {bool on = false}) => Tooltip(
        message: label,
        child: Press(
          label: label,
          onTap: tap,
          child: SizedBox.square(dimension: 46, child: Icon(i, size: 21, color: on ? Tone.dark.lamp : Tone.dark.ink)),
        ),
      );

  Widget _bar(BuildContext context, Tone t) => DecoratedBox(
        decoration: BoxDecoration(color: t.raised.withValues(alpha: .92), borderRadius: BorderRadius.circular(18), border: Border.all(color: t.line)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          _tool(Icons.close, 'Close', () => Navigator.of(context).pop()),
          _tool(Icons.keyboard_outlined, 'Keyboard', _toggleTyping, on: _typing),
          if (_phone) _tool(_direct ? Icons.touch_app_outlined : Icons.mouse_outlined, _direct ? 'Touch the screen' : 'Trackpad', () {
            _direct = !_direct;
            _say(_touchHelp);
          }),
          if (s.monitors > 1) _tool(Icons.monitor, 'Next screen', () => s.setView(mon: (s.monitor + 1) % s.monitors)),
          Press(
            label: 'Sharp picture',
            onTap: () {
              final sharp = s.maxWidth <= 1600;
              s.setView(width: sharp ? 3840 : 1600);
              _say(sharp ? 'Sharp: full resolution. Best on fast Wi-Fi.' : 'Smooth: smaller picture, quicker response.');
            },
            child: Container(
              height: 46,
              padding: const EdgeInsets.only(left: 6, right: 16),
              alignment: Alignment.center,
              child: MorphText(s.maxWidth > 1600 ? 'Sharp' : 'Smooth', style: Type.label(context).copyWith(fontSize: 14, color: t.ink)),
            ),
          ),
        ]),
      );

  Widget _keyRow(BuildContext context, Tone t) {
    Widget cap(String text, VoidCallback tap, {bool on = false}) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 3),
          child: Press(
            onTap: tap,
            child: AnimatedContainer(
              duration: kQuick,
              constraints: const BoxConstraints(minWidth: 46, minHeight: 42),
              padding: const EdgeInsets.symmetric(horizontal: 12),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: on ? t.lamp : t.raised, borderRadius: BorderRadius.circular(12)),
              child: Text(text, style: Type.label(context).copyWith(fontSize: 14, color: on ? t.onLamp : t.ink)),
            ),
          ),
        );
    return Container(
      color: t.bg,
      height: 58,
      width: double.infinity,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
        children: [
          for (final m in const ['ctrl', 'alt', 'shift', 'win'])
            cap(m[0].toUpperCase() + m.substring(1), () => setState(() => _sticky.contains(m) ? _sticky.remove(m) : _sticky.add(m)), on: _sticky.contains(m)),
          for (final (name, k) in const [('Esc', 'esc'), ('Tab', 'tab'), ('←', 'left'), ('↑', 'up'), ('↓', 'down'), ('→', 'right'), ('Del', 'delete'), ('Home', 'home'), ('End', 'end'), ('PgUp', 'pageup'), ('PgDn', 'pagedown'), ('F5', 'f5'), ('F11', 'f11')])
            cap(name, () => _key(k)),
          cap('Start', () => s.combo(['win'])),
          cap('Task Manager', () => s.combo(['ctrl', 'shift', 'esc'])),
        ],
      ),
    );
  }
}

class _ScreenPainter extends CustomPainter {
  _ScreenPainter(this.s, this.rect) : super(repaint: s);
  final RemoteSession s;
  final Rect rect;

  @override
  void paint(Canvas canvas, Size size) {
    final img = s.frame;
    if (img == null) return;
    canvas.clipRect(Offset.zero & size);
    canvas.drawImageRect(img, Offset.zero & Size(img.width.toDouble(), img.height.toDouble()), rect, Paint()..filterQuality = FilterQuality.medium);
    if (s.pointerHidden) return;
    // The pointer is part of the PC's screen, so it scales with it.
    final k = rect.width / s.screen.width;
    canvas.translate(rect.left + s.cursor.dx * rect.width, rect.top + s.cursor.dy * rect.height);
    canvas.scale(k);
    if (s.pointer case final p?) {
      canvas.drawImageRect(p.image, Offset.zero & Size(p.image.width.toDouble(), p.image.height.toDouble()), -p.hot & p.size, Paint()..filterQuality = FilterQuality.medium);
      return;
    }
    final arrow = Path()
      ..lineTo(0, 17)
      ..lineTo(4.2, 13.2)
      ..lineTo(7.2, 19.8)
      ..lineTo(10, 18.5)
      ..lineTo(7.1, 12.1)
      ..lineTo(12.5, 11.7)
      ..close();
    canvas.drawPath(arrow, Paint()..color = Colors.white);
    canvas.drawPath(arrow, Paint()..style = PaintingStyle.stroke..strokeWidth = 1.2..strokeJoin = StrokeJoin.round..color = Colors.black);
  }

  @override
  bool shouldRepaint(_ScreenPainter o) => o.rect != rect;
}
