package ai.aether.companion

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class OverlayPermissionActivity : AppCompatActivity() {

    private val overlayLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            refreshStatus()
        }

    private val micLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            refreshStatus()
        }

    private lateinit var statusView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 64)
        }

        val title = TextView(this).apply {
            text = "AETHER Floating System Overlay"
            textSize = 20f
        }
        val consentSummary = TextView(this).apply {
            text = "Grant Display Over Other Apps permission so AETHER Core or AERIS can float across other Android apps. Audio stays disabled until explicitly activated."
            setPadding(0, 24, 0, 24)
        }
        statusView = TextView(this).apply {
            setPadding(0, 0, 0, 24)
        }

        val grantOverlayBtn = Button(this).apply {
            text = "1. Grant Overlay Permission"
            setOnClickListener { requestOverlayPermission() }
        }

        val grantMicBtn = Button(this).apply {
            text = "2. Grant Voice Mic Permission"
            setOnClickListener {
                if (ContextCompat.checkSelfPermission(
                        this@OverlayPermissionActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    micLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        val startOverlayBtn = Button(this).apply {
            text = "Launch Floating Core / AERIS"
            setOnClickListener {
                if (Settings.canDrawOverlays(this@OverlayPermissionActivity)) {
                    val intent = Intent(
                        this@OverlayPermissionActivity,
                        AetherOverlayService::class.java
                    )
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        startForegroundService(intent)
                    } else {
                        startService(intent)
                    }
                } else {
                    requestOverlayPermission()
                }
            }
        }

        val accessibilityBtn = Button(this).apply {
            text = "3. Enable Mobile Accessibility Control"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        val stopOverlayBtn = Button(this).apply {
            text = "Stop Floating Overlay"
            setOnClickListener {
                stopService(Intent(this, AetherOverlayService::class.java))
            }
        }

        layout.addView(title)
        layout.addView(consentSummary)
        layout.addView(statusView)
        layout.addView(grantOverlayBtn)
        layout.addView(grantMicBtn)
        layout.addView(accessibilityBtn)
        layout.addView(startOverlayBtn)
        layout.addView(stopOverlayBtn)
        setContentView(layout)
        refreshStatus()
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    private fun requestOverlayPermission() {
        if (!Settings.canDrawOverlays(this)) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            overlayLauncher.launch(intent)
        }
    }

    private fun refreshStatus() {
        val canOverlay = Settings.canDrawOverlays(this)
        val hasMic = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val hasAcc = AetherAccessibilityService.isEnabled()
        statusView.text =
            "Overlay: ${if (canOverlay) "Granted" else "Required"} · Mic: ${if (hasMic) "Granted" else "Optional"} · Accessibility: ${if (hasAcc) "Active" else "Optional"}"
    }
}
