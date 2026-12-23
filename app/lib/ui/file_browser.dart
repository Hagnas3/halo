import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:desktop_drop/desktop_drop.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

import '../motion.dart';
import '../net/files.dart';
import '../net/files_link.dart';
import '../net/pc_link.dart';
import '../theme.dart';
import 'file_tile.dart';
import 'settings_kit.dart';

/// A name from the other device that is safe to use here.
String safeName(String name) {
  final s = name.replaceAll(RegExp(r'[\x00-\x1f/\\:*?"<>|]'), '_').replaceAll(RegExp(r'[. ]+$'), '');
  return s.isEmpty ? 'File' : s;
}

/// These run as programs on Windows, so opening must not start them.
const _programs = {'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'lnk', 'reg', 'cpl', 'jar', 'pif', 'msc', 'url'};

enum FileOrder {
  name('Name'),
  date('Date'),
  size('Size'),
  kind('Type');

  const FileOrder(this.text);
  final String text;
}

List<FileItem> arrange(List<FileItem> items, FileOrder order, bool down) {
  int name(FileItem a, FileItem b) => a.name.toLowerCase().compareTo(b.name.toLowerCase());
  int by(FileItem a, FileItem b) => switch (order) {
        FileOrder.name => 0,
        FileOrder.date => a.time.compareTo(b.time),
        FileOrder.size => a.size.compareTo(b.size),
        FileOrder.kind => extension(a.name).compareTo(extension(b.name)),
      };
  return [...items]..sort((a, b) {
      if (a.dir != b.dir) return a.dir ? -1 : 1; // folders come first either way
      final c = by(a, b), r = c != 0 ? c : name(a, b);
      return down ? -r : r;
    });
}

/// How the user likes to look at files. It is kept for next time.
class _View {
  static bool grid = false, down = false, _read = false;
  static FileOrder order = FileOrder.name;

  static Future<File> _file() async => File('${Platform.environment['HALO_APP_DATA'] ?? (await getApplicationSupportDirectory()).path}/files.json');

  static Future<void> load() async {
    if (_read) return;
    _read = true;
    try {
      final j = jsonDecode(await (await _file()).readAsString()) as Map;
      grid = j['grid'] == true;
      down = j['down'] == true;
      order = FileOrder.values.asNameMap()[j['order']] ?? order;
    } catch (_) {} // never changed
  }

  static Future<void> save() async {
    try {
      await (await _file()).writeAsString(jsonEncode({'grid': grid, 'down': down, 'order': order.name}));
    } catch (_) {} // then it starts with the usual view
  }
}

/// A file on this device, on its way to the other one.
typedef _Upload = ({String under, String name, int size, Stream<List<int>> Function() read});

/// The files of the other device. On the phone a tap opens and holding selects.
/// On the PC a click selects and a double click opens, as in Windows.
class FileBrowser extends StatefulWidget {
  const FileBrowser(this.files, {super.key});
  final RemoteFiles files;

  @override
  State<FileBrowser> createState() => _FileBrowserState();
}

class _FileBrowserState extends State<FileBrowser> {
  late final _thumbs = Thumbs(widget.files);
  final _trail = <FileItem>[]; // the folders that were opened, outermost first
  final _picked = <String, FileItem>{};
  final _keys = FocusNode(), _search = TextEditingController();
  final _done = ValueNotifier(0); // bytes, apart from the rest because it changes so often
  List<FileItem> _cut = []; // waiting to be moved
  FileListing? _list;
  List<FileItem> _shown = [];
  String? _error, _said, _show; // _show is a file on this computer
  String? _job, _anchor, _clicked;
  DateTime _clickedAt = DateTime(0);
  int _total = 0, _asked = 0;
  bool _stop = false, _searching = false, _over = false;

  bool get _desk => widget.files.phone; // this is the PC
  String get _here => _desk ? 'this PC' : 'this phone';
  String get _path => _trail.isEmpty ? '' : _trail.last.path;
  bool get _trash => _path == 'bin:';

  /// An ordinary folder, where things can be added and changed.
  bool get _inside => _trail.isNotEmpty && !_trash;

  @override
  void initState() {
    super.initState();
    _View.load().then((_) {
      if (mounted) setState(_arrange);
    });
    _load();
  }

  @override
  void dispose() {
    _stop = true;
    _thumbs.close();
    _keys.dispose();
    _search.dispose();
    _done.dispose();
    super.dispose();
  }

  static String _explain(Object e) => switch (e) {
        NotPaired() => 'These devices aren\'t paired any more.',
        HostError(:final message) => message,
        FileSystemException() => 'It couldn\'t be stored here. Is there enough space?',
        _ => 'It can\'t be reached right now.',
      };

  // Going around

  void _arrange() {
    final all = _list?.items ?? [], find = _search.text.trim().toLowerCase();
    final some = _searching && find.isNotEmpty ? [for (final f in all) if (f.name.toLowerCase().contains(find)) f] : all;
    // The first page and the bin come in an order of their own.
    _shown = _inside ? arrange(some, _View.order, _View.down) : some;
  }

  Future<void> _load({bool fresh = true}) async {
    final ask = ++_asked;
    setState(() {
      _error = null;
      _picked.clear();
      _anchor = _clicked = null;
      if (fresh) {
        _list = null;
        _searching = false;
        _search.clear();
        _arrange();
      }
    });
    try {
      final l = await widget.files.list(_path);
      if (mounted && ask == _asked) {
        setState(() {
          _list = l;
          _arrange();
        });
      }
    } catch (e) {
      if (mounted && ask == _asked) setState(() => _error = _explain(e));
    }
  }

  void _go(int depth) {
    if (_job != null) return;
    _trail.length = depth;
    _said = _show = null;
    _load();
  }

  void _enter(FileItem f) {
    _trail.add(f);
    _said = _show = null;
    _load();
  }

  void _back() {
    if (_job != null) return;
    if (_picked.isNotEmpty) return setState(_picked.clear);
    if (_searching) return _find(false);
    if (_trail.isNotEmpty) _go(_trail.length - 1);
  }

  void _find(bool on) => setState(() {
        _searching = on;
        _search.clear();
        _arrange();
        if (!on) _keys.requestFocus();
      });

  void _look({bool? grid, FileOrder? order}) {
    setState(() {
      if (grid != null) _View.grid = grid;
      if (order != null) {
        _View.down = order == _View.order && !_View.down;
        _View.order = order;
      }
      _arrange();
    });
    _View.save();
  }

  // Selecting

  void _toggle(FileItem f) => setState(() {
        _anchor = f.path;
        _picked.remove(f.path) ?? (_picked[f.path] = f);
      });

  void _only(FileItem f) => setState(() {
        _anchor = f.path;
        _picked
          ..clear()
          ..[f.path] = f;
      });

  void _until(FileItem f) {
    final a = _shown.indexWhere((x) => x.path == _anchor), b = _shown.indexOf(f);
    if (a < 0) return _only(f);
    setState(() {
      _picked.clear();
      for (final x in _shown.sublist(a < b ? a : b, (a < b ? b : a) + 1)) {
        _picked[x.path] = x;
      }
    });
  }

  void _all() {
    if (_trail.isEmpty) return;
    setState(() {
      for (final f in _shown) {
        _picked[f.path] = f;
      }
    });
  }

  void _start(FileItem f) => _trash ? null : f.dir ? _enter(f) : _open(f);

  void _tap(FileItem f) {
    if (_job != null) return;
    if (!_desk) return _picked.isNotEmpty || _trash ? _toggle(f) : _start(f);
    _keys.requestFocus();
    final now = DateTime.now(), twice = _clicked == f.path && now.difference(_clickedAt) < const Duration(milliseconds: 450);
    final keys = HardwareKeyboard.instance;
    _clicked = twice ? null : f.path;
    _clickedAt = now;
    if (twice || _trail.isEmpty) return _start(f);
    keys.isControlPressed ? _toggle(f) : keys.isShiftPressed ? _until(f) : _only(f);
  }

  KeyEventResult _onKey(FocusNode _, KeyEvent e) {
    // Typing in the search field stays there.
    if (!_keys.hasPrimaryFocus || e is KeyUpEvent) return KeyEventResult.ignored;
    final keys = HardwareKeyboard.instance, k = e.logicalKey, one = _picked.length == 1 ? _picked.values.single : null;
    final VoidCallback? act;
    if (keys.isControlPressed) {
      act = switch (k) {
        LogicalKeyboardKey.keyA => _all,
        LogicalKeyboardKey.keyF => () => _find(true),
        LogicalKeyboardKey.keyC => _picked.isEmpty || _trash ? null : _copy,
        LogicalKeyboardKey.keyX => _picked.isEmpty || _trash ? null : _cutPicked,
        LogicalKeyboardKey.keyV => _cut.isEmpty || !_inside ? null : _moveHere,
        _ => null,
      };
    } else {
      act = switch (k) {
        LogicalKeyboardKey.delete => _picked.isEmpty || _trash ? null : _delete,
        LogicalKeyboardKey.enter => one == null ? null : () => _start(one),
        LogicalKeyboardKey.f2 => one == null || _trash ? null : _rename,
        LogicalKeyboardKey.f5 => () => _load(fresh: false),
        LogicalKeyboardKey.backspace => _trail.isEmpty ? null : () => _go(_trail.length - 1),
        LogicalKeyboardKey.arrowLeft when keys.isAltPressed => _trail.isEmpty ? null : () => _go(_trail.length - 1),
        LogicalKeyboardKey.escape => () => setState(() {
              _picked.clear();
              _cut = [];
            }),
        _ => null,
      };
    }
    if (act == null) return KeyEventResult.ignored;
    if (_job == null) act();
    return KeyEventResult.handled;
  }

  // Jobs

  bool _moved(int n) {
    if (!mounted || _stop) return false;
    _done.value += n;
    return true;
  }

  /// Runs one job at a time and says how it went. The job returns what to say.
  Future<void> _run(String job, Future<String?> Function() work, {bool reload = false}) async {
    if (_job != null) return;
    setState(() {
      _job = job;
      _total = _done.value = 0;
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

  static Future<File> _temp(String name) async => File('${(await Directory('${(await getTemporaryDirectory()).path}/opened/${DateTime.now().microsecondsSinceEpoch}').create(recursive: true)).path}/$name');

  Future<void> _open(FileItem f) => _run('Opening ${f.name}', () async {
        final name = safeName(f.name);
        if (Platform.isWindows && _programs.contains(extension(name))) return 'This is a program. Copy it to this PC first, then open it there.';
        _total = f.size;
        final to = await _temp(name);
        await widget.files.download(f, to, _moved);
        if (Platform.isAndroid) return await FilesLink.open(to) ? null : 'No app on this phone opens this kind of file.';
        await Process.start(Platform.isWindows ? 'explorer.exe' : 'xdg-open', [Platform.isWindows ? to.path.replaceAll('/', '\\') : to.path]);
        return null;
      });

  /// Every file in what was picked, each with its folder under the target.
  Future<List<(FileItem, String)>> _within(Iterable<FileItem> items, String under) async {
    final out = <(FileItem, String)>[];
    for (final f in items) {
      if (_stop) throw Stopped();
      if (!f.dir) {
        out.add((f, under));
        continue;
      }
      final inner = await widget.files.list(f.path);
      if (inner.more) throw HostError('${f.name} has too many files to copy at once.');
      out.addAll(await _within(inner.items, under.isEmpty ? safeName(f.name) : '$under/${safeName(f.name)}'));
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

  static String _count(int n, [String one = 'file', String many = 'files']) => '$n ${n == 1 ? one : many}';

  Future<void> _copy() {
    final items = [..._picked.values];
    return _run('Copying to $_here', () async {
      final all = await _within(items, '');
      _total = all.fold(0, (n, x) => n + x.$1.size);
      final downloads = Platform.isAndroid ? null : (await getDownloadsDirectory())!.path;
      String? last;
      for (final (f, under) in all) {
        final name = safeName(f.name);
        // It gets its own name only once all of it is here.
        final part = await _temp(name);
        await widget.files.download(f, part, _moved);
        if (downloads == null) {
          await FilesLink.keep(part, name, under);
        } else {
          final dir = under.isEmpty ? downloads : '$downloads/$under';
          await Directory(dir).create(recursive: true);
          await part.copy(last = await _free(dir, name));
        }
      }
      if (mounted) setState(_picked.clear);
      _show = last;
      return '${_count(all.length)} copied to Downloads${downloads == null ? ', in the folder Halo' : ''}.';
    });
  }

  Future<void> _bring() async {
    final picked = await openFiles();
    if (picked.isEmpty || !mounted) return;
    await _send(() async => ([for (final x in picked) (under: '', name: x.name, size: await x.length(), read: () => x.openRead())], <String>[]));
  }

  /// Files and folders that were dropped here from Windows.
  Future<void> _drop(List<String> paths) => _send(() async {
        final files = <_Upload>[], dirs = <String>[];
        Future<void> add(String path, String under) async {
          final name = path.replaceAll('\\', '/').split('/').lastWhere((x) => x.isNotEmpty);
          switch (await FileSystemEntity.type(path)) {
            case FileSystemEntityType.file:
              files.add((under: under, name: name, size: await File(path).length(), read: File(path).openRead));
            case FileSystemEntityType.directory:
              final dir = under.isEmpty ? name : '$under/$name';
              dirs.add(dir);
              await for (final x in Directory(path).list(followLinks: false)) {
                if (x is! Link) await add(x.path, dir);
              }
            default:
          }
        }

        for (final p in paths) {
          await add(p, '');
        }
        return (files, dirs);
      });

  /// Copies files to the open folder. Folders are made first, outermost first.
  Future<void> _send(Future<(List<_Upload>, List<String>)> Function() gather) {
    final here = _path;
    return _run('Copying here', () async {
      final (files, dirs) = await gather();
      _total = files.fold(0, (n, x) => n + x.size);
      final made = {'': here};
      for (final d in dirs) {
        if (_stop) throw Stopped();
        final cut = d.lastIndexOf('/');
        made[d] = await widget.files.folder(made[cut < 0 ? '' : d.substring(0, cut)]!, d.substring(cut + 1));
      }
      for (final f in files) {
        if (_stop) throw Stopped();
        await widget.files.upload(made[f.under]!, f.name, f.read(), f.size, _moved);
      }
      return files.isEmpty && dirs.isNotEmpty ? '${_count(dirs.length, 'folder', 'folders')} copied here.' : '${_count(files.length)} copied here.';
    }, reload: true);
  }

  Future<void> _each(String job, List<FileItem> items, Future<void> Function(FileItem f) act, String said) => _run(job, () async {
        for (final f in items) {
          if (_stop) throw Stopped();
          await act(f);
        }
        return '${items.length == 1 ? items.single.name : _count(items.length, 'item', 'items')} $said.';
      }, reload: true);

  Future<void> _delete() async {
    final items = [..._picked.values], bin = _list?.bin ?? false;
    final what = items.length == 1 ? items.single.name : '${items.length} items';
    final yes = await confirm(
      context,
      title: 'Delete $what?',
      text: !bin
          ? 'There is no bin here, so it is deleted for good.'
          : _desk
              ? 'It goes to the bin on the phone, where you can restore it.'
              : 'It goes to the PC\'s Recycle Bin, where you can restore it.',
      yes: 'Delete',
      no: 'Keep',
    );
    if (yes && mounted) await _each('Deleting', items, widget.files.delete, bin ? 'moved to the bin' : 'deleted');
  }

  Future<void> _empty() async {
    if (!await confirm(context, title: 'Empty the bin?', text: 'Everything in it is deleted from the phone for good.', yes: 'Empty bin', no: 'Keep') || !mounted) return;
    await _run('Emptying the bin', () async {
      await widget.files.empty();
      return 'The bin is empty.';
    }, reload: true);
  }

  Future<void> _rename() async {
    final f = _picked.values.single;
    final name = (await askName(context, f.name, f.name, max: 200))?.trim() ?? '';
    if (name.isEmpty || name == f.name || !mounted) return;
    final here = _path;
    await _run('Renaming', () async {
      await widget.files.move(f, name, here);
      return null;
    }, reload: true);
  }

  Future<void> _newFolder() async {
    final name = (await askName(context, '', 'New folder', title: 'New folder', max: 200))?.trim();
    if (name == null || !mounted) return;
    final here = _path;
    await _run('Making the folder', () async {
      await widget.files.folder(here, name.isEmpty ? 'New folder' : name);
      return null;
    }, reload: true);
  }

  void _cutPicked() => setState(() {
        _cut = [..._picked.values];
        _picked.clear();
        _said = _show = null;
      });

  Future<void> _moveHere() async {
    final items = _cut, here = _path;
    setState(() => _cut = []);
    await _each('Moving', items, (f) => widget.files.move(f, f.name, here), 'moved here');
  }

  // Menus

  Future<void> _menu(Offset at, List<(IconData, String, VoidCallback)?> rows) async {
    final t = Tone.of(context);
    final area = Overlay.of(context).context.findRenderObject()! as RenderBox;
    final act = await showMenu<VoidCallback>(
      context: context,
      position: RelativeRect.fromRect(at & Size.zero, Offset.zero & area.size),
      color: t.raised,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: t.line)),
      items: [
        for (final r in rows)
          if (r == null)
            const PopupMenuDivider()
          else
            PopupMenuItem(
              value: r.$3,
              child: Row(children: [Icon(r.$1, size: 20, color: t.dim), const SizedBox(width: 14), Flexible(child: Text(r.$2, style: Type.body(context)))]),
            ),
      ],
    );
    if (!mounted) return;
    if (_desk) _keys.requestFocus();
    if (_job == null) act?.call();
  }

  void _itemMenu(FileItem f, Offset at) {
    if (_trail.isEmpty || _job != null) return;
    if (!_picked.containsKey(f.path)) _only(f);
    final one = _picked.length == 1;
    _menu(at, _trash
        ? [(Icons.restore, 'Restore', _restore)]
        : [
            if (one) (Icons.open_in_new, 'Open', () => _start(f)),
            (Icons.download, 'Copy to $_here', _copy),
            null,
            (Icons.drive_file_move_outlined, 'Move', _cutPicked),
            if (one) (Icons.edit_outlined, 'Rename', _rename),
            (Icons.delete_outline, 'Delete', _delete),
          ]);
  }

  List<(IconData, String, VoidCallback)?> get _add => [
        (Icons.upload_file, 'Copy files here', _bring),
        (Icons.create_new_folder_outlined, 'New folder', _newFolder),
        if (_cut.isNotEmpty) (Icons.drive_file_move_outlined, 'Move here', _moveHere),
      ];

  List<(IconData, String, VoidCallback)?> get _views => [
        _View.grid ? (Icons.view_list_outlined, 'Show as list', () => _look(grid: false)) : (Icons.grid_view_outlined, 'Show as grid', () => _look(grid: true)),
        if (_inside) ...[
          null,
          for (final o in FileOrder.values)
            (_View.order != o ? Icons.sort : _View.down ? Icons.arrow_downward : Icons.arrow_upward, 'Sort by ${o.text.toLowerCase()}', () => _look(order: o)),
        ],
        null,
        if (_trail.isNotEmpty) (Icons.done_all, 'Select all', _all),
        (Icons.refresh, 'Refresh', () => _load(fresh: false)),
      ];

  void _restore() => _each('Restoring', [..._picked.values], widget.files.restore, 'restored');

  // Looks

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: _trail.isEmpty && _picked.isEmpty && !_searching,
        onPopInvokedWithResult: (popped, _) {
          if (!popped) _back();
        },
        child: Scaffold(
          body: SafeArea(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1000),
                child: Focus(
                  focusNode: _keys,
                  autofocus: _desk,
                  onKeyEvent: _onKey,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    _head(context),
                    if (_trail.length > 1) _crumbs(context),
                    Expanded(child: _desk ? _dropArea(context) : _page(context)),
                    stillMotion(context) ? _bar(context) : AnimatedSize(duration: kCalm, curve: kEase, alignment: Alignment.bottomCenter, child: _bar(context)),
                  ]),
                ),
              ),
            ),
          ),
        ),
      );

  Widget _button(IconData icon, String label, List<(IconData, String, VoidCallback)?> Function()? menu, [VoidCallback? tap]) => Builder(
        builder: (context) => Press(
          label: label,
          onTap: tap ??
              () {
                final box = context.findRenderObject()! as RenderBox;
                _menu(box.localToGlobal(Offset(box.size.width, box.size.height)), menu!());
              },
          child: SizedBox.square(dimension: 46, child: Icon(icon, size: 23, color: Tone.of(context).ink)),
        ),
      );

  Widget _head(BuildContext context) {
    final t = Tone.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 8, 4),
      child: Row(children: [
        Press(label: 'Back', onTap: () => Navigator.of(context).maybePop(), child: SizedBox.square(dimension: 48, child: Icon(Icons.arrow_back, color: t.ink))),
        const SizedBox(width: 6),
        if (_searching) ...[
          Expanded(
            child: TextField(
              controller: _search,
              autofocus: true,
              style: Type.body(context),
              cursorColor: t.lamp,
              decoration: InputDecoration(hintText: 'Search in ${_trail.last.name}', hintStyle: Type.body(context).copyWith(color: t.dim), border: InputBorder.none),
              onChanged: (_) => setState(_arrange),
            ),
          ),
          _button(Icons.close, 'Close search', null, () => _find(false)),
        ] else ...[
          Expanded(child: Text(_trail.isEmpty ? 'Files' : _trail.last.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Type.title(context).copyWith(fontSize: 21))),
          if (_trail.isNotEmpty) _button(Icons.search, 'Search', null, () => _find(true)),
          if (_inside) _button(Icons.add, 'Add', () => _add),
          _button(Icons.more_vert, 'View', () => _views),
        ],
      ]),
    );
  }

  /// The way to the open folder. Each part leads back there.
  Widget _crumbs(BuildContext context) {
    final t = Tone.of(context);
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      reverse: true, // the end shows first
      padding: const EdgeInsets.fromLTRB(18, 0, 18, 4),
      child: Row(children: [
        for (var i = 0; i < _trail.length; i++) ...[
          Press(
            onTap: () => _go(i),
            child: Padding(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8), child: Text(i == 0 ? 'Files' : _trail[i - 1].name, style: Type.note(context))),
          ),
          Icon(Icons.chevron_right, size: 16, color: t.dim),
        ],
        Padding(padding: const EdgeInsets.symmetric(horizontal: 6), child: Text(_trail.last.name, style: Type.note(context).copyWith(color: t.ink))),
      ]),
    );
  }

  Widget _dropArea(BuildContext context) {
    final t = Tone.of(context), ready = _inside && _job == null;
    return DropTarget(
      onDragEntered: (_) => setState(() => _over = true),
      onDragExited: (_) => setState(() => _over = false),
      onDragDone: (d) {
        setState(() => _over = false);
        if (ready) _drop([for (final x in d.files) x.path]);
      },
      child: Stack(fit: StackFit.expand, children: [
        GestureDetector(
          behavior: HitTestBehavior.translucent,
          onTap: () {
            _keys.requestFocus();
            setState(_picked.clear);
          },
          onSecondaryTapUp: (d) {
            if (_job != null) return;
            setState(_picked.clear);
            _menu(d.globalPosition, [if (_inside) ...[..._add, null], ..._views]);
          },
          child: _page(context),
        ),
        IgnorePointer(
          child: AnimatedOpacity(
            duration: kQuick,
            opacity: _over ? 1 : 0,
            child: Container(
              margin: const EdgeInsets.all(12),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: t.bg.withValues(alpha: .88), borderRadius: BorderRadius.circular(20), border: Border.all(color: t.lamp, width: 2)),
              child: Text(ready ? 'Drop to copy to ${_trail.last.name}' : 'Open a folder first', style: Type.title(context), textAlign: TextAlign.center),
            ),
          ),
        ),
      ]),
    );
  }

  Widget _page(BuildContext context) => SoftSwitch(child: SizedBox.expand(key: ValueKey('$_path ${_list == null} $_error ${_View.grid}'), child: _body(context)));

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
    if (_shown.isEmpty) {
      return say(_searching ? 'Nothing here has that name.' : _trash ? 'The bin is empty.' : _desk ? 'Nothing here yet. Drag files here to copy them.' : 'Nothing here yet.');
    }
    final hint = l.more
        ? 'There are more files here than Halo can show.'
        : _trash
            ? 'These were deleted from the PC. Select what you want back.'
            : _trail.isEmpty
                ? null
                : _desk
                    ? 'Double-click to open. Right-click for more. Drag files here to copy them.'
                    : 'Tap to open. Hold to select.';
    final grid = _View.grid && _trail.isNotEmpty;
    return CustomScrollView(slivers: [
      SliverPadding(
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
        sliver: grid
            ? SliverGrid.builder(
                gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                  maxCrossAxisExtent: 150,
                  mainAxisSpacing: 6,
                  crossAxisSpacing: 6,
                  mainAxisExtent: 112 + MediaQuery.textScalerOf(context).scale(40),
                ),
                itemCount: _shown.length,
                itemBuilder: (context, i) => _tile(context, _shown[i]),
              )
            : SliverList.builder(itemCount: _shown.length, itemBuilder: (context, i) => _row(context, _shown[i])),
      ),
      SliverToBoxAdapter(
        child: Padding(padding: const EdgeInsets.fromLTRB(26, 14, 26, 20), child: hint == null ? null : Text(hint, style: Type.note(context).copyWith(fontSize: 13))),
      ),
    ]);
  }

  /// What a row and a tile have in common: taps, and how they look when picked.
  Widget _touch(BuildContext context, FileItem f, Widget child) {
    final t = Tone.of(context), picked = _picked.containsKey(f.path);
    final box = AnimatedContainer(
      duration: kQuick,
      decoration: BoxDecoration(color: picked ? t.lamp.withValues(alpha: .16) : t.lamp.withValues(alpha: 0), borderRadius: BorderRadius.circular(14)),
      child: Opacity(opacity: _cut.any((x) => x.path == f.path) ? .45 : 1, child: child),
    );
    if (!_desk) return Press(onTap: () => _tap(f), onLongPress: _trail.isEmpty || _job != null ? null : () => _toggle(f), child: box);
    return Semantics(
      button: true,
      selected: picked,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => _tap(f),
        onSecondaryTapUp: (d) => _itemMenu(f, d.globalPosition),
        child: box,
      ),
    );
  }

  static String _two(int n) => '$n'.padLeft(2, '0');
  String _about(FileItem f) => _trail.isEmpty ? '' : [if (!f.dir) sizeText(f.size), if (f.time.year > 1971) '${_two(f.time.day)}.${_two(f.time.month)}.${f.time.year}'].join('  ');

  Widget _row(BuildContext context, FileItem f) {
    final t = Tone.of(context), picked = _picked.containsKey(f.path), note = _about(f);
    return _touch(
      context,
      f,
      ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 60),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(10, 7, 10, 7),
          child: Row(children: [
            SizedBox.square(dimension: 44, child: FilePicture(_thumbs, f, size: 24)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text(f.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: Type.body(context).copyWith(height: 1.3)),
                if (note.isNotEmpty) Text(note, style: Type.note(context).copyWith(fontSize: 13)),
              ]),
            ),
            if (_picked.isNotEmpty && !_desk)
              Padding(padding: const EdgeInsets.only(left: 10), child: Icon(picked ? Icons.check_circle : Icons.circle_outlined, size: 24, color: picked ? t.lamp : t.dim)),
          ]),
        ),
      ),
    );
  }

  Widget _tile(BuildContext context, FileItem f) {
    final t = Tone.of(context);
    return _touch(
      context,
      f,
      Padding(
        padding: const EdgeInsets.all(6),
        child: Column(children: [
          Expanded(
            child: Stack(fit: StackFit.expand, children: [
              FilePicture(_thumbs, f, size: 44, fill: true),
              if (_picked.containsKey(f.path)) Positioned(top: 4, right: 4, child: DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, color: t.bg), child: Icon(Icons.check_circle, size: 22, color: t.lamp))),
            ]),
          ),
          const SizedBox(height: 4),
          SizedBox(
            height: MediaQuery.textScalerOf(context).scale(36),
            child: Text(f.name, maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: Type.note(context).copyWith(fontSize: 13, height: 1.3, color: t.ink)),
          ),
        ]),
      ),
    );
  }

  Widget _bar(BuildContext context) {
    final t = Tone.of(context);
    final List<Widget> inside;
    if (_job != null) {
      inside = [
        ListenableBuilder(
          listenable: _done,
          builder: (context, _) => Column(children: [
            Row(children: [
              Expanded(child: Text(_total == 0 ? _job! : '$_job, ${sizeText(_done.value)} of ${sizeText(_total)}', maxLines: 2, overflow: TextOverflow.ellipsis, style: Type.note(context))),
              const SizedBox(width: 12),
              SmallButton('Stop', onTap: () => setState(() => _stop = true)),
            ]),
            const SizedBox(height: 12),
            ClipRRect(borderRadius: BorderRadius.circular(3), child: LinearProgressIndicator(value: _total == 0 ? null : (_done.value / _total).clamp(0, 1), minHeight: 6, color: t.lamp, backgroundColor: t.line)),
          ]),
        ),
      ];
    } else if (_picked.isNotEmpty) {
      final size = _picked.values.fold(0, (n, f) => n + f.size);
      inside = [
        Row(children: [
          Expanded(child: Text('${_picked.length} selected${size == 0 ? '' : ', ${sizeText(size)}'}', style: Type.note(context))),
          Press(label: 'Clear selection', onTap: () => setState(_picked.clear), child: SizedBox.square(dimension: 36, child: Icon(Icons.close, size: 20, color: t.dim))),
        ]),
        const SizedBox(height: 8),
        Wrap(spacing: 10, runSpacing: 10, children: [
          if (_trash)
            SmallButton('Restore', primary: true, onTap: _restore)
          else ...[
            SmallButton('Copy to $_here', primary: true, onTap: _copy),
            SmallButton('Delete', onTap: _delete),
            SmallButton('Move', onTap: _cutPicked),
            if (_picked.length == 1) SmallButton('Rename', onTap: _rename),
          ],
          if (_picked.length < _shown.length) SmallButton('Select all', onTap: _all),
        ]),
      ];
    } else if (_cut.isNotEmpty) {
      inside = [
        Text(_inside ? 'Move ${_count(_cut.length, 'item', 'items')} to ${_trail.last.name}?' : 'Open the folder to move ${_count(_cut.length, 'item', 'items')} to.', style: Type.note(context)),
        const SizedBox(height: 10),
        Wrap(spacing: 10, runSpacing: 10, children: [
          if (_inside) SmallButton('Move here', primary: true, onTap: _moveHere),
          SmallButton('Cancel', onTap: () => setState(() => _cut = [])),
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
    } else if (_trash && _shown.isNotEmpty) {
      inside = [Align(alignment: Alignment.centerLeft, child: SmallButton('Empty bin', onTap: _empty))];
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
