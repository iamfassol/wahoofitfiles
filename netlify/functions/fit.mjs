import {
  getSession,
  json,
  refreshSession,
  sessionCookie,
  tokenExpired,
} from "./_shared.mjs";

function safeId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function safeFilename(value, fallback) {
  const cleaned = String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return cleaned || fallback;
}

function quotaHeaders(response) {
  const names = ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset"];
  return Object.fromEntries(
    names.map((name) => [name, response.headers.get(name)]).filter(([, value]) => value != null),
  );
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

  const workoutId = safeId(event.queryStringParameters?.id);
  if (!workoutId) return json(400, { error: "Identifiant d'activité invalide." });

  let session = getSession(event);
  if (!session) return json(401, { error: "not_authenticated" });

  try {
    let refreshed = false;
    if (tokenExpired(session)) {
      session = await refreshSession(session);
      refreshed = true;
    }
    let sessionHeaders = refreshed ? { "set-cookie": sessionCookie(session) } : {};

    if (process.env.DEBUG === "true") console.log(`[fit] summary workout=${workoutId}`);

    // Pas de boucle d'attente dans la Function : Netlify pourrait la couper avant sa réponse.
    // Le navigateur reçoit immédiatement un 429 et attend hors de la Function.
    const summaryResponse = await fetch(
      `https://api.wahooligan.com/v1/workouts/${workoutId}`,
      {
        headers: {
          authorization: `Bearer ${session.access_token}`,
          accept: "application/json",
        },
      },
    );
    const workout = await summaryResponse.clone().json().catch(() => ({}));
    const summary = workout?.workout_summary || {};
    sessionHeaders = { ...sessionHeaders, ...quotaHeaders(summaryResponse) };
    if (summaryResponse.status === 401 || summaryResponse.status === 403) {
      return json(401, { error: "session_expired" }, sessionHeaders);
    }
    if (summaryResponse.status === 429 || summary?.error === "Too Many Requests") {
      const retryAfter = Number(summary?.retry_after) || retryAfterSeconds(summaryResponse);
      if (process.env.DEBUG === "true") console.warn(`[fit] rate limited workout=${workoutId}; retry-after=${retryAfter}s`);
      return json(429, { error: "Too Many Requests", retry_after: retryAfter }, {
        ...sessionHeaders,
        "retry-after": String(retryAfter),
      });
    }
    if (summaryResponse.status === 404 || !summary?.file?.url) {
      return json(404, { error: "fit_unavailable" }, sessionHeaders);
    }
    if (!summaryResponse.ok) {
      return json(summaryResponse.status >= 400 ? summaryResponse.status : 502, {
        error: summary?.error || `Erreur Wahoo (${summaryResponse.status}).`,
      }, sessionHeaders);
    }

    const fileUrl = new URL(summary.file.url);
    if (fileUrl.protocol !== "https:") throw new Error("URL FIT Wahoo non sécurisée.");

    const fileResponse = await fetch(fileUrl, { redirect: "follow" });
    if (!fileResponse.ok) {
      return json(fileResponse.status >= 400 ? fileResponse.status : 502, {
        error: `Téléchargement FIT impossible (${fileResponse.status}).`,
      }, sessionHeaders);
    }

    const bytes = Buffer.from(await fileResponse.arrayBuffer());
    const requestedName = event.queryStringParameters?.filename;
    const filename = `${safeFilename(requestedName, `wahoo-${workoutId}`)}.fit`;

    return {
      statusCode: 200,
      headers: {
        "content-type": fileResponse.headers.get("content-type") || "application/vnd.ant.fit",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
        ...sessionHeaders,
      },
      isBase64Encoded: true,
      body: bytes.toString("base64"),
    };
  } catch (error) {
    console.error(`[fit] workout=${workoutId}`, error);
    return json(500, { error: error.message || "Erreur interne." });
  }
}
