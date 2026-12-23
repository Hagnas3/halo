package app.halo.halo

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

/**
 * Lets the desktop app of a paired PC browse this phone's files, for as long as
 * the user leaves it switched on. The phone connects to the PC, never the other
 * way round.
 */
class FilesService : Service() {
    companion object {
        const val STOP = "app.halo.halo.STOP_FILES"
        @Volatile var onChange: (() -> Unit)? = null
        @Volatile private var running = false
        private val connected = java.util.Collections.synchronizedSet(mutableSetOf<String>())

        private fun prefs(c: Context) = c.getSharedPreferences("files", Context.MODE_PRIVATE)
        fun wanted(c: Context) = prefs(c).getBoolean("on", false)
        fun want(c: Context, on: Boolean) = prefs(c).edit().putBoolean("on", on).apply()

        fun allowed(c: Context) =
            if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
            else c.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED

        fun state(c: Context) = mapOf("allowed" to allowed(c), "on" to (running && wanted(c)), "wanted" to wanted(c), "connected" to connected.toList())
    }

    private val main = Handler(Looper.getMainLooper())
    private val work = Executors.newCachedThreadPool()
    private val lines = mutableListOf<Line>()

    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null || intent.action == STOP) {
            if (intent != null) want(this, false)
            stopSelf()
            return START_NOT_STICKY
        }
        val note = notification()
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(3, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE) else startForeground(3, note)
        } catch (_: IllegalStateException) { // Android restarted it in the background; Halo starts it when it opens
            stopSelf()
            return START_NOT_STICKY
        }
        running = true
        lines.forEach { it.close() }
        lines.clear()
        connected.clear()
        val pcs = JSONArray(intent.getStringExtra("pcs") ?: "[]")
        for (i in 0 until pcs.length()) lines += Line(pcs.getJSONObject(i)).also { it.connect() }
        onChange?.invoke()
        return START_REDELIVER_INTENT
    }

    override fun onDestroy() {
        lines.forEach { it.close() }
        lines.clear()
        work.shutdownNow()
        main.removeCallbacksAndMessages(null)
        connected.clear()
        running = false
        onChange?.invoke()
        super.onDestroy()
    }

    private fun roots(): List<PhoneFiles.Root> {
        fun public(name: String, kind: String) = PhoneFiles.Root(name, Environment.getExternalStoragePublicDirectory(kind))
        @Suppress("DEPRECATION")
        val inner = Environment.getExternalStorageDirectory()
        // The app's own folder on a memory card shows where the card is.
        val cards = getExternalFilesDirs(null).filterNotNull().drop(1).mapNotNull { f -> f.path.substringBefore("/Android/data", "").ifEmpty { null }?.let(::File) }
        return listOf(
            PhoneFiles.Root("Camera", File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), "Camera")),
            public("Pictures", Environment.DIRECTORY_PICTURES),
            public("Downloads", Environment.DIRECTORY_DOWNLOADS),
            public("Documents", Environment.DIRECTORY_DOCUMENTS),
            public("Videos", Environment.DIRECTORY_MOVIES),
            public("Music", Environment.DIRECTORY_MUSIC),
            PhoneFiles.Root("All files", inner),
        ) + cards.map { PhoneFiles.Root("Memory card", it) }
    }

    /** The line to one PC. It keeps trying, less and less often. */
    private inner class Line(pc: JSONObject) : PcSocket.Events {
        private val id = pc.getString("id")
        private val files = PhoneFiles(roots()) { MediaScannerConnection.scanFile(this@FilesService, arrayOf(it.path), null, null) }
        private var misses = 0
        private var closed = false
        private val socket = PcSocket(
            pc.getJSONArray("addrs").let { a -> List(a.length()) { a.getString(it) } }, pc.getInt("port"), pc.getString("fingerprint"), pc.getString("token"),
            (Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL).take(30), this, "v1/files/phone", quiet = true,
        )

        fun connect() = socket.connect()

        fun close() {
            closed = true
            socket.close()
        }

        override fun open() {
            main.post {
                if (closed) return@post
                misses = 0
                connected += id
                onChange?.invoke()
            }
        }

        override fun lost(refused: String?) {
            main.post {
                if (closed) return@post
                if (connected.remove(id)) onChange?.invoke()
                if (refused != null) misses = 4 // removed, or waiting for its update
                val wait = longArrayOf(3, 10, 30, 60, 120)[misses.coerceAtMost(4)] * 1000
                misses++
                main.postDelayed({ if (!closed) socket.connect() }, wait)
            }
        }

        override fun text(s: String) {
            try {
                work.execute { runCatching { handle(JSONObject(s)) } }
            } catch (_: RejectedExecutionException) {} // stopping
        }

        private fun handle(m: JSONObject) {
            val ask = m.getString("id")
            val path = m.optString("path")
            val name = m.optString("name")
            var status = 200
            val body: RequestBody = try {
                if (!allowed(this@FilesService)) throw Refused("On the phone, open Halo, Settings, Share this phone, and allow access to files.")
                when (m.getString("t")) {
                    "list" -> files.list(path).body()
                    "get" -> files.file(path).asRequestBody("application/octet-stream".toMediaType())
                    "put" -> {
                        socket.request("v1/files/content/$ask") {}.use { r ->
                            if (!r.isSuccessful) throw Refused("The copy stopped halfway.")
                            files.put(path, name, m.getLong("size"), r.body!!.byteStream())
                        }
                        ok()
                    }
                    "folder" -> files.folder(path, name).body()
                    "delete" -> {
                        files.delete(path)
                        ok()
                    }
                    else -> throw Refused("Update Halo on the phone first.")
                }
            } catch (e: Exception) {
                status = 409
                (if (e is Refused) e.message!! else "The phone couldn't do that.").toRequestBody("text/plain; charset=utf-8".toMediaType())
            }
            socket.request("v1/files/answer/$ask") { header("X-Halo-Status", "$status").post(body) }.close()
        }

        private fun JSONObject.body() = toString().toRequestBody("application/json".toMediaType())
        private fun ok() = JSONObject().put("ok", true).body()
    }

    private fun notification(): Notification {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel("files", "Files on your PC", NotificationManager.IMPORTANCE_MIN))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 3, Intent(this, FilesService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, "files")
            .setSmallIcon(android.R.drawable.stat_notify_sync_noanim)
            .setContentTitle("Files are available on your PC")
            .setContentText("Your paired PC can browse this phone's files.")
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "Turn off", stop).build())
            .build()
    }
}
