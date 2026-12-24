package ai.aether.companion

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.speech.tts.TextToSpeech
import android.util.DisplayMetrics
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.util.Locale
import kotlin.math.abs

/**
 * Reusable system-wide movable floating 3D hologram overlay service.
 * Subclassed independently by AetherOverlayService (AETHER Core) and
 * AerisOverlayService (AERIS Hologram) so both companions can run, drag,
 * minimize, expand, speak, and close completely independently anywhere on Android.
 */
abstract class BaseCompanionOverlayService : Service(), TextToSpeech.OnInitListener {

    protected abstract val companionId: String // "aether" | "aeris"
    protected abstract val companionTitle: String // "AETHER" | "AERIS"
    protected abstract val channelId: String
    protected abstract val notificationId: Int
    protected abstract val initialOffsetX: Int
    protected abstract val initialOffsetY: Int
    protected abstract val initialRouteHash: String
    protected abstract val accentHex: String

    companion object {
        @Volatile
        var isAetherRunning: Boolean = false
            protected set

        @Volatile
        var isAerisRunning: Boolean = false
            protected set
    }

    private lateinit var windowManager: WindowManager
    private var rootView: View? = null
    private var params: WindowManager.LayoutParams? = null
    private var coreBubbleWebView: WebView? = null
    private var panelWebView: WebView? = null
    private var expandedPanel: LinearLayout? = null
    private var bubbleContainer: FrameLayout? = null
    private var isExpanded = false

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var lastTapAt = 0L

    private val overlayDeviceControl by lazy { AetherDeviceControlHelper(this) }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val save = intent?.action == Intent.ACTION_SCREEN_OFF
            coreBubbleWebView?.evaluateJavascript(
                "window.setPowerSave && window.setPowerSave($save);",
                null
            )
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        markRunning(true)
        tts = TextToSpeech(this, this)
        startForegroundNotificationSafely()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(screenReceiver, filter)
        }
        attachOverlayWindow()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (rootView == null) {
            attachOverlayWindow()
        }
        when (intent?.action) {
            "ACTION_EXPAND" -> setExpandedMode(true)
            "ACTION_MINIMIZE" -> setExpandedMode(false)
            "ACTION_TOGGLE" -> setExpandedMode(!isExpanded)
        }
        return START_STICKY
    }

    private fun markRunning(running: Boolean) {
        if (companionId == "aeris") {
            isAerisRunning = running
        } else {
            isAetherRunning = running
        }
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts?.language = Locale("hi", "IN")
            ttsReady = true
        }
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    private fun startForegroundNotificationSafely() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "$companionTitle Floating 3D Hologram",
                NotificationManager.IMPORTANCE_LOW
            )
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
            val notification = Notification.Builder(this, channelId)
                .setContentTitle("$companionTitle Active")
                .setContentText("Floating 3D hologram companion is running")
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .build()

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val hasMic = ContextCompat.checkSelfPermission(
                    this,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
                val fgsType = if (hasMic) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                } else {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                }
                startForeground(notificationId, notification, fgsType)
            } else {
                startForeground(notificationId, notification)
            }
        }
    }

    private fun resolveOverlayHost(): String {
        val prefs = getSharedPreferences("aether_android_prefs", Context.MODE_PRIVATE)
        val raw = prefs.getString("host_url", BuildConfig.DEFAULT_HOST_URL)
            ?: BuildConfig.DEFAULT_HOST_URL
        val uri = Uri.parse(raw.trim())
        val scheme = uri.scheme?.lowercase(Locale.US)
        val base = if (scheme == "https" || scheme == "http") {
            uri.toString().trimEnd('/')
        } else {
            BuildConfig.DEFAULT_HOST_URL.trimEnd('/')
        }
        return "$base/$initialRouteHash"
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    private fun attachOverlayWindow() {
        if (rootView != null) return

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val lp = WindowManager.LayoutParams(
            dp(132),
            dp(132),
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(initialOffsetX)
            y = dp(initialOffsetY)
        }
        params = lp

        val wrapper = FrameLayout(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
        }

        // Compact floating transparent 3D hologram bubble
        val bubble = FrameLayout(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
        }
        val holoView = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = true
                allowContentAccess = false
            }
            loadUrl("file:///android_asset/hologram_core.html?companion=$companionId")
        }
        coreBubbleWebView = holoView

        val touchCatcher = View(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
        }
        attachDragAndTapHandler(touchCatcher, wrapper, isHandleForBubble = true)

        bubble.addView(
            holoView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        bubble.addView(
            touchCatcher,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        bubbleContainer = bubble

        // Expanded floating control panel
        val panel = LinearLayout(this).apply {
            visibility = View.GONE
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                cornerRadius = dp(18).toFloat()
                setColor(Color.argb(232, 6, 10, 22))
                setStroke(dp(1), Color.parseColor(accentHex))
            }
            setPadding(dp(8), dp(8), dp(8), dp(8))
        }

        val headerBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), dp(2), dp(4), dp(6))
        }

        val dragLabel = TextView(this).apply {
            text = "$companionTitle 3D · Drag"
            setTextColor(Color.parseColor(accentHex))
            textSize = 12.5f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        attachDragAndTapHandler(dragLabel, wrapper, isHandleForBubble = false)

        val minBtn = Button(this).apply {
            text = "Orb"
            textSize = 10f
            setOnClickListener { setExpandedMode(false) }
        }
        val closeBtn = Button(this).apply {
            text = "Close"
            textSize = 10f
            setOnClickListener { stopSelf() }
        }
        headerBar.addView(dragLabel)
        headerBar.addView(minBtn)
        headerBar.addView(closeBtn)

        val webView = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                allowFileAccess = false
                allowContentAccess = false
            }
            addJavascriptInterface(OverlayAndroidBridge(), "AetherAndroid")
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    request ?: return
                    val allowed = request.resources.filter { res ->
                        when (res) {
                            PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                                ContextCompat.checkSelfPermission(
                                    this@BaseCompanionOverlayService,
                                    Manifest.permission.RECORD_AUDIO
                                ) == PackageManager.PERMISSION_GRANTED
                            PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                                ContextCompat.checkSelfPermission(
                                    this@BaseCompanionOverlayService,
                                    Manifest.permission.CAMERA
                                ) == PackageManager.PERMISSION_GRANTED
                            else -> true
                        }
                    }.toTypedArray()
                    if (allowed.isNotEmpty()) request.grant(allowed) else request.deny()
                }
            }
            webViewClient = WebViewClient()
        }
        panelWebView = webView

        panel.addView(headerBar)
        panel.addView(
            webView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
            )
        )
        expandedPanel = panel

        wrapper.addView(
            bubble,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        wrapper.addView(
            panel,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        rootView = wrapper
        try {
            windowManager.addView(wrapper, lp)
        } catch (_: Exception) {
            rootView = null
            stopSelf()
        }
    }

    private fun setExpandedMode(expand: Boolean) {
        val lp = params ?: return
        val wrapper = rootView ?: return
        isExpanded = expand
        if (expand) {
            if (panelWebView?.url.isNullOrBlank()) {
                panelWebView?.loadUrl(resolveOverlayHost())
            }
            bubbleContainer?.visibility = View.GONE
            expandedPanel?.visibility = View.VISIBLE
            lp.width = dp(312)
            lp.height = dp(432)
            lp.flags = lp.flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE.inv()
            coreBubbleWebView?.evaluateJavascript("window.setPowerSave && window.setPowerSave(true);", null)
        } else {
            expandedPanel?.visibility = View.GONE
            bubbleContainer?.visibility = View.VISIBLE
            lp.width = dp(132)
            lp.height = dp(132)
            lp.flags = lp.flags or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
            coreBubbleWebView?.evaluateJavascript("window.setPowerSave && window.setPowerSave(false);", null)
        }
        try {
            windowManager.updateViewLayout(wrapper, lp)
        } catch (_: Exception) {
            // Ignore layout race
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachDragAndTapHandler(handle: View, wrapper: View, isHandleForBubble: Boolean) {
        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false

        handle.setOnTouchListener { _, event ->
            val lp = params ?: return@setOnTouchListener false
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = lp.x
                    initialY = lp.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (abs(dx) > 10 || abs(dy) > 10) moved = true
                    lp.x = initialX + dx
                    lp.y = initialY + dy
                    try {
                        windowManager.updateViewLayout(wrapper, lp)
                    } catch (_: Exception) {
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved && isHandleForBubble) {
                        val now = System.currentTimeMillis()
                        if (now - lastTapAt < 320L) {
                            // Double tap: trigger holographic listening pulse & expand
                            coreBubbleWebView?.evaluateJavascript(
                                "window.setHologramState && window.setHologramState('listening');",
                                null
                            )
                            setExpandedMode(true)
                        } else {
                            setExpandedMode(true)
                        }
                        lastTapAt = now
                    } else if (moved && isHandleForBubble) {
                        // Gentle edge snap so floating core never blocks center screen
                        val metrics: DisplayMetrics = resources.displayMetrics
                        val mid = metrics.widthPixels / 2
                        lp.x = if (lp.x + lp.width / 2 < mid) dp(6) else metrics.widthPixels - lp.width - dp(6)
                        try {
                            windowManager.updateViewLayout(wrapper, lp)
                        } catch (_: Exception) {
                        }
                    }
                    true
                }
                else -> false
            }
        }
    }

    override fun onDestroy() {
        markRunning(false)
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
        }
        tts?.stop()
        tts?.shutdown()
        coreBubbleWebView?.let {
            it.stopLoading()
            it.destroy()
        }
        coreBubbleWebView = null
        panelWebView?.let {
            it.stopLoading()
            it.destroy()
        }
        panelWebView = null
        rootView?.let {
            try {
                windowManager.removeViewImmediate(it)
            } catch (_: Exception) {
            }
        }
        rootView = null
        super.onDestroy()
    }

    inner class OverlayAndroidBridge {
        @JavascriptInterface
        fun speak(text: String) {
            if (ttsReady && text.isNotBlank()) {
                tts?.speak(text.take(800), TextToSpeech.QUEUE_FLUSH, null, "${companionId}_tts")
            }
        }

        @JavascriptInterface
        fun stopSpeaking() {
            tts?.stop()
        }

        @JavascriptInterface
        fun setHologramState(state: String) {
            val safe = state.replace(Regex("[^a-z]"), "")
            coreBubbleWebView?.post {
                coreBubbleWebView?.evaluateJavascript(
                    "window.setHologramState && window.setHologramState('$safe');",
                    null
                )
            }
        }

        @JavascriptInterface
        fun minimizeOverlay() {
            rootView?.post { setExpandedMode(false) }
        }

        @JavascriptInterface
        fun shareText(title: String, body: String) {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, body)
            }
            val chooser = Intent.createChooser(intent, "Share via $companionTitle").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            try {
                startActivity(chooser)
            } catch (_: Exception) {
            }
        }

        @JavascriptInterface
        fun openOverlaySettings() {
            overlayDeviceControl.openDeviceSetting("overlay")
        }

        @JavascriptInterface
        fun openAccessibilitySettings() {
            overlayDeviceControl.openDeviceSetting("accessibility")
        }

        @JavascriptInterface
        fun isAccessibilityEnabled(): Boolean = AetherAccessibilityService.isEnabled()

        @JavascriptInterface
        fun launchApp(packageName: String, fallbackUrl: String): Boolean =
            overlayDeviceControl.launchApp(packageName, fallbackUrl)

        @JavascriptInterface
        fun launchAppByLabel(appName: String): Boolean =
            overlayDeviceControl.launchAppByLabel(appName)

        @JavascriptInterface
        fun openUrl(url: String): Boolean = overlayDeviceControl.openUrl(url)

        @JavascriptInterface
        fun toggleFlashlight(enable: Boolean): Boolean = overlayDeviceControl.toggleFlashlight(enable)

        @JavascriptInterface
        fun adjustVolume(direction: String): Boolean = overlayDeviceControl.adjustVolume(direction)

        @JavascriptInterface
        fun mediaControl(action: String): Boolean = overlayDeviceControl.mediaControl(action)

        @JavascriptInterface
        fun openDeviceSetting(setting: String): Boolean = overlayDeviceControl.openDeviceSetting(setting)

        @JavascriptInterface
        fun setAlarm(hour: Int, minute: Int, label: String): Boolean =
            overlayDeviceControl.setAlarm(hour, minute, label)

        @JavascriptInterface
        fun setTimer(seconds: Int, label: String): Boolean =
            overlayDeviceControl.setTimer(seconds, label)

        @JavascriptInterface
        fun performAccessibilityAction(action: String, targetText: String): Boolean =
            overlayDeviceControl.performAccessibilityAction(action, targetText)

        @JavascriptInterface
        fun listInstalledApps(): String = overlayDeviceControl.listInstalledAppsJson()

        @JavascriptInterface
        fun getCapabilities(): String = overlayDeviceControl.getCapabilitiesJson()

        @JavascriptInterface
        fun getVersionName(): String = BuildConfig.VERSION_NAME
    }
}
