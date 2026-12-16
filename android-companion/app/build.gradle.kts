plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "ai.aether.companion"
    compileSdk = 34

    defaultConfig {
        applicationId = "ai.aether.companion"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        val defaultHost = System.getenv("AETHER_ANDROID_HOST_URL")
            ?: System.getenv("APP_URL")
            ?: "http://10.0.2.2:3000"
        buildConfigField("String", "DEFAULT_HOST_URL", "\"$defaultHost\"")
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
