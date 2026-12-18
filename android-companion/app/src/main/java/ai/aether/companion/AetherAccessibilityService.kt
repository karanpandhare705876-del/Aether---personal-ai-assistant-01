package ai.aether.companion

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo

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

    fun clickByText(query: String): Boolean {
        val target = query.trim()
        if (target.isEmpty()) return false
        val root = getTargetRootWindow() ?: return false
        val node = findNodeByText(root, target) ?: return false
        var clickable: AccessibilityNodeInfo? = node
        while (clickable != null && !clickable.isClickable) {
            clickable = clickable.parent
        }
        return (clickable ?: node).performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    fun typeTextIntoFocused(text: String): Boolean {
        val root = getTargetRootWindow() ?: return false
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            ?: findFirstEditable(root)
            ?: return false
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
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
        if (node.isEditable) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findFirstEditable(child)
            if (match != null) return match
        }
        return null
    }

    private fun findNodeByText(node: AccessibilityNodeInfo, target: String): AccessibilityNodeInfo? {
        val nodeText = node.text?.toString() ?: ""
        val contentDesc = node.contentDescription?.toString() ?: ""
        if (nodeText.contains(target, ignoreCase = true) ||
            contentDesc.contains(target, ignoreCase = true)
        ) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findNodeByText(child, target)
            if (found != null) return found
        }
        return null
    }
}
