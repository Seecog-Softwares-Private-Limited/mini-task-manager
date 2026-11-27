// Sign in with Corporate360 (Seecog's account hub). Corporate360's dashboard opens /sso/c360/start for a company.
// This tab starts a code flow with PKCE: state, nonce and verifier stay in this tab's sessionStorage, so the answer
// can only be used in the tab that asked. Corporate360 sends the browser back to /sso/c360/callback with a code,
// which the API trades for its own sign-in (POST /auth/c360). No token ever travels in a page address.
// The first time a company's owner opens OpsPick, the API may ask first whether to connect a workspace they already
// run here (needsChoice); the callback page asks them and sends the answer (POST /auth/c360/choose).
import { config } from "@/config/env";

const KEY = "opspick_c360";

type Options = { enabled: boolean; issuer: string | null; clientId: string | null };
type Saved = { state: string; nonce: string; verifier: string; path: string; company: string };

const random = (bytes = 32) => {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return base64url(a);
};
function base64url(bytes: Uint8Array) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const callbackUrl = () => `${window.location.origin}/sso/c360/callback`;

/**
 * The page asked for, as a path inside this app's dashboard: only the path of the address is used (Corporate360
 * names OpsPick by its public address), so it can never lead to another site.
 */
export function safePath(target: string | null): string {
  if (!target) return "";
  try {
    const u = new URL(target, window.location.origin);
    const path = `${u.pathname}${u.search}`;
    return /^\/dashboard(\/|\?|$)/.test(path) && !path.includes("..") ? path : "";
  } catch {
    return "";
  }
}

/** Where to send the browser to sign in with Corporate360, or an error message. */
export async function startC360(params: URLSearchParams): Promise<{ url?: string; error?: string }> {
  const res = await fetch(`${config.apiBaseUrl}/auth/c360/options`);
  const options = (await res.json().catch(() => ({}))) as Options;
  if (!res.ok || !options.enabled || !options.issuer || !options.clientId) return { error: "Corporate360 sign-in is not set up for OpsPick yet." };
  // Third-party initiated login: only ever start a sign-in with our own Corporate360.
  const iss = params.get("iss");
  if (iss && iss.replace(/\/$/, "") !== options.issuer) return { error: "Unknown sign-in service." };

  const saved: Saved = {
    state: random(16),
    nonce: random(16),
    verifier: random(32),
    path: safePath(params.get("target_link_uri")),
    company: (params.get("company") ?? "").slice(0, 64),
  };
  sessionStorage.setItem(KEY, JSON.stringify(saved));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(saved.verifier))));
  const url = new URL(`${options.issuer}/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: callbackUrl(),
    response_type: "code",
    scope: "openid email profile",
    state: saved.state,
    nonce: saved.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(params.get("company") ? { company: params.get("company")! } : {}),
    ...(params.get("login_hint") ? { login_hint: params.get("login_hint")! } : {}),
  }).toString();
  return { url: url.toString() };
}

export type C360SignIn = { accessToken: string; organizationId: string; path: string };
/** The owner already runs one or more OpsPick workspaces: which one to connect, or a new one. */
export type C360Choice = {
  needsChoice: true;
  choiceToken: string;
  company: { id: string; name: string };
  candidates: Array<{ id: string; name: string }>;
  path: string;
};
export type C360Failure = { error: string; cancelled?: boolean; companyId?: string };

/** The company's Corporate360 dashboard (or Corporate360 itself), for "back to Corporate360". */
export async function corporate360Url(companyId?: string | null): Promise<string | null> {
  try {
    const res = await fetch(`${config.apiBaseUrl}/auth/c360/options`);
    const options = (await res.json().catch(() => ({}))) as Options;
    if (!res.ok || !options.issuer) return null;
    return companyId ? `${options.issuer}/c/${encodeURIComponent(companyId)}` : options.issuer;
  } catch {
    return null;
  }
}

const messageOf = (body: { message?: string | string[] }) => (Array.isArray(body.message) ? body.message[0] : body.message);

/** Finish on the callback page: check the state, then let the API trade the code. */
export async function finishC360(params: URLSearchParams): Promise<C360SignIn | C360Choice | C360Failure> {
  let saved: Partial<Saved> = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
  } catch {
    /* treated as expired */
  }
  sessionStorage.removeItem(KEY);
  const code = params.get("code");
  const companyId = saved.company || undefined;
  if (!code) return { error: "Sign-in was cancelled.", cancelled: true, companyId };
  if (!saved.state || saved.state !== params.get("state") || !saved.verifier || !saved.nonce) {
    return { error: "Sign-in expired. Open OpsPick again from your Corporate360 dashboard.", companyId };
  }
  const res = await fetch(`${config.apiBaseUrl}/auth/c360`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, codeVerifier: saved.verifier, nonce: saved.nonce, redirectUri: callbackUrl(), iss: params.get("iss") ?? undefined }),
  });
  const body = (await res.json().catch(() => ({}))) as Partial<Omit<C360Choice, "path">> & {
    accessToken?: string;
    organizationId?: string;
    message?: string | string[];
  };
  if (res.ok && body.needsChoice && body.choiceToken && body.company && body.candidates?.length) {
    return { needsChoice: true, choiceToken: body.choiceToken, company: body.company, candidates: body.candidates, path: saved.path ?? "" };
  }
  if (!res.ok || !body.accessToken || !body.organizationId) {
    return { error: messageOf(body) || "Corporate360 did not confirm your sign-in. Open OpsPick again from your dashboard.", companyId };
  }
  return { accessToken: body.accessToken, organizationId: body.organizationId, path: saved.path ?? "" };
}

/** Send the owner's answer: connect the workspace chosen, or create a new one for the company. */
export async function chooseC360(
  choice: C360Choice,
  answer: { choice: "connect"; organizationId: string } | { choice: "new" }
): Promise<C360SignIn | C360Failure> {
  const res = await fetch(`${config.apiBaseUrl}/auth/c360/choose`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ choiceToken: choice.choiceToken, ...answer }),
  });
  const body = (await res.json().catch(() => ({}))) as { accessToken?: string; organizationId?: string; message?: string | string[] };
  if (!res.ok || !body.accessToken || !body.organizationId) {
    return { error: messageOf(body) || "OpsPick could not finish setting up. Open it again from Corporate360.", companyId: choice.company.id };
  }
  return { accessToken: body.accessToken, organizationId: body.organizationId, path: choice.path };
}
