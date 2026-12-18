package ai.aether.companion

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.speech.tts.TextToSpeech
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
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.util.Locale

class AetherOverlayService : Service(), TextToSpeech.OnInitListener {

    private lateinit var windowManager: WindowManager
    private var overlayView: View? = null
    private var overlayWebView: WebView? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    private val overlayDeviceControl by lazy { AetherDeviceControlHelper(this) }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        tts = TextToSpeech(this, this)
        startForegroundNotificationSafely()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        attachOverlayWindow()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (overlayView == null) {
            attachOverlayWindow()
        }
        return START_STICKY
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts?.language = Locale.US
            ttsReady = true
        }
    }

    private fun startForegroundNotificationSafely() {
        val channelId = "aether_overlay_channel"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "AETHER Floating Overlay",
                NotificationManager.IMPORTANCE_LOW
            )
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
            val notification = Notification.Builder(this, channelId)
                .setContentTitle("AETHER Active")
                .setContentText("Floating Core & AERIS overlay is active")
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
                startForeground(101, notification, fgsType)
            } else {
                startForeground(101, notification)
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
        return "$base/#dashboard"
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    private fun attachOverlayWindow() {
        if (overlayView != null) return

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            760,
            900,
            type,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 64
            y = 160
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                cornerRadius = 32f
                setColor(Color.argb(228, 6, 10, 22))
                setStroke(2, Color.argb(145, 56, 189, 248))
            }
            setPadding(14, 14, 14, 14)
        }

        val headerBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(8, 4, 8, 10)
        }

        val dragLabel = TextView(this).apply {
            text = "AETHER · Drag"
            setTextColor(Color.parseColor("#7dd3fc"))
            textSize = 13f
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }

        val closeBtn = Button(this).apply {
            text = "Close"
            textSize = 11f
            setOnClickListener { stopSelf() }
        }

        headerBar.addView(dragLabel)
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
                                    this@AetherOverlayService,
                                    Manifest.permission.RECORD_AUDIO
                                ) == PackageManager.PERMISSION_GRANTED
                            PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                                ContextCompat.checkSelfPermission(
                                    this@AetherOverlayService,
                                    Manifest.permission.CAMERA
                                ) == PackageManager.PERMISSION_GRANTED
                            else -> true
                        }
                    }.toTypedArray()
                    if (allowed.isNotEmpty()) {
                        request.grant(allowed)
                    } else {
                        request.deny()
                    }
                }
            }
            webViewClient = WebViewClient()
            loadUrl(resolveOverlayHost())
        }
        overlayWebView = webView

        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f

        dragLabel.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    touchX = event.rawX
                    touchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initialX + (event.rawX - touchX).toInt()
                    params.y = initialY + (event.rawY - touchY).toInt()
                    windowManager.updateViewLayout(container, params)
                    true
                }
                else -> false
            }
        }

        container.addView(headerBar)
        container.addView(
            webView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.MATCH_PARENT
            )
        )

        overlayView = container
        try {
            windowManager.addView(container, params)
        } catch (_: Exception) {
            overlayView = null
            stopSelf()
        }
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        overlayWebView?.let {
            it.stopLoading()
            it.destroy()
        }
        overlayWebView = null
        overlayView?.let {
            try {
                windowManager.removeViewImmediate(it)
            } catch (_: Exception) {
                // Ignore if already detached
            }
        }
        overlayView = null
        super.onDestroy()
    }

    inner class OverlayAndroidBridge {
        @JavascriptInterface
        fun speak(text: String) {
            if (ttsReady && text.isNotBlank()) {
                tts?.speak(text.take(800), TextToSpeech.QUEUE_FLUSH, null, "aether_overlay_tts")
            }
        }

        @JavascriptInterface
        fun stopSpeaking() {
            tts?.stop()
        }

        @JavascriptInterface
        fun shareText(title: String, body: String) {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, body)
            }
            val chooser = Intent.createChooser(intent, "Share via AETHER").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            try {
                startActivity(chooser)
            } catch (_: Exception) {
                // Ignore if no share target available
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
        fun openUrl(url: String): Boolean =
            overlayDeviceControl.openUrl(url)

        @JavascriptInterface
        fun toggleFlashlight(enable: Boolean): Boolean =
            overlayDeviceControl.toggleFlashlight(enable)

        @JavascriptInterface
        fun adjustVolume(direction: String): Boolean =
            overlayDeviceControl.adjustVolume(direction)

        @JavascriptInterface
        fun mediaControl(action: String): Boolean =
            overlayDeviceControl.mediaControl(action)

        @JavascriptInterface
        fun openDeviceSetting(setting: String): Boolean =
            overlayDeviceControl.openDeviceSetting(setting)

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
        fun listInstalledApps(): String =
            overlayDeviceControl.listInstalledAppsJson()

        @JavascriptInterface
        fun getCapabilities(): String =
            overlayDeviceControl.getCapabilitiesJson()

        @JavascriptInterface
        fun getVersionName(): String = BuildConfig.VERSION_NAME
    }
}
