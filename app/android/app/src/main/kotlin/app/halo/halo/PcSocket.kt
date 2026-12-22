package app.halo.halo

import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString.Companion.toByteString

/**
 * The phone's line to one paired PC. It accepts only the certificate from the
 * pairing code, and tries every known address in turn.
 */
class PcSocket(
    private val addrs: List<String>,
    private val port: Int,
    private val fingerprint: String,
    private val token: String,
    private val phoneName: String,
    private val events: Events,
) {
    interface Events {
        fun open()
        fun text(s: String)
        /** [refused] means that trying again won't help. */
        fun lost(refused: String?)
    }

    private val trust = object : X509TrustManager {
        override fun checkClientTrusted(chain: Array<X509Certificate>, type: String) = throw CertificateException()
        override fun checkServerTrusted(chain: Array<X509Certificate>, type: String) {
            val got = MessageDigest.getInstance("SHA-256").digest(chain[0].encoded).joinToString("") { "%02x".format(it) }
            if (got != fingerprint) throw CertificateException("not the paired PC")
        }
        override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
    }

    private val client = OkHttpClient.Builder()
        .sslSocketFactory(SSLContext.getInstance("TLS").apply { init(null, arrayOf(trust), SecureRandom()) }.socketFactory, trust)
        .hostnameVerifier { _, _ -> true } // the pinned certificate already names the PC
        .connectTimeout(3, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .pingInterval(10, TimeUnit.SECONDS)
        .build()

    @Volatile private var ws: WebSocket? = null
    @Volatile private var closed = false

    fun connect() = attempt(0)

    private fun attempt(i: Int) {
        if (closed) return
        val addr = addrs.getOrNull(i) ?: return events.lost(null)
        val url = HttpUrl.Builder().scheme("https").host(addr).port(port).addPathSegments("v1/phone").addQueryParameter("name", phoneName).build()
        val request = Request.Builder().url(url).header("Authorization", "Bearer $token").build()
        client.newWebSocket(request, object : WebSocketListener() {
            private var opened = false

            override fun onOpen(webSocket: WebSocket, response: Response) {
                opened = true
                ws = webSocket
                if (closed) webSocket.cancel() else events.open()
            }

            override fun onMessage(webSocket: WebSocket, text: String) = events.text(text)

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
                ws = null
                if (!closed) events.lost(if (code == 1008) "Another phone started sharing with this PC." else null)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (closed) return
                ws = null
                when {
                    response?.code == 401 -> events.lost("This PC no longer accepts the pairing. Pair again.")
                    response?.code == 404 -> events.lost("Update Halo on the PC first.")
                    opened -> events.lost(null)
                    else -> attempt(i + 1)
                }
            }
        })
    }

    fun send(text: String) = ws?.send(text) ?: false
    fun send(bytes: ByteArray) = ws?.send(bytes.toByteString()) ?: false

    fun close() {
        closed = true
        ws?.close(1000, null)
        client.dispatcher.executorService.shutdown()
    }
}
