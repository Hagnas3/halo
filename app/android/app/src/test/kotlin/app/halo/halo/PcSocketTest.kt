package app.halo.halo

import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Talks to a real helper. Set HALO_PORT, HALO_FP and HALO_TOKEN from its pairing code,
 * and HALO_PHONE_ID and HALO_PHONE_TOKEN from an enrolled phone. */
class PcSocketTest {
    private val said = LinkedBlockingQueue<String>()
    private val events = object : PcSocket.Events {
        override fun open() { said.add("open") }
        override fun text(s: String) { said.add(s) }
        override fun lost(refused: String?) { said.add("lost $refused") }
    }

    private fun socket(fp: String? = null, token: String? = null): PcSocket {
        val port = System.getenv("HALO_PORT")
        assumeTrue(port != null)
        return PcSocket(listOf("127.0.0.2", "127.0.0.1"), port.toInt(), fp ?: System.getenv("HALO_FP"), token ?: System.getenv("HALO_TOKEN"), "Pixel 9", events)
    }

    private fun next() = said.poll(8, TimeUnit.SECONDS)

    @Test fun connects() {
        val s = socket()
        s.connect()
        assertEquals("open", next())
        assertEquals("""{"on":false,"t":"watch"}""", next())
        assertEquals(true, s.send("""{"t":"info","w":1,"h":2}"""))
        s.close()
    }

    @Test fun refusesAnotherCertificate() {
        socket(fp = "00".repeat(32)).connect()
        assertEquals("lost null", next())
    }

    @Test fun saysWhenThePairingIsOld() {
        socket(token = "00".repeat(32)).connect()
        assertEquals("lost This PC no longer accepts the pairing. Pair again.", next())
    }

    @Test fun carriesFilesBothWays() {
        val id = System.getenv("HALO_PHONE_ID")
        assumeTrue(id != null)
        val desktop = socket()
        desktop.connect()
        assertEquals("open", next())
        next() // "watch"
        val asked = LinkedBlockingQueue<String>()
        val phone = PcSocket(listOf("127.0.0.1"), System.getenv("HALO_PORT").toInt(), System.getenv("HALO_FP"), System.getenv("HALO_PHONE_TOKEN"), "Pixel 9", object : PcSocket.Events {
            override fun open() { asked.add("open") }
            override fun text(s: String) { asked.add(s) }
            override fun lost(refused: String?) { asked.add("lost $refused") }
        }, "v1/files/phone", quiet = true)
        phone.connect()
        assertEquals("open", asked.poll(8, TimeUnit.SECONDS))

        val big = ByteArray(3_000_000) { it.toByte() }
        val got = LinkedBlockingQueue<ByteArray>()
        thread { desktop.request("v1/phones/$id/files/get") {}.use { got.add(it.body!!.bytes()) } }
        var m = JSONObject(asked.poll(8, TimeUnit.SECONDS)!!)
        assertEquals("get", m.getString("t"))
        phone.request("v1/files/answer/${m.getString("id")}") { header("X-Halo-Status", "200").post(big.toRequestBody()) }.use { assertEquals(204, it.code) }
        assertEquals(true, big.contentEquals(got.poll(8, TimeUnit.SECONDS)))

        thread { desktop.request("v1/phones/$id/files/put") { post(big.toRequestBody()) }.use { got.add(it.code.toString().toByteArray()) } }
        m = JSONObject(asked.poll(8, TimeUnit.SECONDS)!!)
        assertEquals("put", m.getString("t"))
        phone.request("v1/files/content/${m.getString("id")}") {}.use { assertEquals(true, big.contentEquals(it.body!!.bytes())) }
        phone.request("v1/files/answer/${m.getString("id")}") { header("X-Halo-Status", "200").post("{}".toRequestBody()) }.close()
        assertEquals("200", String(got.poll(8, TimeUnit.SECONDS)!!))
        phone.close()
        desktop.close()
    }
}
