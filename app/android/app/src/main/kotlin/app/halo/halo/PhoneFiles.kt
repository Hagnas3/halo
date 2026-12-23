package app.halo.halo

import java.io.File
import java.io.IOException
import java.io.InputStream
import org.json.JSONArray
import org.json.JSONObject

/** Something to tell the person at the PC. */
class Refused(message: String) : IOException(message)

/**
 * Lists and changes files on this phone, only inside [roots]. Deleted things
 * move to a hidden bin on the same storage, one per entry of [volumes].
 */
class PhoneFiles(private val roots: List<Root>, private val volumes: List<File> = emptyList(), private val changed: (File) -> Unit = {}) {
    class Root(val name: String, val dir: File)

    fun list(path: String): JSONObject {
        if (path.isEmpty()) {
            val places = roots.filter { it.dir.isDirectory }.map { item(it.dir, it.name) }
            val bin = JSONObject().put("name", "Bin").put("path", BIN).put("dir", true).put("size", 0).put("time", 0)
            return JSONObject().put("items", JSONArray(if (binned().isEmpty()) places else places + bin))
        }
        if (path == BIN) {
            val all = binned().sortedByDescending { it.parentFile!!.name }
            return JSONObject().put("items", JSONArray(all.take(MOST).map { item(it).put("time", it.parentFile!!.name.substringBefore('-').toLong() / 1000) })).put("more", all.size > MOST).put("trash", true)
        }
        val all = allowed(path).listFiles() ?: throw Refused("Android doesn't let Halo open this folder.")
        val shown = all.filter { !it.isHidden && !it.name.endsWith(PART) }
        return JSONObject().put("items", JSONArray(shown.take(MOST).map { item(it) })).put("more", shown.size > MOST).put("bin", true)
    }

    private fun item(f: File, name: String = f.name): JSONObject {
        val dir = f.isDirectory
        return JSONObject().put("name", name).put("path", f.path).put("dir", dir).put("size", if (dir) 0 else f.length()).put("time", f.lastModified() / 1000)
    }

    fun file(path: String) = allowed(path).also { if (!it.isFile) throw Refused(GONE) }

    /** Stores a file under a name that isn't taken yet. A broken copy leaves nothing behind. */
    fun put(path: String, name: String, size: Long, from: InputStream) {
        val dir = open(path)
        val part = File.createTempFile("halo", PART, dir)
        try {
            val got = part.outputStream().use { from.copyTo(it) }
            if (got != size) throw Refused("The copy stopped halfway.")
            val to = free(dir, name)
            if (!part.renameTo(to)) throw Refused("The phone couldn't store it.")
            changed(to)
        } finally {
            part.delete()
        }
    }

    fun folder(path: String, name: String): JSONObject {
        val dir = free(open(path), name)
        if (!dir.mkdir()) throw Refused("The phone couldn't make the folder.")
        return JSONObject().put("path", dir.path)
    }

    /** Renames something, or moves it to another folder. Nothing is overwritten. */
    fun move(path: String, name: String, to: String) {
        val f = movable(path)
        val dir = open(to)
        if (inside(dir, f)) throw Refused("A folder can't go into itself.")
        val wanted = File(dir, clean(name))
        // Shared storage ignores capital letters, so changing only those finds the file itself.
        val same = dir == f.parentFile
        if (same && wanted.exists() && !wanted.name.equals(f.name, ignoreCase = true)) throw Refused("Something here already has that name.")
        val target = if (same) wanted else free(dir, name)
        if (!f.renameTo(target)) throw Refused(if (f.exists()) "The phone couldn't move it. It may be on another storage." else GONE)
        changed(f)
        changed(target)
    }

    /** Moves something to the bin, where it can be restored. */
    fun delete(path: String) {
        val f = movable(path)
        if (!f.exists()) throw Refused(GONE)
        val volume = volumes.map { it.canonicalFile }.firstOrNull { inside(f, it) } ?: throw Refused("There is no bin for this folder.")
        val bin = File(volume, BIN_DIR).apply { mkdirs() }
        File(bin, ".nomedia").createNewFile() // so the gallery doesn't show it
        var i = 0
        val now = System.currentTimeMillis()
        var slot = File(bin, "$now-$i")
        while (!slot.mkdir()) {
            if (++i > 999) throw Refused("The phone couldn't move it to the bin.")
            slot = File(bin, "$now-$i")
        }
        try {
            File(slot, FROM).writeText(f.parent!!)
            if (!f.renameTo(File(slot, f.name))) throw Refused("The phone couldn't move it to the bin.")
        } catch (e: IOException) {
            File(slot, FROM).delete()
            slot.delete()
            throw e
        }
        changed(f)
    }

    /** Puts something from the bin back where it was. */
    fun restore(path: String) {
        val f = File(path).canonicalFile
        if (f !in binned()) throw Refused(GONE)
        val slot = f.parentFile!!
        val dir = allowed(File(slot, FROM).readText())
        dir.mkdirs()
        val to = free(dir, f.name)
        if (!f.renameTo(to)) throw Refused("The phone couldn't put it back.")
        File(slot, FROM).delete()
        slot.delete()
        changed(to)
    }

    /** Deletes what is in the bin, for good. */
    fun empty() {
        val all = binned().map { wipe(it.parentFile!!) }
        if (!all.all { it }) throw Refused("Some of it couldn't be deleted.")
    }

    private fun bins() = volumes.map { File(it.canonicalFile, BIN_DIR) }

    /** The things in the bin. Each sits in a folder of its own, beside a note of where it was. */
    private fun binned(): List<File> = bins().flatMap { it.listFiles().orEmpty().toList() }
        .filter { SLOT.matches(it.name) && !isLink(it) }
        .mapNotNull { slot -> slot.listFiles().orEmpty().firstOrNull { it.name != FROM } }

    /** A link goes, but not what it points to. */
    private fun wipe(f: File): Boolean {
        val inner = if (f.isDirectory && !isLink(f)) f.listFiles().orEmpty().map(::wipe).all { it } else true
        return f.delete() && inner
    }

    private fun isLink(f: File) = java.nio.file.Files.isSymbolicLink(f.toPath())

    private fun movable(path: String): File {
        val f = open(path)
        if (roots.any { inside(it.dir.canonicalFile, f) }) throw Refused("Halo doesn't move or delete that folder.")
        return f
    }

    /** What is in the bin only goes back or away, so nothing else changes there. */
    private fun open(path: String): File {
        val f = allowed(path)
        if (bins().any { inside(f, it) }) throw Refused("Put it back from the bin first.")
        return f
    }

    private fun allowed(path: String): File {
        val f = File(path).canonicalFile
        if (roots.none { inside(f, it.dir.canonicalFile) }) throw Refused("Halo doesn't open that folder.")
        return f
    }

    private fun inside(f: File, dir: File) = f.path == dir.path || f.path.startsWith(dir.path + File.separator)

    private fun clean(name: String) = name.replace(Regex("[\\u0000-\\u001f/\\\\:*?\"<>|]"), "_").trim().trimStart('.').ifEmpty { "File" }

    private fun free(dir: File, wanted: String): File {
        val name = clean(wanted)
        var f = File(dir, name)
        val dot = name.lastIndexOf('.').let { if (it <= 0) name.length else it }
        var i = 2
        while (f.exists()) f = File(dir, name.substring(0, dot) + " (${i++})" + name.substring(dot))
        return f
    }

    private companion object {
        const val PART = ".halo-part"
        const val MOST = 5000
        const val BIN = "bin:"
        const val BIN_DIR = ".Halo bin"
        const val FROM = ".halo-from"
        const val GONE = "It isn't there any more."
        val SLOT = Regex("\\d+-\\d+")
    }
}
