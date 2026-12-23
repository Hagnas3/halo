import 'package:flutter_test/flutter_test.dart';
import 'package:halo/host.dart';
import 'package:halo/net/pairing.dart';
import 'package:halo/net/pc_link.dart';
import 'package:halo/shell.dart';
import 'package:halo/theme.dart';
import 'package:halo/ui/remote_on.dart';
import 'package:halo/ui/settings_kit.dart';
import 'package:material_ui/material_ui.dart';

class FakeLink extends PcLink {
  FakeLink() : super(Pairing(id: 'a', name: 'DESK', addrs: [], port: 1, fingerprint: 'ab' * 32, token: 'cd' * 32, macs: []));
  Map<String, dynamic> look = {'state': 'empty', 'name': 'ESP32-S3 board'};
  final saved = <(String, String, String?)>[];
  int installs = 0;

  @override
  Future<Map<String, dynamic>> espSaved() async => {'ready': true, 'stale': false, 'ssid': 'Home', 'hasPass': true};
  @override
  Future<List<Map<String, dynamic>>> espPorts() async => [
        {'port': 'COM4', 'name': 'ESP32 board', 'fits': 'yes'},
        {'port': 'COM7', 'name': 'Raspberry Pi Pico', 'fits': 'no'},
      ];
  @override
  Future<Map<String, dynamic>> espLook(String port) async => look;
  @override
  Future<void> espInstall(String port) async => installs++;
  @override
  Future<Map<String, dynamic>> espInstalling() async {
    look = {'state': 'ready', 'name': 'ESP32-S3 board', 'mine': false, 'ssid': '', 'wifi': false};
    return {'state': 'done', 'percent': 100, 'error': '', 'port': 'COM4'};
  }

  @override
  Future<void> espSetup({required String port, required String ssid, String? pass}) async => saved.add((port, ssid, pass));
  @override
  Future<List<Map<String, dynamic>>> wakeCheck() async => [
        {'id': 'cable', 'state': 'ok', 'title': 'Network cable', 'text': 'This PC is connected by cable.', 'steps': null},
        {'id': 'fast', 'state': 'todo', 'title': 'Fast Startup in Windows', 'text': 'It is on.', 'steps': ['Open Control Panel.']},
      ];
}

class FakeHost extends HostModel {
  FakeHost(PcLink l) {
    link = l;
    checked = true;
  }
  @override
  Future<bool> load() async => true;
}

void main() {
  testWidgets('shows what is saved, installs the program, and keeps the password to itself', (tester) async {
    tester.view.physicalSize = const Size(900, 5000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final link = FakeLink();
    await tester.pumpWidget(MaterialApp(theme: haloTheme(Brightness.dark), home: PageBody(back: true, top: true, child: RemoteOnView(FakeHost(link)))));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.text('For DESK'), findsOneWidget);
    expect(find.text('Open Control Panel.'), findsOneWidget);
    expect(find.text('Raspberry Pi Pico'), findsOneWidget);
    final fields = tester.widgetList<TextField>(find.byType(TextField)).toList();
    expect(fields[0].controller!.text, 'Home');
    expect((fields[1].obscureText, fields[1].controller!.text, fields[1].decoration!.hintText), (true, '', '••••••••'));

    await tester.tap(find.widgetWithText(SmallButton, 'Check it'));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.widgetWithText(SmallButton, 'Install Halo\'s program'));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(link.installs, 0); // asks first
    await tester.tap(find.text('Install').last);
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(link.installs, 1);
    expect(find.text('Halo\'s program is on it'), findsOneWidget);

    Future<void> save() async {
      await tester.tap(find.text('Save'));
      await tester.pump(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
    }

    await save();
    expect(link.saved.last, ('COM4', 'Home', null));
    await tester.enterText(find.byType(TextField).last, 'new');
    await save();
    expect(link.saved.last, ('COM4', 'Home', 'new'));
    await tester.enterText(find.byType(TextField).first, 'Cafe');
    await save();
    expect(link.saved.last, ('COM4', 'Cafe', ''));
    link.close();
  });
}
