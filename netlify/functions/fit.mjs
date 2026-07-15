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

    const summaryResponse = await fetch(
      `https://api.wahooligan.com/v1/workouts/${workoutId}/workout_summary`,
      {
        headers: {
          authorization: `Bearer ${session.access_token}`,
          accept: "application/json",
        },
      },
    );

    const summary = await summaryResponse.json().catch(() => ({}));
    if (summaryResponse.status === 401 || summaryResponse.status === 403) {
      return json(401, { error: "session_expired" });
    }
    if (summaryResponse.status === 404 || !summary?.file?.url) {
      return json(404, { error: "fit_unavailable" });
    }
    if (!summaryResponse.ok) {
      throw new Error(summary?.error || `Erreur Wahoo (${summaryResponse.status}).`);
    }

    const fileUrl = new URL(summary.file.url);
    if (fileUrl.protocol !== "https:") {
      throw new Error("URL FIT Wahoo non sécurisée.");
    }

    const fileResponse = await fetch(fileUrl, { redirect: "follow" });
    if (!fileResponse.ok) {
      throw new Error(`Téléchargement FIT impossible (${fileResponse.status}).`);
    }

    const bytes = Buffer.from(await fileResponse.arrayBuffer());
    const requestedName = event.queryStringParameters?.filename;
    const filename = `${safeFilename(requestedName, `wahoo-${workoutId}`)}.fit`;

    const headers = {
      "content-type": fileResponse.headers.get("content-type") || "application/vnd.ant.fit",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    };
    if (refreshed) headers["set-cookie"] = sessionCookie(session);

    return {
      statusCode: 200,
      headers,
      isBase64Encoded: true,
      body: bytes.toString("base64"),
    };
  } catch (error) {
    return json(500, { error: error.message || "Erreur interne." });
  }
}
