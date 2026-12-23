import 'dart:async';
import 'dart:collection';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';

import '../net/files.dart';
import '../theme.dart';

enum FileKind { folder, image, video, music, pdf, text, archive, app, other }

const _kinds = {
  FileKind.image: {'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif', 'avif', 'dng', 'tif', 'tiff', 'svg'},
  FileKind.video: {'mp4', 'mkv', 'mov', 'avi', 'webm', '3gp', 'm4v', 'wmv'},
  FileKind.music: {'mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'aac', 'wma', 'amr'},
  FileKind.pdf: {'pdf'},
  FileKind.text: {'txt', 'md', 'doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'log', 'json', 'xml', 'html'},
  FileKind.archive: {'zip', 'rar', '7z', 'gz', 'tar', 'iso'},
  FileKind.app: {'apk', 'exe', 'msi', 'bat', 'lnk'},
};

String extension(String name) {
  final dot = name.lastIndexOf('.');
  return dot < 1 ? '' : name.substring(dot + 1).toLowerCase();
}

FileKind kindOf(FileItem f) {
  if (f.dir) return FileKind.folder;
  final e = extension(f.name);
  for (final MapEntry(:key, :value) in _kinds.entries) {
    if (value.contains(e)) return key;
  }
  return FileKind.other;
}

IconData _icon(FileItem f) => f.path == 'bin:'
    ? Icons.delete_outline
    : switch (kindOf(f)) {
        FileKind.folder => Icons.folder_outlined,
        FileKind.image => Icons.image_outlined,
        FileKind.video => Icons.movie_outlined,
        FileKind.music => Icons.music_note_outlined,
        FileKind.pdf => Icons.picture_as_pdf_outlined,
        FileKind.text => Icons.description_outlined,
        FileKind.archive => Icons.folder_zip_outlined,
        FileKind.app => Icons.apps_outlined,
        FileKind.other => Icons.insert_drive_file_outlined,
      };

/// Fetches small pictures, a few at a time, and remembers the latest ones.
class Thumbs {
  Thumbs(this.files);
  final RemoteFiles files;
  final _kept = <String, Uint8List?>{}; // null where there is none
  final _waiting = Queue<(String, FileItem, Completer<Uint8List?>)>();
  int _running = 0;
  bool _closed = false;

  static const _pc = {'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'};
  bool _has(FileItem f) => switch (kindOf(f)) {
        FileKind.image => files.phone ? extension(f.name) != 'svg' : _pc.contains(extension(f.name)),
        FileKind.video => files.phone,
        _ => false,
      };

  static String _key(FileItem f) => '${f.path}|${f.time.millisecondsSinceEpoch}|${f.size}';
  Uint8List? kept(FileItem f) => _kept[_key(f)];

  Completer<Uint8List?>? get(FileItem f) {
    final key = _key(f);
    if (_closed || !_has(f) || _kept.containsKey(key)) return null;
    final c = Completer<Uint8List?>();
    _waiting.add((key, f, c));
    _next();
    return c;
  }

  /// What scrolled out of view before its turn isn't fetched.
  void drop(Completer<Uint8List?> c) => _waiting.removeWhere((w) => w.$3 == c);

  Future<void> _next() async {
    if (_running >= 4 || _waiting.isEmpty) return;
    _running++;
    final (key, f, c) = _waiting.removeFirst();
    Uint8List? got;
    try {
      got = await files.thumb(f);
    } catch (_) {} // the icon stays
    _running--;
    if (_closed) return c.complete(null);
    _kept[key] = got;
    if (_kept.length > 600) _kept.remove(_kept.keys.first);
    c.complete(got);
    unawaited(_next());
  }

  void close() {
    _closed = true;
    _waiting.clear();
  }
}

/// The picture of a file, or an icon for its kind.
class FilePicture extends StatefulWidget {
  const FilePicture(this.thumbs, this.file, {super.key, required this.size, this.fill = false});
  final Thumbs thumbs;
  final FileItem file;

  /// The icon's size.
  final double size;

  /// The picture takes all the room there is.
  final bool fill;

  @override
  State<FilePicture> createState() => _FilePictureState();
}

class _FilePictureState extends State<FilePicture> {
  Uint8List? _bytes;
  Completer<Uint8List?>? _asked;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  @override
  void didUpdateWidget(FilePicture old) {
    super.didUpdateWidget(old);
    if (old.file.path == widget.file.path && old.file.time == widget.file.time) return;
    if (_asked case final c?) widget.thumbs.drop(c);
    _fetch();
  }

  void _fetch() {
    _bytes = widget.thumbs.kept(widget.file);
    final c = _asked = widget.thumbs.get(widget.file);
    c?.future.then((b) {
      if (mounted && _asked == c) setState(() => _bytes = b);
    });
  }

  @override
  void dispose() {
    if (_asked case final c?) widget.thumbs.drop(c);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Tone.of(context), b = _bytes;
    final icon = Icon(_icon(widget.file), size: widget.size, color: widget.file.dir ? t.lamp : t.dim);
    if (b == null) return Center(child: icon);
    return ClipRRect(
      borderRadius: BorderRadius.circular(widget.fill ? 12 : 8),
      child: Image.memory(b, fit: BoxFit.cover, width: double.infinity, height: double.infinity, gaplessPlayback: true, errorBuilder: (_, _, _) => Center(child: icon)),
    );
  }
}
