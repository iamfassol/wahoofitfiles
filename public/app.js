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

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Export annulé", "AbortError"));
    }, { once: true });
  });
}

function retryDelay(attempt, retryAfterSeconds = 0) {
  const backoff = [5, 10, 20, 30, 45, 60, 90, 120];
  return Math.max(retryAfterSeconds, backoff[Math.min(attempt, backoff.length - 1)]) * 1000;
}

async function fetchWithRateLimit(url, options = {}, context = "requête") {
  const maxAttempts = 12;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let response;
    try {
      // Une Function Netlify doit répondre rapidement. Un délai de 25 s évite une requête
      // bloquée indéfiniment si la plateforme coupe la Function en amont.
      const timeoutController = new AbortController();
      const timeout = setTimeout(() => timeoutController.abort(), 25_000);
      const combinedSignal = options.signal;
      if (combinedSignal?.aborted) throw new DOMException("Export annulé", "AbortError");
      const abortForwarder = () => timeoutController.abort();
      combinedSignal?.addEventListener("abort", abortForwarder, { once: true });

      try {
        response = await fetch(url, { ...options, signal: timeoutController.signal });
      } finally {
        clearTimeout(timeout);
        combinedSignal?.removeEventListener("abort", abortForwarder);
      }
    } catch (error) {
      if (options.signal?.aborted) throw new DOMException("Export annulé", "AbortError");
      if (attempt === maxAttempts - 1) {
        throw new Error(`${context} : la Function Netlify ne répond pas. Consultez ses logs.`);
      }
      const delay = retryDelay(attempt, 0);
      const seconds = Math.ceil(delay / 1000);
      progressLabel.textContent = "Réponse serveur indisponible — nouvelle tentative";
      progressDetail.textContent = `${context} : reprise dans ${seconds} seconde(s).`;
      await sleep(delay, options.signal);
      continue;
    }

    const clone = response.clone();
    const maybeJson = await clone.json().catch(() => null);
    const isRateLimit = response.status === 429 || maybeJson?.error === "Too Many Requests";

    if (!isRateLimit) return response;

    const headerSeconds = Number.parseInt(response.headers.get("retry-after") || "", 10);
    const bodySeconds = Number(maybeJson?.retry_after || 0);
    const retryAfter = Number.isFinite(headerSeconds) ? headerSeconds : bodySeconds;
    const delay = retryDelay(attempt, retryAfter);
    const seconds = Math.ceil(delay / 1000);
    progressLabel.textContent = "Limite Wahoo atteinte — pause automatique";
    progressDetail.textContent = `${context} : nouvelle tentative dans ${seconds} seconde(s) (${attempt + 1}/${maxAttempts}).`;
    await sleep(delay, options.signal);
  }

  throw new Error(`Wahoo limite toujours les requêtes après plusieurs tentatives (${context}). Réessayez plus tard.`);
}

async function getWorkoutsPage(targetPage, targetPerPage, signal) {
  const response = await fetchWithRateLimit(
    `/api/workouts?page=${targetPage}&per_page=${targetPerPage}`,
    { headers: { accept: "application/json" }, signal },
    `page ${targetPage} de l'historique`,
  );
  const data = await response.json().catch(() => ({}));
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
    await sleep(1500, signal);
    const data = await getWorkoutsPage(current, batchSize, signal);
    all.push(...(Array.isArray(data.workouts) ? data.workouts : []));
    progressCount.textContent = `${Math.min(all.length, expected)} / ${expected}`;
    progressBar.value = Math.min(all.length, expected);
  }
  return all;
}

async function fetchFit(workout, signal) {
  const base = fitBaseName(workout);
  const response = await fetchWithRateLimit(
    `/api/fit?id=${encodeURIComponent(workout.id)}&filename=${encodeURIComponent(base)}`,
    { headers: { accept: "application/vnd.ant.fit,application/octet-stream" }, signal },
    workout.name || `activité ${workout.id}`,
  );
  if (response.status === 404) return { status: "unavailable", workout };
  if (response.status === 401) throw new Error("SESSION_EXPIRED");
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    return { status: "error", workout, error: data.error || `HTTP ${response.status}` };
  }
  return {
    status: "ok",
    workout,
    file: {
      name: `${base}.fit`,
      data: new Uint8Array(await response.arrayBuffer()),
      date: workout.starts ? new Date(workout.starts) : new Date(),
    },
  };
}

function errorsFile(errors, unavailable) {
  const lines = [
    "Wahoo FIT Exporter — rapport d'export",
    `Date : ${new Date().toISOString()}`,
    "",
    `Erreurs techniques : ${errors.length}`,
    `FIT indisponibles : ${unavailable.length}`,
    "",
  ];
  for (const item of errors) lines.push(`ERREUR | activité ${item.workout.id} | ${item.workout.name || "sans nom"} | ${item.error}`);
  for (const item of unavailable) lines.push(`SANS FIT | activité ${item.workout.id} | ${item.workout.name || "sans nom"}`);
  return {
    name: "rapport-export.txt",
    data: new TextEncoder().encode(lines.join("\n")),
    date: new Date(),
  };
}

async function startExport() {
  exportController = new AbortController();
  const { signal } = exportController;
  exportAll.disabled = true;
  show(cancelExport);
  show(exportProgress);
  hide(message);
  progressBar.value = 0;
  progressDetail.textContent = "Une seule requête Wahoo est envoyée à la fois. L'export peut durer plusieurs minutes.";

  const files = [];
  const errors = [];
  const unavailable = [];

  try {
    const workouts = await fetchAllWorkouts(signal);
    if (!workouts.length) throw new Error("Aucune activité à exporter.");

    progressLabel.textContent = "Téléchargement séquentiel des fichiers FIT…";
    progressBar.max = workouts.length;
    progressBar.value = 0;
    progressCount.textContent = `0 / ${workouts.length}`;

    for (let index = 0; index < workouts.length; index += 1) {
      if (signal.aborted) throw new DOMException("Export annulé", "AbortError");
      const workout = workouts[index];
      progressLabel.textContent = "Téléchargement séquentiel des fichiers FIT…";
      progressDetail.textContent = workout.name || `Activité ${workout.id}`;

      const result = await fetchFit(workout, signal);
      if (result.status === "ok") files.push(result.file);
      else if (result.status === "unavailable") unavailable.push(result);
      else errors.push(result);

      progressBar.value = index + 1;
      progressCount.textContent = `${index + 1} / ${workouts.length}`;

      // L'appel au résumé d'activité consomme le quota Wahoo : temporisation volontaire.
      if (index < workouts.length - 1) await sleep(1500, signal);
    }

    if (!files.length) throw new Error("Aucun fichier FIT n'a pu être téléchargé.");

    files.push(errorsFile(errors, unavailable));
    progressLabel.textContent = "Création de l'archive ZIP…";
    progressDetail.textContent = `${files.length - 1} FIT à assembler.`;
    await sleep(50, signal);

    const zip = buildZip(files);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(zip, `wahoo-fit-export-${stamp}.zip`);
    progressLabel.textContent = "Export terminé";
    progressDetail.textContent = `${files.length - 1} FIT exporté(s), ${unavailable.length} sans FIT, ${errors.length} erreur(s).`;
    showMessage(`Archive créée : ${files.length - 1} FIT. Rapport inclus dans le ZIP.`, errors.length ? "info" : "success");
  } catch (error) {
    if (error.name === "AbortError") {
      if (files.length) {
        files.push(errorsFile(errors, unavailable));
        downloadBlob(buildZip(files), `wahoo-fit-export-partiel-${new Date().toISOString().slice(0, 10)}.zip`);
        showMessage(`Export annulé : archive partielle créée avec ${files.length - 1} FIT.`, "info");
      } else {
        showMessage("Export annulé.", "info");
      }
      progressLabel.textContent = "Export annulé";
    } else if (error.message === "SESSION_EXPIRED") {
      setAuthenticated(false);
      showMessage("La session Wahoo a expiré. Reconnectez-vous.", "error");
    } else {
      if (files.length) {
        errors.push({ workout: { id: "—", name: "arrêt global" }, error: error.message });
        files.push(errorsFile(errors, unavailable));
        downloadBlob(buildZip(files), `wahoo-fit-export-partiel-${new Date().toISOString().slice(0, 10)}.zip`);
      }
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
