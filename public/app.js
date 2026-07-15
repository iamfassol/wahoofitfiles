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
const retryLoad = document.querySelector("#retry-load");
const loadActivitiesButton = document.querySelector("#load-activities");
const quota = document.querySelector("#quota");

let page = 1;
let perPage = Number(perPageSelect.value);
let total = 0;
let loadingPage = false;

function show(element) { element.classList.remove("hidden"); }
function hide(element) { element.classList.add("hidden"); }

function showMessage(text, type = "info") {
  message.textContent = text;
  message.dataset.type = type;
  show(message);
}


function updateQuota(response) {
  const limit = response.headers.get("x-ratelimit-limit");
  const remaining = response.headers.get("x-ratelimit-remaining");
  const reset = response.headers.get("x-ratelimit-reset");
  const parts = [];
  if (remaining) parts.push(`Requêtes restantes (jour, heure, 5 min) : ${remaining}`);
  if (limit) parts.push(`Limites : ${limit}`);
  if (reset && Number(reset) > 0) parts.push(`Réinitialisation dans ${reset} s`);
  quota.textContent = parts.join(" · ");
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
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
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

async function downloadFit(workout, button, status) {
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Téléchargement…";
  status.textContent = "";

  try {
    const filename = fitBaseName(workout);
    const response = await fetch(
      `/api/fit?id=${encodeURIComponent(workout.id)}&filename=${encodeURIComponent(filename)}`,
      { headers: { accept: "application/vnd.ant.fit,application/octet-stream" } },
    );

    updateQuota(response);

    if (response.status === 401) {
      setAuthenticated(false);
      throw new Error("La session Wahoo a expiré. Reconnectez-vous.");
    }

    if (response.status === 429) {
      const data = await response.json().catch(() => ({}));
      const seconds = Number(data.retry_after || response.headers.get("retry-after") || 10);
      throw new Error(`Limite Wahoo atteinte. Attendez ${seconds} seconde(s), puis recliquez.`);
    }

    if (response.status === 404) {
      throw new Error("Aucun fichier FIT disponible pour cette activité.");
    }

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Téléchargement impossible (HTTP ${response.status}).`);
    }

    const blob = await response.blob();
    downloadBlob(blob, `${filename}.fit`);
    status.textContent = "Téléchargé";
    status.dataset.type = "success";
  } catch (error) {
    status.textContent = error.message;
    status.dataset.type = "error";
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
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

    const actionCell = document.createElement("td");
    actionCell.className = "download-cell";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "button primary compact";
    button.textContent = "Télécharger le FIT";

    const status = document.createElement("span");
    status.className = "download-status";
    status.setAttribute("aria-live", "polite");

    button.addEventListener("click", () => downloadFit(workout, button, status));
    actionCell.append(button, status);
    row.appendChild(actionCell);
    body.appendChild(row);
  }
}

async function getWorkoutsPage(targetPage, targetPerPage) {
  const cacheKey = `wahoo-workouts-${targetPage}-${targetPerPage}`;
  const cached = sessionStorage.getItem(cacheKey);
  if (cached) return JSON.parse(cached);

  const response = await fetch(`/api/workouts?page=${targetPage}&per_page=${targetPerPage}`, {
    headers: { accept: "application/json" },
  });
  updateQuota(response);
  const data = await response.json().catch(() => ({}));

  if (response.status === 401) throw new Error("SESSION_EXPIRED");
  if (response.status === 429 || data.error === "Too Many Requests") {
    const seconds = Number(
      response.headers.get("x-ratelimit-reset") ||
      data.retry_after ||
      response.headers.get("retry-after") ||
      10,
    );
    const error = new Error(
      `Wahoo limite temporairement les requêtes. Attendez ${seconds} seconde(s), puis cliquez sur « Réessayer ».`,
    );
    error.code = "RATE_LIMIT";
    throw error;
  }
  if (!response.ok) throw new Error(data.error || "Impossible de charger les activités.");
  sessionStorage.setItem(cacheKey, JSON.stringify(data));
  return data;
}

async function loadWorkouts() {
  if (loadingPage) return;
  loadingPage = true;
  show(loading);
  hide(table);
  hide(empty);
  hide(retryLoad);
  hide(message);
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
      show(retryLoad);
    }
  } finally {
    hide(loading);
    loadingPage = false;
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
  sessionStorage.clear();
});

retryLoad.addEventListener("click", loadWorkouts);
loadActivitiesButton.addEventListener("click", loadWorkouts);

async function initializeSession() {
  try {
    // Cet appel vérifie uniquement le cookie de session sur Netlify.
    // Il ne contacte pas Wahoo et ne consomme donc aucun quota Wahoo.
    const response = await fetch("/api/session", {
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    setAuthenticated(Boolean(data.authenticated));
  } catch {
    setAuthenticated(false);
    showMessage("Impossible de vérifier la session. Rechargez la page.", "error");
  }
}

const params = new URLSearchParams(location.search);
if (params.get("error")) showMessage(params.get("error"), "error");
if (params.get("connected")) {
  showMessage("Compte Wahoo connecté avec succès.", "success");
  history.replaceState({}, "", "/");
}

initializeSession();

// Aucun chargement automatique des activités : évite de consommer le quota Wahoo à chaque ouverture.
