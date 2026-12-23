package app.halo.halo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.Display
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import kotlin.math.max
import org.json.JSONObject

/**
 * Sends this phone's screen to one paired PC, for as long as the user shares
 * it. Pictures are only made while the PC is looking.
 */
class ShareService : Service() {
    companion object {
        const val STOP = "app.halo.halo.STOP_SHARING"
        private const val LONGEST = 1600
        private const val GIVE_UP_MS = 120_000L

        @Volatile var onChange: (() -> Unit)? = null
        @Volatile private var phase = "off" // off, connecting, on
        @Volatile private var watched = false
        @Volatile private var error: String? = null

        fun state() = mapOf("phase" to phase, "watched" to watched, "error" to error, "control" to (ControlService.instance != null))
    }

    // Everything below runs on this one thread, apart from Android's callbacks.
    private val worker = HandlerThread("halo-share").apply { start() }
    private val handler = Handler(worker.looper)
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var socket: PcSocket? = null
    private var held: Image? = null // the newest picture, until the PC is ready for it
    private var width = 0
    private var height = 0
    private var seq = 0
    private var waiting = 0 // pictures sent, but not shown yet
    private var lostAt = 0L
    private var done = false
    private var awake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP || intent == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        // Android wants the notification before it hands over the screen.
        val note = notification(intent.getStringExtra("name") ?: "your PC")
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION) else startForeground(1, note)
        if (projection != null) return START_NOT_STICKY
        @Suppress("DEPRECATION")
        val consent = intent.getParcelableExtra<Intent>("consent")
        val p = consent?.let { runCatching { getSystemService(MediaProjectionManager::class.java).getMediaProjection(android.app.Activity.RESULT_OK, it) }.getOrNull() }
        if (p == null) {
            fail("Android didn't share the screen. Try again.")
            return START_NOT_STICKY
        }
        projection = p
        p.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() = stopSelf() // stopped from Android's own menu, or by locking
        }, handler)
        set("connecting")
        val events = object : PcSocket.Events {
            override fun open() { handler.post { opened() } }
            override fun text(s: String) { handler.post { message(s) } }
            override fun lost(refused: String?) { handler.post { this@ShareService.lost(refused) } }
        }
        socket = PcSocket(
            intent.getStringArrayExtra("addrs")!!.toList(), intent.getIntExtra("port", 0),
            intent.getStringExtra("fingerprint")!!, intent.getStringExtra("token")!!, (Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL).take(30), events,
        )
        handler.post {
            lostAt = now()
            socket?.connect()
        }
        return START_NOT_STICKY
    }

    private fun now() = android.os.SystemClock.elapsedRealtime()

    private fun set(newPhase: String, newError: String? = null) {
        phase = newPhase
        error = newError
        onChange?.invoke()
    }

    private fun fail(why: String) {
        error = why
        stopSelf()
    }

    private fun opened() {
        if (done) return
        lostAt = 0
        set("on")
        info()
    }

    private fun lost(refused: String?) {
        if (done) return
        watch(false)
        if (refused != null) return fail(refused)
        if (lostAt == 0L) lostAt = now()
        if (now() - lostAt > GIVE_UP_MS) return fail("Your PC isn't reachable from here.")
        set("connecting")
        handler.postDelayed({ if (!done) socket?.connect() }, 2000)
    }

    private fun screen() = DisplayMetrics().also {
        @Suppress("DEPRECATION")
        getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY).getRealMetrics(it)
    }

    private fun info() {
        val m = screen()
        socket?.send(JSONObject().put("t", "info").put("w", m.widthPixels).put("h", m.heightPixels).put("control", ControlService.instance != null).toString())
    }

    private fun message(s: String) {
        if (done) return
        val m = runCatching { JSONObject(s) }.getOrNull() ?: return
        when (m.optString("t")) {
            "watch" -> watch(m.optBoolean("on"))
            "ack" -> {
                waiting = max(0, waiting - 1)
                pump()
            }
            else -> {
                val control = ControlService.instance
                if (control == null) info() else control.input(m)
            }
        }
    }

    /** Starts or stops making pictures. */
    private fun watch(on: Boolean) {
        waiting = 0
        if (on != watched) {
            watched = on
            onChange?.invoke()
        }
        if (on) {
            info()
            // Without this the phone would lock itself while the PC uses it.
            @Suppress("DEPRECATION")
            if (awake == null) awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK, "halo:watched").apply { acquire() }
            surface()
        } else {
            ControlService.instance?.letGo()
            awake?.release()
            awake = null
            display?.surface = null
            drop()
        }
    }

    private fun drop() {
        held?.close()
        held = null
        reader?.close()
        reader = null
    }

    /** Gives Android a fresh surface in the screen's current shape. */
    private fun surface() {
        val m = screen()
        val k = minOf(1f, LONGEST.toFloat() / max(m.widthPixels, m.heightPixels))
        width = (m.widthPixels * k).toInt() / 2 * 2
        height = (m.heightPixels * k).toInt() / 2 * 2
        display?.surface = null
        drop()
        val r = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 4)
        r.setOnImageAvailableListener({
            if (it === reader) {
                val image = runCatching { it.acquireLatestImage() }.getOrNull()
                if (image != null) {
                    held?.close()
                    held = image
                    pump()
                }
            }
        }, handler)
        reader = r
        val d = display
        if (d == null) {
            display = runCatching {
                projection?.createVirtualDisplay("Halo", width, height, m.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, handler)
            }.getOrNull() ?: return fail("Android didn't share the screen. Try again.")
        } else {
            d.resize(width, height, m.densityDpi)
            d.surface = r.surface
        }
    }

    /** Sends the newest picture, unless the PC is still busy with two. */
    private fun pump() {
        val image = held ?: return
        if (!watched || waiting >= 2) return
        held = null
        val plane = image.planes[0]
        val stride = plane.rowStride / plane.pixelStride
        val padded = Bitmap.createBitmap(stride, image.height, Bitmap.Config.ARGB_8888)
        padded.copyPixelsFromBuffer(plane.buffer)
        val w = image.width
        val h = image.height
        image.close()
        val picture = if (stride == w) padded else Bitmap.createBitmap(padded, 0, 0, w, h).also { padded.recycle() }
        val out = ByteArrayOutputStream(256 * 1024)
        seq++
        out.write(ByteBuffer.allocate(8).putInt(seq).putShort(w.toShort()).putShort(h.toShort()).array())
        picture.compress(Bitmap.CompressFormat.JPEG, 75, out)
        picture.recycle()
        if (socket?.send(out.toByteArray()) == true) waiting++
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        handler.post {
            if (done || !watched) return@post
            info()
            surface()
        }
    }

    override fun onDestroy() {
        phase = "off"
        val why = error
        handler.post {
            done = true
            watch(false)
            socket?.close()
            display?.release()
            projection?.stop()
            worker.quitSafely()
        }
        set("off", why)
        super.onDestroy()
    }

    private fun notification(pc: String): Notification {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel("share", "Screen sharing", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, ShareService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, "share")
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("Sharing this phone with $pc")
            .setContentText("Halo on that PC can see your screen.")
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "Stop", stop).build())
            .build()
    }
}
