package com.hospitalopdapp.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Address
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.hospitalopdapp.specs.NativeLocationLookupSpec
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * "Near me" when booking: where the phone is and what the place is called,
 * and clinic addresses as map points (to sort doctors by distance).
 *
 * Uses Android's own LocationManager and Geocoder: no API key, and the app
 * sends the position to no service of its own. The JS side (src/utils/location.ts)
 * asks for the permission first.
 */
class LocationLookupModule(reactContext: ReactApplicationContext) :
  NativeLocationLookupSpec(reactContext) {

  private val mainHandler = Handler(Looper.getMainLooper())

  /** Geocoder calls block on the network: off the main thread, a few at a time. */
  private val geocoderThreads = Executors.newFixedThreadPool(4)

  /** English names ("Pune", not "पुणे"), to compare with the clinics' cities. */
  private val english: Locale = Locale.Builder().setLanguage("en").setRegion("IN").build()

  private val locationManager: LocationManager
    get() = reactApplicationContext.getSystemService(Context.LOCATION_SERVICE) as LocationManager

  override fun isLocationEnabled(promise: Promise) {
    promise.resolve(isOn(locationManager))
  }

  @SuppressLint("MissingPermission") // checked by hasPermission()
  override fun getCurrentPlace(timeoutMs: Double, promise: Promise) {
    val manager = locationManager
    if (!hasPermission()) {
      promise.reject("PERMISSION_DENIED", "Location permission is not granted")
      return
    }
    val providers = enabledProviders(manager)
    if (!isOn(manager) || providers.isEmpty()) {
      promise.reject("LOCATION_OFF", "Location is turned off")
      return
    }
    val lastKnown = lastKnown(manager, providers)
    if (lastKnown != null && System.currentTimeMillis() - lastKnown.time < FRESH_MS) {
      describe(lastKnown, promise)
      return
    }

    // Ask every provider at once; the first fix wins. Out of time: the last
    // known position if there is one (better than nothing), else TIMEOUT.
    val settled = AtomicBoolean(false)
    val cancel = CancellationSignal()
    val listeners = mutableListOf<LocationListener>()
    lateinit var timeout: Runnable
    fun finish(location: Location?) {
      if (!settled.compareAndSet(false, true)) return
      mainHandler.removeCallbacks(timeout)
      cancel.cancel()
      listeners.forEach { runCatching { manager.removeUpdates(it) } }
      val best = location ?: lastKnown
      if (best != null) {
        describe(best, promise)
      } else {
        promise.reject("TIMEOUT", "Could not find the location in time")
      }
    }
    timeout = Runnable { finish(null) }
    mainHandler.postDelayed(timeout, timeoutMs.toLong())

    try {
      providers.forEach { provider ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          manager.getCurrentLocation(provider, cancel, reactApplicationContext.mainExecutor) {
            location ->
            if (location != null) finish(location)
          }
        } else {
          val listener = OneFix { location -> finish(location) }
          listeners.add(listener)
          manager.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper())
        }
      }
    } catch (e: SecurityException) {
      if (settled.compareAndSet(false, true)) {
        mainHandler.removeCallbacks(timeout)
        promise.reject("PERMISSION_DENIED", "Location permission is not granted", e)
      }
    }
  }

  override fun geocode(query: String, promise: Promise) {
    geocoderThreads.execute {
      val found = lookUp { it.getFromLocationName(query, 1)?.firstOrNull() }
      if (found != null && found.hasLatitude() && found.hasLongitude()) {
        promise.resolve(
          Arguments.createMap().apply {
            putDouble("latitude", found.latitude)
            putDouble("longitude", found.longitude)
          },
        )
      } else {
        promise.reject("NOT_FOUND", "No place found for that address")
      }
    }
  }

  override fun invalidate() {
    geocoderThreads.shutdownNow()
    super.invalidate()
  }

  /** The position, with the place's name when the Geocoder knows it. */
  private fun describe(location: Location, promise: Promise) {
    geocoderThreads.execute {
      val address = lookUp { it.getFromLocation(location.latitude, location.longitude, 1)?.firstOrNull() }
      promise.resolve(
        Arguments.createMap().apply {
          putDouble("latitude", location.latitude)
          putDouble("longitude", location.longitude)
          putText("featureName", address?.featureName)
          putText("thoroughfare", address?.thoroughfare)
          putText("subLocality", address?.subLocality)
          putText("locality", address?.locality)
          putText("subAdminArea", address?.subAdminArea)
          putText("adminArea", address?.adminArea)
          putText("postalCode", address?.postalCode)
        },
      )
    }
  }

  /** A Geocoder call (blocking; run on geocoderThreads). null if none or it fails. */
  @Suppress("DEPRECATION") // the blocking calls: fine off the main thread, and on every API level
  private fun lookUp(call: (Geocoder) -> Address?): Address? =
    if (!Geocoder.isPresent()) null
    else runCatching { call(Geocoder(reactApplicationContext, english)) }.getOrNull()

  private fun WritableMap.putText(key: String, value: String?) {
    if (value.isNullOrBlank()) putNull(key) else putString(key, value.trim())
  }

  private fun hasPermission(): Boolean =
    listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
      .any { reactApplicationContext.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

  private fun isOn(manager: LocationManager): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      manager.isLocationEnabled
    } else {
      manager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
        manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    }

  private fun enabledProviders(manager: LocationManager): List<String> {
    val wanted = buildList {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
      add(LocationManager.NETWORK_PROVIDER)
      add(LocationManager.GPS_PROVIDER)
    }
    val existing = manager.allProviders
    return wanted.filter {
      it in existing && runCatching { manager.isProviderEnabled(it) }.getOrDefault(false)
    }
  }

  @SuppressLint("MissingPermission") // checked by hasPermission()
  private fun lastKnown(manager: LocationManager, providers: List<String>): Location? =
    providers
      .mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
      .maxByOrNull { it.time }

  /**
   * Android 7–10: a listener for the first fix. All four methods are written
   * out: those versions have no default ones and would call them.
   */
  private class OneFix(private val onFix: (Location) -> Unit) : LocationListener {
    override fun onLocationChanged(location: Location) = onFix(location)

    override fun onProviderEnabled(provider: String) {}

    override fun onProviderDisabled(provider: String) {}

    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
  }

  companion object {
    /** A position this recent (2 min) is used as it is. */
    private const val FRESH_MS = 2 * 60 * 1000L
  }
}
