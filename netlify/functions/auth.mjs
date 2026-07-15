import crypto from "node:crypto";
import { redirect, requiredEnv, stateCookie } from "./_shared.mjs";

export async function handler() {
  try {
    const state = crypto.randomBytes(24).toString("base64url");
    const params = new URLSearchParams({
      client_id: requiredEnv("WAHOO_CLIENT_ID"),
      redirect_uri: requiredEnv("WAHOO_REDIRECT_URI"),
      scope: "user_read workouts_read offline_data",
      response_type: "code",
      state,
    });

    return redirect(`https://api.wahooligan.com/oauth/authorize?${params}`, [stateCookie(state)]);
  } catch (error) {
    return redirect(`/?error=${encodeURIComponent(error.message)}`);
  }
}
