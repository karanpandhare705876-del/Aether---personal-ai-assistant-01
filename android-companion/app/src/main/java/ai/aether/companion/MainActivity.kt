package ai.aether.companion

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var splashOverlay: FrameLayout
    private lateinit var audioManager: AetherAudioManager
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingSttLangTag: String? = null

    private val prefs by lazy {
        getSharedPreferences("aether_android_prefs", Context.MODE_PRIVATE)
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        // Fulfill any pending WebView getUserMedia() request immediately after the user approves
        val pending = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (pending != null) {
            val allowed = pending.resources.filter { res ->
                when (res) {
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                        results[Manifest.permission.RECORD_AUDIO] == true ||
                            ContextCompat.checkSelfPermission(
                                this,
                                Manifest.permission.RECORD_AUDIO
                            ) == PackageManager.PERMISSION_GRANTED
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                        results[Manifest.permission.CAMERA] == true ||
                            ContextCompat.checkSelfPermission(
                                this,
                                Manifest.permission.CAMERA
                            ) == PackageManager.PERMISSION_GRANTED
                    else -> true
                }
            }.toTypedArray()
            if (allowed.isNotEmpty()) pending.grant(allowed) else pending.deny()
        }

        // If native STT was waiting for RECORD_AUDIO, start it immediately once granted
        val waitingLang = pendingSttLangTag
        pendingSttLangTag = null
        if (waitingLang != null) {
            if (results[Manifest.permission.RECORD_AUDIO] == true || audioManager.isMicPermissionGranted()) {
                audioManager.startListening(waitingLang)
            } else {
                dispatchNativeVoiceEvent(
                    org.json.JSONObject()
                        .put("type", "stt_error")
                        .put("error", "permission_denied")
                )
            }
        }
    }

    private fun dispatchNativeVoiceEvent(payload: org.json.JSONObject) {
        if (!::webView.isInitialized) return
        val js = "window.__aetherNativeVoiceEvent && window.__aetherNativeVoiceEvent(${payload});"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        audioManager = AetherAudioManager(this) { payload ->
            dispatchNativeVoiceEvent(payload)
        }
        requestOptionalRuntimePermissions()

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                allowFileAccess = false
                allowContentAccess = false
            }
            addJavascriptInterface(AetherAndroidBridge(), "AetherAndroid")
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    request ?: return
                    runOnUiThread {
                        val missingAndroidPerms = mutableListOf<String>()
                        val allowed = mutableListOf<String>()
                        for (res in request.resources) {
                            when (res) {
                                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                                    if (ContextCompat.checkSelfPermission(
                                            this@MainActivity,
                                            Manifest.permission.RECORD_AUDIO
                                        ) == PackageManager.PERMISSION_GRANTED
                                    ) {
                                        allowed.add(res)
                                    } else {
                                        missingAndroidPerms.add(Manifest.permission.RECORD_AUDIO)
                                    }
                                }
                                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                                    if (ContextCompat.checkSelfPermission(
                                            this@MainActivity,
                                            Manifest.permission.CAMERA
                                        ) == PackageManager.PERMISSION_GRANTED
                                    ) {
                                        allowed.add(res)
                                    } else {
                                        missingAndroidPerms.add(Manifest.permission.CAMERA)
                                    }
                                }
                                else -> allowed.add(res)
                            }
                        }
                        if (missingAndroidPerms.isNotEmpty()) {
                            pendingWebPermissionRequest?.deny()
                            pendingWebPermissionRequest = request
                            permissionLauncher.launch(missingAndroidPerms.distinct().toTypedArray())
                        } else if (allowed.isNotEmpty()) {
                            request.grant(allowed.toTypedArray())
                        } else {
                            request.deny()
                        }
                    }
                }
            }
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    hideSplash()
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        view?.loadUrl("file:///android_asset/offline.html")
                        hideSplash()
                    }
                }
            }
        }

        splashOverlay = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#02040a"))
            val badge = TextView(this@MainActivity).apply {
                text = "AETHER · AERIS\nOne Intelligence, Multiple Forms"
                setTextColor(Color.parseColor("#7dd3fc"))
                textSize = 18f
                gravity = Gravity.CENTER
            }
            addView(
                badge,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER
                )
            )
        }

        root.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        root.addView(
            splashOverlay,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        val targetUrl = resolveInitialLaunchUrl(intent)
        if (isNetworkAvailable()) {
            webView.loadUrl(targetUrl)
        } else {
            webView.loadUrl("file:///android_asset/offline.html")
            hideSplash()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val routeUrl = resolveInitialLaunchUrl(intent)
        if (isNetworkAvailable()) {
            webView.loadUrl(routeUrl)
        }
    }

    private fun resolveInitialLaunchUrl(launchIntent: Intent?): String {
        val baseUrl = getSafeHostUrl().trimEnd('/')
        if (launchIntent == null) return baseUrl
        val route = launchIntent.getStringExtra("aether_launch_route")?.trim()?.lowercase(Locale.US)
        if (route == "chatbot" || route == "voice" || route == "settings" || route == "ide") {
            return "$baseUrl/#$route"
        }
        if (launchIntent.action == Intent.ACTION_SEND && launchIntent.type == "text/plain") {
            val sharedText = launchIntent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
            if (sharedText.isNotEmpty()) {
                return "$baseUrl/?shared=${Uri.encode(sharedText.take(2000))}#chatbot"
            }
        }
        return baseUrl
    }

    private fun hideSplash() {
        if (splashOverlay.visibility == View.VISIBLE) {
            splashOverlay.animate()
                .alpha(0f)
                .setDuration(260)
                .withEndAction { splashOverlay.visibility = View.GONE }
                .start()
        }
    }

    private fun getSafeHostUrl(): String {
        val raw = prefs.getString("host_url", BuildConfig.DEFAULT_HOST_URL)
            ?: BuildConfig.DEFAULT_HOST_URL
        val parsed = Uri.parse(raw.trim())
        val scheme = parsed.scheme?.lowercase(Locale.US)
        return if (scheme == "https" || scheme == "http") {
            parsed.toString()
        } else {
            BuildConfig.DEFAULT_HOST_URL
        }
    }

    private fun isNetworkAvailable(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun requestOptionalRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.CAMERA)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    override fun onPause() {
        audioManager.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        pendingWebPermissionRequest?.deny()
        pendingWebPermissionRequest = null
        bridgeClient.stopPolling()
        audioManager.release()
        super.onDestroy()
    }

    private val deviceControl by lazy { AetherDeviceControlHelper(this) }
    private val bridgeClient by lazy { AetherBridgeClient(this, deviceControl) }

    inner class AetherAndroidBridge {
        @JavascriptInterface
        fun speak(text: String) {
            audioManager.speak(text, "en-IN", 1.0f, 1.0f, 1.0f)
        }

        @JavascriptInterface
        fun speakWithOptions(
            text: String,
            langTag: String,
            rate: Float,
            pitch: Float,
            volume: Float
        ): Boolean {
            return audioManager.speak(text, langTag, rate, pitch, volume)
        }

        @JavascriptInterface
        fun pauseSpeaking() {
            audioManager.pauseSpeaking()
        }

        @JavascriptInterface
        fun resumeSpeaking(): Boolean {
            return audioManager.resumeSpeaking()
        }

        @JavascriptInterface
        fun stopSpeaking() {
            audioManager.stopSpeaking()
        }

        @JavascriptInterface
        fun setMediaVolumePercent(percent: Int): Boolean {
            return audioManager.setMediaVolumePercent(percent)
        }

        @JavascriptInterface
        fun getMediaVolumePercent(): Int {
            return audioManager.getMediaVolumePercent()
        }

        @JavascriptInterface
        fun startListening(langTag: String): Boolean {
            if (!audioManager.isMicPermissionGranted()) {
                pendingSttLangTag = langTag
                runOnUiThread {
                    permissionLauncher.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
                }
                return true
            }
            return audioManager.startListening(langTag)
        }

        @JavascriptInterface
        fun stopListening() {
            audioManager.stopListening()
        }

        @JavascriptInterface
        fun cancelListening() {
            audioManager.cancelListening()
        }

        @JavascriptInterface
        fun isSpeechRecognitionAvailable(): Boolean {
            return audioManager.isSpeechRecognitionAvailable()
        }

        @JavascriptInterface
        fun getAudioDiagnostics(): String {
            return audioManager.getAudioDiagnosticsJson()
        }

        @JavascriptInterface
        fun requestMicPermission(): Boolean {
            if (audioManager.isMicPermissionGranted()) return true
            runOnUiThread {
                permissionLauncher.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
            }
            return false
        }

        @JavascriptInterface
        fun shareText(title: String, body: String) {
            runOnUiThread {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, title)
                    putExtra(Intent.EXTRA_TEXT, body)
                }
                startActivity(Intent.createChooser(intent, "Share via AETHER"))
            }
        }

        @JavascriptInterface
        fun openOverlaySettings() {
            runOnUiThread {
                startActivity(Intent(this@MainActivity, OverlayPermissionActivity::class.java))
            }
        }

        @JavascriptInterface
        fun startAetherOverlay(): Boolean {
            return startCompanionService(AetherOverlayService::class.java)
        }

        @JavascriptInterface
        fun stopAetherOverlay(): Boolean {
            stopService(Intent(this@MainActivity, AetherOverlayService::class.java))
            return true
        }

        @JavascriptInterface
        fun startAerisOverlay(): Boolean {
            return startCompanionService(AerisOverlayService::class.java)
        }

        @JavascriptInterface
        fun stopAerisOverlay(): Boolean {
            stopService(Intent(this@MainActivity, AerisOverlayService::class.java))
            return true
        }

        @JavascriptInterface
        fun getOverlayStates(): String {
            return "{\"aether\":${BaseCompanionOverlayService.isAetherRunning},\"aeris\":${BaseCompanionOverlayService.isAerisRunning}}"
        }

        @JavascriptInterface
        fun requestBatteryUnrestricted() {
            runOnUiThread {
                try {
                    val intent = Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                    startActivity(intent)
                } catch (_: Exception) {
                }
            }
        }

        private fun startCompanionService(serviceClass: Class<*>): Boolean {
            if (!android.provider.Settings.canDrawOverlays(this@MainActivity)) {
                runOnUiThread {
                    startActivity(Intent(this@MainActivity, OverlayPermissionActivity::class.java))
                }
                return false
            }
            val intent = Intent(this@MainActivity, serviceClass)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
            return true
        }

        @JavascriptInterface
        fun openAccessibilitySettings() {
            deviceControl.openDeviceSetting("accessibility")
        }

        @JavascriptInterface
        fun isAccessibilityEnabled(): Boolean = AetherAccessibilityService.isEnabled()

        @JavascriptInterface
        fun launchApp(packageName: String, fallbackUrl: String): Boolean =
            deviceControl.launchApp(packageName, fallbackUrl)

        @JavascriptInterface
        fun launchAppByLabel(appName: String): Boolean =
            deviceControl.launchAppByLabel(appName)

        @JavascriptInterface
        fun openUrl(url: String): Boolean =
            deviceControl.openUrl(url)

        @JavascriptInterface
        fun toggleFlashlight(enable: Boolean): Boolean =
            deviceControl.toggleFlashlight(enable)

        @JavascriptInterface
        fun adjustVolume(direction: String): Boolean =
            deviceControl.adjustVolume(direction)

        @JavascriptInterface
        fun mediaControl(action: String): Boolean =
            deviceControl.mediaControl(action)

        @JavascriptInterface
        fun openDeviceSetting(setting: String): Boolean =
            deviceControl.openDeviceSetting(setting)

        @JavascriptInterface
        fun setAlarm(hour: Int, minute: Int, label: String): Boolean =
            deviceControl.setAlarm(hour, minute, label)

        @JavascriptInterface
        fun setTimer(seconds: Int, label: String): Boolean =
            deviceControl.setTimer(seconds, label)

        @JavascriptInterface
        fun performAccessibilityAction(action: String, targetText: String): Boolean =
            deviceControl.performAccessibilityAction(action, targetText)

        @JavascriptInterface
        fun dumpScreenHierarchy(): String =
            deviceControl.dumpScreenHierarchyJson()

        @JavascriptInterface
        fun createMediaFolder(folderName: String, category: String): String =
            deviceControl.createMediaFolder(folderName, category)

        @JavascriptInterface
        fun downloadFile(url: String, fileName: String): Boolean =
            deviceControl.downloadFile(url, fileName)

        @JavascriptInterface
        fun listInstalledApps(): String =
            deviceControl.listInstalledAppsJson()

        @JavascriptInterface
        fun getCapabilities(): String =
            deviceControl.getCapabilitiesJson()

        @JavascriptInterface
        fun setServerUrl(url: String): Boolean {
            val uri = Uri.parse(url.trim())
            val scheme = uri.scheme?.lowercase(Locale.US)
            if (scheme != "https" && scheme != "http") return false
            prefs.edit().putString("host_url", uri.toString()).apply()
            runOnUiThread { webView.loadUrl(uri.toString()) }
            return true
        }

        @JavascriptInterface
        fun getVersionName(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun getDefaultHostUrl(): String = BuildConfig.DEFAULT_HOST_URL

        @JavascriptInterface
        fun isOnline(): Boolean = isNetworkAvailable()

        @JavascriptInterface
        fun reconnect() {
            runOnUiThread {
                if (isNetworkAvailable()) {
                    webView.loadUrl(getSafeHostUrl())
                }
            }
            bridgeClient.startPolling()
        }

        @JavascriptInterface
        fun pairWithBridge(serverUrl: String, code: String, deviceName: String): String =
            bridgeClient.pair(serverUrl, code, deviceName)

        @JavascriptInterface
        fun getBridgeStatus(): String = bridgeClient.getStatusJson()

        @JavascriptInterface
        fun disconnectBridge() {
            bridgeClient.disconnect()
        }

        @JavascriptInterface
        fun isNotificationListenerEnabled(): Boolean =
            AetherNotificationListenerService.isEnabled(this@MainActivity)

        @JavascriptInterface
        fun openNotificationListenerSettings() {
            runOnUiThread {
                try {
                    startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"))
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun getRecentNotifications(): String =
            AetherNotificationListenerService.getRecentNotificationsJson()

        @JavascriptInterface
        fun replyToNotification(key: String, replyText: String): Boolean =
            AetherNotificationListenerService.replyToNotification(key, replyText)

        @JavascriptInterface
        fun addCalendarEvent(title: String, description: String, startTimeMs: Long): Boolean =
            deviceControl.addCalendarEvent(title, description, startTimeMs)

        @JavascriptInterface
        fun executeMultiStepPlan(stepsJson: String): String =
            deviceControl.executeMultiStepPlanJson(stepsJson)
    }
}
