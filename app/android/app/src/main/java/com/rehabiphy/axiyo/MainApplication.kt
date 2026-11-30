package com.rehabiphy.axiyo

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.rehabiphy.axiyo.appinfo.AppInfoPackage
import com.rehabiphy.axiyo.invite.InstallReferrerPackage
import com.rehabiphy.axiyo.rides.RideTrackerPackage
import com.rehabiphy.axiyo.steps.StepCounterPackage
import com.rehabiphy.axiyo.steps.StepEngine

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          add(StepCounterPackage())
          add(InstallReferrerPackage())
          add(AppInfoPackage())
          add(RideTrackerPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // Any time the process starts (app, service, alarm or boot), get back onto the step sensor
    StepEngine.start(this)
    // Push notifications land in these channels; create them before any message arrives
    PushChannels.create(this)
    loadReactNative(this)
  }
}
