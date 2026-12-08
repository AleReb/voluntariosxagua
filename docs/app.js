// Seven unmodified colours from Paul Tol's Dark qualitative scheme.
// Source and selection rationale: README.md, "Paleta de estaciones".
// Keys make the encoding independent of station ordering or future data sources.
const STATION_STYLES = {
  "canelo-maipo": { color: "#117788", dash: "" },
  "guayacan-maipo": { color: "#775500", dash: "8 3" },
  "san-gabriel-maipo": { color: "#882288", dash: "2 4" },
  "guayacan-colorado": { color: "#cc4466", dash: "10 3 2 3" },
  "san-gabriel-yeso": { color: "#4477bb", dash: "12 4" },
  "banos-morales-volcan": { color: "#228833", dash: "5 3" },
  "banos-morales-estero": { color: "#444444", dash: "2 3 8 3" },
};
const stationStyle = (station) => STATION_STYLES[station.id];
const isMaipo = (station) => station.river === "Maipo";
function stationPoint(station, x, y, size, title = "") {
  const attributes = `class="chart-point" fill="${stationStyle(station).color}"`;
  const label = title ? `<title>${escapeHtml(title)}</title>` : "";
  return isMaipo(station)
    ? `<path ${attributes} d="M${x},${y - size} L${x + size},${y + size} L${x - size},${y + size} Z">${label}</path>`
    : `<circle ${attributes} cx="${x}" cy="${y}" r="${size}">${label}</circle>`;
}
function stationKey(station) {
  const style = stationStyle(station);
  return `<svg class="station-key" viewBox="0 0 32 18" aria-hidden="true">
    <path d="M1 9H31" fill="none" stroke="${style.color}" stroke-width="2" stroke-dasharray="${style.dash}"></path>
    ${stationPoint(station, 16, 9, 4)}</svg>`;
}
const STATION_GROUPS = [
  { id: "maipo", label: "Río Maipo", rivers: ["Maipo"] },
  { id: "colorado-yeso", label: "Colorado y Yeso", rivers: ["Colorado", "Yeso"] },
  { id: "volcan-estero", label: "Volcán y Estero Morales", rivers: ["Volcán", "Estero"] },
];
const groupStations = (group) => appData.stations.filter((station) => group.rivers.includes(station.river));
function syncGroupFilters() {
  for (const group of STATION_GROUPS) {
    const stations = groupStations(group);
    const count = stations.filter((station) => visibleStations.has(station.id)).length;
    const input = document.querySelector(`[data-station-group="${group.id}"]`);
    input.checked = count === stations.length;
    input.indeterminate = count > 0 && count < stations.length;
  }
  $("#station-count").textContent = `${visibleStations.size} de ${appData.stations.length} estaciones visibles`;
}

const MONTHS = ["Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic", "Ene", "Feb", "Mar"];
const YEAR_LABEL = (year) => `${year}–${String(year + 1).slice(-2)}`;
const numberFormat = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
let appData;
let visibleStations = new Set();
let selectedMapStation = null;
let mapPeriod = "all";
const unavailablePhotos = new Set();
const photoPositions = new Map();

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const selectedParameter = () => $("#parameter-select").value;
const selectedMapParameter = () => $("#map-parameter").value;
const metric = (record, key) => {
  const value = record.values[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};
const waterYear = (date) => {
  const year = Number(date.slice(0, 4));
  return Number(date.slice(5, 7)) >= 4 ? year : year - 1;
};
const filteredRecords = (stationId, parameter, period = "all") => appData.records.filter((record) =>
  record.stationId === stationId
  && metric(record, parameter) !== null
  && (period === "all" || waterYear(record.date) === Number(period)));
const stats = (records, parameter) => {
  const values = records.map((record) => metric(record, parameter)).filter((value) => value !== null);
  if (!values.length) return null;
  return {
    count: values.length,
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
  };
};
const formatValue = (value) => value === null || value === undefined ? "—" : numberFormat.format(value);
const stationById = (id) => appData.stations.find((station) => station.id === id);
const parameterById = (id) => appData.parameters.find((parameter) => parameter.id === id);

function populateSelects() {
  $("#station-groups").innerHTML = STATION_GROUPS.map((group) => `
    <label class="group-option">
      <input type="checkbox" data-station-group="${group.id}">
      ${escapeHtml(group.label)} <span>(${groupStations(group).length})</span>
    </label>`).join("");
  const options = appData.parameters.map((parameter) =>
    `<option value="${parameter.id}">${escapeHtml(parameter.label)}</option>`).join("");
  $("#parameter-select").innerHTML = options;
  $("#map-parameter").innerHTML = options;
  $("#parameter-select").value = "waterTemp";
  $("#map-parameter").value = "waterTemp";
  $("#download-station").innerHTML = '<option value="all">Todos los sitios</option>' + appData.stations.map((station) =>
    `<option value="${escapeHtml(station.id)}">${escapeHtml(station.site)} · ${escapeHtml(station.river)}</option>`).join("");

  const years = [...new Set(appData.records.map((record) => waterYear(record.date)))].sort((a, b) => a - b);
  $("#map-year").innerHTML = `<option value="all">Todos los años</option>${years.map((year) =>
    `<option value="${year}">${YEAR_LABEL(year)}</option>`).join("")}`;

  const locations = [...new Set(appData.photos.map((photo) => photo.location))].sort((a, b) => a.localeCompare(b, "es"));
  $("#photo-location").innerHTML = `<option value="all">Todas las galerías</option>${locations.map((location) =>
    `<option value="${escapeHtml(location)}">${escapeHtml(location)}</option>`).join("")}`;
}

function renderParameterPicker() {
  const current = selectedParameter();
  $("#parameter-buttons").innerHTML = appData.parameters.map((parameter) => `
    <button type="button" data-parameter="${escapeHtml(parameter.id)}" aria-pressed="${parameter.id === current}">
      <span>${escapeHtml(parameter.label)}</span>${parameter.unit ? `<small>${escapeHtml(parameter.unit)}</small>` : ""}
    </button>`).join("");
  const parameter = parameterById(current);
  const count = appData.records.filter((record) => visibleStations.has(record.stationId) && metric(record, current) !== null).length;
  $("#parameter-context").textContent = `${parameter.label}${parameter.unit ? ` · ${parameter.unit}` : " · sin unidad"} — ${count} mediciones disponibles en las estaciones seleccionadas.`;
}

function renderFilters() {
  syncGroupFilters();
  $("#station-filters").innerHTML = appData.stations.map((station) => `
    <label class="filter-option">
      <input type="checkbox" value="${station.id}" ${visibleStations.has(station.id) ? "checked" : ""}>
      ${stationKey(station)}
      ${escapeHtml(station.site)} · ${escapeHtml(station.river)}
    </label>`).join("");
}

function renderCharts() {
  const parameter = parameterById(selectedParameter());
  const years = [...new Set(appData.records.map((record) => waterYear(record.date)))].sort((a, b) => a - b);
  $("#chart-grid").innerHTML = years.map((year) => {
    const records = appData.records.filter((record) => waterYear(record.date) === year);
    const series = appData.stations.filter((station) => visibleStations.has(station.id)).map((station) => ({
      station,
      records: records.filter((record) => record.stationId === station.id && metric(record, parameter.id) !== null),
    }));
    const values = series.flatMap(({ records: stationRecords }) => stationRecords.map((record) => metric(record, parameter.id)));
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    const spread = max - min || Math.max(Math.abs(max) * 0.1, 1);
    const lower = min - spread * 0.1;
    const upper = max + spread * 0.1;
    const width = 620;
    const height = 190;
    const left = 43;
    const right = 10;
    const top = 15;
    const bottom = 32;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const y = (value) => top + (upper - value) / (upper - lower) * plotHeight;
    const grid = Array.from({ length: 4 }, (_, index) => {
      const position = top + index * plotHeight / 3;
      const value = upper - index * (upper - lower) / 3;
      return `<line class="chart-gridline" x1="${left}" y1="${position}" x2="${width - right}" y2="${position}"></line>
        <text class="chart-axis-label" x="${left - 7}" y="${position + 3}" text-anchor="end">${formatValue(value)}</text>`;
    }).join("");
    const xLabels = MONTHS.map((month, index) => {
      const x = left + index * plotWidth / 11;
      return `<text class="chart-axis-label" x="${x}" y="${height - 7}" text-anchor="middle">${month}</text>`;
    }).join("");
    const paths = series.map(({ station, records: stationRecords }) => {
      const style = stationStyle(station);
      const pointList = stationRecords.map((record) => {
        const month = Number(record.date.slice(5, 7));
        const monthIndex = month >= 4 ? month - 4 : month + 8;
        const x = left + monthIndex * plotWidth / 11;
        return { x, y: y(metric(record, parameter.id)), value: metric(record, parameter.id), date: record.date };
      });
      if (!pointList.length) return "";
      const line = pointList.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
      const points = pointList.map((point) => stationPoint(station, point.x, point.y, 4,
        `${station.site} · ${station.river} — ${point.date}: ${formatValue(point.value)} ${parameter.unit}`)).join("");
      return `<path class="chart-line" d="${line}" stroke="${style.color}" stroke-dasharray="${style.dash}"></path>${points}`;
    }).join("");
    const tableRows = series.flatMap(({ station, records: stationRecords }) => stationRecords.map((record) =>
      `<tr><td>${escapeHtml(record.date)}</td><td>${escapeHtml(station.site)} · ${escapeHtml(station.river)}</td><td>${formatValue(metric(record, parameter.id))}${parameter.unit ? ` ${escapeHtml(parameter.unit)}` : ""}</td></tr>`)).join("");
    return `<article class="chart-card">
      <h3>Año hídrico ${YEAR_LABEL(year)}</h3>
      <p>${escapeHtml(parameter.label)}${parameter.unit ? ` · ${escapeHtml(parameter.unit)}` : ""}</p>
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(parameter.label)} durante el año hídrico ${YEAR_LABEL(year)}">
        ${grid}${xLabels}${paths || `<text class="chart-empty" x="${width / 2}" y="${height / 2}" text-anchor="middle">Sin mediciones para mostrar</text>`}
      </svg>
      <details class="chart-values"><summary>Ver valores medidos (${values.length})</summary>
        ${values.length ? `<div class="chart-table-wrap"><table><thead><tr><th>Fecha</th><th>Estación</th><th>Valor${parameter.unit ? ` (${escapeHtml(parameter.unit)})` : ""}</th></tr></thead><tbody>${tableRows}</tbody></table></div>` : "<p>No hay mediciones para la selección actual.</p>"}
      </details>
    </article>`;
  }).join("");
  renderSummary(parameter);
  renderParameterPicker();
  $("#reference-note").textContent = parameter.id === "ph" ? "Referencia indicada por el proyecto: pH 6,5–8,7." : parameter.id === "conductivity" ? "Referencia indicada por el proyecto: conductividad menor a 1900 µS/cm." : "El proyecto no proporcionó un valor de referencia para este parámetro.";
}

function renderSummary(parameter) {
  const stations = appData.stations.filter((station) => visibleStations.has(station.id));
  $("#summary-title").textContent = `Estadísticas · ${parameter.label}`;
  $("#summary-cards").innerHTML = stations.map((station) => {
    const result = stats(filteredRecords(station.id, parameter.id), parameter.id);
    return `<article class="summary-card">
      <h4>${stationKey(station)}${escapeHtml(station.site)} · ${escapeHtml(station.river)}</h4>
      <dl><dt>Promedio</dt><dd>${formatValue(result?.average)} ${escapeHtml(parameter.unit)}</dd>
        <dt>Mínimo</dt><dd>${formatValue(result?.min)} ${escapeHtml(parameter.unit)}</dd>
        <dt>Máximo</dt><dd>${formatValue(result?.max)} ${escapeHtml(parameter.unit)}</dd></dl>
    </article>`;
  }).join("") || `<p class="source-note">Activa al menos una estación para ver sus estadísticas.</p>`;
}

function renderMap() {
  if (!window.stationMap && window.L) {
    window.stationMap = L.map("station-map").setView([-33.70, -70.27], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(window.stationMap);
    appData.stations.forEach((station) => {
      const marker = L.marker([station.location.lat, station.location.lon], {
        icon: L.divIcon({
          className: "station-map-icon",
          html: `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${stationPoint(station, 12, 12, 8)}</svg>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
        title: `${station.site} · ${station.river}`,
      }).addTo(window.stationMap).bindTooltip(`${station.site} · ${station.river}`);
      marker.on("click", () => { selectedMapStation = station.id; renderMap(); });
    });
  }
  $("#station-list").innerHTML = appData.stations.map((station) => {
    return `<button class="station-button" type="button" data-station="${station.id}" aria-pressed="${selectedMapStation === station.id}">
      ${stationKey(station)}
      <span><strong>${escapeHtml(station.site)}</strong><small>Río ${escapeHtml(station.river)}</small></span>
    </button>`;
  }).join("");
  $("#station-list").querySelectorAll("[data-station]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedMapStation = button.dataset.station;
      renderMap();
      renderMapSummary();
    });
  });
  renderMapSummary();
}

function renderMapSummary() {
  const station = stationById(selectedMapStation);
  if (!station) {
    $("#map-summary").innerHTML = "<p>Selecciona una estación para ver su resumen.</p>";
    return;
  }
  const parameter = parameterById(selectedMapParameter());
  const result = stats(filteredRecords(station.id, parameter.id, mapPeriod), parameter.id);
  $("#map-summary").innerHTML = `<h3>${escapeHtml(station.site)} · Río ${escapeHtml(station.river)}</h3>
    <dl><div><dt>Promedio</dt><dd>${formatValue(result?.average)}</dd></div>
    <div><dt>Mínimo</dt><dd>${formatValue(result?.min)}</dd></div>
    <div><dt>Máximo</dt><dd>${formatValue(result?.max)}</dd></div></dl>
    <p>${escapeHtml(parameter.unit)}${mapPeriod === "all" ? " · todos los años" : ` · año hídrico ${YEAR_LABEL(Number(mapPeriod))}`}</p>`;
}

function photoDate(filename) {
  const match = filename.match(/(?:19|20)\d{2}/);
  return match ? match[0] : "";
}

const availablePhotos = () => appData.photos.filter((photo) => !unavailablePhotos.has(photo.path));
const locationPhotos = (location) => availablePhotos().filter((photo) => photo.location === location);

function renderPhotos() {
  const selected = $("#photo-location").value;
  const locations = [...new Set(availablePhotos().map((photo) => photo.location))]
    .filter((location) => selected === "all" || selected === location)
    .sort((a, b) => a.localeCompare(b, "es"));
  $("#photo-count").textContent = `${locations.length} ${locations.length === 1 ? "galería" : "galerías"}`;
  $("#photo-grid").innerHTML = locations.map((location) => {
    const images = locationPhotos(location);
    const index = (photoPositions.get(location) || 0) % images.length;
    photoPositions.set(location, index);
    const photo = images[index];
    return `<article class="photo-carousel" aria-label="Fotografías de ${escapeHtml(location)}">
      <button class="photo-card" type="button" data-photo="${escapeHtml(photo.path)}" data-open-location="${escapeHtml(location)}" aria-label="Ampliar fotografía de ${escapeHtml(location)}">
        <img src="${escapeHtml(encodeURI(photo.path))}" loading="lazy" alt="${escapeHtml(location)}: ${escapeHtml(photo.filename)}">
        <span class="photo-caption"><strong>${escapeHtml(location)}</strong><small>${escapeHtml(photo.filename)}</small></span>
      </button>
      <div class="photo-navigation">
        <button type="button" data-photo-step="-1" data-location="${escapeHtml(location)}" aria-label="Fotografía anterior de ${escapeHtml(location)}" ${images.length < 2 ? "disabled" : ""}>←</button>
        <span aria-live="polite">${index + 1} / ${images.length}</span>
        <button type="button" data-photo-step="1" data-location="${escapeHtml(location)}" aria-label="Fotografía siguiente de ${escapeHtml(location)}" ${images.length < 2 ? "disabled" : ""}>→</button>
      </div>
    </article>`;
  }).join("") || `<p class="photo-empty">No hay fotografías disponibles para este sector.</p>`;
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadData(format) {
  const stationId = $("#download-station").value;
  const records = stationId === "all" ? appData.records : appData.records.filter((record) => record.stationId === stationId);
  const filename = stationId === "all" ? "voluntarios-por-el-agua-datos" : `voluntarios-por-el-agua-${stationId}`;
  if (format === "json") {
    downloadFile(`${filename}.json`, JSON.stringify(records, null, 2), "application/json");
    return;
  }
  const header = ["Fecha", "Año hídrico", "Sector", "Río", ...appData.parameters.map((parameter) => parameter.label)];
  const rows = records.map((record) => {
    const station = stationById(record.stationId);
    return [record.date, YEAR_LABEL(waterYear(record.date)), station.site, station.river,
      ...appData.parameters.map((parameter) => metric(record, parameter.id) ?? "")];
  });
  const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  downloadFile(`${filename}.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8");
}

function attachEvents() {
  // Capture image errors because they do not bubble. Remove the whole card
  // so CSS Grid places subsequent photographs without leaving a gap.
  const omitUnavailableImage = (image) => {
    if (!(image instanceof HTMLImageElement)) return;
    const card = image.closest(".photo-card");
    if (card && card.isConnected) {
      unavailablePhotos.add(card.dataset.photo);
      renderPhotos();
      return;
    }
    image.closest(".project-gallery figure")?.remove();
  };
  document.addEventListener("error", (event) => omitUnavailableImage(event.target), true);
  // Static project images can fail before the data finish loading.
  document.querySelectorAll(".photo-card img, .project-gallery img").forEach((image) => {
    if (image.complete && image.naturalWidth === 0) omitUnavailableImage(image);
  });
  $("#parameter-select").addEventListener("change", renderCharts);
  $("#parameter-buttons").addEventListener("click", (event) => {
    const button = event.target.closest("[data-parameter]");
    if (!button) return;
    const id = button.dataset.parameter;
    $("#parameter-select").value = id;
    renderCharts();
    [...$("#parameter-buttons").querySelectorAll("[data-parameter]")].find((item) => item.dataset.parameter === id)?.focus();
  });
  $("#station-filters").addEventListener("change", (event) => {
    if (event.target.matches("input[type=checkbox]")) {
      if (event.target.checked) visibleStations.add(event.target.value);
      else visibleStations.delete(event.target.value);
      syncGroupFilters();
      renderCharts();
    }
  });
  $("#station-groups").addEventListener("change", (event) => {
    const group = STATION_GROUPS.find((entry) => entry.id === event.target.dataset.stationGroup);
    if (!group) return;
    for (const station of groupStations(group)) {
      if (event.target.checked) visibleStations.add(station.id);
      else visibleStations.delete(station.id);
    }
    renderFilters();
    renderCharts();
  });
  document.querySelectorAll("[data-station-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const preset = button.dataset.stationPreset;
      visibleStations = new Set(appData.stations.filter((station) =>
        preset === "all" || (preset === "maipo" && isMaipo(station))).map((station) => station.id));
      renderFilters();
      renderCharts();
    });
  });
  $("#map-parameter").addEventListener("change", renderMapSummary);
  $("#map-year").addEventListener("change", (event) => {
    mapPeriod = event.target.value;
    renderMapSummary();
  });
  $("#photo-location").addEventListener("change", renderPhotos);
  $("#photo-grid").addEventListener("click", (event) => {
    const step = event.target.closest("[data-photo-step]");
    if (step) {
      const location = step.dataset.location;
      const count = locationPhotos(location).length;
      if (!count) return;
      photoPositions.set(location, ((photoPositions.get(location) || 0) + Number(step.dataset.photoStep) + count) % count);
      renderPhotos();
      const button = [...$("#photo-grid").querySelectorAll("[data-photo-step]")].find((item) => item.dataset.location === location && item.dataset.photoStep === step.dataset.photoStep);
      button?.focus();
      return;
    }
    const open = event.target.closest("[data-open-location]");
    if (!open) return;
    const location = open.dataset.openLocation;
    const images = locationPhotos(location);
    const photo = images[(photoPositions.get(location) || 0) % images.length];
    if (!photo) return;
    $("#dialog-image").src = encodeURI(photo.path);
    $("#dialog-image").alt = `${location}: ${photo.filename}`;
    $("#dialog-caption").textContent = `${location} · ${photo.filename}`;
    $("#photo-dialog").showModal();
  });
  const downloadDialog = $("#download-dialog");
  const confirmDownload = $("#download-confirm");
  let downloadFormat;
  for (const format of ["csv", "json"]) {
    $(`#download-${format}`).addEventListener("click", () => {
      downloadFormat = format;
      confirmDownload.textContent = `Descargar ${format.toUpperCase()}`;
      downloadDialog.showModal();
    });
  }
  $("#download-cancel").addEventListener("click", () => downloadDialog.close());
  confirmDownload.addEventListener("click", () => {
    if (!downloadDialog.open) return;
    downloadDialog.close();
    downloadData(downloadFormat);
  });
  $("#menu-toggle").addEventListener("click", () => {
    const button = $("#menu-toggle");
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!expanded));
    $("#site-nav").classList.toggle("is-open", !expanded);
  });
  $("#site-nav").querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
    $("#site-nav").classList.remove("is-open");
    $("#menu-toggle").setAttribute("aria-expanded", "false");
  }));
  $("#photo-dialog").querySelector(".dialog-close").addEventListener("click", () => $("#photo-dialog").close());
}

async function start() {
  try {
    const [measurementResponse, photoResponse] = await Promise.all([
      fetch("data/measurements.json"),
      fetch("data/photos.json"),
    ]);
    if (!measurementResponse.ok || !photoResponse.ok) throw new Error("No se pudieron cargar los archivos de datos del sitio.");
    const [measurements, photos] = await Promise.all([measurementResponse.json(), photoResponse.json()]);
    appData = { ...measurements, photos };
    visibleStations = new Set(appData.stations.filter(isMaipo).map((station) => station.id));
    populateSelects();
    renderFilters();
    renderCharts();
    renderMap();
    renderPhotos();
    attachEvents();
  } catch (error) {
    $("#chart-grid").innerHTML = `<p class="loading">${escapeHtml(error.message)} Ejecuta el generador de datos y abre el sitio mediante un servidor web local.</p>`;
  }
}

start();
