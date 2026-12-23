package app.halo.halo

import java.io.File
import java.io.IOException
import java.io.InputStream
import org.json.JSONArray
import org.json.JSONObject

/** Something to tell the person at the PC. */
class Refused(message: String) : IOException(message)

/** Lists and changes files on this phone, only inside [roots]. */
class PhoneFiles(private val roots: List<Root>, private val changed: (File) -> Unit = {}) {
    class Root(val name: String, val dir: File)

    fun list(path: String): JSONObject {
        if (path.isEmpty()) return JSONObject().put("items", JSONArray(roots.filter { it.dir.isDirectory }.map { item(it.dir, it.name) }))
        val all = allowed(path).listFiles() ?: throw Refused("Android doesn't let Halo open this folder.")
        val shown = all.filter { !it.isHidden && !it.name.endsWith(PART) }
        return JSONObject().put("items", JSONArray(shown.take(MOST).map { item(it) })).put("more", shown.size > MOST)
    }

    private fun item(f: File, name: String = f.name): JSONObject {
        val dir = f.isDirectory
        return JSONObject().put("name", name).put("path", f.path).put("dir", dir).put("size", if (dir) 0 else f.length()).put("time", f.lastModified() / 1000)
    }

    fun file(path: String) = allowed(path).also { if (!it.isFile) throw Refused("It isn't there any more.") }

    /** Stores a file under a name that isn't taken yet. A broken copy leaves nothing behind. */
    fun put(path: String, name: String, size: Long, from: InputStream) {
        val dir = allowed(path)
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
        val dir = free(allowed(path), name)
        if (!dir.mkdir()) throw Refused("The phone couldn't make the folder.")
        return JSONObject().put("path", dir.path)
    }

    fun delete(path: String) {
        val f = allowed(path)
        if (roots.any { inside(it.dir.canonicalFile, f) }) throw Refused("Halo doesn't delete that folder.")
        if (f.isDirectory && !f.list().isNullOrEmpty()) throw Refused("A folder on the phone has to be empty before it can be deleted.")
        if (!f.delete()) throw Refused(if (f.exists()) "It couldn't be deleted." else "It isn't there any more.")
        changed(f)
    }

    private fun allowed(path: String): File {
        val f = File(path).canonicalFile
        if (roots.none { inside(f, it.dir.canonicalFile) }) throw Refused("Halo doesn't open that folder.")
        return f
    }

    private fun inside(f: File, dir: File) = f.path == dir.path || f.path.startsWith(dir.path + File.separator)

    private fun free(dir: File, wanted: String): File {
        val name = wanted.replace(Regex("[\\u0000-\\u001f/\\\\:*?\"<>|]"), "_").trim().trimStart('.').ifEmpty { "File" }
        var f = File(dir, name)
        val dot = name.lastIndexOf('.').let { if (it <= 0) name.length else it }
        var i = 2
        while (f.exists()) f = File(dir, name.substring(0, dot) + " (${i++})" + name.substring(dot))
        return f
    }

    private companion object {
        const val PART = ".halo-part"
        const val MOST = 5000
    }
}
