/* Registro de territorios - JavaScript puro, con almacenamiento local. */
(() => {
  "use strict";

  const STORAGE_KEY = "registroTerritorios.v1";
  const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const $ = (id) => document.getElementById(id);
  const state = {
    config: null,
    records: [],
    selectedTerritories: {},
    editingDate: null,
    reportDates: new Set(),
    openMonths: new Set(),
    monthsInitialized: false
  };

  // Fechas locales: no se usa toISOString() para evitar cambios de día por UTC.
  function dateToLocalString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  function parseLocalDate(value) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  function weekdayIndex(date) { return (date.getDay() + 6) % 7; }
  function getSuggestedDate() {
    const now = new Date();
    const configured = state.config?.days || [];
    if (!configured.length) return dateToLocalString(now);
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    for (let i = 0; i < 7; i++) {
      if (configured.includes(weekdayIndex(candidate))) return dateToLocalString(candidate);
      candidate.setDate(candidate.getDate() - 1);
    }
    return dateToLocalString(now);
  }
  function monthName(date, upper = false) {
    const name = new Intl.DateTimeFormat("es-EC", { month: "long" }).format(date);
    return upper ? name.toLocaleUpperCase("es-EC") : name;
  }
  function capitalize(text) {
    return text ? text.charAt(0).toLocaleUpperCase("es-EC") + text.slice(1) : "";
  }
  function monthGroupTitle(monthKey) {
    const [y, m] = monthKey.split("-").map(Number);
    const date = new Date(y, m - 1, 1, 12, 0, 0);
    return `${capitalize(monthName(date))} ${y}`;
  }
  function prettyDate(value, year = false) {
    return new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) }).format(parseLocalDate(value));
  }
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data && data.config && Array.isArray(data.records)) {
        state.config = data.config;
        state.records = data.records;
      }
    } catch (error) {
      console.warn("No se pudieron leer los datos guardados.", error);
    }
  }
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ config: state.config, records: state.records }));
      return true;
    } catch (error) {
      alert("No se pudieron guardar los datos. Revisa el espacio disponible del navegador.");
      return false;
    }
  }

  function fillCountSelect(select) {
    select.innerHTML = Array.from({ length: 15 }, (_, i) => `<option value="${i + 1}">${i + 1} ${i === 0 ? "territorio" : "territorios"}</option>`).join("");
  }
  function renderDayOptions(container, selected = []) {
    container.innerHTML = DAYS.map((day, i) => `
      <label class="day-chip"><input type="checkbox" value="${i}" ${selected.includes(i) ? "checked" : ""}><span>${day}</span></label>
    `).join("");
  }
  function renderTerritoryInputs(container, count, values = []) {
    const oldValues = values.length ? values : Array.from(container.querySelectorAll("input"), input => input.value);
    container.innerHTML = Array.from({ length: Number(count) }, (_, i) => `
      <label class="territory-name-row"><span>${String(i + 1).padStart(2, "0")}</span>
      <input type="text" maxlength="70" data-territory-index="${i}" placeholder="Nombre del territorio ${i + 1}" value="${escapeHTML(oldValues[i] || "")}" required></label>
    `).join("");
  }
  function readDays(container) {
    return [...container.querySelectorAll('input[type="checkbox"]:checked')].map(input => Number(input.value));
  }
  function readTerritories(container) {
    return [...container.querySelectorAll("[data-territory-index]")].map(input => input.value.trim());
  }

  function showScreen(name) {
    ["setupScreen", "mainScreen", "reportScreen"].forEach(id => $(id).classList.toggle("hidden", id !== name));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function showSetup() {
    $("managerName").value = "";
    fillCountSelect($("territoryCount"));
    $("territoryCount").value = "1";
    renderDayOptions($("weekdayOptions"));
    renderTerritoryInputs($("territoryNameFields"), 1);
    showScreen("setupScreen");
  }
  function openMain() {
    $("welcomeLine").textContent = `Asignado a: ${state.config.managerName}`;
    $("recordDate").value = getSuggestedDate();
    $("dateHint").textContent = `Fecha sugerida según tus días habituales: ${DAYS[weekdayIndex(parseLocalDate($("recordDate").value))] || ""}.`;
    renderTerritoryButtons();
    renderHistory();
    resetRecordForm(false);
    showScreen("mainScreen");
  }

  function renderTerritoryButtons() {
    $("territoryButtons").innerHTML = state.config.territories.map((name, i) => `
      <button type="button" class="territory-button ${state.selectedTerritories[i] ? "selected" : ""}" data-territory="${i}" aria-pressed="${!!state.selectedTerritories[i]}">
        <span class="territory-index">${String(i + 1).padStart(2, "0")}</span><span>${escapeHTML(name)}</span>
      </button>`).join("");
    renderSelectedTerritories();
  }
  function renderSelectedTerritories() {
    const selected = Object.entries(state.selectedTerritories).filter(([, item]) => item);
    $("selectedCount").textContent = `${selected.length} seleccionado${selected.length === 1 ? "" : "s"}`;
    $("selectedTerritories").innerHTML = selected.map(([index, item]) => {
      const presets = ["100", "80", "50"];
      const isCustom = !presets.includes(String(item.percent));
      return `
      <div class="selected-territory">
        <span>${escapeHTML(state.config.territories[Number(index)])}</span>
        <select data-percent="${index}" aria-label="Porcentaje de ${escapeHTML(state.config.territories[Number(index)])}">
          ${presets.map(value => `<option value="${value}" ${String(item.percent) === value ? "selected" : ""}>${value}%</option>`).join("")}
          <option value="custom" ${isCustom ? "selected" : ""}>${isCustom ? `${escapeHTML(item.percent)}% (Editar…)` : "Personalizado…"}</option>
        </select>
        <button class="remove-territory" type="button" data-remove="${index}" aria-label="Quitar territorio">×</button>
      </div>`;
    }).join("");
  }
  function toggleTerritory(index) {
    if (state.selectedTerritories[index]) delete state.selectedTerritories[index];
    else state.selectedTerritories[index] = { percent: "100" };
    $("notPreached").checked = false;
    $("reasonWrap").classList.add("hidden");
    renderTerritoryButtons();
  }
  function resetRecordForm(clearDate = true) {
    state.selectedTerritories = {};
    state.editingDate = null;
    if (clearDate) $("recordDate").value = getSuggestedDate();
    $("notPreached").checked = false;
    $("notPreachedReason").value = "";
    $("reasonWrap").classList.add("hidden");
    $("observations").value = "";
    $("saveFeedback").textContent = "";
    renderTerritoryButtons();
    $("recordForm").querySelector('button[type="submit"]').innerHTML = 'Guardar día <span>✓</span>';
  }

  function saveConfig(event) {
    event.preventDefault();
    const name = $("managerName").value.trim();
    const days = readDays($("weekdayOptions"));
    const territories = readTerritories($("territoryNameFields"));
    if (!name) return alert("Escribe a quién está asignado.");
    if (!days.length) return alert("Selecciona al menos un día habitual.");
    if (territories.some(value => !value)) return alert("Completa el nombre de todos los territorios.");
    state.config = { managerName: name, days, territories };
    persist();
    openMain();
  }
  function saveSettings(event) {
    event.preventDefault();
    const name = $("settingsManagerName").value.trim();
    const days = readDays($("settingsWeekdayOptions"));
    const territories = readTerritories($("settingsTerritoryNameFields"));
    if (!name || !days.length || territories.some(value => !value)) return alert("Completa el nombre, al menos un día y todos los territorios.");
    state.config = { managerName: name, days, territories };
    persist();
    $("settingsDialog").close();
    $("welcomeLine").textContent = `Asignado a: ${state.config.managerName}`;
    renderTerritoryButtons();
    renderHistory();
  }
  function openSettings() {
    $("settingsManagerName").value = state.config.managerName;
    fillCountSelect($("settingsTerritoryCount"));
    $("settingsTerritoryCount").value = String(state.config.territories.length);
    renderDayOptions($("settingsWeekdayOptions"), state.config.days);
    renderTerritoryInputs($("settingsTerritoryNameFields"), state.config.territories.length, state.config.territories);
    $("settingsDialog").showModal();
  }

  function saveRecord(event) {
    event.preventDefault();
    const date = $("recordDate").value;
    if (!date) return alert("Selecciona una fecha.");
    const notPreached = $("notPreached").checked;
    const territories = Object.entries(state.selectedTerritories).map(([index, item]) => ({
      name: state.config.territories[Number(index)], percent: item.percent
    }));
    const reason = $("notPreachedReason").value.trim();
    if (notPreached && !reason) return alert("Escribe el motivo por el que no se predicó.");
    if (!notPreached && !territories.length) return alert("Selecciona al menos un territorio o marca “No se predicó territorio”.");
    const record = { date, notPreached, reason: notPreached ? reason : "", territories: notPreached ? [] : territories, observations: $("observations").value.trim() };
    const existingIndex = state.records.findIndex(item => item.date === date);
    if (existingIndex >= 0) {
      if (!confirm(`Ya existe un registro para ${prettyDate(date)}. ¿Deseas reemplazarlo?`)) return;
      state.records[existingIndex] = record;
    } else state.records.push(record);
    state.records.sort((a, b) => b.date.localeCompare(a.date));
    state.openMonths.add(date.slice(0, 7));
    if (persist()) {
      $("saveFeedback").textContent = `✓ Registro del ${prettyDate(date)} guardado en este dispositivo.`;
      resetRecordForm(false);
      $("recordDate").value = date;
      renderHistory();
    }
  }

  function summaryForRecord(record) {
    if (record.notPreached) return record.reason;
    return record.territories.map(item => `${item.name} (${item.percent}%)`).join(" · ");
  }
  function renderHistory() {
    const sorted = [...state.records].sort((a, b) => b.date.localeCompare(a.date));
    $("historyCount").textContent = `${sorted.length} día${sorted.length === 1 ? "" : "s"}`;
    $("historyEmpty").classList.toggle("hidden", sorted.length > 0);
    if (!sorted.length) {
      $("historyList").innerHTML = "";
      return;
    }

    const groups = new Map();
    sorted.forEach(record => {
      const key = record.date.slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(record);
    });

    if (!state.monthsInitialized) {
      const firstMonth = groups.keys().next().value;
      if (firstMonth) state.openMonths.add(firstMonth);
      state.monthsInitialized = true;
    }

    $("historyList").innerHTML = Array.from(groups.entries()).map(([monthKey, items]) => {
      const isOpen = state.openMonths.has(monthKey);
      const allMonthSelected = items.every(item => state.reportDates.has(item.date));
      const countText = `${items.length} día${items.length === 1 ? "" : "s"}`;
      return `
      <section class="month-group ${isOpen ? "open" : ""}" data-month-group="${monthKey}">
        <div class="month-header" data-toggle-month="${monthKey}" role="button" tabindex="0" aria-expanded="${isOpen}">
          <div class="month-title-wrap">
            <span class="month-arrow">▼</span>
            <span class="month-title">${escapeHTML(monthGroupTitle(monthKey))}</span>
            <span class="count-pill">${countText}</span>
          </div>
          <button type="button" class="month-select-btn ${allMonthSelected ? "active" : ""}" data-select-month="${monthKey}">
            ${allMonthSelected ? "Quitar mes" : "Seleccionar mes"}
          </button>
        </div>
        <div class="month-sub" data-toggle-month="${monthKey}">${countText} registrado${items.length === 1 ? "" : "s"} · Toca para ver</div>
        <div class="month-records">
          ${items.map(record => `
            <article class="history-item">
              <input type="checkbox" data-report-date="${record.date}" ${state.reportDates.has(record.date) ? "checked" : ""} aria-label="Incluir ${prettyDate(record.date)} en el reporte">
              <div><div class="history-date">${prettyDate(record.date, true)}</div><div class="history-summary">${escapeHTML(summaryForRecord(record))}</div></div>
              <div class="history-actions"><button type="button" class="mini-button" data-edit="${record.date}">Editar</button><button type="button" class="mini-button" data-delete="${record.date}" aria-label="Borrar registro">Borrar</button></div>
            </article>`).join("")}
        </div>
      </section>`;
    }).join("");
  }
  function editRecord(date) {
    const record = state.records.find(item => item.date === date);
    if (!record) return;
    resetRecordForm(false);
    state.editingDate = date;
    $("recordDate").value = record.date;
    $("notPreached").checked = record.notPreached;
    $("notPreachedReason").value = record.reason || "";
    $("reasonWrap").classList.toggle("hidden", !record.notPreached);
    $("observations").value = record.observations || "";
    if (!record.notPreached) {
      record.territories.forEach(item => {
        const index = state.config.territories.indexOf(item.name);
        if (index >= 0) state.selectedTerritories[index] = { percent: String(item.percent) };
      });
    }
    renderTerritoryButtons();
    $("recordForm").querySelector('button[type="submit"]').innerHTML = 'Actualizar día <span>✓</span>';
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function deleteRecord(date) {
    if (!confirm(`¿Borrar el registro del ${prettyDate(date)}? Esta acción no se puede deshacer.`)) return;
    state.records = state.records.filter(item => item.date !== date);
    state.reportDates.delete(date);
    persist();
    renderHistory();
  }
  function selectAll(mode) {
    const dates = state.records.map(record => record.date);
    if (mode === "all") {
      const allSelected = dates.length && dates.every(date => state.reportDates.has(date));
      state.reportDates = allSelected ? new Set() : new Set(dates);
    } else {
      const now = new Date();
      const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const thisMonth = dates.filter(date => date.startsWith(monthPrefix));
      const allSelected = thisMonth.length && thisMonth.every(date => state.reportDates.has(date));
      thisMonth.forEach(date => allSelected ? state.reportDates.delete(date) : state.reportDates.add(date));
      if (thisMonth.length) state.openMonths.add(monthPrefix);
    }
    renderHistory();
  }
  function toggleMonthSelection(monthKey) {
    const monthDates = state.records.filter(r => r.date.startsWith(monthKey)).map(r => r.date);
    if (!monthDates.length) return;
    const allSelected = monthDates.every(date => state.reportDates.has(date));
    monthDates.forEach(date => allSelected ? state.reportDates.delete(date) : state.reportDates.add(date));
    state.openMonths.add(monthKey);
    renderHistory();
  }

  function joinSpanish(items) {
    if (items.length < 2) return items[0] || "—";
    if (items.length === 2) return `${items[0]} y ${items[1]}`;
    return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
  }
  function reportDateHeading(records) {
    const parts = records.map(record => parseLocalDate(record.date));
    const dayNumbers = parts.map(date => String(date.getDate()));
    const sameMonth = parts.every(date => date.getMonth() === parts[0].getMonth() && date.getFullYear() === parts[0].getFullYear());
    if (sameMonth) return `${joinSpanish(dayNumbers)} de ${monthName(parts[0])}`;
    return records.map(record => prettyDate(record.date)).join(" · ");
  }
  function renderReport() {
    const selected = state.records.filter(record => state.reportDates.has(record.date)).sort((a, b) => a.date.localeCompare(b.date));
    if (!selected.length) return alert("Marca al menos un día del historial para generar el reporte.");
    $("reportDates").textContent = reportDateHeading(selected);
    $("reportManager").textContent = state.config.managerName;
    $("reportRows").innerHTML = selected.map(record => {
      const date = parseLocalDate(record.date);
      const list = record.notPreached
        ? `<ul class="report-territory-list"><li>${escapeHTML(record.reason)}</li></ul>`
        : `<ul class="report-territory-list">${record.territories.map(item => `<li>${escapeHTML(item.name)}</li>`).join("")}</ul>`;
      const percentages = record.notPreached
        ? `<ul class="report-percent-list"><li>—</li></ul>`
        : `<ul class="report-percent-list">${record.territories.map(item => `<li>${escapeHTML(item.percent || "100")}%</li>`).join("")}</ul>`;
      return `<tr><td><span class="report-date-number">${date.getDate()}</span><span class="report-date-month">DE ${monthName(date, true)}</span></td><td>${list}</td><td>${percentages}</td><td class="report-observation">${escapeHTML(record.observations || "—")}</td></tr>`;
    }).join("");
    showScreen("reportScreen");
  }
  function plainTextReport() {
    const selected = state.records.filter(record => state.reportDates.has(record.date)).sort((a, b) => a.date.localeCompare(b.date));
    return `REPORTE DE PREDICACIÓN\nFECHAS: ${reportDateHeading(selected)}\nASIGNADO A: ${state.config.managerName}\n\n${selected.map(record => {
      const date = parseLocalDate(record.date);
      const territories = record.notPreached
        ? `• ${record.reason}`
        : record.territories.map(item => `• ${item.name} — ${item.percent || "100"}%`).join("\n");
      return `${date.getDate()} DE ${monthName(date, true)}\n${territories}\nOBSERVACIONES: ${record.observations || "—"}`;
    }).join("\n\n")}`;
  }
  async function createReportImage() {
    if (typeof window.html2canvas !== "function") {
      alert("No se pudo cargar html2canvas. Conéctate una vez a internet y vuelve a abrir la app para guardar la herramienta offline.");
      throw new Error("html2canvas no disponible");
    }
    return window.html2canvas($("reportCard"), { scale: 3, backgroundColor: "#f4f7fa", useCORS: true, logging: false });
  }
  function canvasToBlob(canvas) {
    return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  }
  async function downloadReportImage() {
    try {
      const canvas = await createReportImage();
      const blob = await canvasToBlob(canvas);
      if (!blob) throw new Error("No se pudo crear el PNG");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `reporte-territorios-${dateToLocalString(new Date())}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      $("reportFeedback").textContent = "Imagen PNG preparada para guardar.";
    } catch (error) { console.error(error); $("reportFeedback").textContent = "No se pudo generar la imagen. Intenta nuevamente."; }
  }
  async function shareReportImage() {
    try {
      const canvas = await createReportImage();
      const blob = await canvasToBlob(canvas);
      if (!blob) throw new Error("No se pudo crear el PNG");
      const file = new File([blob], `reporte-territorios-${dateToLocalString(new Date())}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        await navigator.share({ files: [file], title: "Reporte de predicación", text: "Reporte de predicación de territorios" });
        $("reportFeedback").textContent = "Menú de compartir abierto.";
      } else {
        await downloadReportImage();
        $("reportFeedback").textContent = "Tu navegador no permite compartir archivos directamente. Se descargó el PNG.";
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error(error);
        $("reportFeedback").textContent = "No se pudo compartir. Prueba con Descargar PNG.";
      }
    }
  }

  // Eventos de la pantalla de configuración.
  $("setupForm").addEventListener("submit", saveConfig);
  fillCountSelect($("territoryCount"));
  $("territoryCount").addEventListener("change", () => renderTerritoryInputs($("territoryNameFields"), $("territoryCount").value));
  $("settingsTerritoryCount").addEventListener("change", () => renderTerritoryInputs($("settingsTerritoryNameFields"), $("settingsTerritoryCount").value));

  // Eventos del registro diario.
  $("recordForm").addEventListener("submit", saveRecord);
  $("territoryButtons").addEventListener("click", event => {
    const button = event.target.closest("[data-territory]");
    if (button) toggleTerritory(Number(button.dataset.territory));
  });
  $("selectedTerritories").addEventListener("change", event => {
    const select = event.target.closest("[data-percent]");
    if (!select) return;
    let value = select.value;
    if (value === "custom") {
      const current = state.selectedTerritories[select.dataset.percent].percent || "65";
      value = prompt("Escribe el porcentaje (del 1 al 100):", current === "100" ? "65" : current);
      if (value === null) {
        renderSelectedTerritories();
        return;
      }
      value = String(Math.max(1, Math.min(100, Number(value) || 100)));
    }
    state.selectedTerritories[select.dataset.percent].percent = value;
    renderSelectedTerritories();
  });
  $("selectedTerritories").addEventListener("click", event => {
    const button = event.target.closest("[data-remove]");
    if (button) { delete state.selectedTerritories[button.dataset.remove]; renderTerritoryButtons(); }
  });
  $("notPreached").addEventListener("change", () => {
    const checked = $("notPreached").checked;
    $("reasonWrap").classList.toggle("hidden", !checked);
    if (checked) { state.selectedTerritories = {}; renderTerritoryButtons(); }
  });
  $("recordDate").addEventListener("change", () => {
    const date = parseLocalDate($("recordDate").value);
    $("dateHint").textContent = `Día seleccionado: ${DAYS[weekdayIndex(date)]}.`;
  });
  $("suggestedDateButton").addEventListener("click", () => { $("recordDate").value = getSuggestedDate(); $("recordDate").dispatchEvent(new Event("change")); });
  $("clearFormButton").addEventListener("click", () => resetRecordForm(true));

  // Eventos del historial y reporte.
  $("historyList").addEventListener("change", event => {
    const checkbox = event.target.closest("[data-report-date]");
    if (!checkbox) return;
    checkbox.checked ? state.reportDates.add(checkbox.dataset.reportDate) : state.reportDates.delete(checkbox.dataset.reportDate);
    renderHistory();
  });
  $("historyList").addEventListener("click", event => {
    const selectMonth = event.target.closest("[data-select-month]");
    if (selectMonth) {
      event.stopPropagation();
      toggleMonthSelection(selectMonth.dataset.selectMonth);
      return;
    }
    const toggleMonth = event.target.closest("[data-toggle-month]");
    if (toggleMonth) {
      const key = toggleMonth.dataset.toggleMonth;
      state.openMonths.has(key) ? state.openMonths.delete(key) : state.openMonths.add(key);
      renderHistory();
      return;
    }
    const edit = event.target.closest("[data-edit]");
    const del = event.target.closest("[data-delete]");
    if (edit) editRecord(edit.dataset.edit);
    if (del) deleteRecord(del.dataset.delete);
  });
  $("selectAllButton").addEventListener("click", () => selectAll("all"));
  $("selectMonthButton").addEventListener("click", () => selectAll("month"));
  $("generateReportButton").addEventListener("click", renderReport);
  $("backToMainButton").addEventListener("click", () => { renderHistory(); showScreen("mainScreen"); });
  $("shareImageButton").addEventListener("click", shareReportImage);
  $("downloadImageButton").addEventListener("click", downloadReportImage);
  $("copyTextButton").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(plainTextReport());
      $("reportFeedback").textContent = "Resumen copiado al portapapeles.";
    } catch {
      const area = document.createElement("textarea");
      area.value = plainTextReport(); document.body.appendChild(area); area.select();
      document.execCommand("copy"); area.remove();
      $("reportFeedback").textContent = "Resumen copiado.";
    }
  });

  // Ajustes editables desde el engranaje.
  $("settingsButton").addEventListener("click", openSettings);
  $("closeSettingsButton").addEventListener("click", () => $("settingsDialog").close());
  $("cancelSettingsButton").addEventListener("click", () => $("settingsDialog").close());
  $("settingsForm").addEventListener("submit", saveSettings);

  // Estado de conexión informativo; la app no depende de estar conectada.
  function updateConnection() {
    const online = navigator.onLine;
    $("connectionStatus").innerHTML = `<i></i>${online ? "Disponible" : "Modo sin conexión"}`;
    $("connectionStatus").style.color = online ? "var(--green)" : "var(--blue)";
  }
  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  updateConnection();

  // Registrar Service Worker para cachear la aplicación y sus recursos.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(error => console.warn("SW no registrado:", error)));
  }

  loadData();
  if (state.config) openMain();
  else showSetup();
})();