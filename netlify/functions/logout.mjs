import { clearSessionCookie, redirect } from "./_shared.mjs";

export async function handler() {
  return redirect("/", [clearSessionCookie()]);
}
