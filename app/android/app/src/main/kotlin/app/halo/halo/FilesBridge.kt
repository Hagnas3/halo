package app.halo.halo

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

/** Hands a copied file to the app that opens it. */
class OpenedFiles : FileProvider(R.xml.opened_files)

/** What the app needs from Android to work with files. */
class FilesBridge(private val activity: Activity, messenger: BinaryMessenger) {
    private val channel = MethodChannel(messenger, "halo/files").apply { setMethodCallHandler(::handle) }

    init {
        FilesService.onChange = { activity.runOnUiThread { channel.invokeMethod("state", FilesService.state(activity)) } }
    }

    fun close() {
        FilesService.onChange = null
        channel.setMethodCallHandler(null)
    }

    private fun handle(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "state" -> result.success(FilesService.state(activity))
            "allow" -> {
                allow()
                result.success(null)
            }
            "start" -> {
                FilesService.want(activity, true)
                ContextCompat.startForegroundService(activity, Intent(activity, FilesService::class.java).putExtra("pcs", call.arguments as String))
                result.success(null)
            }
            "stop" -> {
                FilesService.want(activity, false)
                activity.stopService(Intent(activity, FilesService::class.java))
                result.success(null)
            }
            "keep" -> thread {
                val error = runCatching { keep(File(call.argument<String>("file")!!), call.argument<String>("name")!!, call.argument<String>("folder")!!) }.exceptionOrNull()
                activity.runOnUiThread { if (error == null) result.success(null) else result.error("keep", error.message, null) }
            }
            "open" -> result.success(open(File(call.arguments as String)))
            else -> result.notImplemented()
        }
    }

    private fun allow() {
        if (Build.VERSION.SDK_INT < 30) {
            return activity.requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE), 7303)
        }
        try {
            activity.startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:${activity.packageName}")))
        } catch (_: ActivityNotFoundException) {
            activity.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
        }
    }

    private fun mime(name: String) = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"

    /** Moves a finished download to Downloads/Halo, where every app finds it. */
    private fun keep(file: File, name: String, folder: String) {
        val into = listOf(Environment.DIRECTORY_DOWNLOADS, "Halo", folder).filter { it.isNotEmpty() }.joinToString("/")
        if (Build.VERSION.SDK_INT < 29) {
            if (!FilesService.allowed(activity)) {
                activity.runOnUiThread { allow() }
                throw IOException("Allow access to files, then copy again.")
            }
            @Suppress("DEPRECATION")
            PhoneFiles(listOf(PhoneFiles.Root("", Environment.getExternalStorageDirectory()))).run {
                val dir = File(Environment.getExternalStorageDirectory(), into).apply { mkdirs() }
                file.inputStream().use { put(dir.path, name, file.length(), it) }
            }
        } else {
            val store = activity.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, mime(name))
                put(MediaStore.Downloads.RELATIVE_PATH, into)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val to = store.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IOException("Android couldn't store it.")
            try {
                (store.openOutputStream(to) ?: throw IOException("Android couldn't store it.")).use { out -> file.inputStream().use { it.copyTo(out) } }
                store.update(to, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                store.delete(to, null, null)
                throw e
            }
        }
        file.delete()
    }

    /** False when no app on the phone opens this kind of file. */
    private fun open(file: File): Boolean {
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.opened", file)
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime(file.name)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return try {
            activity.startActivity(view)
            true
        } catch (_: ActivityNotFoundException) {
            false
        }
    }
}
