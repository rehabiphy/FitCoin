package com.rehabiphy.axiyo.rides

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.location.Location
import android.location.LocationManager
import android.provider.Settings
import androidx.core.location.LocationManagerCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority

/** JS access to the ride recorder. Recording itself happens in [RideTrackingService]. */
class RideTrackerModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

    companion object {
        const val NAME = "AxyioRideTracker"
        const val EVENT_POINT = "AxyioRidePoint"
    }

    private var listenerCount = 0

    init {
        reactContext.addLifecycleEventListener(this)
    }

    override fun getName() = NAME

    private val ctx: Context get() = reactContext.applicationContext

    private fun point(lat: Double, lng: Double): WritableMap = Arguments.createMap().apply {
        putDouble("latitude", lat)
        putDouble("longitude", lng)
    }

    private fun emit(fix: Location) {
        if (!reactContext.hasActiveReactInstance()) return
        val payload = point(fix.latitude, fix.longitude).apply { putDouble("distanceM", RideStore.distanceMeters(ctx)) }
        reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(EVENT_POINT, payload)
    }

    @ReactMethod
    fun isLocationEnabled(promise: Promise) {
        val manager = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        promise.resolve(LocationManagerCompat.isLocationEnabled(manager))
    }

    @ReactMethod
    fun openLocationSettings(promise: Promise) {
        try {
            ctx.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            promise.resolve(true)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    /** Where the phone is now, to centre the map before a ride. Resolves null if unknown. */
    @SuppressLint("MissingPermission")
    @ReactMethod
    fun getCurrentLocation(promise: Promise) {
        if (!RideTrackingService.hasPermission(ctx)) {
            promise.resolve(null)
            return
        }
        val request = CurrentLocationRequest.Builder()
            .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
            .setMaxUpdateAgeMillis(60_000)
            .setDurationMillis(10_000)
            .build()
        try {
            val client = LocationServices.getFusedLocationProviderClient(ctx)
            client.getCurrentLocation(request, null).addOnCompleteListener { current ->
                val fix = if (current.isSuccessful) current.result else null
                if (fix != null) {
                    promise.resolve(point(fix.latitude, fix.longitude))
                } else {
                    client.lastLocation.addOnCompleteListener { old ->
                        val known = if (old.isSuccessful) old.result else null
                        promise.resolve(known?.let { point(it.latitude, it.longitude) })
                    }
                }
            }
        } catch (e: SecurityException) {
            promise.resolve(null)
        }
    }

    /** The ride being recorded or waiting to be uploaded, or null. */
    @ReactMethod
    fun getRide(promise: Promise) {
        val id = RideStore.sessionId(ctx)
        if (id == null) {
            promise.resolve(null)
            return
        }
        val path = Arguments.createArray()
        RideStore.path(ctx).forEach { (lat, lng) -> path.pushMap(point(lat, lng)) }
        promise.resolve(
            Arguments.createMap().apply {
                putString("sessionId", id)
                putBoolean("tracking", RideStore.isTracking(ctx))
                putBoolean("recording", RideTrackingService.isRunning)
                putDouble("startedAt", RideStore.startedAt(ctx).toDouble())
                putDouble("endedAt", RideStore.endedAt(ctx).toDouble())
                putDouble("distanceM", RideStore.distanceMeters(ctx))
                putArray("path", path)
            },
        )
    }

    /** Starts recording. Resolves false if it couldn't (e.g. no precise location permission). */
    @ReactMethod
    fun start(sessionId: String, promise: Promise) {
        RideStore.begin(ctx, sessionId)
        val started = RideTrackingService.start(ctx)
        if (!started) RideStore.clear(ctx)
        promise.resolve(started)
    }

    /** Stops recording but keeps the ride until [clear], so it can be uploaded. */
    @ReactMethod
    fun stop(promise: Promise) {
        RideStore.end(ctx)
        RideTrackingService.stop(ctx)
        promise.resolve(null)
    }

    @ReactMethod
    fun clear(promise: Promise) {
        RideStore.clear(ctx)
        RideTrackingService.stop(ctx)
        promise.resolve(null)
    }

    // Required by NativeEventEmitter
    @ReactMethod
    fun addListener(eventName: String) {
        if (listenerCount++ == 0) RideTrackingService.listener = { emit(it) }
    }

    @ReactMethod
    fun removeListeners(count: Double) {
        listenerCount = (listenerCount - count.toInt()).coerceAtLeast(0)
        if (listenerCount == 0) RideTrackingService.listener = null
    }

    override fun onHostResume() {
        // The system may have killed the service mid-ride; carry on now that the app is open
        if (RideStore.isTracking(ctx) && !RideTrackingService.isRunning) RideTrackingService.start(ctx)
    }

    override fun onHostPause() {}

    override fun onHostDestroy() {}

    override fun invalidate() {
        RideTrackingService.listener = null
        reactContext.removeLifecycleEventListener(this)
        super.invalidate()
    }
}
