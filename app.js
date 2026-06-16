const CONFIG_STORAGE_KEY = "coffee-dashboard-thingspeak-config";

const DEFAULT_CONFIG = {
  channelId: "",
  readApiKey: "",
  refreshInterval: 30000,
  fieldMap: {
    weight: "field1",
    temperature: "field2",
    humidity: "field3",
    dryness: "field4",
    system: "field5"
  }
};

const DATA_POINTS_LIMIT = 18;
let config = loadConfig();
let readings = [];
let refreshTimer = null;

const elements = {
  channelId: document.querySelector("#channelId"),
  readApiKey: document.querySelector("#readApiKey"),
  refreshInterval: document.querySelector("#refreshInterval"),
  saveConfig: document.querySelector("#saveConfig"),
  refreshNow: document.querySelector("#refreshNow"),
  connectionDot: document.querySelector("#connectionDot"),
  connectionText: document.querySelector("#connectionText"),
  lastUpdated: document.querySelector("#lastUpdated"),
  temperatureValue: document.querySelector("#temperatureValue"),
  humidityValue: document.querySelector("#humidityValue"),
  weightValue: document.querySelector("#weightValue"),
  drynessValue: document.querySelector("#drynessValue"),
  drynessDetail: document.querySelector("#drynessDetail"),
  drynessCard: document.querySelector("#drynessCard"),
  systemValue: document.querySelector("#systemValue"),
  drynessNote: document.querySelector("#drynessNote"),
  gaugeFill: document.querySelector("#gaugeFill"),
  temperatureTrend: document.querySelector("#temperatureTrend"),
  humidityTrend: document.querySelector("#humidityTrend"),
  weightTrend: document.querySelector("#weightTrend"),
  historyBody: document.querySelector("#historyBody"),
  temperatureChart: document.querySelector("#temperatureChart"),
  humidityChart: document.querySelector("#humidityChart")
};

function loadConfig() {
  const saved = localStorage.getItem(CONFIG_STORAGE_KEY);
  if (!saved) return { ...DEFAULT_CONFIG };

  try {
    const parsed = JSON.parse(saved);
    return { ...DEFAULT_CONFIG, ...parsed, fieldMap: { ...DEFAULT_CONFIG.fieldMap } };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig() {
  config = {
    ...config,
    channelId: elements.channelId.value.trim(),
    readApiKey: elements.readApiKey.value.trim(),
    refreshInterval: Number(elements.refreshInterval.value)
  };
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  readings = [];
  startPolling();
}

function hydrateForm() {
  elements.channelId.value = config.channelId;
  elements.readApiKey.value = config.readApiKey;
  elements.refreshInterval.value = String(config.refreshInterval);
}

async function startPolling() {
  clearInterval(refreshTimer);
  await refreshData();
  refreshTimer = setInterval(refreshData, config.refreshInterval);
}

async function refreshData() {
  if (!config.channelId) {
    readings = [];
    renderDashboard();
    setConnectionState("idle");
    return;
  }

  try {
    const nextReadings = await fetchThingSpeakData();
    readings = nextReadings.slice(-DATA_POINTS_LIMIT);
    renderDashboard();
    setConnectionState("online");
  } catch (error) {
    console.error(error);
    setConnectionState("error");
  }
}

async function fetchThingSpeakData() {
  const params = new URLSearchParams({ results: String(DATA_POINTS_LIMIT) });
  if (config.readApiKey) params.set("api_key", config.readApiKey);

  const url = `https://api.thingspeak.com/channels/${config.channelId}/feeds.json?${params.toString()}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`ThingSpeak response ${response.status}`);

  const payload = await response.json();
  const parsed = payload.feeds
    .map((feed) => normalizeFeed(feed))
    .filter((feed) => Number.isFinite(feed.temperature) || Number.isFinite(feed.humidity) || Number.isFinite(feed.weight));

  if (!parsed.length) throw new Error("Tidak ada data valid dari ThingSpeak");
  return parsed;
}

function normalizeFeed(feed) {
  const weight = toNumber(feed[config.fieldMap.weight]);
  const temperature = toNumber(feed[config.fieldMap.temperature]);
  const humidity = toNumber(feed[config.fieldMap.humidity]);
  const drynessFromThingSpeak = normalizeDrynessLabel(normalizeText(feed[config.fieldMap.dryness]));
  const systemStatus = normalizeText(feed[config.fieldMap.system]) || "Tidak diketahui";
  const computedDryness = getDrynessStatus({ humidity, weight });
  const drynessMeta = drynessFromThingSpeak ? getDrynessMeta(drynessFromThingSpeak) : computedDryness;

  return {
    time: new Date(feed.created_at),
    temperature,
    humidity,
    weight,
    dryness: drynessFromThingSpeak || computedDryness.label,
    drynessScore: drynessMeta.score,
    drynessDetail: drynessMeta.detail,
    systemStatus
  };
}

function getDrynessStatus({ humidity, weight }) {
  const humidityScore = Number.isFinite(humidity) ? clamp((70 - humidity) / 45, 0, 1) : 0.5;
  const weightScore = Number.isFinite(weight) ? clamp((1300 - weight) / 480, 0, 1) : 0.5;
  const score = clamp((humidityScore * 0.62 + weightScore * 0.38) * 100, 0, 100);

  if (score < 42) {
    return { label: "Basah", score, detail: "Kadar air masih tinggi, proses pengeringan perlu dilanjutkan." };
  }
  if (score < 72) {
    return { label: "Cukup kering", score, detail: "Kopi mulai kering, proses masih perlu dipantau." };
  }
  if (score < 88) {
    return { label: "Kering siap disimpan", score, detail: "Tingkat kekeringan berada di area target penyimpanan." };
  }
  return { label: "Terlalu kering", score, detail: "Kopi sangat kering, cek kembali target pengeringan." };
}

function getDrynessMeta(status) {
  const normalized = status.toLowerCase();

  if (normalized.includes("terlalu")) {
    return { score: 96, detail: "Kopi sangat kering, cek kembali target pengeringan." };
  }
  if (normalized.includes("siap") || normalized === "kering") {
    return { score: 82, detail: "Tingkat kekeringan berada di area target penyimpanan." };
  }
  if (normalized.includes("cukup")) {
    return { score: 58, detail: "Kopi mulai kering, proses masih perlu dipantau." };
  }
  if (normalized.includes("basah")) {
    return { score: 24, detail: "Kadar air masih tinggi, proses pengeringan perlu dilanjutkan." };
  }

  return { score: 50, detail: "Status kekeringan diterima dari ThingSpeak." };
}

function renderDashboard() {
  const latest = readings.at(-1);
  const previous = readings.at(-2);
  if (!latest) return;

  elements.temperatureValue.textContent = formatNumber(latest.temperature, 1);
  elements.humidityValue.textContent = formatNumber(latest.humidity, 1);
  elements.weightValue.textContent = formatNumber(latest.weight, 0);
  elements.drynessValue.textContent = latest.dryness;
  elements.systemValue.textContent = latest.systemStatus;
  elements.drynessDetail.textContent = `${Math.round(latest.drynessScore)}% kering`;
  elements.drynessNote.textContent = latest.drynessDetail;
  elements.gaugeFill.style.width = `${latest.drynessScore}%`;
  elements.lastUpdated.textContent = `Update: ${formatDateTime(latest.time)}`;

  elements.temperatureTrend.textContent = getTrendText(latest.temperature, previous?.temperature, "degC");
  elements.humidityTrend.textContent = getTrendText(latest.humidity, previous?.humidity, "%");
  elements.weightTrend.textContent = getTrendText(latest.weight, previous?.weight, "g", 0);

  elements.drynessCard.classList.toggle("warning", latest.dryness === "Cukup kering" || latest.dryness === "Terlalu kering");
  elements.drynessCard.classList.toggle("danger", latest.dryness === "Basah");

  drawLineChart(elements.temperatureChart, readings, "temperature", "#b42318", "Suhu");
  drawLineChart(elements.humidityChart, readings, "humidity", "#0f8b8d", "Kelembapan");
  renderHistory();
}

function renderHistory() {
  elements.historyBody.innerHTML = readings
    .slice(-10)
    .reverse()
    .map((reading) => `
      <tr>
        <td>${formatDateTime(reading.time)}</td>
        <td>${formatNumber(reading.temperature, 1)} degC</td>
        <td>${formatNumber(reading.humidity, 1)} %</td>
        <td>${formatNumber(reading.weight, 0)} g</td>
        <td>${reading.dryness}</td>
        <td>${reading.systemStatus}</td>
      </tr>
    `)
    .join("");
}

function drawLineChart(canvas, data, key, color, label) {
  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = Number(canvas.getAttribute("height"));
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.scale(ratio, ratio);
  context.clearRect(0, 0, width, height);

  const padding = { top: 18, right: 18, bottom: 34, left: 44 };
  const values = data.map((item) => item[key]).filter(Number.isFinite);
  if (!values.length) return;

  const min = Math.floor(Math.min(...values) - 2);
  const max = Math.ceil(Math.max(...values) + 2);
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  context.strokeStyle = "#dce4d8";
  context.lineWidth = 1;
  context.font = "12px Inter, sans-serif";
  context.fillStyle = "#68756d";

  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (chartHeight / 4) * i;
    const value = max - ((max - min) / 4) * i;
    context.beginPath();
    context.moveTo(padding.left, y);
    context.lineTo(width - padding.right, y);
    context.stroke();
    context.fillText(formatNumber(value, 0), 8, y + 4);
  }

  const points = data.map((item, index) => {
    const x = padding.left + (chartWidth / Math.max(data.length - 1, 1)) * index;
    const y = padding.top + chartHeight - ((item[key] - min) / Math.max(max - min, 1)) * chartHeight;
    return { x, y, value: item[key] };
  });

  context.beginPath();
  points.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.strokeStyle = color;
  context.lineWidth = 3;
  context.stroke();

  points.forEach((point) => {
    context.beginPath();
    context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  });

  context.fillStyle = "#1f2a24";
  context.font = "700 12px Inter, sans-serif";
  context.fillText(label, padding.left, height - 10);
}

function setConnectionState(state) {
  elements.connectionDot.classList.toggle("online", state === "online");
  elements.connectionDot.classList.toggle("error", state === "error");

  if (state === "online") {
    elements.connectionText.textContent = "Terhubung ThingSpeak";
  } else if (state === "error") {
    elements.connectionText.textContent = "Gagal mengambil data";
  } else if (state === "idle") {
    elements.connectionText.textContent = "Belum terhubung";
  } else {
    elements.connectionText.textContent = "Belum terhubung";
  }
}

function getTrendText(current, previous, unit, fractionDigits = 1) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return "Menunggu pembanding";
  const diff = current - previous;
  if (Math.abs(diff) < 0.1) return "Stabil";
  const prefix = diff > 0 ? "Naik" : "Turun";
  return `${prefix} ${formatNumber(Math.abs(diff), fractionDigits)} ${unit}`;
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeDrynessLabel(value) {
  const normalized = value.toLowerCase();
  if (!normalized) return "";
  if (normalized.includes("terlalu")) return "Terlalu kering";
  if (normalized.includes("siap")) return "Kering siap disimpan";
  if (normalized.includes("cukup")) return "Cukup kering";
  if (normalized.includes("basah")) return "Basah";
  return value;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function formatNumber(value, digits) {
  if (!Number.isFinite(value)) return "--";
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(value);
}

function formatDateTime(date) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    day: "2-digit",
    month: "short"
  }).format(date);
}

elements.saveConfig.addEventListener("click", saveConfig);
elements.refreshNow.addEventListener("click", refreshData);
window.addEventListener("resize", () => renderDashboard());

hydrateForm();
startPolling();
