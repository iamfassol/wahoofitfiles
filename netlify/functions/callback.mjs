import {
  clearStateCookie,
  getState,
  redirect,
  requiredEnv,
  sessionCookie,
} from "./_shared.mjs";

export async function handler(event) {
  try {
    const query = event.queryStringParameters || {};
    if (query.error) throw new Error(query.error_description || query.error);
    if (!query.code) throw new Error("Code OAuth absent.");
    if (!query.state || query.state !== getState(event)) {
      throw new Error("État OAuth invalide ou expiré. Recommence la connexion.");
    }

    const params = new URLSearchParams({
      client_id: requiredEnv("WAHOO_CLIENT_ID"),
      client_secret: requiredEnv("WAHOO_CLIENT_SECRET"),
      code: query.code,
      redirect_uri: requiredEnv("WAHOO_REDIRECT_URI"),
      grant_type: "authorization_code",
    });

    const response = await fetch("https://api.wahooligan.com/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error_description || data?.error || "Échec de l'échange du code OAuth.");
    }

    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + Number(data.expires_in || 7200) * 1000,
    };

    return redirect("/?connected=1", [sessionCookie(session), clearStateCookie()]);
  } catch (error) {
    return redirect(`/?error=${encodeURIComponent(error.message)}`, [clearStateCookie()]);
  }
}
