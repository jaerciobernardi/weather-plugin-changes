# weather-plugin-changes

Changes kept over [More Weather](https://github.com/T-The-Coder/more-weather) **3.5.0**
(upstream commit `201f44d`) for the Omarchy bar.

This repository contains only the files that were modified or added relative to
upstream. Apply them over a full More Weather 3.5.0 installation (or copy them
into `~/.config/omarchy/plugins/more-weather/`); the plugin's complete
documentation is in the [upstream README](https://github.com/T-The-Coder/more-weather#readme).

## What was added

### ClimaRadar forecast for Santiago/RS

- **Regional provider.** Places inside Santiago's municipality box
  (`-29.40` to `-28.80`, `-55.14` to `-54.36`; `geoObjectKey 5644300`,
  `location_id x8432`) now use ClimaRadar (climaeradar.com.br, WetterOnline's
  Brazilian site) as their first forecast source. The chain there is
  `climaeradar → open-meteo → met-no`; everywhere else it is unchanged.
- **Requests.** Uses the same JSON endpoints as the ClimaRadar website, with
  the site's public token and pinned grid. A lightweight
  `/blending/release/latest/v1` lookup supplies `release_version`, which is
  pinned on the forecast, shortcast and UV requests so apparent temperature
  and rain probability match the website.
  - `/blending/forecast/v1` — days and six-hourly dayparts.
  - `/blending/shortcast/v1` — current conditions and 49 hours (required).
  - `/astro/days/v1` — sunrise/sunset (optional).
  - `/blending/uv-index/v1` — daily and hourly UV (optional).
- **Mapping.** `Model.climaRadarToOpenMeteo` merges the answers into the
  Open-Meteo report shape used by the panel: WetterOnline symbols become WMO
  weather codes; rain uses the midpoint of the API interval (0 when omitted);
  the first shortcast hours become 16 quarter-hour nowcast slots with the
  hourly amount split evenly; the current observation fills the current hour;
  six-hourly gaps are interpolated for the daily temperature line; daily
  pressure falls back to the forecast day when hourly values are short.
  Astro and UV may arrive late and rebuild the accepted report; daily UV still
  comes from the forecast when the UV endpoint is unavailable.
- **Fallback and staleness.** Forecast and shortcast must both validate;
  failures retry and then fall back to Open-Meteo/MET Norway. Auxiliary
  requests are cancelled when the place changes or the provider falls back.
  The same flow runs for saved places in `WeatherSavedLocationCache.qml`.
- **Interface.** Source label `CLIMARADAR · SANTIAGO/RS` in English, German and
  Portuguese; ClimaRadar links in the Sources page; the weather-service button
  opens ClimaRadar inside the Santiago box.
- **Tests.** `tests/climaradar.test.mjs` with fixtures
  `tests/fixtures/climaradar-{forecast,shortcast,astro,uv}.json`; baseline
  hashes in `tests/radar-acquisition.test.mjs` updated for the new `Model.js`,
  `Providers.js` and `Panel.startForecastProvider`. `PROVIDERS.md` and the
  Unreleased `CHANGELOG.md` entry document the provider.

## What was changed / fixed

- **Popup (`WeatherPopup.qml`).** The layer-shell window stays mapped while
  closed with an empty input mask, avoiding the ~1 s remap pause on the next
  open; placement no longer centers on the bar (`centerOnBar: false`) and the
  card/hover span uses the actual card rect instead of `panel.cardOrigin`.
- **Section visibility.** Sections expose `sectionVisible` and the section/tab
  loaders hide themselves when empty, so hidden sections no longer leave blank
  gaps and separators/leading lines follow only visible sections (`Panel.qml`,
  `WeatherTabs.qml` and the section components).
- **Warnings block.** `WeatherAlerts` is no longer instantiated in the popup's
  current-weather section; warning notifications and alert data remain as
  upstream.

## What was kept

- All remaining More Weather 3.5.0 features and files are upstream unchanged:
  bar widget, standalone app, forecasts, warning data/notifications, radar,
  wind map, globe, favourites, settings, themes and languages.
- Outside Santiago/RS the provider chain and every other behavior are the same
  as upstream.

## License and credits

MIT. Based on [More Weather](https://github.com/T-The-Coder/more-weather) by
T-The-Coder, which started as a copy of Omarchy's built-in weather widget
(MIT, David Heinemeier Hansson). Weather data in Santiago/RS comes from
ClimaRadar (WetterOnline); the endpoint is undocumented and may change without
notice.
