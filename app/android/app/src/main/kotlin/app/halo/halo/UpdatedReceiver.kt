package app.halo.halo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Offers to open Halo again after an update. Says nothing if notifications are off. */
class UpdatedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val notes = context.getSystemService(NotificationManager::class.java)
        notes.createNotificationChannel(NotificationChannel("updated", "Updates", NotificationManager.IMPORTANCE_HIGH))
        val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        notes.notify(
            2,
            Notification.Builder(context, "updated")
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("Halo $version is installed")
                .setContentText("Tap to open it.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .build(),
        )
    }
}
