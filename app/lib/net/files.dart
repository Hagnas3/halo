import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'pc_link.dart';

class FileItem {
  FileItem(this.name, this.path, this.dir, this.size, this.time);
  FileItem.fromJson(Map<String, dynamic> j)
      : this(j['name'], j['path'], j['dir'] == true, (j['size'] as num?)?.toInt() ?? 0, DateTime.fromMillisecondsSinceEpoch(((j['time'] as num?)?.toInt() ?? 0) * 1000));
  final String name, path;
  final bool dir;
  final int size;
  final DateTime time;
}

class FileListing {
  FileListing(this.items, {this.more = false, this.bin = false, this.trash = false});

  final List<FileItem> items;

  /// There are more than could be listed.
  final bool more;

  /// Deleted things go to a bin here, and this is the phone's bin itself.
  final bool bin, trash;
}

/// Thrown out of a copy that the user stopped.
class Stopped implements Exception {}

/// The files of a paired device. A phone reads the PC's, and the desktop app
/// reads a phone's through the helper. Both speak the same way.
class RemoteFiles {
  RemoteFiles.pc(this.link)
      : _base = '/v1/files',
        phone = false;
  RemoteFiles.phone(this.link, String id)
      : _base = '/v1/phones/$id/files',
        phone = true;

  /// The files are on a phone.
  final bool phone;
  final PcLink link;
  final String _base;

  Future<HttpClientResponse> _send(String method, String what, Map<String, String> q, {Stream<List<int>>? body, int length = 0, Duration? limit}) async {
    final r = await link.request(method, '$_base$what', q);
    if (body != null) {
      r.contentLength = length;
      await r.addStream(body);
    }
    final res = limit == null ? await r.close() : await r.close().timeout(limit, onTimeout: () => throw HostError('It didn\'t answer. Try again.'));
    if (res.statusCode == 200) return res;
    final text = (await utf8.decodeStream(res)).trim();
    if (res.statusCode == 401) throw NotPaired();
    if (res.statusCode == 404) throw HostError('Update Halo on the PC first.');
    throw HostError(text.isEmpty ? 'That didn\'t work. Try again.' : text);
  }

  Future<Map<String, dynamic>> _json(String method, String what, Map<String, String> q) async =>
      jsonDecode(await utf8.decodeStream(await _send(method, what, q, limit: const Duration(seconds: 25))));

  /// An empty path gives the places to start from.
  Future<FileListing> list(String path) async {
    final j = await _json('GET', '', {'path': path});
    final items = [for (final x in j['items'] as List) FileItem.fromJson(x)];
    return FileListing(items, more: j['more'] == true, bin: j['bin'] == true, trash: j['trash'] == true);
  }

  /// [moved] hears how many bytes arrived, and stops the copy by returning false.
  Future<void> download(FileItem f, File to, bool Function(int bytes) moved) async {
    final res = await _send('GET', '/get', {'path': f.path});
    await to.parent.create(recursive: true);
    final out = await to.open(mode: FileMode.write);
    var got = 0;
    try {
      await for (final b in res.timeout(const Duration(seconds: 60))) {
        await out.writeFrom(b);
        got += b.length;
        if (!moved(b.length)) throw Stopped();
      }
      if (res.contentLength >= 0 && got != res.contentLength) throw HostError('The copy stopped halfway.');
    } finally {
      await out.close();
    }
  }

  Future<void> upload(String dir, String name, Stream<List<int>> data, int length, bool Function(int bytes) moved) async {
    final res = await _send('POST', '/put', {'path': dir, 'name': name}, length: length, body: data.map((b) => moved(b.length) ? b : throw Stopped()));
    await res.drain<void>();
  }

  Future<void> delete(FileItem f) => _json('POST', '/delete', {'path': f.path});

  /// Renames, or moves to the folder [to].
  Future<void> move(FileItem f, String name, String to) => _json('POST', '/move', {'path': f.path, 'name': name, 'to': to});
  Future<void> restore(FileItem f) => _json('POST', '/restore', {'path': f.path});
  Future<void> empty() => _json('POST', '/empty', {});

  /// A small JPEG of a picture.
  Future<Uint8List> thumb(FileItem f) async {
    final res = await _send('GET', '/thumb', {'path': f.path}, limit: const Duration(seconds: 25));
    final b = BytesBuilder(copy: false);
    await res.forEach(b.add);
    return b.takeBytes();
  }
  Future<String> folder(String dir, String name) async => (await _json('POST', '/folder', {'path': dir, 'name': name}))['path'];
}

String sizeText(int n) {
  if (n < 1000) return '$n B';
  var v = n.toDouble(), i = -1;
  while (v >= 999.5 && i < 3) {
    v /= 1000;
    i++;
  }
  return '${v < 10 ? v.toStringAsFixed(1) : v.round()} ${const ['KB', 'MB', 'GB', 'TB'][i]}';
}
