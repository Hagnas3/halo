import 'package:material_ui/material_ui.dart';

import '../motion.dart';
import '../net/updater.dart';
import '../store.dart';
import '../theme.dart';
import '../version.dart';
import 'settings_kit.dart';

bool updateWaits(Store s) => s.updater.release != null || (s.host?.old ?? false);

/// Suggests a newer version, with the one button that installs all of it. It
/// takes no space when there is nothing new.
class UpdateCard extends StatelessWidget {
  const UpdateCard(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Listenable.merge([store.updater, store.host]),
        builder: (context, _) {
          final card = !updateWaits(store) ? const SizedBox(width: double.infinity) : Padding(padding: const EdgeInsets.only(bottom: 14), child: _card(context));
          return stillMotion(context) ? card : AnimatedSize(duration: kCalm, curve: kEase, alignment: Alignment.topCenter, child: card);
        },
      );

  Widget _card(BuildContext context) {
    final t = Tone.of(context), u = store.updater, h = store.host, r = u.release;
    // The app comes first: once it is new, it brings the background part along.
    final (title, note, button, busy, tap, problem) = r != null
        ? switch (u.state) {
            UpdateState.downloading => ('Halo ${r.version}', 'Downloading, ${(u.progress * 100).round()}%', 'Updating', true, u.install, null),
            UpdateState.installing => ('Halo ${r.version}', h == null ? 'Installing. Halo closes when it is done.' : 'Installing. Halo closes and opens again by itself.', 'Updating', true, u.install, null),
            _ => ('Halo ${r.version} is ready', 'You have $appVersion.', 'Update', false, u.install, u.problem),
          }
        : ('One last step', 'Windows asks for permission to update the part of Halo that runs in the background.', h!.installing ? 'Finishing' : 'Finish update', h.installing, h.install, h.error);
    final loading = r != null && u.state == UpdateState.downloading;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(color: t.raised, borderRadius: BorderRadius.circular(16), border: Border.all(color: t.lamp.withValues(alpha: .6))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        MorphText(title, style: Type.body(context).copyWith(fontSize: 18, fontWeight: FontWeight.w500)),
        const SizedBox(height: 2),
        // The percentage changes too often to animate each time.
        loading ? Text(note, style: Type.note(context)) : MorphText(note, style: Type.note(context)),
        if (loading)
          Padding(
            padding: const EdgeInsets.only(top: 14),
            child: ClipRRect(borderRadius: BorderRadius.circular(3), child: LinearProgressIndicator(value: u.progress, minHeight: 6, color: t.lamp, backgroundColor: t.line)),
          ),
        if (problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(problem, style: Type.note(context).copyWith(color: t.alert))),
        const SizedBox(height: 16),
        HaloButton(button, primary: true, busy: busy, onTap: tap),
      ]),
    );
  }
}

/// The version in use, with a button that looks for a newer one right now.
class VersionRow extends StatelessWidget {
  const VersionRow(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Listenable.merge([store.updater, store.host]),
        builder: (context, _) {
          final u = store.updater, waits = updateWaits(store);
          final note = waits
              ? 'A newer version is ready'
              : switch (u.state) {
                  UpdateState.checking => 'Looking for a newer version',
                  UpdateState.current => 'Up to date',
                  UpdateState.failed => 'Couldn\'t check. Is the internet on?',
                  _ => null,
                };
          // The card at the top has the update button, so there is never a second one.
          final button = waits || !Updater.supported ? null : SmallButton('Check for updates', busy: u.state == UpdateState.checking, onTap: u.check);
          return LayoutBuilder(builder: (context, box) {
            // On a phone, or with large text, the button goes under the version.
            final wide = box.maxWidth >= MediaQuery.textScalerOf(context).scale(400);
            final row = SettingsRow(icon: Icons.info_outline, title: 'Version $appVersion', note: note, trailing: wide ? button : null);
            if (wide || button == null) return row;
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [row, Padding(padding: const EdgeInsets.fromLTRB(60, 0, 18, 16), child: button)]);
          });
        },
      );
}
