// Replace with your OpenWeatherMap API Key
const apiKey = "d9a4100674288a328cf5d1a4d6b8aeec";

const searchBtn = document.getElementById("searchBtn");
const cityInput = document.getElementById("cityInput");
const weatherResult = document.getElementById("weatherResult");
const forecastResult = document.getElementById("forecastResult");
const themeToggle = document.getElementById("themeToggle");
const locationBar = document.getElementById("locationBar");
const currentTempEl = document.getElementById("currentTemp");
const currentDescEl = document.getElementById("currentDesc");
const currentMetricsEl = document.getElementById("currentMetrics");
const hourlyScroller = document.getElementById("hourlyScroller");
const chipButtons = Array.from(document.querySelectorAll('.chip'));
const mapContainer = document.getElementById('map');
let leafletMap = null;

let lastForecastList = [];
let currentMode = 'overview';

function setLoading(isLoading) {
  if (!searchBtn) return;
  if (isLoading) {
    searchBtn.disabled = true;
    searchBtn.dataset.originalText = searchBtn.textContent;
    searchBtn.textContent = "Loading...";
  } else {
    searchBtn.disabled = false;
    if (searchBtn.dataset.originalText) {
      searchBtn.textContent = searchBtn.dataset.originalText;
    }
  }
}

function renderError(targetEl, message) {
  if (!targetEl) return;
  targetEl.innerHTML = `<p>${message}</p>`;
}

function clearForecast() {
  if (forecastResult) {
    forecastResult.innerHTML = "";
  }
}

// Function: Fetch Current Weather
async function getWeather(city) {
  try {
    setLoading(true);
    clearForecast();

    // show lightweight loading inside structured card without replacing it
    if (currentTempEl) currentTempEl.textContent = "…";
    if (currentDescEl) currentDescEl.textContent = "Fetching current weather...";
    if (currentMetricsEl) currentMetricsEl.innerHTML = "";

    const response = await fetch(
      `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&units=metric&appid=${apiKey}`
    );

    if (!response.ok) {
      if (response.status === 404) {
        renderError(weatherResult, "City not found ❌");
        return;
      }
      renderError(weatherResult, "Failed to fetch weather ⚠️");
      return;
    }

    const data = await response.json();

    const icon = data.weather?.[0]?.icon || null;
    const iconUrl = icon ? `https://openweathermap.org/img/wn/${icon}@2x.png` : null;

    if (locationBar) {
      locationBar.textContent = `${data.name}, ${data.sys.country}`;
    }
    if (currentTempEl) {
      const iconImg = iconUrl ? `<img src="${iconUrl}" alt="${data.weather?.[0]?.description || ''}" width="56" height="56">` : "";
      currentTempEl.innerHTML = `${iconImg} ${Math.round(data.main.temp)}°C`;
    }
    if (currentDescEl) {
      currentDescEl.textContent = `${data.weather?.[0]?.description || ""}`;
    }
    if (currentMetricsEl) {
      currentMetricsEl.innerHTML = `
        ${metric("Air quality", "—")}
        ${metric("Wind", `${Math.round(data.wind.speed)} m/s`)}
        ${metric("Humidity", `${data.main.humidity}%`)}
        ${metric("Feels like", `${Math.round(data.main.feels_like)}°C`)}
        ${metric("Visibility", `${Math.round((data.visibility||0)/1000)} km`)}
        ${metric("Pressure", `${data.main.pressure} mb`)}
      `;
    }

    // Update map location using coordinates from current weather API
    const lat = data.coord?.lat;
    const lon = data.coord?.lon;
    if (typeof lat === 'number' && typeof lon === 'number') {
      ensureMap();
      if (leafletMap) {
        leafletMap.setView([lat, lon], 11);
        L.marker([lat, lon]).addTo(leafletMap);
      }
    }

    await getForecast(city);
  } catch (error) {
    console.error(error);
    if (currentDescEl) currentDescEl.textContent = "Network error fetching weather ⚠️";
  } finally {
    setLoading(false);
  }
}

// Function: Fetch 5-Day Forecast
async function getForecast(city) {
  try {
    renderError(forecastResult, "Fetching forecast...");

    const response = await fetch(
      `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(city)}&units=metric&appid=${apiKey}`
    );

    if (!response.ok) {
      renderError(forecastResult, "Failed to fetch forecast ⚠️");
      return;
    }

    const data = await response.json();

    forecastResult.innerHTML = "";
    lastForecastList = Array.isArray(data.list) ? data.list : [];

    // Prefer daily snapshot around 12:00:00, otherwise fallback to every 8th record
    const noonItems = data.list.filter(item => item.dt_txt.includes("12:00:00"));
    const days = noonItems.length >= 5 ? noonItems : data.list.filter((_, i) => i % 8 === 0);

    days.slice(0, 5).forEach(day => {
      const date = new Date(day.dt_txt).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      const icon = day.weather?.[0]?.icon || null;
      const iconUrl = icon ? `https://openweathermap.org/img/wn/${icon}.png` : null;

      forecastResult.innerHTML += `
        <div class="day-card" aria-label="Forecast for ${date}">
          <h4>${date}</h4>
          ${iconUrl ? `<img src="${iconUrl}" alt="${day.weather[0].description}" width="50" height="50">` : ""}
          <p>🌡️ ${Math.round(day.main.temp)} °C</p>
          <p>${day.weather[0].main}</p>
        </div>
      `;
    });

    // Render hourly for current mode
    renderHourly(currentMode);
  } catch (error) {
    console.error(error);
    renderError(forecastResult, "Network error fetching forecast ⚠️");
  }
}

function metric(label, value) {
  return `<div class="metric"><div class="label">${label}</div><div class="value">${value}</div></div>`;
}

function renderHourly(mode) {
  if (!hourlyScroller || !lastForecastList.length) return;
  const items = lastForecastList.slice(0, 12);
  hourlyScroller.innerHTML = items.map(item => {
    const time = new Date(item.dt_txt).toLocaleTimeString([], { hour: 'numeric' });
    const iconCode = item.weather?.[0]?.icon || null;
    const iconUrl = iconCode ? `https://openweathermap.org/img/wn/${iconCode}.png` : null;

    let value = '';
    switch (mode) {
      case 'precipitation':
        value = `${Math.round((item.pop || 0) * 100)}%`;
        break;
      case 'wind':
        value = `${Math.round(item.wind?.speed ?? 0)} m/s`;
        break;
      case 'humidity':
        value = `${item.main?.humidity ?? 0}%`;
        break;
      case 'clouds':
        value = `${item.clouds?.all ?? 0}%`;
        break;
      case 'overview':
      default:
        value = `${Math.round(item.main?.temp ?? 0)}°`;
        break;
    }

    const img = iconUrl ? `<img src="${iconUrl}" alt="${item.weather?.[0]?.description || ''}" width="40" height="40">` : '';
    return `
      <div class="hour-card">
        <div class="time">${time}</div>
        ${img}
        <div class="t">${value}</div>
      </div>
    `;
  }).join('');
}

// Chip interactions
chipButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    chipButtons.forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    currentMode = btn.dataset.mode || 'overview';
    // Update aria-selected
    chipButtons.forEach(b => b.setAttribute('aria-selected', b === btn ? 'true' : 'false'));
    renderHourly(currentMode);
  });
});


// Event: Search Button Click
searchBtn.addEventListener("click", () => {
  const city = cityInput.value.trim();
  if (city !== "") {
    getWeather(city);
  }
});

// Theme toggle with persistence
(function initTheme() {
  const saved = localStorage.getItem("weather_theme");
  if (saved === "dark") {
    document.body.classList.add("dark");
  }
})();

if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const mode = document.body.classList.contains("dark") ? "dark" : "light";
    localStorage.setItem("weather_theme", mode);
    themeToggle.textContent = mode === "dark" ? "☀️" : "🌙";
    // Invalidate map size after theme/layout changes
    setTimeout(() => { if (leafletMap) leafletMap.invalidateSize(); }, 300);
  });
  // set initial icon
  themeToggle.textContent = document.body.classList.contains("dark") ? "☀️" : "🌙";
}

// Event: Enter key triggers search
cityInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    searchBtn.click();
  }
});

// Initialize map if container exists
function ensureMap() {
  if (!mapContainer) return;
  if (!leafletMap) {
    leafletMap = L.map('map', { zoomControl: true, attributionControl: true }).setView([20, 0], 2);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(leafletMap);
  }
}
