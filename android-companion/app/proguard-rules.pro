# Preserve Android WebView JavascriptInterface bridge methods & companion classes under R8 shrinking
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

-keep class ai.aether.companion.MainActivity$AetherAndroidBridge { *; }
-keep class ai.aether.companion.AetherAccessibilityService { *; }
-keep class ai.aether.companion.AetherOverlayService { *; }
-keep class ai.aether.companion.AetherDeviceControlHelper { *; }

-keepclassmembers class android.webkit.WebViewClient { *; }
-keepclassmembers class android.webkit.WebChromeClient { *; }

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
