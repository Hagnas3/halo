package app.halo.halo

import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneFilesTest {
    private val base = Files.createTempDirectory("halo").toFile()
    private val root = File(base, "sd").apply { mkdir() }
    private val files = PhoneFiles(listOf(PhoneFiles.Root("Camera", File(root, "DCIM").apply { mkdir() }), PhoneFiles.Root("All files", root)), listOf(root))

    private fun names(path: String) = files.list(path).getJSONArray("items").let { a -> List(a.length()) { a.getJSONObject(it).getString("name") } }.sorted()

    @Test fun listsStoresAndDeletes() {
        assertEquals(listOf("All files", "Camera"), names(""))
        repeat(2) { files.put(root.path, "a.txt", 5, "hello".byteInputStream()) }
        files.put(root.path, "../x:y", 0, "".byteInputStream())
        assertEquals(listOf("DCIM", "_x_y", "a (2).txt", "a.txt"), names(root.path))
        assertEquals("hello", files.file("$root/a (2).txt").readText())
        val dir = files.folder(root.path, "New").getString("path")
        files.put(dir, "in", 1, "1".byteInputStream())
        files.delete(dir)
        files.delete("$root/a.txt")
        assertEquals(listOf("DCIM", "_x_y", "a (2).txt"), names(root.path))

        // Both wait in the bin, and go back to where they were.
        assertEquals(listOf("All files", "Bin", "Camera"), names(""))
        assertEquals(listOf("New", "a.txt"), names("bin:"))
        val binned = files.list("bin:").getJSONArray("items").let { a -> List(a.length()) { a.getJSONObject(it) } }.associate { it.getString("name") to it.getString("path") }
        for (p in listOf(binned["New"]!!, File(binned["New"]!!).parent!!)) assertThrows(Refused::class.java) { files.delete(p) }
        assertThrows(Refused::class.java) { files.restore("$root/a (2).txt") }
        files.put(root.path, "New", 0, "".byteInputStream())
        files.restore(binned["New"]!!)
        assertEquals("1", File(root, "New (2)/in").readText())
        assertEquals(listOf("a.txt"), names("bin:"))
        files.empty()
        assertEquals(listOf("All files", "Camera"), names(""))
        assertEquals(listOf("DCIM", "New", "New (2)", "_x_y", "a (2).txt"), names(root.path))
    }

    @Test fun movesAndRenames() {
        for (n in listOf("a", "b")) files.put(root.path, n, 1, n.byteInputStream())
        assertThrows(Refused::class.java) { files.move("$root/a", "b", root.path) }
        files.move("$root/a", "c", root.path)
        files.put("$root/DCIM", "c", 1, "x".byteInputStream())
        files.move("$root/c", "c", "$root/DCIM")
        assertEquals(listOf("c", "c (2)"), names("$root/DCIM"))
        assertEquals("a", File(root, "DCIM/c (2)").readText())
        assertThrows(Refused::class.java) { files.move("$root/DCIM", "x", root.path) }
        val d = files.folder(root.path, "d").getString("path")
        assertThrows(Refused::class.java) { files.move(d, "d", d) }
        assertThrows(Refused::class.java) { files.move("$root/b", "b", base.path) }
    }

    @Test fun aBrokenCopyLeavesNothing() {
        assertThrows(Refused::class.java) { files.put(root.path, "b", 10, "hal".byteInputStream()) }
        assertEquals(1, root.list()!!.size)
    }

    @Test fun staysInside() {
        val secret = File(base, "secret").apply { writeText("s") }
        Files.createSymbolicLink(File(root, "link").toPath(), base.toPath())
        for (p in listOf(secret.path, "$root/../secret", "$root/link/secret", "/", base.path)) {
            assertThrows(p, Refused::class.java) { files.file(p) }
            assertThrows(p, Refused::class.java) { files.delete(p) }
            assertThrows(p, Refused::class.java) { files.list(p) }
        }
        for (p in listOf(root.path, "$root/DCIM")) assertThrows(Refused::class.java) { files.delete(p) }
        assertTrue(secret.exists())
    }
}
