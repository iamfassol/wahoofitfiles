import { getSession, json } from "./_shared.mjs";

export async function handler(event) {
  if (event.httpMethod !== "GET") {
    return json(405, { error: "Méthode non autorisée." });
  }

  // Vérification locale du cookie chiffré uniquement : aucun appel à l'API Wahoo.
  const session = getSession(event);
  return json(200, { authenticated: Boolean(session) });
}
