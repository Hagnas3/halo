import 'dart:async';
import 'dart:math';

import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../host.dart';
import '../motion.dart';
import '../net/pc_link.dart';
import '../net/phone_session.dart';
import '../theme.dart';

String phoneNote(HostModel h) => !h.checked
    ? 'Checking'
    : h.link == null
        ? 'Set up this PC in Settings first'
        : h.old
            ? 'Finish the update first'
            : 'See and control your phone';

/// On the desktop: waits for a phone that shares its screen.
class PhoneView extends StatefulWidget {
  const PhoneView(this.host, {super.key});
  final HostModel host;

  @override
  State<PhoneView> createState() => _PhoneViewState();
}

class _PhoneViewState extends State<PhoneView> {
  Timer? _poll;
  String _phone = '';

  @override
  void initState() {
    super.initState();
    _look();
  }

  Future<void> _look() async {
    Map<String, dynamic>? s;
    try {
      s = await widget.host.link?.status();
    } on NotPaired {
      await widget.host.load(); // the key changed
    }
    if (!mounted) return;
    setState(() => _phone = s?['phone'] as String? ?? '');
    _poll = Timer(const Duration(seconds: 2), _look);
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.host,
        builder: (context, _) {
          final h = widget.host, ready = h.link != null && !h.old, on = ready && _phone.isNotEmpty;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            SizedBox(width: double.infinity, child: MorphText(on ? _phone : 'Phone control', style: Type.state(context))),
            const SizedBox(height: 10),
            MorphText(
              !h.checked
                  ? 'Checking'
                  : !ready
                      ? h.old ? 'Finish the update on the start screen first.' : 'Set up this PC in Settings first.'
                      : on
                          ? 'It is sharing its screen with this PC.'
                          : 'On your phone, open Halo, go to Settings, then Share this phone, and tap Start sharing. It appears here by itself.',
              style: Type.note(context).copyWith(fontSize: 15),
            ),
            const SizedBox(height: 24),
            AnimatedOpacity(
              duration: kCalm,
              opacity: on ? 1 : 0,
              child: HaloButton('Open its screen', icon: Icons.smartphone, primary: true, onTap: on ? () => Navigator.of(context).push(PhoneScreen.route(h.link!)) : null),
            ),
          ]);
        },
      );
}

/// The phone's screen. The mouse is a finger, and the keyboard types there.
class PhoneScreen extends StatefulWidget {
  const PhoneScreen(this.link, {super.key});
  final PcLink link;

  static Route<void> route(PcLink link) => PageRouteBuilder(
        transitionDuration: kCalm,
        reverseTransitionDuration: const Duration(milliseconds: 320),
        pageBuilder: (_, _, _) => PhoneScreen(link),
        transitionsBuilder: (c, a, _, w) {
          final e = CurvedAnimation(parent: a, curve: kEase, reverseCurve: Curves.easeIn);
          return FadeTransition(opacity: e, child: ScaleTransition(scale: Tween(begin: stillMotion(c) ? 1.0 : .94, end: 1.0).animate(e), child: w));
        },
      );

  @override
  State<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends State<PhoneScreen> {
  late final PhoneSession s = PhoneSession(widget.link)..open();
  final _keys = FocusNode();
  Size _area = Size.zero;
  bool _finger = false;

  @override
  void dispose() {
    s.dispose();
    _keys.dispose();
    super.dispose();
  }

  Rect get _rect {
    final k = min(_area.width / s.screen.width, _area.height / s.screen.height);
    return Alignment.center.inscribe(s.screen * k, Offset.zero & _area);
  }

  Offset _toPhone(Offset p) {
    final r = _rect;
    return Offset(((p.dx - r.left) / r.width).clamp(0, 1), ((p.dy - r.top) / r.height).clamp(0, 1));
  }

  void _down(PointerDownEvent e) {
    _keys.requestFocus();
    if (!_rect.contains(e.localPosition)) return;
    if (e.buttons == kSecondaryMouseButton) return s.key('back');
    if (e.buttons == kMiddleMouseButton) return s.key('home');
    _finger = true;
    s.touch('down', _toPhone(e.localPosition));
  }

  void _up(PointerEvent e) {
    if (!_finger) return;
    _finger = false;
    s.touch('up', _toPhone(e.localPosition));
  }

  static final _named = {
    LogicalKeyboardKey.enter: 'enter', LogicalKeyboardKey.numpadEnter: 'enter', LogicalKeyboardKey.backspace: 'backspace', LogicalKeyboardKey.delete: 'delete',
    LogicalKeyboardKey.tab: 'tab', LogicalKeyboardKey.escape: 'back', LogicalKeyboardKey.arrowLeft: 'left', LogicalKeyboardKey.arrowRight: 'right',
    LogicalKeyboardKey.arrowUp: 'up', LogicalKeyboardKey.arrowDown: 'down',
  };

  KeyEventResult _onKey(FocusNode _, KeyEvent e) {
    if (e is KeyUpEvent) return KeyEventResult.handled;
    final keys = HardwareKeyboard.instance;
    if (_named[e.logicalKey] case final k?) {
      s.key(k);
    } else if (keys.isControlPressed && !keys.isAltPressed) {
      if (e.logicalKey == LogicalKeyboardKey.keyV && e is KeyDownEvent) {
        Clipboard.getData(Clipboard.kTextPlain).then((d) {
          if (mounted && (d?.text ?? '').isNotEmpty) s.text(d!.text!);
        });
      }
    } else if (e.character case final c? when c.isNotEmpty && c.codeUnitAt(0) >= 32) {
      s.text(c);
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) => Theme(
        data: haloTheme(Brightness.dark),
        child: Scaffold(
          backgroundColor: Colors.black,
          body: Builder(
            builder: (context) => ListenableBuilder(
              listenable: s,
              builder: (context, _) => Column(children: [
                Padding(padding: const EdgeInsets.all(12), child: _bar(context)),
                AnimatedSize(
                  duration: kCalm,
                  curve: kEase,
                  child: s.live && s.control == false
                      ? Padding(
                          padding: const EdgeInsets.fromLTRB(24, 0, 24, 12),
                          child: Text('You can only look for now. To control the phone, open Share this phone in Halo\'s settings there, and allow Control from the PC.', style: Type.note(context), textAlign: TextAlign.center),
                        )
                      : const SizedBox(width: double.infinity),
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                    child: LayoutBuilder(builder: (context, box) {
                      _area = box.biggest;
                      return Stack(fit: StackFit.expand, children: [
                        Focus(
                          focusNode: _keys,
                          autofocus: true,
                          onKeyEvent: _onKey,
                          child: Listener(
                            behavior: HitTestBehavior.opaque,
                            onPointerDown: _down,
                            onPointerMove: (e) {
                              if (_finger) s.touch('move', _toPhone(e.localPosition));
                            },
                            onPointerUp: _up,
                            onPointerCancel: _up,
                            onPointerSignal: (e) {
                              if (e is PointerScrollEvent && _rect.contains(e.localPosition)) s.wheel(_toPhone(e.localPosition), e.scrollDelta.dy);
                            },
                            child: s.frame == null
                                ? null
                                : Center(
                                    child: ClipRRect(
                                      borderRadius: BorderRadius.circular(18),
                                      child: SizedBox.fromSize(size: _rect.size, child: RawImage(image: s.frame, fit: BoxFit.fill, filterQuality: FilterQuality.medium)),
                                    ),
                                  ),
                          ),
                        ),
                        IgnorePointer(
                          child: AnimatedOpacity(
                            duration: kCalm,
                            opacity: s.live && s.frame != null ? 0 : 1,
                            child: Container(
                              color: Colors.black.withValues(alpha: s.frame == null ? 1 : .7),
                              alignment: Alignment.center,
                              padding: const EdgeInsets.all(32),
                              child: MorphText(s.problem ?? 'Connecting', style: Type.title(context), align: TextAlign.center),
                            ),
                          ),
                        ),
                      ]);
                    }),
                  ),
                ),
              ]),
            ),
          ),
        ),
      );

  Widget _bar(BuildContext context) {
    final t = Tone.dark;
    Widget tool(IconData i, String label, VoidCallback tap) => Tooltip(
          message: label,
          child: Press(label: label, onTap: tap, child: SizedBox.square(dimension: 46, child: Icon(i, size: 21, color: t.ink))),
        );
    return DecoratedBox(
      decoration: BoxDecoration(color: t.raised, borderRadius: BorderRadius.circular(18), border: Border.all(color: t.line)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        tool(Icons.close, 'Close', () => Navigator.of(context).pop()),
        if (s.control ?? false) ...[
          tool(Icons.arrow_back, 'Back (right click)', () => s.key('back')),
          tool(Icons.circle_outlined, 'Home (middle click)', () => s.key('home')),
          tool(Icons.crop_square, 'Recent apps', () => s.key('recents')),
          tool(Icons.notifications_none, 'Notifications', () => s.key('notifications')),
        ],
      ]),
    );
  }
}
