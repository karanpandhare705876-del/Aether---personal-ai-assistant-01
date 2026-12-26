package ai.aether.companion

import android.app.Notification
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

class AetherNotificationListenerService : NotificationListenerService() {

    data class CapturedNotification(
        val key: String,
        val packageName: String,
        val title: String,
        val text: String,
        val postedAt: Long,
        val canReply: Boolean,
        val replyAction: Notification.Action?,
        val remoteInput: RemoteInput?
    )

    companion object {
        @Volatile
        var instance: AetherNotificationListenerService? = null

        private val recentNotifications = ConcurrentHashMap<String, CapturedNotification>()
        private const val MAX_STORED = 40

        private val SENSITIVE_REGEX = Regex(
            "(otp|verification code|one-time password|2fa|two-factor|cvv|pin code)",
            RegexOption.IGNORE_CASE
        )

        fun isEnabled(context: Context): Boolean {
            val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
            val cn = ComponentName(context, AetherNotificationListenerService::class.java).flattenToString()
            return flat.contains(cn)
        }

        fun getRecentNotificationsJson(): String {
            val arr = JSONArray()
            recentNotifications.values
                .sortedByDescending { it.postedAt }
                .take(25)
                .forEach { n ->
                    val redacted = SENSITIVE_REGEX.containsMatchIn("${n.title} ${n.text}")
                    arr.put(JSONObject().apply {
                        put("key", n.key)
                        put("packageName", n.packageName)
                        put("title", n.title.take(80))
                        put("text", if (redacted) "[REDACTED_SENSITIVE_CODE]" else n.text.take(200))
                        put("postedAt", n.postedAt)
                        put("canReply", n.canReply && !redacted)
                    })
                }
            return JSONObject().apply {
                put("ok", true)
                put("listenerActive", instance != null)
                put("count", arr.length())
                put("notifications", arr)
            }.toString()
        }

        fun replyToNotification(key: String, replyText: String): Boolean {
            val svc = instance ?: return false
            val target = recentNotifications[key] ?: return false
            val action = target.replyAction ?: return false
            val remoteInput = target.remoteInput ?: return false
            val cleanReply = replyText.trim().take(500)
            if (cleanReply.isEmpty()) return false
            if (SENSITIVE_REGEX.containsMatchIn("${target.title} ${target.text}")) return false

            val intent = Intent()
            val bundle = Bundle().apply {
                putCharSequence(remoteInput.resultKey, cleanReply)
            }
            RemoteInput.addResultsToIntent(arrayOf(remoteInput), intent, bundle)
            return try {
                action.actionIntent.send(svc, 0, intent)
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
    }

    override fun onListenerDisconnected() {
        if (instance === this) instance = null
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val pkg = sbn.packageName ?: return
        if (pkg == packageName) return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim() ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim() ?: ""
        if (title.isEmpty() && text.isEmpty()) return

        var replyAction: Notification.Action? = null
        var remoteInput: RemoteInput? = null
        sbn.notification?.actions?.forEach { act ->
            val ri = act.remoteInputs?.firstOrNull { it.allowFreeFormInput }
            if (ri != null && replyAction == null) {
                replyAction = act
                remoteInput = ri
            }
        }

        if (recentNotifications.size >= MAX_STORED) {
            val oldest = recentNotifications.values.minByOrNull { it.postedAt }?.key
            if (oldest != null) recentNotifications.remove(oldest)
        }

        recentNotifications[sbn.key] = CapturedNotification(
            key = sbn.key,
            packageName = pkg,
            title = title,
            text = text,
            postedAt = sbn.postTime,
            canReply = replyAction != null && remoteInput != null,
            replyAction = replyAction,
            remoteInput = remoteInput
        )
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        sbn?.key?.let { recentNotifications.remove(it) }
    }
}
