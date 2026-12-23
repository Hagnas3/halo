import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../host.dart';
import '../motion.dart';
import '../net/files.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'file_browser.dart';
import 'pc_list.dart';

/// On the phone: picks a PC and browses its files.
class PcFilesView extends StatelessWidget {
  const PcFilesView(this.store, {super.key});
  final Store store;

  @override
  Widget build(BuildContext context) => PcPicker(store, title: 'Files', whole: true, page: (pc) => FileBrowser(RemoteFiles.pc(pc.link)));
}

/// On the desktop: picks a phone and browses its files.
class PhoneFilesView extends StatefulWidget {
  const PhoneFilesView(this.host, {super.key});
  final HostModel host;

  @override
  State<PhoneFilesView> createState() => _PhoneFilesViewState();
}

class _PhoneFilesViewState extends State<PhoneFilesView> {
  List<Map<String, dynamic>> _phones = [];
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _look();
  }

  Future<void> _look() async {
    try {
      final l = await widget.host.link?.phones() ?? [];
      if (mounted) setState(() => _phones = l);
    } catch (_) {} // the helper restarts, so look again
    if (mounted) _poll = Timer(const Duration(seconds: 2), _look);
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
          final h = widget.host, ready = h.link != null && !h.old, off = _phones.any((p) => p['files'] != true);
          return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            MorphText('Files', style: Type.state(context)),
            const SizedBox(height: 10),
            Text(
              !h.checked
                  ? 'Checking'
                  : !ready
                      ? h.old ? 'Finish the update in Settings first.' : 'Set up this PC in Settings first.'
                      : _phones.isEmpty
                          ? 'Pair a phone in Settings first.'
                          : 'Which phone?',
              style: Type.note(context).copyWith(fontSize: 15),
            ),
            const SizedBox(height: 24),
            if (ready)
              for (final p in _phones)
                Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: OpenCard(
                    key: ValueKey(p['id']),
                    lit: p['files'] == true,
                    title: '${p['label'] ?? ''}'.isEmpty ? '${p['name']}' : '${p['label']}',
                    note: p['files'] == true ? 'Ready' : 'Not connected',
                    whole: true,
                    page: () => FileBrowser(RemoteFiles.phone(h.link!, '${p['id']}')),
                    onTap: p['files'] == true ? null : () {},
                  ),
                ),
            if (ready && off)
              Text('To connect a phone, open Halo on it, go to Settings, then Share this phone, and turn on This phone\'s files on your PC. You do that once.', style: Type.note(context)),
          ]);
        },
      );
}
