package com.rehabiphy.axiyo.appinfo

import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Exposes the installed Android app's dynamic build metadata (versionCode,
 * versionName, packageName) read directly from PackageManager.
 */
class AppInfoModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "AxyioAppInfo"
    }

    override fun getName() = NAME

    private data class VersionData(
        val versionCode: Long,
        val versionName: String,
        val packageName: String,
    )

    private fun readVersionData(): VersionData {
        val pkg = reactContext.packageName
        return try {
            val pm = reactContext.packageManager
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkg, 0)
            }
            val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                info.versionCode.toLong()
            }
            VersionData(
                versionCode = code,
                versionName = info.versionName ?: "",
                packageName = pkg,
            )
        } catch (_: Exception) {
            VersionData(versionCode = 0L, versionName = "", packageName = pkg)
        }
    }

    override fun getConstants(): MutableMap<String, Any> {
        val data = readVersionData()
        return hashMapOf(
            "versionCode" to data.versionCode.toDouble(),
            "versionName" to data.versionName,
            "packageName" to data.packageName,
        )
    }

    @ReactMethod
    fun getVersionInfo(promise: Promise) {
        val data = readVersionData()
        promise.resolve(
            Arguments.createMap().apply {
                putDouble("versionCode", data.versionCode.toDouble())
                putString("versionName", data.versionName)
                putString("packageName", data.packageName)
            },
        )
    }
}
