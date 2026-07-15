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

let page = 1;
let perPage = Number(perPageSelect.value);
let total = 0;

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

async function loadWorkouts() {
  show(loading);
  hide(table);
  hide(empty);
  previous.disabled = true;
  next.disabled = true;

  try {
    const response = await fetch(`/api/workouts?page=${page}&per_page=${perPage}`, {
      headers: { accept: "application/json" },
    });
    const data = await response.json();

    if (response.status === 401) {
      setAuthenticated(false);
      if (data.error === "session_expired") {
        showMessage("La session Wahoo a expiré. Reconnectez-vous.", "error");
      }
      return;
    }
    if (!response.ok) throw new Error(data.error || "Impossible de charger les activités.");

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
    setAuthenticated(true);
    showMessage(error.message, "error");
  } finally {
    hide(loading);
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

const params = new URLSearchParams(location.search);
if (params.get("error")) showMessage(params.get("error"), "error");
if (params.get("connected")) {
  showMessage("Compte Wahoo connecté avec succès.", "success");
  history.replaceState({}, "", "/");
}

loadWorkouts();
