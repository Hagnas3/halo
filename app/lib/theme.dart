import 'package:material_ui/material_ui.dart';

/// Neutral ink and paper, with one colour: the warm light of a power LED.
/// The light only ever means "the PC is on" or "this is the next step".
class Tone extends ThemeExtension<Tone> {
  const Tone({required this.bg, required this.raised, required this.line, required this.ink, required this.dim, required this.lamp, required this.onLamp, required this.alert});
  final Color bg, raised, line, ink, dim, lamp, onLamp, alert;

  static const dark = Tone(
    bg: Color(0xFF0D0F12), raised: Color(0xFF171A1F), line: Color(0xFF2A2E35), ink: Color(0xFFF1F2F4),
    dim: Color(0xFF8F96A1), lamp: Color(0xFFFFB65C), onLamp: Color(0xFF241400), alert: Color(0xFFFF8A7A));
  static const light = Tone(
    bg: Color(0xFFF5F6F8), raised: Color(0xFFFFFFFF), line: Color(0xFFDADEE4), ink: Color(0xFF14171B),
    dim: Color(0xFF5E6570), lamp: Color(0xFFF08A14), onLamp: Color(0xFF241400), alert: Color(0xFFB93624));

  static Tone of(BuildContext c) => Theme.of(c).extension<Tone>()!;

  @override
  Tone copyWith() => this;

  @override
  Tone lerp(covariant Tone? o, double t) {
    if (o == null) return this;
    Color f(Color a, Color b) => Color.lerp(a, b, t)!;
    return Tone(bg: f(bg, o.bg), raised: f(raised, o.raised), line: f(line, o.line), ink: f(ink, o.ink), dim: f(dim, o.dim), lamp: f(lamp, o.lamp), onLamp: f(onLamp, o.onLamp), alert: f(alert, o.alert));
  }
}

ThemeData haloTheme(Brightness b) {
  final t = b == Brightness.dark ? Tone.dark : Tone.light;
  return ThemeData(
    brightness: b,
    fontFamily: 'Instrument Sans',
    scaffoldBackgroundColor: t.bg,
    colorScheme: ColorScheme.fromSeed(seedColor: t.lamp, brightness: b, surface: t.bg, primary: t.lamp, onPrimary: t.onLamp, error: t.alert),
    splashFactory: NoSplash.splashFactory,
    highlightColor: Colors.transparent,
    extensions: [t],
    textSelectionTheme: TextSelectionThemeData(cursorColor: t.lamp, selectionColor: t.lamp.withValues(alpha: .3)),
  );
}

class Type {
  static TextStyle state(BuildContext c) => TextStyle(fontFamily: 'Instrument Sans', fontSize: 40, height: 1.1, fontWeight: FontWeight.w500, letterSpacing: -1.2, color: Tone.of(c).ink);
  static TextStyle title(BuildContext c) => TextStyle(fontFamily: 'Instrument Sans', fontSize: 26, height: 1.2, fontWeight: FontWeight.w500, letterSpacing: -.5, color: Tone.of(c).ink);
  static TextStyle body(BuildContext c) => TextStyle(fontFamily: 'Instrument Sans', fontSize: 16, height: 1.45, color: Tone.of(c).ink);
  static TextStyle note(BuildContext c) => TextStyle(fontFamily: 'Instrument Sans', fontSize: 14, height: 1.45, color: Tone.of(c).dim);
  static TextStyle label(BuildContext c) => TextStyle(fontFamily: 'Instrument Sans', fontSize: 15, height: 1.2, fontWeight: FontWeight.w500, color: Tone.of(c).ink);
}
