package com.rehabiphy.axiyo.rides

import android.content.Context
import android.content.SharedPreferences
import android.location.Location
import android.os.Build
import android.os.SystemClock
import java.io.File
import java.util.Locale

/**
 * The current ride, kept on disk so it survives the app being killed. A stopped
 * ride stays here until JS has uploaded it and calls [clear], so a failed upload
 * can be retried.
 */
object RideStore {
    // Fixes less certain than this are too noisy to measure distance with
    private const val MAX_ACCURACY_M = 30f
    private const val MIN_STEP_M = 5f
    // Faster than any bike: a GPS jump
    private const val MAX_SPEED_MPS = 25.0
    private const val MAX_FIRST_FIX_AGE_NS = 5_000_000_000L

    /** The fix distance is measured from. Not saved: a gap while the app was dead isn't counted as riding. */
    private var last: Location? = null

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences("axyio_ride", Context.MODE_PRIVATE)

    private fun pathFile(ctx: Context) = File(ctx.applicationContext.filesDir, "axyio_ride_path.csv")

    fun sessionId(ctx: Context): String? = prefs(ctx).getString("sessionId", null)

    fun isTracking(ctx: Context) = prefs(ctx).getBoolean("tracking", false)

    fun startedAt(ctx: Context) = prefs(ctx).getLong("startedAt", 0L)

    fun endedAt(ctx: Context) = prefs(ctx).getLong("endedAt", 0L)

    fun distanceMeters(ctx: Context): Double =
        Double.fromBits(prefs(ctx).getLong("distance", 0.0.toRawBits()))

    @Synchronized
    fun begin(ctx: Context, sessionId: String) {
        clear(ctx)
        prefs(ctx).edit()
            .putString("sessionId", sessionId)
            .putLong("startedAt", System.currentTimeMillis())
            .putBoolean("tracking", true)
            .commit()
    }

    @Synchronized
    fun end(ctx: Context) {
        if (!isTracking(ctx)) return
        last = null
        prefs(ctx).edit().putBoolean("tracking", false).putLong("endedAt", System.currentTimeMillis()).commit()
    }

    @Synchronized
    fun clear(ctx: Context) {
        last = null
        prefs(ctx).edit().clear().commit()
        pathFile(ctx).delete()
    }

    /** Adds a GPS fix. Returns true if it moved the ride on. */
    @Synchronized
    fun add(ctx: Context, fix: Location): Boolean {
        if (!isTracking(ctx) || isMock(fix) || !fix.hasAccuracy() || fix.accuracy > MAX_ACCURACY_M) return false
        val from = last
        // Android may first hand over an old cached position: measuring from it would add distance not ridden
        if (from == null && SystemClock.elapsedRealtimeNanos() - fix.elapsedRealtimeNanos > MAX_FIRST_FIX_AGE_NS) return false
        var distance = distanceMeters(ctx)
        if (from != null) {
            val meters = from.distanceTo(fix)
            val seconds = (fix.elapsedRealtimeNanos - from.elapsedRealtimeNanos) / 1e9
            // Standing still still wobbles by a few metres: wait until it is clearly movement
            if (meters < maxOf(MIN_STEP_M, fix.accuracy / 2)) return false
            if (seconds <= 0 || meters / seconds > MAX_SPEED_MPS) return false
            distance += meters
        }
        last = fix
        try {
            pathFile(ctx).appendText(String.format(Locale.US, "%.6f,%.6f\n", fix.latitude, fix.longitude))
        } catch (e: java.io.IOException) {
            // Storage full: keep measuring, the line on the map just misses this point
        }
        prefs(ctx).edit().putLong("distance", distance.toRawBits()).apply()
        return true
    }

    @Synchronized
    fun path(ctx: Context): List<Pair<Double, Double>> {
        val file = pathFile(ctx)
        if (!file.exists()) return emptyList()
        return file.readLines().mapNotNull { line ->
            val parts = line.split(',')
            val lat = parts.getOrNull(0)?.toDoubleOrNull()
            val lng = parts.getOrNull(1)?.toDoubleOrNull()
            if (lat != null && lng != null) lat to lng else null
        }
    }

    /** Rides earn axyio, so positions from fake-GPS apps don't count. */
    @Suppress("DEPRECATION")
    private fun isMock(fix: Location) =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) fix.isMock else fix.isFromMockProvider
}
