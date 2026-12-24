package ai.aether.companion

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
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

        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#040812"))
        }

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 64)
        }

        val title = TextView(this).apply {
            text = "AETHER & AERIS · Floating 3D Companions"
            textSize = 20f
            setTextColor(Color.parseColor("#e0f2fe"))
        }
        val consentSummary = TextView(this).apply {
            text = "Launch AETHER Core and AERIS Hologram as two independent, movable floating 3D companions over any Android app. Tap an orb to expand, drag anywhere to reposition."
            setTextColor(Color.parseColor("#94a3b8"))
            setPadding(0, 18, 0, 20)
        }
        statusView = TextView(this).apply {
            setTextColor(Color.parseColor("#7dd3fc"))
            setPadding(0, 0, 0, 24)
        }

        val grantOverlayBtn = Button(this).apply {
            text = "1. Grant Display Over Other Apps"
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

        val batteryBtn = Button(this).apply {
            text = "3. Allow Unrestricted Background (Battery)"
            setOnClickListener { requestBatteryExemption() }
        }

        val accessibilityBtn = Button(this).apply {
            text = "4. Enable Accessibility Control (Optional)"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        val sectionLabel = TextView(this).apply {
            text = "Independent Floating 3D Hologram Cores"
            textSize = 15f
            setTextColor(Color.WHITE)
            setPadding(0, 28, 0, 10)
        }

        val startAetherBtn = Button(this).apply {
            text = "Start AETHER 3D Core (ORION)"
            setOnClickListener { startCompanion(AetherOverlayService::class.java) }
        }

        val stopAetherBtn = Button(this).apply {
            text = "Stop AETHER Core"
            setOnClickListener {
                stopService(Intent(this@OverlayPermissionActivity, AetherOverlayService::class.java))
                refreshStatus()
            }
        }

        val startAerisBtn = Button(this).apply {
            text = "Start AERIS 3D Hologram (LYRA / SERA)"
            setOnClickListener { startCompanion(AerisOverlayService::class.java) }
        }

        val stopAerisBtn = Button(this).apply {
            text = "Stop AERIS Hologram"
            setOnClickListener {
                stopService(Intent(this@OverlayPermissionActivity, AerisOverlayService::class.java))
                refreshStatus()
            }
        }

        val startBothBtn = Button(this).apply {
            text = "Launch BOTH Floating Companions"
            setOnClickListener {
                startCompanion(AetherOverlayService::class.java)
                startCompanion(AerisOverlayService::class.java)
            }
        }

        val stopAllBtn = Button(this).apply {
            text = "Stop All Floating Overlays"
            setOnClickListener {
                stopService(Intent(this@OverlayPermissionActivity, AetherOverlayService::class.java))
                stopService(Intent(this@OverlayPermissionActivity, AerisOverlayService::class.java))
                refreshStatus()
            }
        }

        layout.addView(title)
        layout.addView(consentSummary)
        layout.addView(statusView)
        layout.addView(grantOverlayBtn)
        layout.addView(grantMicBtn)
        layout.addView(batteryBtn)
        layout.addView(accessibilityBtn)
        layout.addView(sectionLabel)
        layout.addView(startAetherBtn)
        layout.addView(stopAetherBtn)
        layout.addView(startAerisBtn)
        layout.addView(stopAerisBtn)
        layout.addView(startBothBtn)
        layout.addView(stopAllBtn)
        scroll.addView(layout)
        setContentView(scroll)
        refreshStatus()
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    private fun startCompanion(serviceClass: Class<*>) {
        if (!Settings.canDrawOverlays(this)) {
            requestOverlayPermission()
            return
        }
        val intent = Intent(this, serviceClass)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
        } else {
            startService(intent)
        }
        statusView.postDelayed({ refreshStatus() }, 300)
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

    @SuppressLint("BatteryLife")
    private fun requestBatteryExemption() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            if (!pm.isIgnoringBatteryOptimizations(packageName)) {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
            }
        } catch (_: Exception) {
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: Exception) {
            }
        }
    }

    private fun refreshStatus() {
        val canOverlay = Settings.canDrawOverlays(this)
        val hasMic = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        val hasAcc = AetherAccessibilityService.isEnabled()
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val batteryFree = pm.isIgnoringBatteryOptimizations(packageName)
        statusView.text =
            "Overlay: ${if (canOverlay) "Granted" else "Required"} · Mic: ${if (hasMic) "Granted" else "Optional"} · Battery: ${if (batteryFree) "Unrestricted" else "Optimized"} · Accessibility: ${if (hasAcc) "Active" else "Optional"}\n" +
            "AETHER Core: ${if (BaseCompanionOverlayService.isAetherRunning) "RUNNING" else "Stopped"} · AERIS Hologram: ${if (BaseCompanionOverlayService.isAerisRunning) "RUNNING" else "Stopped"}"
    }
}
