import QtQuick
import "Model.js" as Model
import "Providers.js" as Providers

// Background forecasts for saved locations (bar instance only), so switching
// to a favourite shows recent data at once and "Places" lists them.
// Entries refresh with the forecast interval (15 minutes by default) while
// that section is shown, else after six hours; a timer looks every five
// minutes, whatever the main forecast does.
Item {
  required property var panel
  // Provider chain of the location being fetched, fixed when it starts: a
  // rate limit noted mid-way must not shift the indices under it.
  property var providerChain: []
  property string savedProviderId: ""
  // ClimaRadar answers in four pieces (forecast, shortcast, astro, UV), like
  // the live view: the forecast and shortcast are required, the rest fills
  // in sunrise/sunset and UV while they arrive before the snapshot is stored.
  property var climaRadarForecastRaw: null
  property var climaRadarShortcastRaw: null
  property var climaRadarAstroRaw: null
  property var climaRadarUvRaw: null
  property bool climaRadarForecastReady: false
  property bool climaRadarShortcastReady: false
  property bool climaRadarSettled: false
  property string climaRadarReleaseVersion: ""

  function cancelClimaRadarAuxRequests() {
    if (climaRadarReleaseProc.running) climaRadarReleaseProc.running = false
    if (climaRadarShortcastProc.running) climaRadarShortcastProc.running = false
    if (climaRadarAstroProc.running) climaRadarAstroProc.running = false
    if (climaRadarUvProc.running) climaRadarUvProc.running = false
  }

  function resetClimaRadarAttempt() {
    cancelClimaRadarAuxRequests()
    climaRadarForecastRaw = null
    climaRadarShortcastRaw = null
    climaRadarAstroRaw = null
    climaRadarUvRaw = null
    climaRadarForecastReady = false
    climaRadarShortcastReady = false
    climaRadarSettled = false
    climaRadarReleaseVersion = ""
  }

  function advanceSavedProvider() {
    if (panel.savedCacheActive && panel.savedCacheProviderIndex + 1 < providerChain.length) {
      panel.savedCacheProviderIndex++
      savedCacheProviderFallbackTimer.restart()
      return
    }
    panel.savedCacheActive = null
    savedCacheNextTimer.restart()
  }

  function failClimaRadar() {
    if (climaRadarSettled) return
    climaRadarSettled = true
    cancelClimaRadarAuxRequests()
    if (savedCacheProc.running) savedCacheProc.running = false
    advanceSavedProvider()
  }

  function combineClimaRadar() {
    if (savedProviderId !== "climaeradar" || climaRadarSettled) return
    if (!climaRadarForecastReady || !climaRadarShortcastReady) return
    var active = panel.savedCacheActive
    if (!active) return
    var parsed = Model.climaRadarToOpenMeteo(climaRadarForecastRaw, climaRadarShortcastRaw,
      climaRadarAstroRaw, climaRadarUvRaw)
    if (!parsed || !parsed.current || !parsed.daily || !parsed.hourly
        || !parsed.daily.time || !parsed.daily.time.length
        || !parsed.hourly.time || !parsed.hourly.time.length) {
      failClimaRadar()
      return
    }
    parsed = Model.withPlaceOffsets(parsed)
    parsed._providerId = "climaeradar"
    climaRadarSettled = true
    panel.savedCacheResponseAccepted = true
    // ClimaRadar's Santiago box is far outside the DWD Bright Sky area, so
    // there is no second MOSMIX refinement to wait for.
    panel.storeWeatherSnapshot(active,
      panel.weatherSnapshotFromReport(parsed, active.name, "climaeradar"), false)
    cancelClimaRadarAuxRequests()
    panel.savedCacheActive = null
    savedCacheNextTimer.restart()
  }

  function prepareSavedCacheQueue() {
    // Not while a place is being fetched (its forecast, then Bright Sky):
    // it would be queued again before it is stored.
    if (panel.standaloneMode || !panel.weatherDataCacheLoaded || savedCacheProc.running
        || brightSkyProc.running || panel.savedCacheActive) return
    var entries = panel.weatherDataCache && panel.weatherDataCache.entries ? panel.weatherDataCache.entries : ({})
    // With the forecast interval while "Places" is shown, else every six
    // hours.
    var refreshBefore = Date.now() - (panel.favoritesWanted ? Math.max(10, panel.refreshMinutes) * 60 : 6 * 60 * 60) * 1000
    var queue = []
    for (var i = 0; i < panel.savedLocations.length; ++i) {
      var location = panel.savedLocations[i]
      var key = Model.weatherCacheKey(location.name, location.latitude, location.longitude)
      var entry = entries[key]
      if (!key || key === panel.activeWeatherCacheKey) continue
      if (!entry || Number(entry.updatedAt || 0) < refreshBefore) queue.push(location)
    }
    panel.savedCacheQueue = queue
    startNextSavedCacheRequest()
  }

  function startClimaRadarSavedRequests() {
    if (!panel.savedCacheActive || savedProviderId !== "climaeradar" || climaRadarSettled) return
    var release = climaRadarReleaseVersion
    savedCacheProc.request = Providers.climaRadarForecastRequest(release)
    climaRadarShortcastProc.request = Providers.climaRadarShortcastRequest(release)
    climaRadarAstroProc.request = Providers.climaRadarAstroRequest()
    climaRadarUvProc.request = Providers.climaRadarUvRequest(release)
    if (climaRadarShortcastProc.request) climaRadarShortcastProc.running = true
    if (climaRadarAstroProc.request) climaRadarAstroProc.running = true
    if (climaRadarUvProc.request) climaRadarUvProc.running = true
    if (savedCacheProc.request) savedCacheProc.running = true
  }

  function startSavedCacheProvider() {
    if (!panel.savedCacheActive || savedCacheProc.running
        || climaRadarReleaseProc.running) return
    var providers = providerChain
    if (panel.savedCacheProviderIndex < 0 || panel.savedCacheProviderIndex >= providers.length) {
      panel.savedCacheActive = null
      startNextSavedCacheRequest()
      return
    }
    resetClimaRadarAttempt()
    panel.savedCacheResponseAccepted = false
    var provider = providers[panel.savedCacheProviderIndex]
    savedProviderId = provider && provider.id || ""
    if (provider.id === "climaeradar") {
      climaRadarReleaseProc.request = Providers.climaRadarReleaseRequest()
      if (climaRadarReleaseProc.request) climaRadarReleaseProc.running = true
      return
    }
    savedCacheProc.request = Providers.forecastRequest(provider.id,
      panel.savedCacheActive.latitude, panel.savedCacheActive.longitude)
    if (savedCacheProc.request) savedCacheProc.running = true
  }

  function startNextSavedCacheRequest() {
    if (panel.standaloneMode || savedCacheProc.running || panel.savedCacheActive) return
    if (!panel.savedCacheQueue.length) return
    var queue = panel.savedCacheQueue.slice(0)
    panel.savedCacheActive = queue.shift()
    panel.savedCacheQueue = queue
    panel.savedCacheProviderIndex = 0
    savedProviderId = ""
    providerChain = panel.forecastChain(panel.savedCacheActive.latitude, panel.savedCacheActive.longitude)
    startSavedCacheProvider()
  }

  property Timer savedCacheSchedule: Timer {
    interval: 1800
    onTriggered: prepareSavedCacheQueue()
  }

  property Timer savedCachePoll: Timer {
    interval: 5 * 60 * 1000
    repeat: true
    running: !panel.standaloneMode
    onTriggered: prepareSavedCacheQueue()
  }

  property Timer savedCacheNextTimer: Timer {
    interval: 250
    onTriggered: startNextSavedCacheRequest()
  }

  property Timer savedCacheProviderFallbackTimer: Timer {
    interval: 250
    onTriggered: startSavedCacheProvider()
  }

  // In the DWD area the forecast waits here for Bright Sky, so the place's
  // values come from the same sources as when it is the shown place.
  property var pendingForecast: null

  function storePending(mosmix) {
    var pending = pendingForecast
    pendingForecast = null
    if (pending) panel.storeWeatherSnapshot(pending.location,
      panel.weatherSnapshotFromReport(pending.report, pending.location.name, pending.providerId, mosmix), false)
    panel.savedCacheActive = null
    savedCacheNextTimer.restart()
  }

  property WeatherRequest brightSkyProc: WeatherRequest {
    property var report: null
    onFinished: function(text) {
      try {
        var parsed = Model.parseJson(String(text || ""))
        report = parsed && parsed.weather && parsed.weather.length ? parsed : null
      } catch (e) { report = null }
    }
    // Without Bright Sky the place keeps its forecast alone.
    onExited: function(exitCode) {
      var mosmix = exitCode === 0 ? report : null
      report = null
      storePending(mosmix)
    }
  }

  property WeatherRequest climaRadarReleaseProc: WeatherRequest {
    onFinished: function(text) {
      if (!panel.savedCacheActive || savedProviderId !== "climaeradar") return
      try {
        climaRadarReleaseVersion = Model.climaRadarReleaseVersion(
          Model.parseJson(String(text || "")))
      } catch (e) { climaRadarReleaseVersion = "" }
    }
    onExited: function(exitCode) {
      if (!panel.savedCacheActive || savedProviderId !== "climaeradar" || climaRadarSettled) return
      startClimaRadarSavedRequests()
    }
  }

  property WeatherRequest climaRadarShortcastProc: WeatherRequest {
    onFinished: function(text) {
      if (!panel.savedCacheActive || savedProviderId !== "climaeradar" || climaRadarSettled) return
      var raw = String(text || "").trim()
      if (!raw) { failClimaRadar(); return }
      try {
        var parsed = Model.parseJson(raw)
        if (!parsed || !parsed.current || !Array.isArray(parsed.hours) || !parsed.hours.length) {
          failClimaRadar()
          return
        }
        climaRadarShortcastRaw = parsed
        climaRadarShortcastReady = true
        combineClimaRadar()
      } catch (e) { failClimaRadar() }
    }
  }

  property WeatherRequest climaRadarAstroProc: WeatherRequest {
    onFinished: function(text) {
      if (!panel.savedCacheActive || savedProviderId !== "climaeradar" || climaRadarSettled) return
      var raw = String(text || "").trim()
      if (!raw) return
      try {
        var parsed = Model.parseJson(raw)
        if (parsed && Array.isArray(parsed.days)) climaRadarAstroRaw = parsed
      } catch (e) { }
    }
  }

  property WeatherRequest climaRadarUvProc: WeatherRequest {
    onFinished: function(text) {
      if (!panel.savedCacheActive || savedProviderId !== "climaeradar" || climaRadarSettled) return
      var raw = String(text || "").trim()
      if (!raw) return
      try {
        var parsed = Model.parseJson(raw)
        if (parsed && Array.isArray(parsed.days)) climaRadarUvRaw = parsed
      } catch (e) { }
    }
  }

  property WeatherRequest savedCacheProc: WeatherRequest {
    onExited: function(exitCode) {
      if (!panel.savedCacheActive) return
      if (savedProviderId === "climaeradar") {
        if (exitCode !== 0 || !climaRadarForecastReady) failClimaRadar()
        // Otherwise the shortcast answer decides when both halves are in.
        return
      }
      if (exitCode === 0 && panel.savedCacheResponseAccepted && pendingForecast) {
        var location = pendingForecast.location
        brightSkyProc.report = null
        brightSkyProc.request = { url: panel.brightSkyWeatherUrl(location.latitude, location.longitude), timeoutMs: 8000 }
        brightSkyProc.running = true
        return
      }
      if (exitCode !== 0) panel.noteOpenMeteoResponse(savedCacheProc)
      if (exitCode !== 0 || !panel.savedCacheResponseAccepted) {
        if (panel.savedCacheActive && panel.savedCacheProviderIndex + 1 < providerChain.length) {
          panel.savedCacheProviderIndex++
          savedCacheProviderFallbackTimer.restart()
          return
        }
      }
      panel.savedCacheActive = null
      savedCacheNextTimer.restart()
    }
    onFinished: function(text) {
      var active = panel.savedCacheActive
      if (!active) return
      if (savedProviderId === "climaeradar") {
        if (climaRadarSettled) return
        var climaRaw = String(text || "").trim()
        if (!climaRaw) { failClimaRadar(); return }
        try {
          var climaResponse = Model.parseJson(climaRaw)
          if (!climaResponse || !Array.isArray(climaResponse.days) || !climaResponse.days.length) {
            failClimaRadar()
            return
          }
          climaRadarForecastRaw = climaResponse
          climaRadarForecastReady = true
          combineClimaRadar()
        } catch (e) { failClimaRadar() }
        return
      }
      try {
        var response = Model.parseJson(String(text || ""))
        var provider = providerChain[panel.savedCacheProviderIndex]
        var parsed = provider && provider.id === "met-no" ? Model.metNoToOpenMeteo(response) : Model.withPlaceOffsets(response)
        if (!parsed || !parsed.current || !parsed.daily || !parsed.hourly) return
        panel.savedCacheResponseAccepted = true
        if (panel.usesDwdRegionalSources(active.latitude, active.longitude)) {
          pendingForecast = { location: active, report: parsed, providerId: provider && provider.id }
          return
        }
        panel.storeWeatherSnapshot(active,
          panel.weatherSnapshotFromReport(parsed, active.name, provider && provider.id), false)
      } catch (e) { }
    }
  }
}
