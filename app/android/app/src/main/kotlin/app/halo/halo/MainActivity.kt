package app.halo.halo

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import kotlin.concurrent.thread

/** Installs updates that the app has downloaded and checked. */
class MainActivity : FlutterActivity() {
    private val action = "app.halo.halo.INSTALL_RESULT"
    private var channel: MethodChannel? = null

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

    override fun onDestroy() {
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
