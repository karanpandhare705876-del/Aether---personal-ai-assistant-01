package ai.aether.companion

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import org.json.JSONArray
import org.json.JSONObject

class AetherAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: AetherAccessibilityService? = null

        fun isEnabled(): Boolean = instance != null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // On-demand window inspection only when triggered explicitly by user command.
    }

    override fun onInterrupt() {
        // OS temporarily interrupted accessibility feedback
    }

    override fun onUnbind(intent: Intent?): Boolean {
        if (instance === this) {
            instance = null
        }
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        if (instance === this) {
            instance = null
        }
        super.onDestroy()
    }

    /**
     * When the floating AETHER overlay is visible, active focus may temporarily point to AETHER's
     * own package; fall back to the top non-AETHER interactive application window so scroll, tap,
     * and text input target the user's underlying app rather than AETHER's own controls.
     */
    private fun getTargetRootWindow(): AccessibilityNodeInfo? {
        val ownPkg = applicationContext.packageName
        val active = rootInActiveWindow
        if (active != null && active.packageName?.toString() != ownPkg) {
            return active
        }
        val appWindows = windows ?: return active
        val targetWin = appWindows
            .filter { win ->
                win.type == AccessibilityWindowInfo.TYPE_APPLICATION &&
                    win.root?.packageName?.toString() != ownPkg
            }
            .maxByOrNull { it.layer }
        return targetWin?.root ?: active
    }

    fun performNavigation(action: String): Boolean {
        return when (action.lowercase()) {
            "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            "notifications" -> performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)
            "quick_settings" -> performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS)
            "screenshot" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    performGlobalAction(GLOBAL_ACTION_TAKE_SCREENSHOT)
                } else {
                    false
                }
            }
            else -> false
        }
    }

    fun scrollCurrentScreen(forward: Boolean): Boolean {
        val root = getTargetRootWindow() ?: return false
        val scrollable = findFirstScrollable(root) ?: return false
        val act = if (forward) {
            AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
        } else {
            AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
        }
        return scrollable.performAction(act)
    }

    fun performSwipe(direction: String): Boolean {
        val dm = resources.displayMetrics
        val w = dm.widthPixels.toFloat().coerceAtLeast(360f)
        val h = dm.heightPixels.toFloat().coerceAtLeast(640f)
        val cx = w * 0.5f
        val cy = h * 0.5f

        val (startX, startY, endX, endY) = when (direction.lowercase()) {
            "up", "swipe_up" -> arrayOf(cx, h * 0.72f, cx, h * 0.28f)
            "down", "swipe_down" -> arrayOf(cx, h * 0.28f, cx, h * 0.72f)
            "left", "swipe_left" -> arrayOf(w * 0.82f, cy, w * 0.18f, cy)
            "right", "swipe_right" -> arrayOf(w * 0.18f, cy, w * 0.82f, cy)
            else -> return false
        }

        val path = Path().apply {
            moveTo(startX, startY)
            lineTo(endX, endY)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 280L)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun performTapAt(x: Float, y: Float): Boolean {
        if (x < 0f || y < 0f) return false
        val path = Path().apply {
            moveTo(x, y)
            lineTo(x + 1f, y + 1f)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 60L)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun clickByText(query: String): Boolean {
        val target = query.trim()
        if (target.isEmpty()) return false
        val root = getTargetRootWindow() ?: return false
        val node = findNodeByTarget(root, target) ?: return false
        var clickable: AccessibilityNodeInfo? = node
        while (clickable != null && !clickable.isClickable) {
            clickable = clickable.parent
        }
        val targetNode = clickable ?: node
        if (targetNode.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            return true
        }
        val rect = Rect()
        targetNode.getBoundsInScreen(rect)
        if (!rect.isEmpty) {
            return performTapAt(rect.exactCenterX(), rect.exactCenterY())
        }
        return false
    }

    fun scrollAndClick(query: String, maxScrolls: Int = 4): Boolean {
        if (clickByText(query)) return true
        val attempts = maxScrolls.coerceIn(1, 6)
        for (i in 0 until attempts) {
            if (!scrollCurrentScreen(forward = true) && !performSwipe("up")) {
                break
            }
            try {
                Thread.sleep(240)
            } catch (_: InterruptedException) {
                break
            }
            if (clickByText(query)) return true
        }
        return false
    }

    fun typeTextIntoFocused(text: String): Boolean {
        val root = getTargetRootWindow() ?: return false
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            ?: findFirstEditable(root)
            ?: return false
        if (focused.isPassword) return false
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    fun typeIntoField(fieldHint: String, text: String): Boolean {
        val hint = fieldHint.trim()
        if (hint.isEmpty()) return typeTextIntoFocused(text)
        val root = getTargetRootWindow() ?: return false
        val target = findEditableByHint(root, hint) ?: return typeTextIntoFocused(text)
        if (target.isPassword) return false
        target.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        target.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    fun dumpScreenHierarchyJson(): String {
        val root = getTargetRootWindow() ?: return JSONObject().apply {
            put("ok", false)
            put("error", "No active target application window.")
        }.toString()

        val nodesArray = JSONArray()
        var hasPasswordField = false
        var hasOtpOrCaptcha = false
        val maxNodes = 80

        fun walk(node: AccessibilityNodeInfo, depth: Int) {
            if (nodesArray.length() >= maxNodes || depth > 14) return
            val nodeText = node.text?.toString()?.trim() ?: ""
            val contentDesc = node.contentDescription?.toString()?.trim() ?: ""
            val viewId = node.viewIdResourceName ?: ""
            val hint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                node.hintText?.toString()?.trim() ?: ""
            } else {
                ""
            }
            if (node.isPassword) {
                hasPasswordField = true
            }
            val combined = "$nodeText $contentDesc $hint $viewId".lowercase()
            if (combined.contains("otp") ||
                combined.contains("verification code") ||
                combined.contains("captcha") ||
                combined.contains("two-factor") ||
                combined.contains("2fa") ||
                combined.contains("sign in") ||
                combined.contains("log in")
            ) {
                hasOtpOrCaptcha = true
            }

            if (node.isClickable || node.isEditable || node.isScrollable ||
                nodeText.isNotEmpty() || contentDesc.isNotEmpty() || hint.isNotEmpty()
            ) {
                val rect = Rect()
                node.getBoundsInScreen(rect)
                val obj = JSONObject().apply {
                    put("className", node.className?.toString()?.substringAfterLast('.') ?: "")
                    put("viewId", viewId.substringAfterLast('/'))
                    put("text", if (node.isPassword) "[REDACTED_PASSWORD]" else nodeText.take(120))
                    put("contentDescription", contentDesc.take(120))
                    put("hint", hint.take(80))
                    put("clickable", node.isClickable)
                    put("editable", node.isEditable)
                    put("scrollable", node.isScrollable)
                    put("checked", node.isChecked)
                    put("selected", node.isSelected)
                    put("bounds", JSONArray(listOf(rect.left, rect.top, rect.right, rect.bottom)))
                }
                nodesArray.put(obj)
            }

            for (i in 0 until node.childCount) {
                if (nodesArray.length() >= maxNodes) break
                val child = node.getChild(i) ?: continue
                walk(child, depth + 1)
            }
        }

        walk(root, 0)
        return JSONObject().apply {
            put("ok", true)
            put("packageName", root.packageName?.toString() ?: "")
            put("hasSensitiveGate", hasPasswordField || hasOtpOrCaptcha)
            put("hasPasswordField", hasPasswordField)
            put("hasOtpOrCaptcha", hasOtpOrCaptcha)
            put("nodeCount", nodesArray.length())
            put("nodes", nodesArray)
        }.toString()
    }

    private fun findFirstScrollable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isScrollable) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findFirstScrollable(child)
            if (match != null) return match
        }
        return null
    }

    private fun findFirstEditable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isEditable && !node.isPassword) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findFirstEditable(child)
            if (match != null) return match
        }
        return null
    }

    private fun findEditableByHint(node: AccessibilityNodeInfo, target: String): AccessibilityNodeInfo? {
        if (node.isEditable && !node.isPassword) {
            val text = node.text?.toString() ?: ""
            val desc = node.contentDescription?.toString() ?: ""
            val viewId = node.viewIdResourceName ?: ""
            val hint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                node.hintText?.toString() ?: ""
            } else {
                ""
            }
            if (text.contains(target, ignoreCase = true) ||
                desc.contains(target, ignoreCase = true) ||
                hint.contains(target, ignoreCase = true) ||
                viewId.contains(target, ignoreCase = true)
            ) {
                return node
            }
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findEditableByHint(child, target)
            if (found != null) return found
        }
        return null
    }

    private fun findNodeByTarget(node: AccessibilityNodeInfo, target: String): AccessibilityNodeInfo? {
        val nodeText = node.text?.toString() ?: ""
        val contentDesc = node.contentDescription?.toString() ?: ""
        val viewId = node.viewIdResourceName ?: ""
        if (nodeText.contains(target, ignoreCase = true) ||
            contentDesc.contains(target, ignoreCase = true) ||
            viewId.endsWith(target, ignoreCase = true)
        ) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findNodeByTarget(child, target)
            if (found != null) return found
        }
        return null
    }
}
