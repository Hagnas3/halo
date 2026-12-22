package app.halo.halo

import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Talks to a real helper. Set HALO_PORT, HALO_FP and HALO_TOKEN from its pairing code. */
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
}
