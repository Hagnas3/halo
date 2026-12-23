import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../net/updater.dart';
import '../store.dart';
import '../theme.dart';
import '../version.dart';
import 'settings_kit.dart';

bool updateWaits(Store s) => s.updater.release != null || (s.host?.old ?? false);

/// The version in use. When there is a newer one, the same row says so and has
/// the one button that installs all of it.
class VersionRow extends StatelessWidget {
  const VersionRow(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Listenable.merge([store.updater, store.host]),
        builder: (context, _) {
          final t = Tone.of(context), u = store.updater, h = store.host, r = u.release;
          // The app comes first: once it is new, it brings the background part along.
          final (note, button, busy, tap, problem) = r != null
              ? switch (u.state) {
                  UpdateState.downloading => ('Downloading ${r.version}, ${(u.progress * 100).round()}%', 'Updating', true, u.install, null),
                  UpdateState.installing => (h == null ? 'Installing ${r.version}. Halo closes when it is done.' : 'Installing ${r.version}. Halo closes and opens again by itself.', 'Updating', true, u.install, null),
                  _ => ('Version ${r.version} is available', 'Update', false, u.install, u.problem),
                }
              : h != null && h.old
                  ? ('One last step: Windows asks to update the part that runs in the background.', h.installing ? 'Finishing' : 'Finish update', h.installing, h.install, h.error)
                  : (
                      switch (u.state) {
                        UpdateState.checking => 'Looking for a newer version',
                        UpdateState.current => 'Up to date',
                        UpdateState.failed => 'Couldn\'t check. Is the internet on?',
                        _ => null,
                      },
                      Updater.supported ? 'Check for updates' : null,
                      u.state == UpdateState.checking,
                      u.check,
                      null,
                    );
          final waits = updateWaits(store), loading = r != null && u.state == UpdateState.downloading;
          final press = button == null ? null : SmallButton(button, primary: waits, busy: busy, onTap: tap);
          return LayoutBuilder(builder: (context, box) {
            // On a phone, or with large text, the button goes under the version.
            final wide = box.maxWidth >= MediaQuery.textScalerOf(context).scale(400);
            final row = SettingsRow(icon: Icons.info_outline, title: 'Version $appVersion', note: note, lit: waits, still: loading, trailing: wide ? press : null);
            final card = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              row,
              if (loading)
                Padding(
                  padding: const EdgeInsets.fromLTRB(60, 0, 18, 16),
                  child: ClipRRect(borderRadius: BorderRadius.circular(3), child: LinearProgressIndicator(value: u.progress, minHeight: 6, color: t.lamp, backgroundColor: t.line)),
                ),
              if (problem != null) Padding(padding: const EdgeInsets.fromLTRB(60, 0, 18, 14), child: Text(problem, style: Type.note(context).copyWith(fontSize: 13, color: t.alert))),
              if (!wide && press != null) Padding(padding: const EdgeInsets.fromLTRB(60, 0, 18, 16), child: press),
            ]);
            return stillMotion(context) ? card : AnimatedSize(duration: kCalm, curve: kEase, alignment: Alignment.topCenter, child: card);
          });
        },
      );
}
