package ai.aether.companion

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.Locale

/**
 * Unified native Android microphone (SpeechRecognizer), multilingual speaker (TextToSpeech),
 * audio focus, and Bluetooth/speaker routing helper for AETHER & AERIS.
 */
class AetherAudioManager(
    private val context: Context,
    private val emitJsEvent: (JSONObject) -> Unit
) : TextToSpeech.OnInitListener {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var ttsQueueText: String = ""
    private var ttsPaused = false
    private var lastLangTag: String = "en-IN"
    private var lastRate: Float = 1.0f
    private var lastPitch: Float = 1.0f
    private var lastVolume: Float = 1.0f
    private var activeUtteranceId: String? = null

    private var speechRecognizer: SpeechRecognizer? = null
    private var isListening = false
    private var focusRequest: AudioFocusRequest? = null

    init {
        tts = TextToSpeech(context.applicationContext, this)
    }

    private val focusChangeListener = AudioManager.OnAudioFocusChangeListener { change ->
        when (change) {
            AudioManager.AUDIOFOCUS_LOSS,
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                if (isListening) {
                    stopListening()
                    emitEvent("stt_interrupted", "reason" to "audio_focus_lost")
                }
                if (tts?.isSpeaking == true) {
                    stopSpeaking()
                    emitEvent("tts_interrupted", "reason" to "audio_focus_lost")
                }
            }
        }
    }

    private fun emitEvent(type: String, vararg fields: Pair<String, Any?>) {
        val obj = JSONObject().put("type", type)
        for ((k, v) in fields) {
            obj.put(k, v ?: JSONObject.NULL)
        }
        mainHandler.post { emitJsEvent(obj) }
    }

    private fun buildSpeechAttributes(): AudioAttributes =
        AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()

    private fun requestAudioFocus(exclusive: Boolean): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val gain = if (exclusive) {
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
                } else {
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                }
                val req = AudioFocusRequest.Builder(gain)
                    .setAudioAttributes(buildSpeechAttributes())
                    .setOnAudioFocusChangeListener(focusChangeListener, mainHandler)
                    .setWillPauseWhenDucked(false)
                    .build()
                focusRequest = req
                audioManager.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            } else {
                @Suppress("DEPRECATION")
                audioManager.requestAudioFocus(
                    focusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    if (exclusive) AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
                    else AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                ) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
            }
        } catch (_: Exception) {
            true
        }
    }

    private fun abandonAudioFocus() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
                focusRequest = null
            } else {
                @Suppress("DEPRECATION")
                audioManager.abandonAudioFocus(focusChangeListener)
            }
        } catch (_: Exception) {
            // Non-fatal
        }
    }

    private fun resolveBestLocale(langTag: String?): Locale {
        val raw = (langTag ?: "en-IN").trim()
        val normalized = when {
            raw.equals("auto", ignoreCase = true) || raw.isEmpty() -> "en-IN"
            raw.equals("hinglish", ignoreCase = true) -> "hi-IN"
            else -> raw.replace('_', '-')
        }
        return try {
            Locale.forLanguageTag(normalized)
        } catch (_: Exception) {
            Locale("en", "IN")
        }
    }

    override fun onInit(status: Int) {
        if (status != TextToSpeech.SUCCESS) {
            ttsReady = false
            emitEvent("tts_unavailable", "reason" to "tts_init_failed")
            return
        }
        ttsReady = true
        tts?.setAudioAttributes(buildSpeechAttributes())
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {
                if (utteranceId == activeUtteranceId) {
                    emitEvent("tts_start", "utteranceId" to utteranceId)
                }
            }

            override fun onDone(utteranceId: String?) {
                if (utteranceId == activeUtteranceId) {
                    activeUtteranceId = null
                    abandonAudioFocus()
                    emitEvent("tts_done", "utteranceId" to utteranceId)
                }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                if (utteranceId == activeUtteranceId) {
                    activeUtteranceId = null
                    abandonAudioFocus()
                    emitEvent("tts_error", "utteranceId" to utteranceId, "error" to "synthesis_error")
                }
            }

            override fun onError(utteranceId: String?, errorCode: Int) {
                if (utteranceId == activeUtteranceId) {
                    activeUtteranceId = null
                    abandonAudioFocus()
                    emitEvent("tts_error", "utteranceId" to utteranceId, "error" to "code_$errorCode")
                }
            }
        })
        applyTtsLanguage(lastLangTag)
        emitEvent("tts_ready", "available" to true)
    }

    private fun applyTtsLanguage(langTag: String?): Boolean {
        val engine = tts ?: return false
        val locale = resolveBestLocale(langTag)
        val res = engine.setLanguage(locale)
        if (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED) {
            lastLangTag = locale.toLanguageTag()
            return true
        }
        // Fallback chain: Marathi -> Hindi -> Indian English -> US English
        val fallbacks = when {
            locale.language.equals("mr", true) -> listOf(Locale("hi", "IN"), Locale("en", "IN"), Locale.US)
            locale.language.equals("hi", true) -> listOf(Locale("en", "IN"), Locale.US)
            else -> listOf(Locale("en", "IN"), Locale.US)
        }
        for (fb in fallbacks) {
            val r = engine.setLanguage(fb)
            if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) {
                lastLangTag = fb.toLanguageTag()
                return false
            }
        }
        return false
    }

    private fun stopSpeakingLocked(emitStopped: Boolean) {
        ttsPaused = false
        activeUtteranceId = null
        tts?.stop()
        abandonAudioFocus()
        if (emitStopped) emitEvent("tts_stopped")
    }

    private fun stopListeningLocked() {
        destroyRecognizerLocked()
        if (isListening) {
            isListening = false
            abandonAudioFocus()
        }
    }

    fun speak(text: String, langTag: String? = "en-IN", rate: Float = 1.0f, pitch: Float = 1.0f, volume: Float = 1.0f): Boolean {
        val clean = text.trim()
        if (clean.isEmpty() || !ttsReady || tts == null) {
            emitEvent("tts_error", "error" to if (!ttsReady) "tts_not_ready" else "empty_text")
            return false
        }
        mainHandler.post {
            val engine = tts ?: return@post
            stopListeningLocked()
            requestAudioFocus(exclusive = false)
            ttsQueueText = clean
            ttsPaused = false
            lastRate = rate.coerceIn(0.6f, 1.8f)
            lastPitch = pitch.coerceIn(0.6f, 1.6f)
            lastVolume = volume.coerceIn(0f, 1f)
            val exactLang = applyTtsLanguage(langTag)
            engine.setSpeechRate(lastRate)
            engine.setPitch(lastPitch)

            val utteranceId = "aether_tts_${System.currentTimeMillis()}"
            activeUtteranceId = utteranceId
            val params = Bundle().apply {
                putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, lastVolume)
                putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId)
            }
            val status = engine.speak(clean.take(3900), TextToSpeech.QUEUE_FLUSH, params, utteranceId)
            if (status == TextToSpeech.ERROR) {
                activeUtteranceId = null
                abandonAudioFocus()
                emitEvent("tts_error", "error" to "speak_failed")
            } else if (!exactLang) {
                emitEvent("tts_lang_fallback", "requested" to (langTag ?: ""), "used" to lastLangTag)
            }
        }
        return true
    }

    fun pauseSpeaking() {
        mainHandler.post {
            if (tts?.isSpeaking == true) {
                ttsPaused = true
                activeUtteranceId = null
                tts?.stop()
                abandonAudioFocus()
                emitEvent("tts_paused")
            }
        }
    }

    fun resumeSpeaking(): Boolean {
        if (!ttsPaused || ttsQueueText.isEmpty()) return false
        return speak(ttsQueueText, lastLangTag, lastRate, lastPitch, lastVolume)
    }

    fun stopSpeaking() {
        mainHandler.post {
            stopSpeakingLocked(emitStopped = true)
        }
    }

    fun setMediaVolumePercent(percent: Int): Boolean {
        return try {
            val clamped = percent.coerceIn(0, 100)
            val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val target = Math.round((clamped / 100f) * max)
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun getMediaVolumePercent(): Int {
        return try {
            val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val cur = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
            Math.round((cur.toFloat() / max.toFloat()) * 100f)
        } catch (_: Exception) {
            100
        }
    }

    fun isMicPermissionGranted(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    fun isSpeechRecognitionAvailable(): Boolean =
        SpeechRecognizer.isRecognitionAvailable(context)

    fun startListening(langTag: String?): Boolean {
        if (!isMicPermissionGranted()) {
            emitEvent("stt_error", "error" to "permission_denied")
            return false
        }
        if (!isSpeechRecognitionAvailable()) {
            emitEvent("stt_error", "error" to "service_unavailable")
            return false
        }
        mainHandler.post {
            try {
                // Prevent self-echo: stop AI voice synchronously before acquiring mic focus
                stopSpeakingLocked(emitStopped = true)
                destroyRecognizerLocked()
                requestAudioFocus(exclusive = true)

                val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
                speechRecognizer = recognizer
                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        isListening = true
                        emitEvent("stt_ready")
                    }

                    override fun onBeginningOfSpeech() {
                        emitEvent("stt_speech_start")
                    }

                    override fun onRmsChanged(rmsdB: Float) {
                        val norm = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
                        emitEvent("stt_rms", "level" to norm)
                    }

                    override fun onBufferReceived(buffer: ByteArray?) {}

                    override fun onEndOfSpeech() {
                        emitEvent("stt_speech_end")
                    }

                    override fun onError(error: Int) {
                        val code = when (error) {
                            SpeechRecognizer.ERROR_AUDIO -> "audio_error"
                            SpeechRecognizer.ERROR_CLIENT -> "client_error"
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission_denied"
                            SpeechRecognizer.ERROR_NETWORK -> "network_error"
                            SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "network_timeout"
                            SpeechRecognizer.ERROR_NO_MATCH -> "no_match"
                            SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "busy"
                            SpeechRecognizer.ERROR_SERVER -> "server_error"
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "speech_timeout"
                            else -> "unknown_$error"
                        }
                        isListening = false
                        abandonAudioFocus()
                        emitEvent("stt_error", "error" to code)
                        emitEvent("stt_end")
                    }

                    override fun onResults(results: Bundle?) {
                        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val best = matches?.firstOrNull()?.trim().orEmpty()
                        isListening = false
                        abandonAudioFocus()
                        if (best.isNotEmpty()) {
                            emitEvent("stt_final", "transcript" to best)
                        }
                        emitEvent("stt_end")
                    }

                    override fun onPartialResults(partialResults: Bundle?) {
                        val matches = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val best = matches?.firstOrNull()?.trim().orEmpty()
                        if (best.isNotEmpty()) {
                            emitEvent("stt_partial", "transcript" to best)
                        }
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })

                val locale = resolveBestLocale(langTag)
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale.toLanguageTag())
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale.toLanguageTag())
                    putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, false)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                }
                recognizer.startListening(intent)
            } catch (e: Exception) {
                isListening = false
                abandonAudioFocus()
                emitEvent("stt_error", "error" to (e.message ?: "start_failed"))
                emitEvent("stt_end")
            }
        }
        return true
    }

    fun stopListening() {
        mainHandler.post {
            try {
                speechRecognizer?.stopListening()
            } catch (_: Exception) {
            }
            isListening = false
            abandonAudioFocus()
        }
    }

    fun cancelListening() {
        mainHandler.post {
            destroyRecognizerLocked()
            isListening = false
            abandonAudioFocus()
            emitEvent("stt_end")
        }
    }

    private fun destroyRecognizerLocked() {
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null
    }

    fun getAudioDiagnosticsJson(): String {
        val btConnected = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                audioManager.availableCommunicationDevices.any {
                    it.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                        it.type == android.media.AudioDeviceInfo.TYPE_BLE_HEADSET
                }
            } else {
                @Suppress("DEPRECATION")
                audioManager.isBluetoothScoOn
            }
        } catch (_: Exception) {
            false
        }
        return JSONObject()
            .put("micPermission", isMicPermissionGranted())
            .put("speechRecognizerAvailable", isSpeechRecognitionAvailable())
            .put("ttsReady", ttsReady)
            .put("activeTtsLang", lastLangTag)
            .put("mediaVolumePercent", getMediaVolumePercent())
            .put("bluetoothHeadsetDetected", btConnected)
            .toString()
    }

    fun onPause() {
        if (isListening) {
            cancelListening()
        }
    }

    fun release() {
        mainHandler.post {
            destroyRecognizerLocked()
            tts?.stop()
            tts?.shutdown()
            tts = null
            ttsReady = false
            abandonAudioFocus()
        }
    }
}
