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

    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${session.access_token}`,
        accept: "application/json",
      },
    });

    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      return json(401, { error: "session_expired" });
    }
    if (!response.ok) {
      throw new Error(data?.error || `Erreur Wahoo (${response.status}).`);
    }

    const headers = refreshed ? { "set-cookie": sessionCookie(session) } : {};
    return json(200, data, headers);
  } catch (error) {
    return json(500, { error: error.message || "Erreur interne." });
  }
}
