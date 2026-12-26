package ai.aether.companion

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.AlarmClock
import android.provider.Settings
import android.view.KeyEvent
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

class AetherDeviceControlHelper(private val context: Context) {

    companion object {
        private val ALLOWED_URL_SCHEMES = setOf("https", "http", "tel", "mailto", "sms", "geo")
    }

    fun launchApp(packageName: String, fallbackUrl: String): Boolean {
        val pm = context.packageManager
        val cleanPkg = packageName.trim()
        if (cleanPkg.isNotEmpty()) {
            val launchIntent = pm.getLaunchIntentForPackage(cleanPkg)?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (launchIntent != null) {
                return try {
                    context.startActivity(launchIntent)
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }
        return if (fallbackUrl.isNotBlank()) openUrl(fallbackUrl) else false
    }

    fun launchAppByLabel(appName: String): Boolean {
        val target = appName.trim()
        if (target.isEmpty()) return false
        val pm = context.packageManager
        val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(mainIntent, PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(mainIntent, 0)
        }

        val exactMatch = resolveInfos.firstOrNull {
            it.loadLabel(pm).toString().equals(target, ignoreCase = true)
        } ?: resolveInfos.firstOrNull {
            it.loadLabel(pm).toString().contains(target, ignoreCase = true)
        } ?: return false

        val pkg = exactMatch.activityInfo?.packageName ?: return false
        return launchApp(pkg, "")
    }

    fun openUrl(rawUrl: String): Boolean {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) return false
        val uri = Uri.parse(trimmed)
        val scheme = uri.scheme?.lowercase(Locale.US) ?: return false
        if (scheme !in ALLOWED_URL_SCHEMES) return false

        val action = when (scheme) {
            "tel" -> Intent.ACTION_DIAL
            "sms", "mailto" -> Intent.ACTION_SENDTO
            else -> Intent.ACTION_VIEW
        }
        val intent = Intent(action, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            if (action != Intent.ACTION_VIEW) {
                try {
                    context.startActivity(Intent(Intent.ACTION_VIEW, uri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    })
                    true
                } catch (_: Exception) {
                    false
                }
            } else {
                false
            }
        }
    }

    fun toggleFlashlight(enable: Boolean): Boolean {
        return try {
            val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val torchId = cm.cameraIdList.firstOrNull { id ->
                cm.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } ?: return false
            cm.setTorchMode(torchId, enable)
            true
        } catch (_: CameraAccessException) {
            false
        } catch (_: SecurityException) {
            false
        } catch (_: Exception) {
            false
        }
    }

    fun adjustVolume(direction: String): Boolean {
        return try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val dir = when (direction.lowercase(Locale.US)) {
                "up" -> AudioManager.ADJUST_RAISE
                "down" -> AudioManager.ADJUST_LOWER
                "mute" -> AudioManager.ADJUST_MUTE
                "unmute" -> AudioManager.ADJUST_UNMUTE
                else -> return false
            }
            am.adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, AudioManager.FLAG_SHOW_UI)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun mediaControl(action: String): Boolean {
        return try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val keyCode = when (action.lowercase(Locale.US)) {
                "play_pause" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
                "previous" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
                else -> return false
            }
            val now = SystemClock.uptimeMillis()
            am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
            am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, keyCode, 0))
            true
        } catch (_: Exception) {
            false
        }
    }

    fun openDeviceSetting(setting: String): Boolean {
        val action = when (setting.lowercase(Locale.US)) {
            "wifi" -> Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "display" -> Settings.ACTION_DISPLAY_SETTINGS
            "sound" -> Settings.ACTION_SOUND_SETTINGS
            "battery" -> Settings.ACTION_BATTERY_SAVER_SETTINGS
            "location" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
            "accessibility" -> Settings.ACTION_ACCESSIBILITY_SETTINGS
            "overlay" -> Settings.ACTION_MANAGE_OVERLAY_PERMISSION
            else -> Settings.ACTION_SETTINGS
        }
        val intent = Intent(action).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (action == Settings.ACTION_MANAGE_OVERLAY_PERMISSION) {
                data = Uri.parse("package:${context.packageName}")
            }
        }
        return try {
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun setAlarm(hour: Int, minute: Int, label: String): Boolean {
        if (hour !in 0..23 || minute !in 0..59) return false
        val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
            putExtra(AlarmClock.EXTRA_HOUR, hour)
            putExtra(AlarmClock.EXTRA_MINUTES, minute)
            putExtra(AlarmClock.EXTRA_MESSAGE, label.ifBlank { "AETHER Alarm" })
            putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun setTimer(seconds: Int, label: String): Boolean {
        if (seconds !in 1..86400) return false
        val intent = Intent(AlarmClock.ACTION_SET_TIMER).apply {
            putExtra(AlarmClock.EXTRA_LENGTH, seconds)
            putExtra(AlarmClock.EXTRA_MESSAGE, label.ifBlank { "AETHER Timer" })
            putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun performAccessibilityAction(action: String, targetText: String): Boolean {
        val svc = AetherAccessibilityService.instance ?: return false
        return when (action.lowercase(Locale.US)) {
            "home", "back", "recents", "notifications", "quick_settings", "screenshot" ->
                svc.performNavigation(action)
            "scroll_down" -> svc.scrollCurrentScreen(forward = true)
            "scroll_up" -> svc.scrollCurrentScreen(forward = false)
            "swipe_up", "swipe_down", "swipe_left", "swipe_right" ->
                svc.performSwipe(action)
            "click_text" -> svc.clickByText(targetText)
            "scroll_and_click" -> svc.scrollAndClick(targetText)
            "tap_xy" -> {
                val parts = targetText.split(",")
                val x = parts.getOrNull(0)?.trim()?.toFloatOrNull() ?: return false
                val y = parts.getOrNull(1)?.trim()?.toFloatOrNull() ?: return false
                svc.performTapAt(x, y)
            }
            "type_text" -> svc.typeTextIntoFocused(targetText)
            "type_into" -> {
                val idx = targetText.indexOf("::")
                if (idx >= 0) {
                    svc.typeIntoField(targetText.substring(0, idx), targetText.substring(idx + 2))
                } else {
                    svc.typeTextIntoFocused(targetText)
                }
            }
            else -> false
        }
    }

    fun dumpScreenHierarchyJson(): String {
        val svc = AetherAccessibilityService.instance
            ?: return JSONObject().apply {
                put("ok", false)
                put("accessibilityRequired", true)
                put("error", "Accessibility Service is not enabled.")
            }.toString()
        return svc.dumpScreenHierarchyJson()
    }

    fun createMediaFolder(folderName: String, category: String = "pictures"): String {
        val safeName = folderName.trim().replace(Regex("[^a-zA-Z0-9 _.-]"), "_").take(64)
        if (safeName.isEmpty()) {
            return JSONObject().apply {
                put("ok", false)
                put("error", "Folder name is required.")
            }.toString()
        }
        return try {
            val baseDir = when (category.lowercase(Locale.US)) {
                "documents", "docs" -> context.getExternalFilesDir(android.os.Environment.DIRECTORY_DOCUMENTS)
                else -> context.getExternalFilesDir(android.os.Environment.DIRECTORY_PICTURES)
            } ?: context.filesDir
            val targetDir = java.io.File(baseDir, safeName)
            val created = targetDir.exists() || targetDir.mkdirs()
            JSONObject().apply {
                put("ok", created)
                put("folderName", safeName)
                put("path", targetDir.absolutePath)
                if (!created) put("error", "Could not create folder on device storage.")
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("error", e.message ?: "Folder creation failed.")
            }.toString()
        }
    }

    fun downloadFile(rawUrl: String, fileName: String): Boolean {
        val trimmed = rawUrl.trim()
        val uri = Uri.parse(trimmed)
        val scheme = uri.scheme?.lowercase(Locale.US) ?: return false
        if (scheme != "https" && scheme != "http") return false
        val cleanName = fileName.trim().replace(Regex("[^a-zA-Z0-9._-]"), "_").ifEmpty { "aether_download" }
        return try {
            val dm = context.getSystemService(Context.DOWNLOAD_SERVICE) as android.app.DownloadManager
            val req = android.app.DownloadManager.Request(uri).apply {
                setTitle(cleanName)
                setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalFilesDir(context, android.os.Environment.DIRECTORY_DOWNLOADS, cleanName)
            }
            dm.enqueue(req)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun listInstalledAppsJson(): String {
        val pm = context.packageManager
        val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(mainIntent, PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(mainIntent, 0)
        }
        val arr = JSONArray()
        resolveInfos.take(150).forEach { ri ->
            val obj = JSONObject()
            obj.put("name", ri.loadLabel(pm).toString())
            obj.put("packageName", ri.activityInfo?.packageName ?: "")
            arr.put(obj)
        }
        return arr.toString()
    }

    fun getCapabilitiesJson(): String {
        val hasFlash = try {
            val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            cm.cameraIdList.any {
                cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
        } catch (_: Exception) {
            false
        }
        val hasMic = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val hasCamera = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        val pm = context.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        val ignoringBattery = pm.isIgnoringBatteryOptimizations(context.packageName)

        return JSONObject().apply {
            put("androidNative", true)
            put("accessibilityEnabled", AetherAccessibilityService.isEnabled())
            put("notificationListenerEnabled", AetherNotificationListenerService.isEnabled(context))
            put("overlayEnabled", Settings.canDrawOverlays(context))
            put("batteryUnrestricted", ignoringBattery)
            put("hasFlashlight", hasFlash)
            put("hasMicPermission", hasMic)
            put("hasCameraPermission", hasCamera)
            put("sdkInt", Build.VERSION.SDK_INT)
        }.toString()
    }

    fun addCalendarEvent(title: String, description: String, startTimeMs: Long): Boolean {
        val intent = Intent(Intent.ACTION_INSERT).apply {
            data = android.provider.CalendarContract.Events.CONTENT_URI
            putExtra(android.provider.CalendarContract.Events.TITLE, title.ifBlank { "AETHER Event" })
            putExtra(android.provider.CalendarContract.Events.DESCRIPTION, description)
            putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, startTimeMs)
            putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, startTimeMs + 3600_000L)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            context.startActivity(intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Execute -> Verify -> Retry -> Recover loop for multi-step Android UI plans.
     */
    fun executeMultiStepPlanJson(stepsJson: String): String {
        val results = JSONArray()
        var completed = 0
        val steps = try {
            JSONArray(stepsJson)
        } catch (_: Exception) {
            return JSONObject().put("ok", false).put("summary", "Invalid steps JSON.").toString()
        }
        for (i in 0 until steps.length().coerceAtMost(15)) {
            val step = steps.optJSONObject(i) ?: continue
            val action = step.optString("action", "")
            val target = step.optString("target", "")
            val expectedText = step.optString("verifyText", "")
            val retries = step.optInt("retries", 1).coerceIn(0, 3)

            var ok = false
            var attempts = 0
            while (attempts <= retries && !ok) {
                attempts += 1
                ok = when (action) {
                    "launch_app" -> launchApp(target, step.optString("fallbackUrl", "")) || launchAppByLabel(target)
                    "open_url" -> openUrl(target)
                    "wait" -> {
                        try {
                            Thread.sleep(target.toLongOrNull()?.coerceIn(200L, 4000L) ?: 600L)
                            true
                        } catch (_: InterruptedException) {
                            false
                        }
                    }
                    else -> performAccessibilityAction(action, target)
                }
                if (ok && expectedText.isNotBlank()) {
                    try { Thread.sleep(350L) } catch (_: InterruptedException) {}
                    val dump = dumpScreenHierarchyJson()
                    ok = dump.contains(expectedText, ignoreCase = true)
                }
                if (!ok && attempts <= retries) {
                    try { Thread.sleep(400L * attempts) } catch (_: InterruptedException) {}
                }
            }
            if (ok) completed += 1
            results.put(JSONObject().apply {
                put("step", i + 1)
                put("action", action)
                put("ok", ok)
                put("attempts", attempts)
            })
            if (!ok && !step.optBoolean("optional", false)) {
                return JSONObject().apply {
                    put("ok", false)
                    put("completed", completed)
                    put("total", steps.length())
                    put("summary", "Stopped at step ${i + 1} ($action) after $attempts attempt(s).")
                    put("results", results)
                }.toString()
            }
        }
        return JSONObject().apply {
            put("ok", true)
            put("completed", completed)
            put("total", steps.length())
            put("summary", "Completed $completed/${steps.length()} Android automation steps.")
            put("results", results)
        }.toString()
    }
}
