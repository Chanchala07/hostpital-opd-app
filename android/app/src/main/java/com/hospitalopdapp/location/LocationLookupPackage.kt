package com.hospitalopdapp.location

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.hospitalopdapp.specs.NativeLocationLookupSpec

/** Registers the app's own LocationLookup module (added in MainApplication). */
class LocationLookupPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    if (name == NativeLocationLookupSpec.NAME) LocationLookupModule(reactContext) else null

  override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
    mapOf(
      NativeLocationLookupSpec.NAME to
        ReactModuleInfo(
          NativeLocationLookupSpec.NAME,
          LocationLookupModule::class.java.name,
          false, // canOverrideExistingModule
          false, // needsEagerInit
          false, // isCxxModule
          true, // isTurboModule
        ),
    )
  }
}
