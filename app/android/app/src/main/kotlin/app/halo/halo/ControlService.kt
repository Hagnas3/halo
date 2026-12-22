package app.halo.halo

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.accessibilityservice.GestureDescription.StrokeDescription
import android.content.Intent
import android.graphics.Path
import android.graphics.PointF
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.DisplayMetrics
import android.view.Display
import android.view.KeyEvent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject

/**
 * Taps, scrolls and types for the paired PC. Android runs it once the user
 * allows it, but only [ShareService] ever gives it anything to do.
 */
class ControlService : AccessibilityService() {
    companion object {
        @Volatile var instance: ControlService? = null
            private set
    }

    private class Step(val kind: Kind, val x: Float, val y: Float, var dy: Float = 0f)
    private enum class Kind { DOWN, MOVE, UP, WHEEL }

    private val main = Handler(Looper.getMainLooper())
    private val steps = ArrayDeque<Step>()
    private var stroke: StrokeDescription? = null // the finger that is on the screen
    private var at = PointF()
    private var busy = false

    override fun onServiceConnected() {
        instance = this
        ShareService.onChange?.invoke()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        instance = null
        ShareService.onChange?.invoke()
        return super.onUnbind(intent)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    fun input(m: JSONObject) = main.post {
        val x = m.optDouble("x", .5).toFloat()
        val y = m.optDouble("y", .5).toFloat()
        when (m.optString("t")) {
            "down" -> add(Step(Kind.DOWN, x, y))
            "move" -> add(Step(Kind.MOVE, x, y))
            "up" -> add(Step(Kind.UP, x, y))
            "wheel" -> add(Step(Kind.WHEEL, x, y, m.optDouble("dy", 0.0).toFloat()))
            "text" -> type(m.optString("s"))
            "key" -> key(m.optString("k"))
        }
    }

    /** Lifts the finger when the PC goes away in the middle of a drag. */
    fun letGo() = main.post {
        if (stroke != null || steps.isNotEmpty()) add(Step(Kind.UP, -1f, -1f))
    }

    // Touch. Android plays one piece of a gesture at a time, so the pieces wait
    // in a queue, and moves that pile up become one.

    private fun add(s: Step) {
        val last = steps.lastOrNull()
        when {
            s.kind == Kind.MOVE && last?.kind == Kind.MOVE -> {
                steps.removeLastOrNull()
                steps.addLast(s)
            }
            s.kind == Kind.WHEEL && last?.kind == Kind.WHEEL -> last.dy += s.dy
            else -> steps.addLast(s)
        }
        next()
    }

    private fun next() {
        while (!busy) {
            val s = steps.removeFirstOrNull() ?: return
            val d = DisplayMetrics()
            @Suppress("DEPRECATION")
            getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY).getRealMetrics(d)
            fun px(v: Float, full: Int) = (v * full).coerceIn(0f, full - 1f)
            val to = if (s.x < 0) PointF(at.x, at.y) else PointF(px(s.x, d.widthPixels), px(s.y, d.heightPixels))
            val held = stroke
            val path = Path()
            when (s.kind) {
                Kind.DOWN -> {
                    if (held != null) continue
                    path.moveTo(to.x, to.y)
                    play(StrokeDescription(path, 0, 10, true), true)
                }
                Kind.MOVE, Kind.UP -> {
                    if (held == null) continue
                    path.moveTo(at.x, at.y)
                    if (to != at) path.lineTo(to.x, to.y)
                    val stay = s.kind == Kind.MOVE
                    play(held.continueStroke(path, 0, if (stay) 20 else 10, stay), stay)
                }
                Kind.WHEEL -> {
                    if (held != null || s.dy == 0f) continue
                    // One notch of the wheel is 100, about an eighth of the screen.
                    val end = px((to.y - s.dy / 800 * d.heightPixels) / d.heightPixels, d.heightPixels)
                    path.moveTo(to.x, to.y)
                    path.lineTo(to.x, end)
                    play(StrokeDescription(path, 0, 140), false)
                }
            }
            at = to
        }
    }

    private fun play(s: StrokeDescription, stay: Boolean) {
        busy = true
        stroke = if (stay) s else null
        val ok = dispatchGesture(GestureDescription.Builder().addStroke(s).build(), object : GestureResultCallback() {
            override fun onCompleted(g: GestureDescription?) {
                busy = false
                next()
            }

            // A real finger on the phone wins.
            override fun onCancelled(g: GestureDescription?) {
                busy = false
                stroke = null
                next()
            }
        }, main)
        if (!ok) {
            busy = false
            stroke = null
        }
    }

    // Keyboard.

    private fun key(k: String) {
        when (k) {
            "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            "notifications" -> performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)
            "backspace" -> press(KeyEvent.KEYCODE_DEL) { edit { text, from, to -> if (from == to && from > 0) Pair(text.removeRange(from - 1, from), from - 1) else Pair(text.removeRange(from, to), from) } }
            "delete" -> press(KeyEvent.KEYCODE_FORWARD_DEL) {}
            "tab" -> press(KeyEvent.KEYCODE_TAB) {}
            "left" -> press(KeyEvent.KEYCODE_DPAD_LEFT) {}
            "right" -> press(KeyEvent.KEYCODE_DPAD_RIGHT) {}
            "up" -> press(KeyEvent.KEYCODE_DPAD_UP) {}
            "down" -> press(KeyEvent.KEYCODE_DPAD_DOWN) {}
            "enter" -> press(KeyEvent.KEYCODE_ENTER) {
                if (Build.VERSION.SDK_INT >= 30) field()?.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
            }
        }
    }

    /** Android 13 lets this service type like a keyboard. Older ones need [older]. */
    private fun press(code: Int, older: () -> Unit) {
        if (Build.VERSION.SDK_INT < 33) return older()
        val c = inputMethod?.currentInputConnection ?: return
        c.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
        c.sendKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }

    private fun type(s: String) {
        if (s.isEmpty()) return
        if (Build.VERSION.SDK_INT >= 33) {
            inputMethod?.currentInputConnection?.commitText(s, 1, null)
        } else {
            edit { text, from, to -> Pair(text.replaceRange(from, to, s), from + s.length) }
        }
    }

    private fun field() = findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }

    /** Rewrites the focused field: gives its text and selection, takes the new text and cursor. */
    private fun edit(change: (String, Int, Int) -> Pair<CharSequence, Int>) {
        val f = field() ?: return
        val text = if (f.isShowingHintText) "" else f.text?.toString() ?: ""
        val a = f.textSelectionStart.let { if (it in 0..text.length) it else text.length }
        val b = f.textSelectionEnd.let { if (it in 0..text.length) it else text.length }
        val (now, cursor) = change(text, minOf(a, b), maxOf(a, b))
        f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, now)
        })
        f.performAction(AccessibilityNodeInfo.ACTION_SET_SELECTION, Bundle().apply {
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, cursor)
            putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, cursor)
        })
    }
}
