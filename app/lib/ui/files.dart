import 'dart:async';
import 'dart:io';

import 'package:file_selector/file_selector.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import '../host.dart';
import '../motion.dart';
import '../net/files.dart';
import '../net/files_link.dart';
import '../net/pc_link.dart';
import '../shell.dart';
import '../store.dart';
import '../theme.dart';
import 'pc_list.dart';
import 'settings_kit.dart';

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
                    page: () => FileBrowser(RemoteFiles.phone(h.link!, '${p['id']}'), phone: true),
                    onTap: p['files'] == true ? null : () {},
                  ),
                ),
            if (ready && off)
              Text('To connect a phone, open Halo on it, go to Settings, then Share this phone, and turn on This phone\'s files on your PC. You do that once.', style: Type.note(context)),
          ]);
        },
      );
}

/// A name from the other device that is safe to use here.
String safeName(String name) {
  final s = name.replaceAll(RegExp(r'[\x00-\x1f/\\:*?"<>|]'), '_').replaceAll(RegExp(r'[. ]+$'), '');
  return s.isEmpty ? 'File' : s;
}

/// These run as programs on Windows, so a tap must not start them.
const _programs = {'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'lnk', 'reg', 'cpl', 'jar', 'pif', 'msc', 'url'};

/// The files of the other device: open, copy both ways, and delete.
class FileBrowser extends StatefulWidget {
  const FileBrowser(this.files, {super.key, this.phone = false});
  final RemoteFiles files;

  /// The files are on a phone, and this is the PC.
  final bool phone;

  @override
  State<FileBrowser> createState() => _FileBrowserState();
}

class _FileBrowserState extends State<FileBrowser> {
  final _trail = <FileItem>[]; // the folders that were opened, outermost first
  final _picked = <String, FileItem>{};
  FileListing? _list;
  String? _error, _said, _show; // _show is a file or folder on this computer
  String? _job;
  int _total = 0, _done = 0, _asked = 0;
  bool _stop = false;

  String get _here => widget.phone ? 'this PC' : 'this phone';
  String get _path => _trail.isEmpty ? '' : _trail.last.path;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _stop = true;
    super.dispose();
  }

  static String _explain(Object e) => switch (e) {
        NotPaired() => 'These devices aren\'t paired any more.',
        HostError(:final message) => message,
        FileSystemException() => 'It couldn\'t be stored here. Is there enough space?',
        _ => 'It can\'t be reached right now.',
      };

  Future<void> _load({bool fresh = true}) async {
    final ask = ++_asked;
    setState(() {
      _error = null;
      _picked.clear();
      if (fresh) _list = null;
    });
    try {
      final l = await widget.files.list(_path);
      if (mounted && ask == _asked) setState(() => _list = l);
    } catch (e) {
      if (mounted && ask == _asked) setState(() => _error = _explain(e));
    }
  }

  void _enter(FileItem f) {
    _trail.add(f);
    _said = _show = null;
    _load();
  }

  void _up() {
    if (_picked.isNotEmpty) return setState(_picked.clear);
    _trail.removeLast();
    _said = _show = null;
    _load();
  }

  void _pick(FileItem f) => setState(() => _picked.remove(f.path) ?? (_picked[f.path] = f));

  bool _moved(int n) {
    if (!mounted) return false;
    setState(() => _done += n);
    return !_stop;
  }

  /// Runs one job at a time and says how it went. The job returns what to say.
  Future<void> _run(String job, Future<String?> Function() work, {bool reload = false}) async {
    if (_job != null) return;
    setState(() {
      _job = job;
      _total = _done = 0;
      _stop = false;
      _said = _show = null;
    });
    String? said;
    try {
      said = await work();
    } on Stopped {
      said = 'Stopped.';
    } catch (e) {
      said = _stop ? 'Stopped.' : _explain(e);
    }
    if (!mounted) return;
    setState(() {
      _job = null;
      _said = said;
    });
    if (reload) await _load(fresh: false);
  }

  Future<File> _temp(String name) async => File('${(await Directory('${(await getTemporaryDirectory()).path}/opened/${DateTime.now().microsecondsSinceEpoch}').create(recursive: true)).path}/$name');

  Future<void> _open(FileItem f) => _run('Opening ${f.name}', () async {
        final name = safeName(f.name);
        if (Platform.isWindows && _programs.contains(name.split('.').last.toLowerCase())) return 'This is a program. Copy it to this PC first, then open it there.';
        _total = f.size;
        final to = await _temp(name);
        await widget.files.download(f, to, _moved);
        if (Platform.isAndroid) return await FilesLink.open(to) ? null : 'No app on this phone opens this kind of file.';
        await Process.start(Platform.isWindows ? 'explorer.exe' : 'xdg-open', [Platform.isWindows ? to.path.replaceAll('/', '\\') : to.path]);
        return null;
      });

  /// Every file in what was picked, each with its folder under the target.
  Future<List<(FileItem, String)>> _all(Iterable<FileItem> items, String under) async {
    final out = <(FileItem, String)>[];
    for (final f in items) {
      if (_stop) throw Stopped();
      if (!f.dir) {
        out.add((f, under));
        continue;
      }
      final inner = await widget.files.list(f.path);
      if (inner.more) throw HostError('${f.name} has too many files to copy at once.');
      out.addAll(await _all(inner.items, under.isEmpty ? safeName(f.name) : '$under/${safeName(f.name)}'));
    }
    return out;
  }

  static Future<String> _free(String dir, String name) async {
    final dot = name.lastIndexOf('.'), base = dot > 0 ? name.substring(0, dot) : name, end = dot > 0 ? name.substring(dot) : '';
    var path = '$dir/$name';
    for (var i = 2; await FileSystemEntity.type(path) != FileSystemEntityType.notFound; i++) {
      path = '$dir/$base ($i)$end';
    }
    return path;
  }

  Future<void> _copy() {
    final items = [..._picked.values];
    return _run('Copying to $_here', () async {
      final all = await _all(items, '');
      _total = all.fold(0, (n, x) => n + x.$1.size);
      final downloads = Platform.isAndroid ? null : (await getDownloadsDirectory())!.path;
      String? last;
      for (final (f, under) in all) {
        final name = safeName(f.name);
        if (downloads == null) {
          final tmp = await _temp(name);
          await widget.files.download(f, tmp, _moved);
          await FilesLink.keep(tmp, name, under);
        } else {
          final dir = under.isEmpty ? downloads : '$downloads/$under';
          await Directory(dir).create(recursive: true);
          // It gets its own name only once all of it is here.
          final part = await _temp(name);
          await widget.files.download(f, part, _moved);
          await part.copy(last = await _free(dir, name));
        }
      }
      if (mounted) setState(_picked.clear);
      _show = last;
      final n = all.length;
      return '${n == 1 ? '1 file' : '$n files'} copied to Downloads${downloads == null ? ', in the folder Halo' : ''}.';
    });
  }

  Future<void> _bring() async {
    final picked = await openFiles();
    if (picked.isEmpty || !mounted) return;
    final dir = _path;
    await _run('Copying here', () async {
      final sizes = [for (final x in picked) await x.length()];
      _total = sizes.fold(0, (a, b) => a + b);
      for (final (i, x) in picked.indexed) {
        await widget.files.upload(dir, x.name, x.openRead(), sizes[i], _moved);
      }
      return '${picked.length == 1 ? '1 file' : '${picked.length} files'} copied here.';
    }, reload: true);
  }

  Future<void> _delete() async {
    final items = [..._picked.values], bin = _list?.bin ?? false;
    final what = items.length == 1 ? items.single.name : '${items.length} items';
    final yes = await confirm(
      context,
      title: 'Delete $what?',
      text: bin ? 'You can still get it back from the PC\'s Recycle Bin.' : 'It is deleted for good from the ${widget.phone ? 'phone' : 'PC'}.',
      yes: 'Delete',
      no: 'Keep',
    );
    if (!yes || !mounted) return;
    await _run('Deleting', () async {
      for (final f in items) {
        if (_stop) throw Stopped();
        await widget.files.delete(f);
      }
      return items.length == 1 ? 'Deleted.' : '${items.length} items deleted.';
    }, reload: true);
  }

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context);
    return PopScope(
      canPop: _trail.isEmpty && _picked.isEmpty,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) _up();
      },
      child: Scaffold(
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 760),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 16, 4),
                  child: Row(children: [
                    Press(label: 'Back', onTap: () => Navigator.of(context).maybePop(), child: SizedBox.square(dimension: 48, child: Icon(Icons.arrow_back, color: t.ink))),
                    const SizedBox(width: 6),
                    Expanded(child: Text(_trail.isEmpty ? 'Files' : _trail.last.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Type.title(context))),
                    if (_trail.isNotEmpty) Padding(padding: const EdgeInsets.only(left: 10), child: SmallButton('Copy files here', onTap: _job == null ? _bring : null)),
                  ]),
                ),
                Expanded(child: SoftSwitch(child: KeyedSubtree(key: ValueKey('$_path ${_list == null} $_error'), child: _body(context)))),
                stillMotion(context) ? _bar(context) : AnimatedSize(duration: kCalm, curve: kEase, alignment: Alignment.bottomCenter, child: _bar(context)),
              ]),
            ),
          ),
        ),
      ),
    );
  }

  Widget _body(BuildContext context) {
    final l = _list;
    Widget say(String text, [Widget? button]) => Padding(
          padding: const EdgeInsets.fromLTRB(24, 32, 24, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(text, style: Type.note(context).copyWith(fontSize: 15)),
            if (button != null) Padding(padding: const EdgeInsets.only(top: 18), child: Align(alignment: Alignment.centerLeft, child: button)),
          ]),
        );
    if (_error != null) return say(_error!, SmallButton('Try again', primary: true, onTap: _load));
    if (l == null) return say('Opening');
    if (l.items.isEmpty) return say('Nothing here yet.');
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 16),
      itemCount: l.items.length + 1,
      itemBuilder: (context, i) {
        if (i < l.items.length) return _row(context, l.items[i]);
        return Padding(
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 0),
          child: Text(l.more ? 'There are more files here than Halo can show.' : _trail.isEmpty ? 'Tap a folder to open it.' : 'Tap to open. Tap a circle to copy or delete.', style: Type.note(context).copyWith(fontSize: 13)),
        );
      },
    );
  }

  Widget _row(BuildContext context, FileItem f) {
    final t = Tone.of(context), picked = _picked.containsKey(f.path), d = f.time;
    String two(int n) => '$n'.padLeft(2, '0');
    final note = _trail.isEmpty ? null : [if (!f.dir) sizeText(f.size), if (d.year > 1971) '${two(d.day)}.${two(d.month)}.${d.year}'].join('  ');
    void act() {
      if (_job != null) return;
      _picked.isNotEmpty ? _pick(f) : f.dir ? _enter(f) : _open(f);
    }

    return Row(children: [
      Expanded(
        child: Press(
          onTap: act,
          onLongPress: _trail.isEmpty || _job != null ? null : () => _pick(f),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 60),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 9, 8, 9),
              child: Row(children: [
                Icon(f.dir ? Icons.folder_outlined : Icons.insert_drive_file_outlined, size: 24, color: f.dir ? t.lamp : t.dim),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    Text(f.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: Type.body(context).copyWith(height: 1.3)),
                    if (note != null && note.isNotEmpty) Text(note, style: Type.note(context).copyWith(fontSize: 13)),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
      if (_trail.isNotEmpty)
        Press(
          label: picked ? 'Deselect ${f.name}' : 'Select ${f.name}',
          onTap: _job == null ? () => _pick(f) : null,
          child: SizedBox.square(dimension: 48, child: Icon(picked ? Icons.check_circle : Icons.circle_outlined, size: 24, color: picked ? t.lamp : t.dim)),
        ),
    ]);
  }

  Widget _bar(BuildContext context) {
    final t = Tone.of(context);
    final List<Widget> inside;
    if (_job != null) {
      inside = [
        Row(children: [
          Expanded(child: Text(_total == 0 ? _job! : '$_job, ${sizeText(_done)} of ${sizeText(_total)}', maxLines: 2, overflow: TextOverflow.ellipsis, style: Type.note(context))),
          const SizedBox(width: 12),
          SmallButton('Stop', onTap: () => setState(() => _stop = true)),
        ]),
        const SizedBox(height: 12),
        ClipRRect(borderRadius: BorderRadius.circular(3), child: LinearProgressIndicator(value: _total == 0 ? null : (_done / _total).clamp(0, 1), minHeight: 6, color: t.lamp, backgroundColor: t.line)),
      ];
    } else if (_picked.isNotEmpty) {
      inside = [
        Text('${_picked.length} selected', style: Type.note(context)),
        const SizedBox(height: 10),
        Wrap(spacing: 10, runSpacing: 10, children: [
          SmallButton('Copy to $_here', primary: true, onTap: _copy),
          SmallButton('Delete', onTap: _delete),
          SmallButton('Cancel', onTap: () => setState(_picked.clear)),
        ]),
      ];
    } else if (_said != null) {
      final show = _show;
      inside = [
        Row(children: [
          Expanded(child: Text(_said!, style: Type.note(context))),
          if (show != null && Platform.isWindows)
            Padding(padding: const EdgeInsets.only(left: 12), child: SmallButton('Show', onTap: () => Process.start('explorer.exe', ['/select,', show.replaceAll('/', '\\')]))),
        ]),
      ];
    } else {
      return const SizedBox(width: double.infinity);
    }
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(12, 0, 12, 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: t.raised, borderRadius: BorderRadius.circular(20), border: Border.all(color: t.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: inside),
    );
  }
}
