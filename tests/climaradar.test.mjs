import { test } from "node:test"
import assert from "node:assert"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { load, root } from "./load.mjs"

const Model = load("Model.js")
const Providers = load("Providers.js")

function fixture(name) {
  return JSON.parse(readFileSync(join(root, "tests/fixtures", name), "utf8"))
}

const forecast = fixture("climaradar-forecast.json")
const shortcast = fixture("climaradar-shortcast.json")
const astro = fixture("climaradar-astro.json")
const uv = fixture("climaradar-uv.json")

test("ClimaRadar leads only in Santiago/RS and falls back elsewhere", () => {
  assert.strictEqual(Providers.usesClimaRadar(-29.19, -54.866), true)
  assert.strictEqual(Providers.usesClimaRadar(-29.40, -55.14), true)
  assert.strictEqual(Providers.usesClimaRadar(-28.80, -54.36), true)
  assert.strictEqual(Providers.usesClimaRadar(-30.03, -51.23), false)
  assert.strictEqual(Providers.usesClimaRadar(-29.41, -54.866), false)
  assert.strictEqual(Providers.usesClimaRadar(-29.19, -55.15), false)

  assert.deepEqual(Providers.forecastProviders(-29.19, -54.866).map((p) => p.id),
    ["climaeradar", "open-meteo", "met-no"])
  assert.deepEqual(Providers.forecastProviders(-29.19, -54.866).map((p) => p.labelKey),
    ["sourceClimaRadar", "sourceBestMatch", "sourceMetNo"])
  assert.deepEqual(Providers.forecastProviders(-30.03, -51.23).map((p) => p.id),
    ["open-meteo", "met-no"])
  assert.deepEqual(Providers.forecastProviders(59.91, 10.75, "Norway").map((p) => p.id),
    ["met-no", "open-meteo"])

  const release = Providers.climaRadarReleaseRequest()
  assert.match(release.url,
    /^https:\/\/api-web\.wo-cloud\.com\/blending\/release\/latest\/v1\?c=d293ZWI6QzhMNFRINmVUbkRoVWFqYg==$/)
  assert.strictEqual(Model.climaRadarReleaseVersion({ release: "1DNFNC4N7JIDQ" }), "1DNFNC4N7JIDQ")
  assert.strictEqual(Model.climaRadarReleaseVersion({ release: "bad value&" }), "")
  assert.strictEqual(Model.climaRadarReleaseVersion(null), "")

  const request = Providers.climaRadarForecastRequest("1DNFNC4N7JIDQ")
  assert.match(request.url, /^https:\/\/api-web\.wo-cloud\.com\/blending\/forecast\/v1\?/)
  assert.match(request.url, /[?&]c=d293ZWI6QzhMNFRINmVUbkRoVWFqYg==/)
  assert.match(request.url, /location_id=x8432/)
  assert.match(request.url, /grid_latitude=-29\.22/)
  assert.match(request.url, /grid_longitude=-54\.88/)
  assert.match(request.url, /&release_version=1DNFNC4N7JIDQ$/)
  assert.match(Providers.forecastRequest("climaeradar", -29.19, -54.866, "Brazil", "1DNFNC4N7JIDQ").url,
    /\/blending\/forecast\/v1\?.*&release_version=1DNFNC4N7JIDQ$/)

  const shortRequest = Providers.climaRadarShortcastRequest("1DNFNC4N7JIDQ")
  assert.match(shortRequest.url, /\/blending\/shortcast\/v1\?/)
  assert.match(shortRequest.url, /latitude=-29\.19&longitude=-54\.86625/)
  assert.match(shortRequest.url, /astro_latitude=-29\.22&astro_longitude=-54\.88/)
  assert.match(shortRequest.url, /altitude=400/)
  assert.match(shortRequest.url, /&release_version=1DNFNC4N7JIDQ$/)
  assert.match(Providers.climaRadarAstroRequest().url, /\/astro\/days\/v1\?/)
  assert.ok(!Providers.climaRadarAstroRequest().url.includes("release_version"))
  assert.match(Providers.climaRadarUvRequest("1DNFNC4N7JIDQ").url,
    /\/blending\/uv-index\/v1\?.*&release_version=1DNFNC4N7JIDQ$/)
  // Without a release identifier (when its lookup failed) the builders omit
  // the parameter rather than sending an empty one.
  assert.ok(!Providers.climaRadarForecastRequest().url.includes("release_version"))
  assert.ok(!Providers.climaRadarShortcastRequest("").url.includes("release_version"))
  assert.ok(!Providers.climaRadarUvRequest("").url.includes("release_version"))
  assert.strictEqual(Providers.forecastLabelKey("climaeradar"), "sourceClimaRadar")
  assert.strictEqual(Providers.forecastLink("climaeradar"), "https://www.climaeradar.com.br/")
  assert.deepEqual(Providers.serviceForecastLink("Brazil", -29.19, -54.866, "pt"),
    { name: "ClimaRadar", url: "https://www.climaeradar.com.br/" })
})

test("ClimaRadar symbols become WMO weather codes", () => {
  const code = Model.climaRadarWeatherCode
  assert.strictEqual(code("so____", "", 1), 0)
  assert.strictEqual(code("mo____", "", 0), 0)
  assert.strictEqual(code("wb____", "", 1), 2)
  assert.strictEqual(code("mb____", "", 0), 2)
  assert.strictEqual(code("bw____", "", 1), 3)
  assert.strictEqual(code("mw____", "", 0), 3)
  assert.strictEqual(code("bd____", "", 1), 3)
  assert.strictEqual(code("md____", "", 0), 3)
  assert.strictEqual(code("bwg1__", "", 1), 95)
  assert.strictEqual(code("wbg1__", "", 1), 95)
  assert.strictEqual(code("mdg1__", "", 0), 95)
  assert.strictEqual(code("bds1__", "", 1), 80)
  assert.strictEqual(code("bds3__", "", 1), 82)
  assert.strictEqual(code("bws2__", "", 1), 81)
  assert.strictEqual(code("bdr2__", "", 1), 63)
  // Unknown symbols fall back to the condition image, then to overcast.
  assert.strictEqual(code("", "thunderstorm", 1), 95)
  assert.strictEqual(code("", "partly-cloudy", 1), 2)
  assert.strictEqual(code("", "rain", 1), 63)
  assert.strictEqual(code("", "snow", 1), 73)
  assert.strictEqual(code("", "fog", 1), 45)
  assert.strictEqual(code("", "cloudy", 1), 3)
  assert.strictEqual(code("", "", 1), 3)
})

test("ClimaRadar forecast, shortcast, astro and UV become an Open-Meteo report", () => {
  const report = Model.climaRadarToOpenMeteo(forecast, shortcast, astro, uv)
  assert.ok(report)
  assert.strictEqual(report.timezone, "America/Sao_Paulo")
  assert.strictEqual(report.utc_offset_seconds, -10800)
  assert.strictEqual(report._providerId, "climaeradar")

  const current = Model.openMeteoCurrentCondition(report)
  assert.strictEqual(current.temp_C, "32")
  assert.strictEqual(current.FeelsLikeC, "34")
  assert.strictEqual(current.windspeedKmph, "35")
  assert.strictEqual(current.humidity, "60")
  assert.strictEqual(current.pressureHpa, "1005")
  assert.strictEqual(current.openMeteoWeatherCode, 95)
  assert.strictEqual(current.isDay, 1)
  assert.strictEqual(report.current.time, "2026-12-23T15:48-03:00")

  // The shortcast starts at 16:00; the current hour stands in from current.
  const hourKeys = report.hourly.time.map((t) => t.slice(0, 16))
  assert.strictEqual(hourKeys[0], "2026-12-23T12:00")
  const at = (key) => {
    const index = hourKeys.indexOf(key)
    assert.ok(index >= 0, key)
    const row = {}
    for (const field of Object.keys(report.hourly))
      if (Array.isArray(report.hourly[field])) row[field] = report.hourly[field][index]
    return row
  }
  const now = at("2026-12-23T15:00")
  assert.strictEqual(now.temperature_2m, 32)
  assert.strictEqual(now.relative_humidity_2m, 60)
  assert.strictEqual(now.precipitation_probability, 80)
  assert.strictEqual(now.precipitation, null)
  assert.strictEqual(now.weather_code, 95)
  assert.strictEqual(now.is_day, 1)
  assert.strictEqual(now.wind_speed_10m, 35)
  assert.strictEqual(now.wind_direction_10m, 325)
  assert.strictEqual(now.wind_gusts_10m, 50)
  assert.strictEqual(now.uv_index, 1)

  const short = at("2026-12-23T16:00")
  assert.strictEqual(short.temperature_2m, 33)
  assert.strictEqual(short.relative_humidity_2m, 55)
  assert.strictEqual(short.precipitation_probability, 80)
  assert.strictEqual(short.precipitation, 0.25)
  assert.strictEqual(short.weather_code, 95)
  assert.strictEqual(short.wind_gusts_10m, 50)
  assert.strictEqual(short.uv_index, 3)

  // Hourly rows are contiguous, including the interpolated gaps beyond the
  // shortcast hours; interpolated rows carry no invented rain amount.
  assert.strictEqual(report.hourly.time.length, 181)
  for (let i = 1; i < report.hourly.time.length; ++i) {
    assert.strictEqual(new Date(report.hourly.time[i]).getTime() - new Date(report.hourly.time[i - 1]).getTime(),
      3600000, report.hourly.time[i])
  }
  const later = at("2026-12-26T13:00")
  assert.strictEqual(later.precipitation, null)
  assert.strictEqual(later.is_day, 1)
  assert.strictEqual(typeof later.temperature_2m, "number")
  assert.strictEqual(at("2026-12-23T19:00").uv_index, 0)
  assert.strictEqual(at("2026-12-23T20:00").uv_index, 0)
  assert.strictEqual(at("2026-12-26T13:00").uv_index, null)

  // Four quarter-hour slots per shortcast hour, amount split evenly, 16 slots.
  assert.strictEqual(report.minutely_15.time.length, 16)
  assert.strictEqual(report.minutely_15.time[0], "2026-12-23T16:00-03:00")
  assert.strictEqual(report.minutely_15.time[1], "2026-12-23T16:15-03:00")
  assert.strictEqual(report.minutely_15.time[15], "2026-12-23T19:45-03:00")
  assert.strictEqual(report.minutely_15.precipitation[0], 0.0625)
  assert.strictEqual(report.minutely_15.precipitation_probability[0], 80)
  assert.strictEqual(report.minutely_15.wind_speed_10m[0], 30)

  const days = Model.openMeteoForecastDays(report, "2026-12-23")
  assert.strictEqual(days.length, 7)
  assert.strictEqual(days[0].date, "2026-12-23")
  assert.strictEqual(days[0].mintempC, "21")
  assert.strictEqual(days[0].maxtempC, "33")
  assert.strictEqual(days[0].rainProbability, "60")
  assert.strictEqual(days[0].rainAmount, "7.5")
  assert.strictEqual(days[0].windSpeedKmph, "45")
  assert.strictEqual(days[0].sunrise, "2026-12-23T05:38:00-03:00")
  assert.strictEqual(days[0].sunset, "2026-12-23T19:39:00-03:00")
  assert.strictEqual(days[0].uvIndex, "7")
  assert.strictEqual(days[0].pressureHpa, "1007")
  assert.strictEqual(days[0].openMeteoWeatherCode, 95)
  // Shortcast fixture hours end early on the 24th, so the daily value from
  // the forecast fills the day's pressure.
  assert.strictEqual(days[1].pressureHpa, "1006")
  assert.strictEqual(days[2].uvIndex, "10")
  assert.strictEqual(days[3].uvIndex, "0")

  const hours = Model.openMeteoHourlyForecast(report, "2026-12-23T15:00", 3)
  assert.strictEqual(hours.length, 3)
  assert.strictEqual(hours[0].time, "2026-12-23T15:00-03:00")
  assert.strictEqual(hours[0].tempC, "32")
  assert.strictEqual(hours[0].rainProbability, "80")
  assert.strictEqual(hours[0].rainAmount, "")
  assert.strictEqual(hours[0].uvIndex, "1")
  assert.strictEqual(hours[1].rainAmount, "0.3")
  assert.strictEqual(hours[1].uvIndex, "3")

  const hybridHours = Model.hybridHourlyForecast(null, report, report, null,
    new Date("2026-12-23T18:20:00Z"), 6)
  assert.strictEqual(hybridHours.length, 6)
  assert.strictEqual(hybridHours[0].time, "2026-12-23T15:00-03:00")
  assert.strictEqual(hybridHours[0].uvIndex, "1")

  const nowcast = Model.rainNowcastSeries(null, report,
    new Date("2026-12-23T18:30:00Z"), 9)
  assert.strictEqual(nowcast.length, 9)
  assert.strictEqual(nowcast[0].time, "2026-12-23T16:00-03:00")
  assert.strictEqual(nowcast[0].probability, 80)
  assert.strictEqual(nowcast[0].precipitation, 0.25)

  // withPlaceOffsets must leave the already-offset stamps untouched.
  assert.deepEqual(Model.withPlaceOffsets(report), report)
  assert.strictEqual(Model.weatherResponseCompletesSave(true, "climaeradar"), true)
  assert.strictEqual(Model.weatherResponseCompletesSave(false, "climaeradar"), false)
  assert.strictEqual(Model.weatherResponseCompletesSave(true, "open-meteo"), true)
  assert.strictEqual(Model.weatherResponseCompletesSave(true, "met-no"), true)
})

test("ClimaRadar works without astro/UV and rejects incomplete answers", () => {
  const bare = Model.climaRadarToOpenMeteo(forecast, shortcast, null, null)
  assert.ok(bare)
  assert.strictEqual(bare.daily.sunrise[0], "")
  assert.strictEqual(bare.daily.sunset[0], "")
  // Without the UV endpoint the forecast's daily UV still comes through,
  // and hourly UV stays empty rather than zero.
  assert.strictEqual(bare.daily.uv_index_max[0], 7)
  assert.ok(bare.hourly.uv_index.every((value) => value === null))
  const withAstro = Model.climaRadarToOpenMeteo(forecast, shortcast, astro, null)
  assert.strictEqual(withAstro.daily.sunrise[0], "2026-12-23T05:38:00-03:00")
  const withUv = Model.climaRadarToOpenMeteo(forecast, shortcast, null, uv)
  assert.strictEqual(withUv.daily.uv_index_max[0], 7)
  assert.ok(withUv.hourly.uv_index.some((value) => value === 3))
  // A report without astro/UV must still be accepted as a finished answer.
  assert.ok(Model.openMeteoCurrentCondition(bare))
  assert.ok(Model.openMeteoForecastDays(bare, "2026-12-23").length >= 7)

  assert.strictEqual(Model.climaRadarToOpenMeteo(null, shortcast, astro, uv), null)
  assert.strictEqual(Model.climaRadarToOpenMeteo({ days: [] }, shortcast, astro, uv), null)
  assert.strictEqual(Model.climaRadarToOpenMeteo(forecast, null, astro, uv), null)
  assert.strictEqual(Model.climaRadarToOpenMeteo(forecast, {}, astro, uv), null)
  assert.strictEqual(Model.climaRadarToOpenMeteo(forecast, { current: shortcast.current, hours: [] }, astro, uv), null)
  const noCurrent = Object.assign({}, shortcast, { current: null })
  assert.strictEqual(Model.climaRadarToOpenMeteo(forecast, noCurrent, astro, uv), null)
})
