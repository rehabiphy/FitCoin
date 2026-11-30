package com.rehabiphy.axiyo.rides

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.rehabiphy.axiyo.R
import java.util.Locale

/** Foreground service that records GPS for the ride in [RideStore], also with the screen off or the app closed. */
class RideTrackingService : Service() {
    companion object {
        private const val NOTIFICATION_ID = 9002
        private const val CHANNEL_ID = "axyio_ride_tracking"
        private const val INTERVAL_MS = 2000L

        @Volatile
        var isRunning = false
            private set

        /** Set by the JS module while a screen listens. Called on the main thread. */
        @Volatile
        var listener: ((Location) -> Unit)? = null

        fun hasPermission(ctx: Context) =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

        fun start(context: Context): Boolean {
            val ctx = context.applicationContext
            if (!RideStore.isTracking(ctx) || !hasPermission(ctx)) return false
            return try {
                ContextCompat.startForegroundService(ctx, Intent(ctx, RideTrackingService::class.java))
                true
            } catch (e: Exception) {
                // Not allowed from the background; opening the app tries again
                false
            }
        }

        fun stop(context: Context) {
            val ctx = context.applicationContext
            ctx.stopService(Intent(ctx, RideTrackingService::class.java))
        }
    }

    private val callback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            var moved = false
            result.locations.forEach { fix ->
                if (RideStore.add(this@RideTrackingService, fix)) {
                    moved = true
                    listener?.invoke(fix)
                }
            }
            if (moved) {
                try {
                    notificationManager().notify(NOTIFICATION_ID, buildNotification())
                } catch (e: SecurityException) {
                    // Notifications not allowed — the ride carries on without the live distance
                }
            }
        }
    }

    private var listening = false

    @SuppressLint("MissingPermission")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Must be called promptly after every startForegroundService()
        if (!enterForeground() || !RideStore.isTracking(this) || !hasPermission(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!listening) {
            try {
                val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, INTERVAL_MS).build()
                LocationServices.getFusedLocationProviderClient(this)
                    .requestLocationUpdates(request, callback, Looper.getMainLooper())
                listening = true
                isRunning = true
            } catch (e: SecurityException) {
                stopSelf()
                return START_NOT_STICKY
            }
        }
        return START_STICKY
    }

    private fun enterForeground(): Boolean {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0
        return try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type)
            true
        } catch (e: Exception) {
            // e.g. restarted by Android in the background, where location isn't allowed; opening the app resumes the ride
            false
        }
    }

    private fun notificationManager() = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun buildNotification(): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notificationManager().getNotificationChannel(CHANNEL_ID) == null) {
            notificationManager().createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Ride tracking", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Shows your distance and time while you record a cycling ride."
                    setShowBadge(false)
                },
            )
        }
        val launch = packageManager.getLaunchIntentForPackage(packageName)
            ?.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val content = launch?.let {
            PendingIntent.getActivity(this, NOTIFICATION_ID, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("axyio ride in progress")
            .setContentText(String.format(Locale.US, "%.2f km", RideStore.distanceMeters(this) / 1000))
            .setSmallIcon(R.drawable.ic_stat_axyio)
            .setColor(0xFF22D3EE.toInt())
            .setWhen(RideStore.startedAt(this))
            .setUsesChronometer(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(content)
            .build()
    }

    override fun onDestroy() {
        LocationServices.getFusedLocationProviderClient(this).removeLocationUpdates(callback)
        listening = false
        isRunning = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
