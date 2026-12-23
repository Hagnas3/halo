package app.halo.halo

import android.app.Activity
import android.app.KeyguardManager
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel

/** Asks for the fingerprint, with the phone's PIN, pattern or password as the way out. */
class AppLock(private val activity: Activity, messenger: BinaryMessenger) {
    private var waiting: MethodChannel.Result? = null
    private var stop: CancellationSignal? = null
    private val keyguard = activity.getSystemService(KeyguardManager::class.java)
    private val channel = MethodChannel(messenger, "halo/lock").apply {
        setMethodCallHandler { call, result ->
            when (call.method) {
                // Without a screen lock there is nothing to ask for.
                "ready" -> result.success(keyguard.isDeviceSecure)
                "ask" -> ask(call.arguments as String, result)
                else -> result.notImplemented()
            }
        }
    }

    private fun ask(title: String, result: MethodChannel.Result) {
        if (!keyguard.isDeviceSecure) return result.success(true)
        answer(false)
        waiting = result
        if (Build.VERSION.SDK_INT < 29) {
            @Suppress("DEPRECATION")
            activity.startActivityForResult(keyguard.createConfirmDeviceCredentialIntent(title, null), ASK)
            return
        }
        val prompt = BiometricPrompt.Builder(activity).setTitle(title).apply {
            if (Build.VERSION.SDK_INT >= 30) {
                setAllowedAuthenticators(Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL)
            } else {
                @Suppress("DEPRECATION")
                setDeviceCredentialAllowed(true)
            }
        }.build()
        val signal = CancellationSignal().also { stop = it }
        prompt.authenticate(signal, activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) {
                if (stop === signal) answer(true)
            }

            override fun onAuthenticationError(code: Int, text: CharSequence) {
                if (stop === signal) answer(false)
            }
        })
    }

    private fun answer(yes: Boolean) {
        waiting?.success(yes)
        waiting = null
    }

    fun answered(code: Int, yes: Boolean) {
        if (code == ASK) answer(yes)
    }

    fun close() {
        waiting = null
        stop?.cancel()
        stop = null
        channel.setMethodCallHandler(null)
    }

    private companion object {
        const val ASK = 7304
    }
}
