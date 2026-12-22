import 'package:material_ui/material_ui.dart';

import 'shell.dart';
import 'store.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(HaloApp(await Store.open()));
}

class HaloApp extends StatelessWidget {
  const HaloApp(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'Halo',
        debugShowCheckedModeBanner: false,
        theme: haloTheme(Brightness.light),
        darkTheme: haloTheme(Brightness.dark),
        home: Shell(store),
      );
}
