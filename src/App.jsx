import { useEffect, useMemo, useState } from 'react'
import './App.css'

const WEATHER_CODE_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow fall',
  73: 'Moderate snow fall',
  75: 'Heavy snow fall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
}

function getWeatherDescription(code) {
  return WEATHER_CODE_LABELS[code] ?? 'Unknown conditions'
}

function formatDayLabel(dateString, index) {
  const date = new Date(`${dateString}T12:00:00`)
  if (index === 0) return 'Today'
  return date.toLocaleDateString(undefined, { weekday: 'short' })
}

async function reverseGeocode(latitude, longitude) {
  const endpoint = new URL('https://geocoding-api.open-meteo.com/v1/reverse')
  endpoint.searchParams.set('latitude', String(latitude))
  endpoint.searchParams.set('longitude', String(longitude))
  endpoint.searchParams.set('language', 'en')
  endpoint.searchParams.set('count', '1')

  const response = await fetch(endpoint)
  if (!response.ok) throw new Error('Could not resolve your location name.')
  const payload = await response.json()
  const place = payload?.results?.[0]
  if (!place) return 'Your location'
  return [place.name, place.admin1, place.country].filter(Boolean).join(', ')
}

async function geocodeByName(name) {
  const endpoint = new URL('https://geocoding-api.open-meteo.com/v1/search')
  endpoint.searchParams.set('name', name)
  endpoint.searchParams.set('count', '1')
  endpoint.searchParams.set('language', 'en')

  const response = await fetch(endpoint)
  if (!response.ok) throw new Error('City lookup failed.')
  const payload = await response.json()
  const place = payload?.results?.[0]
  if (!place) return null

  return {
    latitude: place.latitude,
    longitude: place.longitude,
    label: [place.name, place.admin1, place.country].filter(Boolean).join(', '),
  }
}

async function fetchWeather(latitude, longitude) {
  const endpoint = new URL('https://api.open-meteo.com/v1/forecast')
  endpoint.searchParams.set('latitude', String(latitude))
  endpoint.searchParams.set('longitude', String(longitude))
  endpoint.searchParams.set('temperature_unit', 'fahrenheit')
  endpoint.searchParams.set('wind_speed_unit', 'mph')
  endpoint.searchParams.set('precipitation_unit', 'inch')
  endpoint.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m',
  )
  endpoint.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  )
  endpoint.searchParams.set('forecast_days', '7')
  endpoint.searchParams.set('timezone', 'auto')

  const response = await fetch(endpoint)
  if (!response.ok) throw new Error('Weather service is unavailable right now.')
  const payload = await response.json()
  if (!payload?.current || !payload?.daily) {
    throw new Error('Weather data was missing from the response.')
  }

  const dailyForecast = payload.daily.time.map((date, index) => ({
    date,
    max: payload.daily.temperature_2m_max[index],
    min: payload.daily.temperature_2m_min[index],
    weatherCode: payload.daily.weather_code[index],
    precipitationChance: payload.daily.precipitation_probability_max[index],
  }))

  return {
    current: payload.current,
    daily: dailyForecast,
  }
}

function App() {
  const [weather, setWeather] = useState(null)
  const [dailyForecast, setDailyForecast] = useState([])
  const [locationLabel, setLocationLabel] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('loading')
  const [errorMessage, setErrorMessage] = useState('')

  async function loadWeatherForCoords(latitude, longitude, fallbackLabel = 'Your location') {
    setStatus('loading')
    setErrorMessage('')
    try {
      const [weatherData, name] = await Promise.all([
        fetchWeather(latitude, longitude),
        reverseGeocode(latitude, longitude).catch(() => fallbackLabel),
      ])
      setWeather(weatherData.current)
      setDailyForecast(weatherData.daily)
      setLocationLabel(name || fallbackLabel)
      setStatus('ready')
    } catch (error) {
      setStatus('error')
      setErrorMessage(error.message)
    }
  }

  useEffect(() => {
    if (!navigator.geolocation) {
      setStatus('error')
      setErrorMessage('Geolocation is not supported in this browser.')
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        loadWeatherForCoords(position.coords.latitude, position.coords.longitude)
      },
      () => {
        setStatus('error')
        setErrorMessage('Location access denied. Search for a city below.')
      },
      { timeout: 10000 },
    )
  }, [])

  async function handleSearch(event) {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return

    setStatus('loading')
    setErrorMessage('')
    try {
      const place = await geocodeByName(trimmed)
      if (!place) {
        setStatus('error')
        setErrorMessage('City not found. Try another name.')
        return
      }
      await loadWeatherForCoords(place.latitude, place.longitude, place.label)
    } catch (error) {
      setStatus('error')
      setErrorMessage(error.message)
    }
  }

  const weatherDescription = useMemo(() => {
    if (!weather) return ''
    return getWeatherDescription(weather.weather_code)
  }, [weather])

  return (
    <main className="weather-app">
      <h1>Local Weather</h1>
      <p className="subtitle">Live data from Open-Meteo</p>

      <form className="search-row" onSubmit={handleSearch}>
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search city (e.g. Toronto)"
          aria-label="Search city"
        />
        <button type="submit">Search</button>
      </form>

      {status === 'loading' && <p className="status">Loading weather...</p>}

      {status === 'error' && (
        <div className="status error">
          <p>{errorMessage}</p>
        </div>
      )}

      {status === 'ready' && weather && (
        <section className="card">
          <h2>{locationLabel}</h2>
          <p className="condition">{weatherDescription}</p>
          <p className="temp">{Math.round(weather.temperature_2m)}°F</p>
          <div className="stats">
            <p>Feels like: {Math.round(weather.apparent_temperature)}°F</p>
            <p>Humidity: {weather.relative_humidity_2m}%</p>
            <p>Wind: {Math.round(weather.wind_speed_10m)} mph</p>
            <p>Precipitation: {weather.precipitation} in</p>
          </div>

          <div className="forecast">
            <h3>7-Day Forecast</h3>
            <div className="forecast-grid">
              {dailyForecast.map((day, index) => (
                <article key={day.date} className="forecast-day">
                  <p className="forecast-day-name">{formatDayLabel(day.date, index)}</p>
                  <p className="forecast-desc">{getWeatherDescription(day.weatherCode)}</p>
                  <p className="forecast-temps">
                    {Math.round(day.max)}° / {Math.round(day.min)}°
                  </p>
                  <p className="forecast-rain">Rain chance: {day.precipitationChance}%</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  )
}

export default App
