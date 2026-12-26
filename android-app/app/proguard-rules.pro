# Keep Koin module declarations
-keep class com.boundless.whbis.app.di.** { *; }
# Retrofit / Gson
-keepattributes Signature
-keepattributes *Annotation*
-keep class com.boundless.whbis.app.model.** { *; }
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}
