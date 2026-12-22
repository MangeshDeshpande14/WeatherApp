const API_KEY = "d3453a7d4b2156cc2adfb16c459075e3";

// DOM Elements
const inputPart = document.getElementById("input-part");
const weatherPart = document.getElementById("weather-part");
const infoText = document.getElementById("info-text");
const cityInput = document.getElementById("city-input");
const btnSearch = document.getElementById("btn-search");
const btnLocation = document.getElementById("btn-location");
const btnBack = document.getElementById("btn-back");
const unitToggle = document.getElementById("unit-toggle");
const themeToggle = document.getElementById("theme-toggle");

// State
let currentUnit = localStorage.getItem("weatherUnit") || "C"; // "C" | "F"
let currentTheme = localStorage.getItem("weatherTheme") || "light";
let lastWeatherData = null;
let lastForecastData = null;
let lastAqiData = null;

// ================= THEME & UNIT PREFERENCES =================
function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("weatherTheme", theme);
    themeToggle.querySelector("i").className = theme === "dark" ? "bi bi-sun" : "bi bi-moon-stars";
}

applyTheme(currentTheme);
unitToggle.textContent = `°${currentUnit}`;

themeToggle.addEventListener("click", () => {
    applyTheme(currentTheme === "dark" ? "light" : "dark");
});

unitToggle.addEventListener("click", () => {
    currentUnit = currentUnit === "C" ? "F" : "C";
    localStorage.setItem("weatherUnit", currentUnit);
    unitToggle.textContent = `°${currentUnit}`;
    if (lastWeatherData && lastForecastData) {
        renderWeatherDashboard(lastWeatherData, lastForecastData);
    }
});

// ================= CONVERSION & FORMATTING HELPERS =================
function formatTemp(celsius) {
    const val = currentUnit === "F" ? (celsius * 9) / 5 + 32 : celsius;
    return Math.round(val);
}

function formatWind(metersPerSec) {
    if (currentUnit === "F") {
        return `${Math.round(metersPerSec * 2.23694)} mph`;
    }
    return `${Math.round(metersPerSec * 3.6)} km/h`;
}

function formatVisibility(meters) {
    if (typeof meters !== "number") return "--";
    if (currentUnit === "F") {
        return `${(meters / 1609.34).toFixed(1)} mi`;
    }
    return `${(meters / 1000).toFixed(1)} km`;
}

function degToCompass(deg = 0) {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
}

function formatCityTime(unixSec, timezoneOffsetSec, options = { hour: "2-digit", minute: "2-digit" }) {
    const date = new Date((unixSec + timezoneOffsetSec) * 1000);
    return date.toLocaleTimeString([], { ...options, timeZone: "UTC" });
}

function getWeatherIconSrc(id, iconCode) {
    if (id === 800) return "Weather Icons/clear.svg";
    if (id >= 200 && id <= 232) return "Weather Icons/storm.svg";
    if (id >= 600 && id <= 622) return "Weather Icons/snow.svg";
    if (id >= 701 && id <= 781) return "Weather Icons/haze.svg";
    if (id >= 801 && id <= 804) return "Weather Icons/cloud.svg";
    if ((id >= 300 && id <= 321) || (id >= 500 && id <= 531)) return "Weather Icons/rain.svg";
    return `https://openweathermap.org/img/wn/${iconCode}@2x.png`;
}

function applyAdaptiveWeatherTheme(id, dt, sunrise, sunset) {
    const isNight = dt < sunrise || dt > sunset;
    if (isNight) {
        document.documentElement.setAttribute("data-weather", "night");
    } else if (id === 800) {
        document.documentElement.setAttribute("data-weather", "sunny");
    } else if ((id >= 200 && id <= 531)) {
        document.documentElement.setAttribute("data-weather", "rainy");
    } else if (id >= 600 && id <= 622) {
        document.documentElement.setAttribute("data-weather", "snowy");
    } else {
        document.documentElement.setAttribute("data-weather", "cloudy");
    }
}

// ================= API FETCHING (CURRENT + FORECAST IN PARALLEL) =================
function showStatus(msg, type) {
    infoText.textContent = msg;
    infoText.className = `info-text ${type}`;
}

async function fetchWeatherBundle(queryParams) {
    showStatus("Getting weather, air quality & forecast...", "pending");
    citySuggestionsEl.classList.add("hidden");

    try {
        const weatherUrl = `https://api.openweathermap.org/data/2.5/weather?${queryParams}&units=metric&appid=${API_KEY}`;
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?${queryParams}&units=metric&appid=${API_KEY}`;

        const [weatherRes, forecastRes] = await Promise.all([
            fetch(weatherUrl),
            fetch(forecastUrl)
        ]);

        const weatherData = await weatherRes.json();
        if (String(weatherData.cod) !== "200") {
            showStatus(weatherData.message || "City not found. Try again.", "error");
            return;
        }

        const { lat, lon } = weatherData.coord;
        const aqiUrl = `https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${API_KEY}`;

        const [forecastData, aqiData] = await Promise.all([
            forecastRes.ok ? forecastRes.json() : Promise.resolve({ list: [] }),
            fetch(aqiUrl).then(r => (r.ok ? r.json() : null)).catch(() => null)
        ]);

        lastWeatherData = weatherData;
        lastForecastData = forecastData;
        lastAqiData = aqiData;

        // Persist last viewed city for auto-load on next visit
        saveLastCity({
            name: weatherData.name,
            country: weatherData.sys.country,
            lat,
            lon
        });

        infoText.className = "info-text";
        renderWeatherDashboard(weatherData, forecastData);
        renderAirQuality(aqiData);

        inputPart.classList.add("hidden");
        weatherPart.classList.remove("hidden");
        btnBack.classList.remove("hidden");
        btnPin.classList.remove("hidden");
        updatePinButton();
        renderPinnedBar();
        animateDashboardEntrance();
    } catch {
        showStatus("Network error. Please check your connection.", "error");
    }
}

function requestByCity(city) {
    const clean = city.trim();
    if (!clean) return;
    fetchWeatherBundle(`q=${encodeURIComponent(clean)}`);
}

btnSearch.addEventListener("click", () => requestByCity(cityInput.value));
cityInput.addEventListener("keyup", e => {
    if (e.key === "Enter" && cityInput.value.trim()) {
        requestByCity(cityInput.value);
    }
});

btnLocation.addEventListener("click", () => {
    if (!navigator.geolocation) {
        return showStatus("Your browser does not support geolocation.", "error");
    }
    showStatus("Detecting your location...", "pending");
    navigator.geolocation.getCurrentPosition(
        pos => {
            const { latitude, longitude } = pos.coords;
            fetchWeatherBundle(`lat=${latitude}&lon=${longitude}`);
        },
        err => showStatus(err.message || "Location access denied.", "error")
    );
});

btnBack.addEventListener("click", () => {
    weatherPart.classList.add("hidden");
    btnBack.classList.add("hidden");
    btnPin.classList.add("hidden");
    renderPinnedBar();
    inputPart.classList.remove("hidden");
    document.documentElement.setAttribute("data-weather", "default");
    cityInput.focus();
});

// ================= RENDER DASHBOARD =================
function renderWeatherDashboard(info, forecast) {
    const { id, description, icon } = info.weather[0];
    const { temp, feels_like, humidity, pressure, temp_max, temp_min } = info.main;
    const { sunrise, sunset, country } = info.sys;
    const tz = info.timezone || 0;

    applyAdaptiveWeatherTheme(id, info.dt, sunrise, sunset);

    // Hero Section
    const heroImg = document.getElementById("weather-icon");
    heroImg.src = getWeatherIconSrc(id, icon);
    heroImg.onerror = () => { heroImg.src = `https://openweathermap.org/img/wn/${icon}@2x.png`; };

    document.getElementById("temp-val").textContent = formatTemp(temp);
    document.getElementById("temp-unit").innerHTML = `&deg;${currentUnit}`;
    document.getElementById("weather-desc").textContent = description;
    document.getElementById("temp-range-text").textContent =
        `H: ${formatTemp(temp_max)}°  L: ${formatTemp(temp_min)}°`;
    document.getElementById("location-text").textContent = `${info.name}, ${country}`;
    document.getElementById("local-time-text").textContent =
        `Local time: ${formatCityTime(info.dt, tz)}`;

    // 6-Tile Metrics
    document.getElementById("feels-val").textContent = `${formatTemp(feels_like)}°${currentUnit}`;
    document.getElementById("humidity-val").textContent = `${humidity}%`;
    document.getElementById("wind-val").textContent =
        `${formatWind(info.wind?.speed || 0)} ${degToCompass(info.wind?.deg)}`;
    document.getElementById("pressure-val").textContent = `${pressure} hPa`;
    document.getElementById("visibility-val").textContent = formatVisibility(info.visibility);
    document.getElementById("clouds-val").textContent = `${info.clouds?.all ?? 0}%`;

    // Sunrise / Sunset Progress
    document.getElementById("sunrise-time").textContent = formatCityTime(sunrise, tz);
    document.getElementById("sunset-time").textContent = formatCityTime(sunset, tz);

    const daySpan = Math.max(1, sunset - sunrise);
    const pct = Math.max(0, Math.min(100, ((info.dt - sunrise) / daySpan) * 100));
    document.getElementById("sun-progress-fill").style.width = `${pct}%`;
    document.getElementById("sun-marker").style.left = `${pct}%`;

    // Hourly & 5-Day Forecasts
    renderHourlyForecast(forecast.list || [], tz);
    renderDailyForecast(forecast.list || [], tz);
    renderSmartTips(info, forecast.list || [], lastAqiData);
    renderTemperatureChart(forecast.list || [], tz);
}

function renderHourlyForecast(list, tz) {
    const hourlyEl = document.getElementById("hourly-list");
    const next24 = list.slice(0, 8); // 8 x 3-hour slots = 24 hours

    if (!next24.length) {
        hourlyEl.innerHTML = `<p style="font-size:13px;color:var(--muted)">Hourly forecast unavailable.</p>`;
        return;
    }

    hourlyEl.innerHTML = next24.map(slot => {
        const w = slot.weather[0];
        const popPct = Math.round((slot.pop || 0) * 100);
        const iconUrl = getWeatherIconSrc(w.id, w.icon);
        return `
            <div class="hour-card">
                <span class="hour-time">${formatCityTime(slot.dt, tz, { hour: "numeric", minute: "2-digit" })}</span>
                <img src="${iconUrl}" alt="${w.description}" onerror="this.src='https://openweathermap.org/img/wn/${w.icon}.png'">
                <span class="hour-pop">${popPct > 0 ? `<i class="bi bi-droplet-fill"></i> ${popPct}%` : ""}</span>
                <span class="hour-temp">${formatTemp(slot.main.temp)}°</span>
            </div>
        `;
    }).join("");
}

function renderDailyForecast(list, tz) {
    const dailyEl = document.getElementById("daily-list");
    if (!list.length) {
        dailyEl.innerHTML = `<p style="font-size:13px;color:var(--muted)">5-day forecast unavailable.</p>`;
        return;
    }

    // Group 3-hour slots by city's local calendar date
    const daysMap = new Map();
    list.forEach(slot => {
        const localDate = new Date((slot.dt + tz) * 1000);
        const dateKey = localDate.toISOString().slice(0, 10);
        if (!daysMap.has(dateKey)) {
            daysMap.set(dateKey, {
                dateObj: localDate,
                min: slot.main.temp_min,
                max: slot.main.temp_max,
                weather: slot.weather[0],
                middayDiff: Math.abs(localDate.getUTCHours() - 12)
            });
        } else {
            const entry = daysMap.get(dateKey);
            entry.min = Math.min(entry.min, slot.main.temp_min);
            entry.max = Math.max(entry.max, slot.main.temp_max);
            const diff = Math.abs(localDate.getUTCHours() - 12);
            if (diff < entry.middayDiff) {
                entry.middayDiff = diff;
                entry.weather = slot.weather[0];
            }
        }
    });

    const days = [...daysMap.values()].slice(0, 5);
    dailyEl.innerHTML = days.map((d, idx) => {
        const dayName = idx === 0
            ? "Today"
            : d.dateObj.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
        const iconUrl = getWeatherIconSrc(d.weather.id, d.weather.icon);
        return `
            <div class="daily-row">
                <span class="daily-day">${dayName}</span>
                <img src="${iconUrl}" alt="${d.weather.description}" onerror="this.src='https://openweathermap.org/img/wn/${d.weather.icon}.png'">
                <span class="daily-cond">${d.weather.description}</span>
                <span class="daily-temps">${formatTemp(d.max)}°<span>${formatTemp(d.min)}°</span></span>
            </div>
        `;
    }).join("");
}

// ================= PHASE 2: AUTOCOMPLETE, PINNED CITIES, AUTO-LOAD & AQI =================
const btnPin = document.getElementById("btn-pin");
const pinnedBar = document.getElementById("pinned-bar");
const citySuggestionsEl = document.getElementById("city-suggestions");

let pinnedCities = JSON.parse(localStorage.getItem("weatherPinnedCities")) || [];
let suggestTimer = null;
let suggestAbortController = null;

// ---- 1. Exact 0–500 US EPA AQI Calculation & Apple Weather–Style Renderer ----
function calcSubIndex(conc, breakpoints) {
    for (const [cLow, cHigh, iLow, iHigh] of breakpoints) {
        if (conc >= cLow && conc <= cHigh) {
            return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (conc - cLow) + iLow);
        }
    }
    return conc > 0 ? 500 : 0;
}

function calculateExactAQI(components = {}) {
    // Official US EPA 24-hr PM2.5 & PM10 breakpoints
    const pm25Breaks = [
        [0.0, 9.0, 0, 50],
        [9.1, 35.4, 51, 100],
        [35.5, 55.4, 101, 150],
        [55.5, 125.4, 151, 200],
        [125.5, 225.4, 201, 300],
        [225.5, 325.4, 301, 400],
        [325.5, 500.4, 401, 500]
    ];
    const pm10Breaks = [
        [0, 54, 0, 50],
        [55, 154, 51, 100],
        [155, 254, 101, 150],
        [255, 354, 151, 200],
        [355, 424, 201, 300],
        [425, 504, 301, 400],
        [505, 604, 401, 500]
    ];

    const pm25 = Math.round((components.pm2_5 || 0) * 10) / 10;
    const pm10 = Math.round(components.pm10 || 0);
    const aqi = Math.max(calcSubIndex(pm25, pm25Breaks), calcSubIndex(pm10, pm10Breaks));

    if (aqi <= 50) return { aqi, level: 1, label: "Good", summary: "Air quality is clean and poses little or no health risk." };
    if (aqi <= 100) return { aqi, level: 2, label: "Moderate", summary: "Air quality is acceptable for most people." };
    if (aqi <= 150) return { aqi, level: 3, label: "Unhealthy for Sensitive Groups", summary: "Sensitive groups should reduce prolonged outdoor exertion." };
    if (aqi <= 200) return { aqi, level: 4, label: "Unhealthy", summary: "Everyone may begin to experience health effects outdoors." };
    if (aqi <= 300) return { aqi, level: 5, label: "Very Unhealthy", summary: "Health alert: avoid prolonged outdoor physical activity." };
    return { aqi, level: 6, label: "Hazardous", summary: "Health warning: remain indoors and keep windows closed." };
}

let latestAqiValue = 0;

function renderAirQuality(aqiData) {
    const scoreEl = document.getElementById("aqi-score-num");
    const badge = document.getElementById("aqi-badge");
    const summaryEl = document.getElementById("aqi-summary");
    const dotEl = document.getElementById("aqi-spectrum-dot");
    const pm25El = document.getElementById("aqi-pm25");
    const pm10El = document.getElementById("aqi-pm10");
    const o3El = document.getElementById("aqi-o3");
    const no2El = document.getElementById("aqi-no2");

    badge.className = "aqi-badge";
    const item = aqiData?.list?.[0];

    if (!item) {
        latestAqiValue = 0;
        scoreEl.textContent = "--";
        badge.textContent = "Unavailable";
        summaryEl.textContent = "Air quality data is unavailable for this location.";
        dotEl.style.left = "0%";
        pm25El.textContent = pm10El.textContent = o3El.textContent = no2El.textContent = "--";
        return;
    }

    const c = item.components || {};
    const info = calculateExactAQI(c);
    latestAqiValue = info.aqi;

    scoreEl.textContent = info.aqi;
    badge.textContent = info.label;
    badge.classList.add(`aqi-${info.level}`);
    summaryEl.textContent = info.summary;

    const pct = Math.max(2, Math.min(98, (info.aqi / 300) * 100));
    dotEl.style.left = `${pct}%`;

    pm25El.textContent = c.pm2_5 != null ? `${c.pm2_5.toFixed(1)} µg/m³` : "--";
    pm10El.textContent = c.pm10 != null ? `${c.pm10.toFixed(1)} µg/m³` : "--";
    o3El.textContent = c.o3 != null ? `${c.o3.toFixed(1)} µg/m³` : "--";
    no2El.textContent = c.no2 != null ? `${c.no2.toFixed(1)} µg/m³` : "--";
}

// Toggle Pollutant Details Drawer
const btnAqiDetails = document.getElementById("btn-aqi-details");
const aqiDetailsPanel = document.getElementById("aqi-details-panel");

btnAqiDetails.addEventListener("click", () => {
    const isHidden = aqiDetailsPanel.classList.toggle("hidden");
    btnAqiDetails.classList.toggle("open", !isHidden);
    if (!isHidden && typeof anime !== "undefined") {
        anime({
            targets: "#aqi-details-panel .aqi-item",
            translateY: [8, 0],
            opacity: [0, 1],
            delay: anime.stagger(40),
            duration: 280,
            easing: "easeOutQuad"
        });
    }
});

// ---- 2. City Autocomplete (True Prefix Search via Open-Meteo Geocoding) ----
async function fetchCitySuggestions(query) {
    if (suggestAbortController) suggestAbortController.abort();
    suggestAbortController = new AbortController();

    try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=en&format=json`;
        const res = await fetch(url, { signal: suggestAbortController.signal });
        const data = await res.json();
        const places = data.results || [];

        if (places.length === 0 || document.activeElement !== cityInput) {
            citySuggestionsEl.classList.add("hidden");
            return;
        }

        citySuggestionsEl.innerHTML = places.map(p => {
            const region = [p.admin1, p.country_code || p.country].filter(Boolean).join(", ");
            return `
                <li data-lat="${p.latitude}" data-lon="${p.longitude}" data-name="${p.name.replace(/"/g, "&quot;")}">
                    <div class="sug-left">
                        <i class="bi bi-geo-alt"></i>
                        <span class="sug-name">${p.name}</span>
                    </div>
                    <span class="sug-meta">${region}</span>
                </li>
            `;
        }).join("");

        citySuggestionsEl.querySelectorAll("li").forEach(li => {
            li.addEventListener("click", () => {
                cityInput.value = li.dataset.name;
                citySuggestionsEl.classList.add("hidden");
                fetchWeatherBundle(`lat=${li.dataset.lat}&lon=${li.dataset.lon}`);
            });
        });

        citySuggestionsEl.classList.remove("hidden");
    } catch (err) {
        if (err.name !== "AbortError") {
            citySuggestionsEl.classList.add("hidden");
        }
    }
}

cityInput.addEventListener("input", () => {
    const val = cityInput.value.trim();
    clearTimeout(suggestTimer);
    if (val.length < 2) {
        citySuggestionsEl.classList.add("hidden");
        return;
    }
    suggestTimer = setTimeout(() => fetchCitySuggestions(val), 250);
});

document.addEventListener("click", e => {
    if (!e.target.closest(".search-wrapper")) {
        citySuggestionsEl.classList.add("hidden");
    }
});

// ---- 3. Pinned Favorite Cities ----
function savePinnedCities() {
    localStorage.setItem("weatherPinnedCities", JSON.stringify(pinnedCities));
}

function isSameCity(a, b) {
    return a.name.toLowerCase() === b.name.toLowerCase() && a.country === b.country;
}

function updatePinButton() {
    if (!lastWeatherData) return;
    const current = { name: lastWeatherData.name, country: lastWeatherData.sys.country };
    const pinned = pinnedCities.some(c => isSameCity(c, current));

    btnPin.classList.toggle("pinned", pinned);
    btnPin.querySelector("i").className = pinned ? "bi bi-star-fill" : "bi bi-star";
    btnPin.title = pinned ? "Remove from Pinned Cities" : "Pin City to Favorites";
}

function renderPinnedBar() {
    if (pinnedCities.length === 0) {
        pinnedBar.classList.add("hidden");
        return;
    }

    const activeCity = !weatherPart.classList.contains("hidden") && lastWeatherData
        ? { name: lastWeatherData.name, country: lastWeatherData.sys.country }
        : null;

    pinnedBar.classList.remove("hidden");
    pinnedBar.innerHTML = pinnedCities.map((c, idx) => {
        const isActive = activeCity && isSameCity(c, activeCity);
        return `
            <div class="pin-chip ${isActive ? "active" : ""}" data-idx="${idx}">
                <span>${c.name}, ${c.country}</span>
                <span class="pin-remove" data-remove="${idx}" title="Unpin">&times;</span>
            </div>
        `;
    }).join("");

    pinnedBar.querySelectorAll(".pin-chip").forEach(chip => {
        chip.addEventListener("click", e => {
            const removeIdx = e.target.dataset.remove;
            if (removeIdx !== undefined) {
                e.stopPropagation();
                pinnedCities.splice(Number(removeIdx), 1);
                savePinnedCities();
                updatePinButton();
                renderPinnedBar();
                return;
            }
            const city = pinnedCities[Number(chip.dataset.idx)];
            if (city) fetchWeatherBundle(`lat=${city.lat}&lon=${city.lon}`);
        });
    });
}

btnPin.addEventListener("click", () => {
    if (!lastWeatherData) return;
    const entry = {
        name: lastWeatherData.name,
        country: lastWeatherData.sys.country,
        lat: lastWeatherData.coord.lat,
        lon: lastWeatherData.coord.lon
    };

    const existingIdx = pinnedCities.findIndex(c => isSameCity(c, entry));
    if (existingIdx !== -1) {
        pinnedCities.splice(existingIdx, 1);
    } else {
        pinnedCities.unshift(entry);
    }

    savePinnedCities();
    updatePinButton();
    renderPinnedBar();
});

// ---- 4. Auto-Load Last Viewed City ----
function saveLastCity(cityObj) {
    localStorage.setItem("weatherLastCity", JSON.stringify(cityObj));
}

renderPinnedBar();

const savedLastCity = JSON.parse(localStorage.getItem("weatherLastCity") || "null");
if (savedLastCity && savedLastCity.lat != null && savedLastCity.lon != null) {
    fetchWeatherBundle(`lat=${savedLastCity.lat}&lon=${savedLastCity.lon}`);
}

// ================= PHASE 3: SMART TIPS, TEMP CHART & ANIME.JS =================

// ---- 1. Smart Contextual Weather Tips ----
function renderSmartTips(info, forecastList, aqiData) {
    const tipsEl = document.getElementById("weather-tips");
    const tips = [];

    const tempC = info.main.temp;
    const humidity = info.main.humidity;
    const windKmh = (info.wind?.speed || 0) * 3.6;
    const weatherId = info.weather[0].id;
    const next24 = forecastList.slice(0, 8);
    const maxPop = next24.reduce((max, s) => Math.max(max, Math.round((s.pop || 0) * 100)), 0);
    const aqiLevel = aqiData?.list?.[0]?.main?.aqi || 0;

    // Rain / Storm check
    if ((weatherId >= 200 && weatherId <= 531) || maxPop >= 40) {
        tips.push({
            level: "warn",
            icon: "bi-umbrella-fill",
            text: maxPop >= 40
                ? `Up to ${maxPop}% chance of rain in the next 24 hours - keep an umbrella handy.`
                : "Active rain or storms nearby - plan indoor travel if possible."
        });
    }

    // Temperature & Humidity check
    if (tempC >= 35) {
        tips.push({
            level: "alert",
            icon: "bi-brightness-high-fill",
            text: `High heat (${formatTemp(tempC)}°${currentUnit}) - stay hydrated and avoid direct midday sun.`
        });
    } else if (tempC <= 12) {
        tips.push({
            level: "info",
            icon: "bi-snow",
            text: `Chilly conditions (${formatTemp(tempC)}°${currentUnit}) - wear warm layers before heading out.`
        });
    } else if (humidity >= 80 && tempC >= 26) {
        tips.push({
            level: "warn",
            icon: "bi-droplet-half",
            text: `High humidity (${humidity}%) will make it feel warmer than ${formatTemp(tempC)}°${currentUnit}.`
        });
    }

    // Wind & Air Quality check
    if (windKmh >= 35) {
        tips.push({
            level: "warn",
            icon: "bi-wind",
            text: `Breezy to strong winds (${formatWind(info.wind.speed)}) expected today.`
        });
    }
    if (aqiLevel >= 4) {
        tips.push({
            level: "alert",
            icon: "bi-lungs-fill",
            text: "Poor air quality detected - limit prolonged outdoor exertion or wear a mask."
        });
    }

    // Default pleasant message when conditions are mild
    if (tips.length === 0) {
        tips.push({
            level: "info",
            icon: "bi-stars",
            text: "Comfortable weather conditions ahead - great time to be outdoors."
        });
    }

    tipsEl.innerHTML = tips.slice(0, 2).map(t => `
        <div class="tip-banner ${t.level}">
            <i class="bi ${t.icon}"></i>
            <span>${t.text}</span>
        </div>
    `).join("");
}

// ---- 2. Interactive 24-Hour Temperature Trend SVG Chart ----
function renderTemperatureChart(list, tz) {
    const container = document.getElementById("temp-chart-container");
    const hoverInfo = document.getElementById("chart-hover-info");
    const slots = list.slice(0, 8);

    if (slots.length < 2) {
        container.innerHTML = `<p style="font-size:13px;color:var(--muted)">Not enough data for trend chart.</p>`;
        hoverInfo.textContent = "";
        return;
    }

    const temps = slots.map(s => formatTemp(s.main.temp));
    const minT = Math.min(...temps);
    const maxT = Math.max(...temps);
    const span = Math.max(1, maxT - minT);

    const width = 520;
    const height = 165;
    const padX = 34;
    const padTop = 28;
    const padBottom = 30;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    const points = slots.map((slot, i) => {
        const x = padX + (i / (slots.length - 1)) * plotW;
        const y = padTop + plotH - ((temps[i] - minT) / span) * plotH;
        const timeStr = formatCityTime(slot.dt, tz, { hour: "numeric", minute: "2-digit" });
        const popPct = Math.round((slot.pop || 0) * 100);
        return {
            x,
            y,
            temp: temps[i],
            time: timeStr,
            desc: slot.weather[0].description,
            pop: popPct
        };
    });

    const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - padBottom} L ${points[0].x.toFixed(1)} ${height - padBottom} Z`;

    container.innerHTML = `
        <svg class="temp-chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
            <defs>
                <linearGradient id="tempAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.32" />
                    <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.0" />
                </linearGradient>
            </defs>
            <line class="chart-grid-line" x1="${padX}" y1="${padTop}" x2="${width - padX}" y2="${padTop}" />
            <line class="chart-grid-line" x1="${padX}" y1="${padTop + plotH / 2}" x2="${width - padX}" y2="${padTop + plotH / 2}" />
            <line class="chart-grid-line" x1="${padX}" y1="${height - padBottom}" x2="${width - padX}" y2="${height - padBottom}" />
            <path d="${areaPath}" fill="url(#tempAreaGrad)" />
            <path id="temp-curve-path" class="chart-curve" d="${linePath}" />
            ${points.map((p, idx) => `
                <g class="chart-node" data-idx="${idx}">
                    <text class="chart-temp-label" x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}">${p.temp}°</text>
                    <circle class="chart-point ${idx === 0 ? "active" : ""}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" />
                    <text class="chart-time-label" x="${p.x.toFixed(1)}" y="${height - 8}">${p.time}</text>
                </g>
            `).join("")}
        </svg>
    `;

    const setFocusPoint = idx => {
        const pt = points[idx];
        if (!pt) return;
        container.querySelectorAll(".chart-point").forEach((c, i) => c.classList.toggle("active", i === idx));
        const rainText = pt.pop > 0 ? ` · ${pt.pop}% rain` : "";
        hoverInfo.textContent = `${pt.time}: ${pt.temp}°${currentUnit} (${pt.desc}${rainText})`;
    };

    setFocusPoint(0);

    container.querySelectorAll(".chart-node").forEach(node => {
        const idx = Number(node.dataset.idx);
        node.addEventListener("mouseenter", () => setFocusPoint(idx));
        node.addEventListener("click", () => setFocusPoint(idx));
    });
}

// ---- 3. Anime.js Dashboard & Micro-Interaction Animations ----
function animateNumberCount(el, fromVal, toVal, duration = 750) {
    if (!el) return;
    if (typeof anime === "undefined") {
        el.textContent = toVal;
        return;
    }
    const obj = { val: fromVal };
    anime({
        targets: obj,
        val: toVal,
        round: 1,
        duration,
        easing: "easeOutExpo",
        update: () => {
            el.textContent = obj.val;
        }
    });
}

function animateDashboardEntrance() {
    if (typeof anime === "undefined") return;

    // 1. Hero Weather Icon Pop
    anime({
        targets: ".hero-main img",
        scale: [0.8, 1],
        opacity: [0, 1],
        duration: 550,
        easing: "easeOutElastic(1, .65)"
    });

    // 2. Hero Temperature Count-Up
    const tempEl = document.getElementById("temp-val");
    const targetTemp = parseInt(tempEl.textContent, 10);
    if (!isNaN(targetTemp)) {
        animateNumberCount(tempEl, 0, targetTemp, 700);
    }

    // 3. Smart Tips Slide-In
    anime({
        targets: ".tip-banner",
        translateY: [-8, 0],
        opacity: [0, 1],
        delay: anime.stagger(60),
        duration: 360,
        easing: "easeOutQuad"
    });

    // 4. 6-Tile Metrics Stagger
    anime({
        targets: ".metric-tile",
        translateY: [14, 0],
        opacity: [0, 1],
        delay: anime.stagger(40, { start: 60 }),
        duration: 380,
        easing: "easeOutQuad"
    });

    // 5. Sunrise / Sunset Sun Marker Glide
    const sunFill = document.getElementById("sun-progress-fill");
    const sunDot = document.getElementById("sun-marker");
    const targetSunPct = sunDot.style.left || "0%";
    anime({
        targets: sunFill,
        width: ["0%", targetSunPct],
        duration: 850,
        easing: "easeOutCubic"
    });
    anime({
        targets: sunDot,
        left: ["0%", targetSunPct],
        duration: 850,
        easing: "easeOutCubic"
    });

    // 6. AQI Number Counter & Spectrum Dot Glide
    const aqiNumEl = document.getElementById("aqi-score-num");
    const aqiDotEl = document.getElementById("aqi-spectrum-dot");
    if (latestAqiValue > 0) {
        const targetAqiPct = aqiDotEl.style.left || "2%";
        animateNumberCount(aqiNumEl, 0, latestAqiValue, 800);
        anime({
            targets: aqiDotEl,
            left: ["0%", targetAqiPct],
            duration: 800,
            easing: "easeOutCubic"
        });
    }

    // 7. Hourly Strip & 5-Day Forecast Cascade
    anime({
        targets: ".hour-card",
        translateX: [16, 0],
        opacity: [0, 1],
        delay: anime.stagger(35, { start: 100 }),
        duration: 360,
        easing: "easeOutQuad"
    });

    anime({
        targets: ".daily-row",
        translateY: [12, 0],
        opacity: [0, 1],
        delay: anime.stagger(45, { start: 140 }),
        duration: 380,
        easing: "easeOutQuad"
    });

    // 8. 24-Hour Temperature Curve Stroke Draw-In
    const curve = document.getElementById("temp-curve-path");
    if (curve && typeof curve.getTotalLength === "function") {
        const len = curve.getTotalLength();
        curve.style.strokeDasharray = len;
        curve.style.strokeDashoffset = len;
        anime({
            targets: curve,
            strokeDashoffset: [len, 0],
            duration: 900,
            easing: "easeOutCubic"
        });
    }
}

// Interactive Micro-Animations on Pin Star & °C/°F Toggle
btnPin.addEventListener("click", () => {
    if (typeof anime === "undefined") return;
    anime({
        targets: btnPin,
        scale: [1, 1.32, 1],
        duration: 420,
        easing: "easeOutBack"
    });
});

unitToggle.addEventListener("click", () => {
    if (typeof anime === "undefined") return;
    anime({
        targets: unitToggle,
        scale: [0.85, 1],
        duration: 320,
        easing: "easeOutBack"
    });
});