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
    private val files = PhoneFiles(listOf(PhoneFiles.Root("Camera", File(root, "DCIM").apply { mkdir() }), PhoneFiles.Root("All files", root)))

    private fun names(path: String) = files.list(path).getJSONArray("items").let { a -> List(a.length()) { a.getJSONObject(it).getString("name") } }.sorted()

    @Test fun listsStoresAndDeletes() {
        assertEquals(listOf("All files", "Camera"), names(""))
        repeat(2) { files.put(root.path, "a.txt", 5, "hello".byteInputStream()) }
        files.put(root.path, "../x:y", 0, "".byteInputStream())
        assertEquals(listOf("DCIM", "_x_y", "a (2).txt", "a.txt"), names(root.path))
        assertEquals("hello", files.file("$root/a (2).txt").readText())
        val dir = files.folder(root.path, "New").getString("path")
        files.put(dir, "in", 1, "1".byteInputStream())
        assertThrows(Refused::class.java) { files.delete(dir) }
        files.delete("$dir/in")
        files.delete(dir)
        files.delete("$root/a.txt")
        assertEquals(listOf("DCIM", "_x_y", "a (2).txt"), names(root.path))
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
