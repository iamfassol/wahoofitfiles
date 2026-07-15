const loggedOut = document.querySelector("#logged-out");
const loggedIn = document.querySelector("#logged-in");
const sessionActions = document.querySelector("#session-actions");
const message = document.querySelector("#message");
const loading = document.querySelector("#loading");
const table = document.querySelector("#workouts-table");
const body = document.querySelector("#workouts-body");
const empty = document.querySelector("#empty");
const count = document.querySelector("#count");
const pageLabel = document.querySelector("#page-label");
const previous = document.querySelector("#previous");
const next = document.querySelector("#next");
const perPageSelect = document.querySelector("#per-page");
const exportAll = document.querySelector("#export-all");
const cancelExport = document.querySelector("#cancel-export");
const exportProgress = document.querySelector("#export-progress");
const progressLabel = document.querySelector("#progress-label");
const progressCount = document.querySelector("#progress-count");
const progressBar = document.querySelector("#progress-bar");
const progressDetail = document.querySelector("#progress-detail");

let page = 1;
let perPage = Number(perPageSelect.value);
let total = 0;
let exportController = null;

function show(element) { element.classList.remove("hidden"); }
function hide(element) { element.classList.add("hidden"); }

function showMessage(text, type = "info") {
  message.textContent = text;
  message.dataset.type = type;
  show(message);
}

function duration(minutes) {
  const value = Number(minutes || 0);
  const hours = Math.floor(value / 60);
  const mins = Math.round(value % 60);
  return hours ? `${hours} h ${String(mins).padStart(2, "0")}` : `${mins} min`;
}

function workoutType(id) {
  return id ? `Type ${id}` : "—";
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function safePart(value, fallback = "activite") {
  const cleaned = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}

function fitBaseName(workout) {
  const date = workout.starts ? new Date(workout.starts) : new Date();
  const stamp = Number.isNaN(date.getTime())
    ? "date-inconnue"
    : date.toISOString().replace(/[:]/g, "-").replace(/\.\d{3}Z$/, "Z");
  return `${stamp}_${safePart(workout.name)}_${workout.id}`;
}

function renderRows(workouts) {
  body.replaceChildren();
  for (const workout of workouts) {
    const row = document.createElement("tr");
    const values = [
      formatDate(workout.starts),
      workout.name || "Activité sans nom",
      duration(workout.minutes),
      workoutType(workout.workout_type_id),
    ];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
}

function setAuthenticated(authenticated) {
  if (authenticated) {
    hide(loggedOut);
    show(loggedIn);
    sessionActions.innerHTML = '<a class="button secondary" href="/api/logout">Se déconnecter</a>';
  } else {
    show(loggedOut);
    hide(loggedIn);
    sessionActions.replaceChildren();
  }
}

async function getWorkoutsPage(targetPage, targetPerPage, signal) {
  const response = await fetch(`/api/workouts?page=${targetPage}&per_page=${targetPerPage}`, {
    headers: { accept: "application/json" },
    signal,
  });
  const data = await response.json();
  if (response.status === 401) throw new Error("SESSION_EXPIRED");
  if (!response.ok) throw new Error(data.error || "Impossible de charger les activités.");
  return data;
}

async function loadWorkouts() {
  show(loading);
  hide(table);
  hide(empty);
  previous.disabled = true;
  next.disabled = true;

  try {
    const data = await getWorkoutsPage(page, perPage);
    setAuthenticated(true);
    total = Number(data.total || 0);
    const workouts = Array.isArray(data.workouts) ? data.workouts : [];
    count.textContent = total.toLocaleString("fr-FR");
    pageLabel.textContent = `Page ${page} sur ${Math.max(1, Math.ceil(total / perPage))}`;
    renderRows(workouts);
    exportAll.disabled = total === 0;

    if (workouts.length) show(table);
    else show(empty);

    previous.disabled = page <= 1;
    next.disabled = page * perPage >= total;
  } catch (error) {
    if (error.message === "SESSION_EXPIRED") {
      setAuthenticated(false);
      showMessage("La session Wahoo a expiré. Reconnectez-vous.", "error");
    } else {
      setAuthenticated(true);
      showMessage(error.message, "error");
    }
  } finally {
    hide(loading);
  }
}

// ZIP non compressé (méthode STORE), suffisant pour des FIT déjà compacts.
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff]);
}

function u32(value) {
  return new Uint8Array([
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  ]);
}

function concat(parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

function buildZip(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = file.data;
    const crc = crc32(data);
    const stamp = dosDateTime(file.date || new Date());
    const localHeader = concat([
      u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(stamp.time), u16(stamp.date),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), name,
    ]);
    localParts.push(localHeader, data);

    const centralHeader = concat([
      u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(stamp.time), u16(stamp.date),
      u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0),
      u16(0), u32(0), u32(localOffset), name,
    ]);
    centralParts.push(centralHeader);
    localOffset += localHeader.length + data.length;
  }

  const central = concat(centralParts);
  const end = concat([
    u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
    u32(central.length), u32(localOffset), u16(0),
  ]);
  return new Blob([...localParts, central, end], { type: "application/zip" });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function fetchAllWorkouts(signal) {
  const batchSize = 100;
  const first = await getWorkoutsPage(1, batchSize, signal);
  const all = Array.isArray(first.workouts) ? [...first.workouts] : [];
  const expected = Number(first.total || all.length);
  const pages = Math.ceil(expected / batchSize);

  progressLabel.textContent = "Récupération de l'historique…";
  progressCount.textContent = `${all.length} / ${expected}`;
  progressBar.max = Math.max(1, expected);
  progressBar.value = all.length;

  for (let current = 2; current <= pages; current += 1) {
    const data = await getWorkoutsPage(current, batchSize, signal);
    all.push(...(Array.isArray(data.workouts) ? data.workouts : []));
    progressCount.textContent = `${Math.min(all.length, expected)} / ${expected}`;
    progressBar.value = Math.min(all.length, expected);
  }
  return all;
}

async function fetchFit(workout, signal) {
  const base = fitBaseName(workout);
  const response = await fetch(`/api/fit?id=${encodeURIComponent(workout.id)}&filename=${encodeURIComponent(base)}`, {
    headers: { accept: "application/vnd.ant.fit,application/octet-stream" },
    signal,
  });
  if (response.status === 404) return null;
  if (response.status === 401) throw new Error("SESSION_EXPIRED");
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Erreur lors du téléchargement de l'activité ${workout.id}.`);
  }
  return {
    name: `${base}.fit`,
    data: new Uint8Array(await response.arrayBuffer()),
    date: workout.starts ? new Date(workout.starts) : new Date(),
  };
}

async function runPool(items, concurrency, worker, onProgress, signal) {
  let cursor = 0;
  let done = 0;
  const results = new Array(items.length);

  async function runner() {
    while (true) {
      if (signal.aborted) throw new DOMException("Export annulé", "AbortError");
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], signal);
      done += 1;
      onProgress(done, items.length, items[index]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runner()));
  return results;
}

async function startExport() {
  exportController = new AbortController();
  const { signal } = exportController;
  exportAll.disabled = true;
  show(cancelExport);
  show(exportProgress);
  hide(message);
  progressBar.value = 0;
  progressDetail.textContent = "Cette opération peut prendre plusieurs minutes.";

  try {
    const workouts = await fetchAllWorkouts(signal);
    if (!workouts.length) throw new Error("Aucune activité à exporter.");

    progressLabel.textContent = "Téléchargement des fichiers FIT…";
    progressBar.max = workouts.length;
    progressBar.value = 0;
    progressCount.textContent = `0 / ${workouts.length}`;

    const downloaded = await runPool(
      workouts,
      3,
      fetchFit,
      (done, max, workout) => {
        progressBar.value = done;
        progressCount.textContent = `${done} / ${max}`;
        progressDetail.textContent = workout.name || `Activité ${workout.id}`;
      },
      signal,
    );

    const files = downloaded.filter(Boolean);
    const skipped = workouts.length - files.length;
    if (!files.length) throw new Error("Aucun fichier FIT n'est disponible dans cet historique.");

    progressLabel.textContent = "Création de l'archive ZIP…";
    progressDetail.textContent = `${files.length} fichier(s) à assembler.`;
    await new Promise((resolve) => setTimeout(resolve, 50));

    const zip = buildZip(files);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(zip, `wahoo-fit-export-${stamp}.zip`);
    progressLabel.textContent = "Export terminé";
    progressDetail.textContent = `${files.length} FIT exporté(s)${skipped ? `, ${skipped} activité(s) sans FIT ignorée(s)` : ""}.`;
    showMessage(`Archive créée : ${files.length} fichier(s) FIT${skipped ? ` ; ${skipped} activité(s) ignorée(s)` : ""}.`, "success");
  } catch (error) {
    if (error.name === "AbortError") {
      showMessage("Export annulé.", "info");
      progressLabel.textContent = "Export annulé";
    } else if (error.message === "SESSION_EXPIRED") {
      setAuthenticated(false);
      showMessage("La session Wahoo a expiré. Reconnectez-vous.", "error");
    } else {
      showMessage(error.message, "error");
      progressLabel.textContent = "Échec de l'export";
    }
  } finally {
    exportController = null;
    hide(cancelExport);
    exportAll.disabled = total === 0;
  }
}

previous.addEventListener("click", () => {
  if (page > 1) {
    page -= 1;
    loadWorkouts();
  }
});

next.addEventListener("click", () => {
  if (page * perPage < total) {
    page += 1;
    loadWorkouts();
  }
});

perPageSelect.addEventListener("change", () => {
  perPage = Number(perPageSelect.value);
  page = 1;
  loadWorkouts();
});

exportAll.addEventListener("click", startExport);
cancelExport.addEventListener("click", () => exportController?.abort());

const params = new URLSearchParams(location.search);
if (params.get("error")) showMessage(params.get("error"), "error");
if (params.get("connected")) {
  showMessage("Compte Wahoo connecté avec succès.", "success");
  history.replaceState({}, "", "/");
}

loadWorkouts();
