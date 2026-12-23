import 'package:material_ui/material_ui.dart';

import 'shell.dart';
import 'store.dart';
import 'theme.dart';
import 'ui/lock.dart';

Future<void> main(List<String> args) async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = await Store.open();
  if (args.contains('--update-failed')) store.updater.undone = 'The last update didn\'t finish, so Halo went back to this version. Close other Halo windows and try again.';
  // Right after an update, the helper in the background is still the old one.
  store.host?.load().then((ok) => !ok && args.contains('--updated') && store.host!.old ? store.host!.install() : null);
  runApp(HaloApp(store));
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
        home: LockGate(store, child: Shell(store)),
      );
}
