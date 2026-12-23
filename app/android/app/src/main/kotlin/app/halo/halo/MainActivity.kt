package app.halo.halo

import android.Manifest
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import kotlin.concurrent.thread

/** Installs updates that the app has checked, and starts sharing the screen. */
class MainActivity : FlutterActivity() {
    private val action = "app.halo.halo.INSTALL_RESULT"
    private var channel: MethodChannel? = null
    private var share: MethodChannel? = null
    private var files: FilesBridge? = null
    private var lock: AppLock? = null
    private var target: Bundle? = null // the PC to share with, while Android asks

    private val results = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val ask = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                    if (ask != null) startActivity(ask)
                }
                PackageInstaller.STATUS_SUCCESS -> {}
                PackageInstaller.STATUS_FAILURE_ABORTED -> channel?.invokeMethod("cancelled", null)
                else -> channel?.invokeMethod(
                    "failed",
                    intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "unknown reason",
                )
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        shareChannel(flutterEngine)
        lock = AppLock(this, flutterEngine.dartExecutor.binaryMessenger)
        files = FilesBridge(this, flutterEngine.dartExecutor.binaryMessenger)
        ContextCompat.registerReceiver(this, results, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "halo/update").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "allowed" -> result.success(packageManager.canRequestPackageInstalls())
                    "allow" -> {
                        startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
                        result.success(null)
                    }
                    "install" -> {
                        val file = File(call.arguments as String)
                        thread {
                            val error = runCatching { install(file) }.exceptionOrNull()
                            runOnUiThread {
                                if (error == null) result.success(null) else result.error("install", error.message, null)
                            }
                        }
                    }
                    else -> result.notImplemented()
                }
            }
        }
    }

    private fun shareChannel(engine: FlutterEngine) {
        share = MethodChannel(engine.dartExecutor.binaryMessenger, "halo/share").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "state" -> result.success(ShareService.state())
                    "name" -> result.success(Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL)
                    "start" -> {
                        target = Bundle().apply {
                            putStringArray("addrs", call.argument<List<String>>("addrs")!!.toTypedArray())
                            putInt("port", call.argument<Int>("port")!!)
                            putString("fingerprint", call.argument("fingerprint"))
                            putString("token", call.argument("token"))
                            putString("name", call.argument("name"))
                        }
                        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASK_NOTIFY)
                        } else {
                            askForScreen()
                        }
                        result.success(null)
                    }
                    "stop" -> {
                        stopService(Intent(this@MainActivity, ShareService::class.java))
                        result.success(null)
                    }
                    "allowControl" -> {
                        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                        result.success(null)
                    }
                    "send" -> {
                        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.arguments as String)
                        startActivity(Intent.createChooser(send, null))
                        result.success(null)
                    }
                    "appInfo" -> {
                        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
        }
        ShareService.onChange = { runOnUiThread { share?.invokeMethod("state", ShareService.state()) } }
    }

    private fun askForScreen() {
        val m = getSystemService(MediaProjectionManager::class.java)
        // Halo shows the whole phone, so skip Android's "single app" choice.
        val ask = if (Build.VERSION.SDK_INT >= 34) m.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay()) else m.createScreenCaptureIntent()
        @Suppress("DEPRECATION")
        startActivityForResult(ask, ASK_SCREEN)
    }

    // Sharing works without the notification too, so the answer doesn't matter.
    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == ASK_NOTIFY && target != null) askForScreen()
    }

    @Deprecated("FlutterActivity has no newer way")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(code, result, data)
        lock?.answered(code, result == RESULT_OK)
        if (code != ASK_SCREEN) return
        val pc = target ?: return
        target = null
        if (result != RESULT_OK || data == null) return
        ContextCompat.startForegroundService(this, Intent(this, ShareService::class.java).putExtras(pc).putExtra("consent", data))
    }

    private companion object {
        const val ASK_SCREEN = 7301
        const val ASK_NOTIFY = 7302
    }

    override fun onDestroy() {
        ShareService.onChange = null
        share?.setMethodCallHandler(null)
        share = null
        files?.close()
        lock?.close()
        lock = null
        files = null
        unregisterReceiver(results)
        channel?.setMethodCallHandler(null)
        channel = null
        super.onDestroy()
    }

    private fun install(file: File) {
        val installer = packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(packageName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Once Halo has installed itself, Android can skip its question.
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        installer.openSession(installer.createSession(params)).use { session ->
            session.openWrite("Halo.apk", 0, file.length()).use { out ->
                file.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            // Android fills in the result, so this has to be mutable.
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            val done = PendingIntent.getBroadcast(
                this, 0, Intent(action).setPackage(packageName), PendingIntent.FLAG_UPDATE_CURRENT or mutable,
            )
            session.commit(done.intentSender)
        }
    }
}
