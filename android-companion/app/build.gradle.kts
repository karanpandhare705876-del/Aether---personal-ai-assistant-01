import org.gradle.api.GradleException

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val isReleaseTask = gradle.startParameter.taskNames.any {
    it.contains("release", ignoreCase = true)
}

val configuredHostUrl = (
    System.getenv("AETHER_ANDROID_HOST_URL")?.takeIf { it.isNotBlank() }
        ?: (findProperty("aetherHostUrl") as String?)?.takeIf { it.isNotBlank() }
        ?: System.getenv("APP_URL")?.takeIf { it.isNotBlank() }
    )?.trim()

if (isReleaseTask) {
    if (configuredHostUrl.isNullOrBlank()) {
        throw GradleException(
            "Release build blocked: set AETHER_ANDROID_HOST_URL (or -PaetherHostUrl=https://your-domain.com) to a real reachable HTTPS host. Emulator fallback 10.0.2.2 is disallowed in release APKs."
        )
    }
    val lowerHost = configuredHostUrl.lowercase()
    if (
        lowerHost.contains("10.0.2.2") ||
        lowerHost.contains("localhost") ||
        lowerHost.contains("127.0.0.1") ||
        lowerHost.contains("0.0.0.0")
    ) {
        throw GradleException(
            "Release build blocked invalid local/emulator host URL ($configuredHostUrl). Set AETHER_ANDROID_HOST_URL to your deployed HTTPS URL."
        )
    }
}

val effectiveHostUrl = configuredHostUrl ?: "http://10.0.2.2:3000"
val escapedHostUrl = effectiveHostUrl.replace("\\", "\\\\").replace("\"", "\\\"")

android {
    namespace = "ai.aether.companion"
    compileSdk = 34

    defaultConfig {
        applicationId = "ai.aether.companion"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "DEFAULT_HOST_URL", "\"$escapedHostUrl\"")
        manifestPlaceholders["usesCleartextTraffic"] = "true"
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("AETHER_KEYSTORE_FILE")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("AETHER_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("AETHER_KEY_ALIAS") ?: ""
                keyPassword = System.getenv("AETHER_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            val allowReleaseCleartext =
                (findProperty("aetherAllowReleaseCleartext") as String?) == "true" &&
                    effectiveHostUrl.startsWith("http://", ignoreCase = true)
            manifestPlaceholders["usesCleartextTraffic"] =
                if (allowReleaseCleartext) "true" else "false"
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val hasKeystore = !System.getenv("AETHER_KEYSTORE_FILE").isNullOrBlank()
            if (hasKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        debug {
            applicationIdSuffix = ".debug"
            isDebuggable = true
            manifestPlaceholders["usesCleartextTraffic"] = "true"
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.11.0")
}
