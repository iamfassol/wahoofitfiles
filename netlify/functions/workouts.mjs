import {
  getSession,
  json,
  refreshSession,
  sessionCookie,
  tokenExpired,
} from "./_shared.mjs";

function positiveInteger(value, fallback, max) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number) || number < 1) return fallback;
  return Math.min(number, max);
}

function retryAfterSeconds(response) {
  const raw = response.headers.get("retry-after");
  if (!raw) return 10;
  const seconds = Number.parseInt(raw, 10);
  if (Number.isFinite(seconds)) return Math.max(1, seconds);
  const date = Date.parse(raw);
  return Number.isNaN(date) ? 10 : Math.max(1, Math.ceil((date - Date.now()) / 1000));
}

export async function handler(event) {
  if (event.httpMethod !== "GET") return json(405, { error: "Méthode non autorisée." });

  let session = getSession(event);
  if (!session) return json(401, { error: "not_authenticated" });

  try {
    let refreshed = false;
    if (tokenExpired(session)) {
      session = await refreshSession(session);
      refreshed = true;
    }

    const query = event.queryStringParameters || {};
    const page = positiveInteger(query.page, 1, 100000);
    const perPage = positiveInteger(query.per_page, 30, 100);
    const url = new URL("https://api.wahooligan.com/v1/workouts");
    url.searchParams.set("page", String(page));
    url.searchParams.set("per_page", String(perPage));

    if (process.env.DEBUG === "true") console.log(`[workouts] GET ${url.pathname}${url.search}`);

    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${session.access_token}`,
        accept: "application/json",
      },
    });

    const data = await response.json().catch(() => ({}));
    const headers = refreshed ? { "set-cookie": sessionCookie(session) } : {};

    if (response.status === 401 || response.status === 403) {
      return json(401, { error: "session_expired" }, headers);
    }
    if (response.status === 429 || data?.error === "Too Many Requests") {
      const retryAfter = retryAfterSeconds(response);
      if (process.env.DEBUG === "true") console.warn(`[workouts] rate limited; retry-after=${retryAfter}s`);
      return json(429, { error: "Too Many Requests", retry_after: retryAfter }, {
        ...headers,
        "retry-after": String(retryAfter),
      });
    }
    if (!response.ok) {
      return json(response.status >= 400 && response.status < 600 ? response.status : 502, {
        error: data?.error || `Erreur Wahoo (${response.status}).`,
      }, headers);
    }

    return json(200, data, headers);
  } catch (error) {
    console.error("[workouts]", error);
    return json(500, { error: error.message || "Erreur interne." });
  }
}
