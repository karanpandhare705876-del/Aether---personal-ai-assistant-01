package ai.aether.companion

import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.min

/**
 * Persistent Device Bridge Client for Android Companion.
 * Pairs with AETHER via single-use code, persists scoped token in private SharedPreferences,
 * and polls allowlisted commands with automatic exponential-backoff reconnection.
 */
class AetherBridgeClient(
    private val context: Context,
    private val helper: AetherDeviceControlHelper
) {
    private val prefs by lazy {
        context.getSharedPreferences("aether_bridge_prefs", Context.MODE_PRIVATE)
    }
    private val running = AtomicBoolean(false)
    private var workerThread: Thread? = null

    fun isPaired(): Boolean = !prefs.getString("device_token", null).isNullOrBlank()

    fun getStatusJson(): String {
        return JSONObject().apply {
            put("paired", isPaired())
            put("running", running.get())
            put("deviceId", prefs.getString("device_id", "") ?: "")
            put("deviceName", prefs.getString("device_name", "") ?: "")
            put("serverUrl", prefs.getString("server_url", "") ?: "")
            put("lastSyncAt", prefs.getLong("last_sync_at", 0L))
            put("lastError", prefs.getString("last_error", "") ?: "")
        }.toString()
    }

    fun pair(serverUrl: String, code: String, deviceName: String): String {
        val cleanUrl = serverUrl.trim().trimEnd('/')
        if (!cleanUrl.startsWith("https://") && !cleanUrl.startsWith("http://")) {
            return JSONObject().put("ok", false).put("error", "Valid http(s) server URL required.").toString()
        }
        return try {
            val caps = JSONArray(listOf(
                "open_url", "open_app", "prepare_message", "native_hardware",
                "android_automation", "accessibility", "notifications", "calendar", "alarm"
            ))
            val body = JSONObject().apply {
                put("code", code.trim())
                put("name", deviceName.trim().ifBlank { "${Build.MANUFACTURER} ${Build.MODEL}" })
                put("type", "android")
                put("platform", "android-${Build.VERSION.SDK_INT}")
                put("capabilities", caps)
            }
            val resp = httpPost("$cleanUrl/api/bridge/devices/register", body.toString(), null)
            val json = JSONObject(resp)
            if (!json.optBoolean("ok", false)) {
                return resp
            }
            val token = json.optString("deviceToken", "")
            val deviceObj = json.optJSONObject("device")
            prefs.edit()
                .putString("server_url", cleanUrl)
                .putString("device_token", token)
                .putString("device_id", deviceObj?.optString("id", "") ?: "")
                .putString("device_name", deviceObj?.optString("name", deviceName) ?: deviceName)
                .putLong("last_sync_at", System.currentTimeMillis())
                .putString("last_error", "")
                .apply()
            startPolling()
            JSONObject().put("ok", true).put("device", deviceObj).toString()
        } catch (e: Exception) {
            val msg = e.message ?: "Pairing failed"
            prefs.edit().putString("last_error", msg).apply()
            JSONObject().put("ok", false).put("error", msg).toString()
        }
    }

    fun disconnect() {
        stopPolling()
        prefs.edit().clear().apply()
    }

    fun startPolling() {
        if (!isPaired() || running.getAndSet(true)) return
        workerThread = Thread {
            var failures = 0
            var reconnects = 0
            while (running.get()) {
                val server = prefs.getString("server_url", null)?.trimEnd('/')
                val token = prefs.getString("device_token", null)
                if (server.isNullOrBlank() || token.isNullOrBlank()) {
                    running.set(false)
                    break
                }
                try {
                    val respText = httpGet("$server/api/bridge/agent/poll", token)
                    if (failures > 0) {
                        reconnects += 1
                        prefs.edit().putInt("reconnect_count", reconnects).apply()
                        try {
                            val hb = JSONObject()
                                .put("platform", "android-${Build.VERSION.SDK_INT}")
                                .put("capabilities", JSONArray(listOf(
                                    "open_url", "open_app", "prepare_message", "native_hardware",
                                    "android_automation", "accessibility", "notifications", "calendar", "alarm"
                                )))
                            httpPost("$server/api/bridge/agent/heartbeat", hb.toString(), token)
                        } catch (_: Exception) {}
                    }
                    failures = 0
                    prefs.edit()
                        .putLong("last_sync_at", System.currentTimeMillis())
                        .putString("last_error", "")
                        .apply()

                    val json = JSONObject(respText)
                    val cmd = json.optJSONObject("command")
                    if (cmd != null) {
                        val cmdId = cmd.optString("id", "")
                        try {
                            val prog = JSONObject()
                                .put("stage", "executing_actions")
                                .put("pct", 35)
                                .put("note", "Executing ${cmd.optString("actionType", "android")} on Android...")
                            httpPost("$server/api/bridge/agent/commands/$cmdId/progress", prog.toString(), token)
                        } catch (_: Exception) {}
                        val result = executeBridgeCommand(cmd)
                        httpPost(
                            "$server/api/bridge/agent/commands/$cmdId/result",
                            result.toString(),
                            token
                        )
                    }
                } catch (e: Exception) {
                    failures += 1
                    prefs.edit().putString("last_error", e.message ?: "Reconnect error").apply()
                    if (e.message?.contains("HTTP 401") == true) {
                        running.set(false)
                        break
                    }
                }
                val delayMs = if (failures == 0) 3000L else min(30000L, 3000L * (1L shl min(failures, 4)))
                try {
                    Thread.sleep(delayMs)
                } catch (_: InterruptedException) {
                    break
                }
            }
        }.apply {
            isDaemon = true
            name = "AetherBridgePoller"
            start()
        }
    }

    fun stopPolling() {
        running.set(false)
        workerThread?.interrupt()
        workerThread = null
    }

    private fun executeBridgeCommand(cmd: JSONObject): JSONObject {
        val actionType = cmd.optString("actionType", "")
        val payload = cmd.optJSONObject("payload") ?: JSONObject()
        return try {
            when (actionType) {
                "open_url" -> {
                    val ok = helper.openUrl(payload.optString("targetUrl", ""))
                    JSONObject().put("ok", ok).put("note", if (ok) "Opened URL on Android." else "Could not open URL.")
                }
                "open_app" -> {
                    val ok = helper.launchApp(
                        payload.optString("packageName", ""),
                        payload.optString("targetUrl", "")
                    ) || helper.launchAppByLabel(payload.optString("appName", ""))
                    JSONObject().put("ok", ok).put("note", if (ok) "Launched app." else "App not found.")
                }
                "native_hardware" -> {
                    val hw = payload.optString("hardwareAction", "")
                    val ok = when {
                        hw.startsWith("volume:") -> helper.adjustVolume(hw.removePrefix("volume:"))
                        hw == "flashlight:on" -> helper.toggleFlashlight(true)
                        hw == "flashlight:off" -> helper.toggleFlashlight(false)
                        hw.startsWith("media:") -> helper.mediaControl(hw.removePrefix("media:"))
                        else -> false
                    }
                    JSONObject().put("ok", ok).put("note", if (ok) "Executed $hw" else "Unsupported hardware action: $hw")
                }
                "android_automation" -> {
                    val act = payload.optString("androidAction", "")
                    val value = payload.optString("value", "")
                    when (act) {
                        "inspect_screen" -> {
                            val summary = helper.dumpScreenHierarchyJson()
                            JSONObject().put("ok", true).put("note", "Screen hierarchy extracted.").put("screenSummary", summary.take(580))
                        }
                        "multi_step_plan" -> {
                            val steps = payload.optJSONArray("steps")?.toString() ?: "[]"
                            val res = JSONObject(helper.executeMultiStepPlanJson(steps))
                            JSONObject().put("ok", res.optBoolean("ok", false)).put("note", res.optString("summary", "Executed multi-step plan."))
                        }
                        "notification_list" -> {
                            val listJson = AetherNotificationListenerService.getRecentNotificationsJson()
                            JSONObject().put("ok", true).put("note", "Fetched notifications.").put("screenSummary", listJson.take(580))
                        }
                        "notification_reply" -> {
                            val ok = AetherNotificationListenerService.replyToNotification(
                                payload.optString("instruction", ""),
                                payload.optString("messageText", value)
                            )
                            JSONObject().put("ok", ok).put("note", if (ok) "Replied to notification." else "Reply failed or blocked.")
                        }
                        "set_alarm" -> {
                            val parts = value.split(":")
                            val h = parts.getOrNull(0)?.toIntOrNull() ?: 7
                            val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
                            val ok = helper.setAlarm(h, m, payload.optString("instruction", "AETHER Alarm"))
                            JSONObject().put("ok", ok).put("note", if (ok) "Set alarm for $h:$m" else "Could not set alarm.")
                        }
                        "set_timer" -> {
                            val sec = value.toIntOrNull() ?: 60
                            val ok = helper.setTimer(sec, payload.optString("instruction", "AETHER Timer"))
                            JSONObject().put("ok", ok).put("note", if (ok) "Set timer for ${sec}s" else "Could not set timer.")
                        }
                        "add_calendar_event" -> {
                            val title = payload.optString("instruction", value.ifBlank { "AETHER Event" })
                            val ok = helper.addCalendarEvent(title, payload.optString("messageText", ""), System.currentTimeMillis() + 3600_000L)
                            JSONObject().put("ok", ok).put("note", if (ok) "Opened calendar event draft." else "Could not open calendar.")
                        }
                        "settings_open" -> {
                            val ok = helper.openDeviceSetting(value.ifBlank { "general" })
                            JSONObject().put("ok", ok).put("note", if (ok) "Opened $value settings." else "Could not open settings.")
                        }
                        "device_health" -> {
                            val caps = helper.getCapabilitiesJson()
                            JSONObject().put("ok", true).put("note", "Reported Android health.").put("screenSummary", caps.take(580))
                        }
                        else -> {
                            val ok = helper.performAccessibilityAction(act, value)
                            JSONObject().put("ok", ok).put("note", if (ok) "Executed accessibility action $act." else "Accessibility action failed (enable Accessibility Service).")
                        }
                    }
                }
                else -> JSONObject().put("ok", false).put("note", "Unsupported Android bridge action: $actionType")
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("note", e.message ?: "Command execution error")
        }
    }

    private fun httpGet(urlStr: String, bearerToken: String): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8000
            readTimeout = 10000
            setRequestProperty("Authorization", "Bearer $bearerToken")
        }
        val code = conn.responseCode
        if (code !in 200..299) throw RuntimeException("HTTP $code")
        return BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
    }

    private fun httpPost(urlStr: String, body: String, bearerToken: String?): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 8000
            readTimeout = 10000
            setRequestProperty("Content-Type", "application/json")
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
        }
        OutputStreamWriter(conn.outputStream).use { it.write(body) }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.let { BufferedReader(InputStreamReader(it)).use { r -> r.readText() } } ?: ""
        if (code !in 200..299) throw RuntimeException("HTTP $code: $text")
        return text
    }
}
