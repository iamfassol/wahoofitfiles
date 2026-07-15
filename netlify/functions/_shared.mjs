import crypto from "node:crypto";

const COOKIE_NAME = "wahoo_session";
const STATE_COOKIE_NAME = "wahoo_oauth_state";

export function json(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

export function redirect(location, cookies = []) {
  return {
    statusCode: 302,
    multiValueHeaders: cookies.length ? { "set-cookie": cookies } : undefined,
    headers: {
      location,
      "cache-control": "no-store",
    },
    body: "",
  };
}

export function parseCookies(event) {
  const raw = event.headers?.cookie || event.headers?.Cookie || "";
  return Object.fromEntries(
    raw
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf("=");
        return index === -1
          ? [part, ""]
          : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
      }),
  );
}

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function sessionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET doit contenir au moins 32 caractères.");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptSession(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", sessionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [base64url(iv), base64url(tag), base64url(ciphertext)].join(".");
}

export function decryptSession(value) {
  if (!value) return null;
  try {
    const [ivPart, tagPart, dataPart] = value.split(".");
    if (!ivPart || !tagPart || !dataPart) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      sessionKey(),
      Buffer.from(ivPart, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(dataPart, "base64url")),
      decipher.final(),
    ]);
    return JSON.parse(plaintext.toString("utf8"));
  } catch {
    return null;
  }
}

function secureCookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function sessionCookie(session) {
  return secureCookie(COOKIE_NAME, encryptSession(session), 60 * 60 * 24 * 30);
}

export function stateCookie(state) {
  return secureCookie(STATE_COOKIE_NAME, state, 10 * 60);
}

export function clearSessionCookie() {
  return secureCookie(COOKIE_NAME, "", 0);
}

export function clearStateCookie() {
  return secureCookie(STATE_COOKIE_NAME, "", 0);
}

export function getSession(event) {
  return decryptSession(parseCookies(event)[COOKIE_NAME]);
}

export function getState(event) {
  return parseCookies(event)[STATE_COOKIE_NAME] || null;
}

export function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variable d'environnement manquante : ${name}`);
  return value;
}

export function tokenExpired(session) {
  return !session?.expires_at || Date.now() >= session.expires_at - 60_000;
}

export async function refreshSession(session) {
  const clientId = requiredEnv("WAHOO_CLIENT_ID");
  const clientSecret = requiredEnv("WAHOO_CLIENT_SECRET");
  if (!session?.refresh_token) throw new Error("Aucun refresh token disponible.");

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
    refresh_token: session.refresh_token,
  });

  const response = await fetch("https://api.wahooligan.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: params,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error_description || data?.error || "Échec du renouvellement OAuth Wahoo.");
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || session.refresh_token,
    expires_at: Date.now() + Number(data.expires_in || 7200) * 1000,
  };
}


function parseRetryAfter(response, body = {}) {
  const raw = response.headers.get("retry-after");
  if (raw) {
    const seconds = Number.parseInt(raw, 10);
    if (Number.isFinite(seconds)) return Math.max(1, seconds);
    const date = Date.parse(raw);
    if (!Number.isNaN(date)) return Math.max(1, Math.ceil((date - Date.now()) / 1000));
  }
  const bodySeconds = Number(body?.retry_after);
  return Number.isFinite(bodySeconds) && bodySeconds > 0 ? bodySeconds : 10;
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function wahooFetchWithRetry(url, options = {}, config = {}) {
  const {
    label = "Wahoo API",
    maxAttempts = 6,
    maxDelaySeconds = 60,
  } = config;

  let lastResponse = null;
  let lastBody = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const response = await fetch(url, options);
    const body = await response.clone().json().catch(() => null);
    const rateLimited = response.status === 429 || body?.error === "Too Many Requests";

    if (!rateLimited) return { response, body };

    lastResponse = response;
    lastBody = body;
    const retryAfter = parseRetryAfter(response, body);
    const exponential = Math.min(maxDelaySeconds, 5 * (2 ** attempt));
    const delaySeconds = Math.max(retryAfter, exponential);

    console.warn(`[${label}] rate limited; attempt=${attempt + 1}/${maxAttempts}; wait=${delaySeconds}s`);

    if (attempt < maxAttempts - 1) await wait(delaySeconds * 1000);
  }

  return { response: lastResponse, body: lastBody };
}
