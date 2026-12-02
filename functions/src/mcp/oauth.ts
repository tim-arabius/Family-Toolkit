/**
 * A small OAuth 2.1 authorization server so Claude can connect to Toolbox as you.
 *
 *   GET  /.well-known/oauth-protected-resource[/mcp]   which server issues tokens for /mcp
 *   GET  /.well-known/oauth-authorization-server       endpoints and capabilities
 *   POST /oauth/register                               dynamic client registration (RFC 7591)
 *   GET  /oauth/authorize                              → the app's /connect page (Google sign-in + consent)
 *   POST /oauth/token                                  code (PKCE S256) → tokens; refresh with rotation
 *
 * Sign-in itself is Firebase Auth in the web app: /connect calls the `mcpConsent` callable, which
 * checks the allowlist and returns the redirect with a one-time code. Tokens are random strings
 * stored only as SHA-256 hashes in server-only collections (no client rules match them).
 * Each connection is a grant at users/{uid}/mcpGrants/{grantId}; deleting it (Disconnect in
 * Settings) invalidates its tokens at once.
 */
import { createHash, randomBytes } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import type { Request, Response } from "express";
import type { McpConsentRequest, McpConsentResponse } from "@toolbox/shared";
import { isApprovedEmail, requireApproved } from "../travel.js";

export const ACCESS_TTL_MS = 60 * 60_000;
const REFRESH_TTL_MS = 90 * 86_400_000;
const CODE_TTL_MS = 5 * 60_000;
const REQUEST_TTL_MS = 15 * 60_000;
export const SCOPE = "toolbox";

const db = () => getFirestore();
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const token = (bytes = 32) => randomBytes(bytes).toString("base64url");

/** Where this server is reached (Hosting forwards the public host). */
export function baseUrl(req: Request): string {
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "").split(",")[0]!.trim();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}

/** Claude's hosted apps, and Claude Code's loopback callback on any port. */
export function allowedRedirect(uri: string): boolean {
  if (uri === "https://claude.ai/api/mcp/auth_callback" || uri === "https://claude.com/api/mcp/auth_callback")
    return true;
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") && !u.hash;
  } catch {
    return false;
  }
}

/** Loopback redirects match whatever port the client picked at authorize time. */
function redirectMatches(registered: string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  try {
    const u = new URL(uri);
    if (u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return false;
    return registered.some((r) => {
      const x = new URL(r);
      return (x.hostname === "localhost" || x.hostname === "127.0.0.1") && x.pathname === u.pathname;
    });
  } catch {
    return false;
  }
}

const json = (res: Response, status: number, body: unknown) =>
  res.status(status).set("Cache-Control", "no-store").json(body);
const oauthError = (res: Response, status: number, error: string, description?: string) =>
  json(res, status, { error, ...(description ? { error_description: description } : {}) });

// ---- Metadata -------------------------------------------------------------------------------

export function protectedResourceMetadata(req: Request, res: Response) {
  const base = baseUrl(req);
  json(res, 200, {
    resource: `${base}/mcp`,
    authorization_servers: [base],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Toolbox",
  });
}

export function authorizationServerMetadata(req: Request, res: Response) {
  const base = baseUrl(req);
  json(res, 200, {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  });
}

// ---- Registration ---------------------------------------------------------------------------

export async function register(req: Request, res: Response) {
  const body = (req.body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || !uris.every(allowedRedirect))
    return oauthError(res, 400, "invalid_redirect_uri", "Only Claude can connect to Toolbox.");
  const clientId = token(18);
  const name = String(body.client_name ?? "Claude").slice(0, 60) || "Claude";
  const now = Date.now();
  await db().doc(`oauthClients/${clientId}`).set({ name, redirectUris: uris, createdAt: now });
  json(res, 201, {
    client_id: clientId,
    client_id_issued_at: Math.floor(now / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
}

// ---- Authorize: validate, then hand over to the app's /connect page --------------------------

const page = (res: Response, status: number, text: string) =>
  res
    .status(status)
    .set("Content-Type", "text/html; charset=utf-8")
    .send(
      `<!doctype html><meta name="viewport" content="width=device-width"><body style="font:16px system-ui;background:#060912;color:#f5f7fb;padding:32px"><h1 style="font-size:20px">Can't connect to Toolbox</h1><p>${text}</p></body>`,
    );

export async function authorize(req: Request, res: Response) {
  const q = req.query as Record<string, string | undefined>;
  const clientId = q.client_id ?? "";
  const redirectUri = q.redirect_uri ?? "";
  const client = clientId ? await db().doc(`oauthClients/${clientId}`).get() : null;
  if (!client?.exists) return page(res, 400, "Unknown app. Remove the connector in Claude and add it again.");
  const registered = (client.get("redirectUris") as string[]) ?? [];
  if (!redirectUri || !redirectMatches(registered, redirectUri)) return page(res, 400, "That return address isn't allowed.");
  // From here on, errors go back to the app that asked.
  const back = (error: string) => {
    const u = new URL(redirectUri);
    u.searchParams.set("error", error);
    if (q.state) u.searchParams.set("state", q.state);
    res.redirect(302, u.toString());
  };
  if (q.response_type !== "code") return back("unsupported_response_type");
  if (!q.code_challenge || q.code_challenge_method !== "S256") return back("invalid_request");
  const id = token(18);
  const now = Date.now();
  await db()
    .doc(`oauthRequests/${id}`)
    .set({
      clientId,
      clientName: client.get("name") ?? "Claude",
      redirectUri,
      state: q.state ?? null,
      codeChallenge: q.code_challenge,
      createdAt: now,
      expiresAt: now + REQUEST_TTL_MS,
    });
  res.redirect(302, `${baseUrl(req)}/connect?r=${id}`);
}

/**
 * Callable from /connect: "info" shows who's asking; "allow" creates the grant and a one-time code;
 * "deny" sends Claude away. Either answer returns the URL to send the browser to.
 */
export const mcpConsent = onCall<McpConsentRequest, Promise<McpConsentResponse>>(async (req) => {
  await requireApproved(req.auth);
  const uid = req.auth!.uid;
  const id = String(req.data?.requestId ?? "");
  const ref = db().doc(`oauthRequests/${id}`);
  const snap = id ? await ref.get() : null;
  if (!snap?.exists || (snap.get("expiresAt") as number) < Date.now())
    throw new HttpsError("not-found", "This link has expired. Start again from Claude.");
  const r = snap.data() as {
    clientId: string;
    clientName: string;
    redirectUri: string;
    state: string | null;
    codeChallenge: string;
  };
  const action = req.data?.action ?? "info";
  if (action === "info") return { clientName: r.clientName, redirect: null };
  const u = new URL(r.redirectUri);
  if (r.state) u.searchParams.set("state", r.state);
  await ref.delete();
  if (action === "deny") {
    u.searchParams.set("error", "access_denied");
    return { clientName: r.clientName, redirect: u.toString() };
  }
  const now = Date.now();
  // Connecting the same app again replaces its old connection (and so its old tokens).
  const old = await db().collection(`users/${uid}/mcpGrants`).where("clientId", "==", r.clientId).get();
  await Promise.all(old.docs.map((d) => d.ref.delete()));
  const grant = db().collection(`users/${uid}/mcpGrants`).doc();
  await grant.set({
    clientName: r.clientName,
    clientId: r.clientId,
    email: String(req.auth!.token.email ?? "").toLowerCase(),
    name: String(req.auth!.token.name ?? ""),
    createdAt: now,
    lastUsedAt: null,
  });
  const code = token();
  await db()
    .doc(`oauthCodes/${sha(code)}`)
    .set({
      uid,
      grantId: grant.id,
      clientId: r.clientId,
      redirectUri: r.redirectUri,
      codeChallenge: r.codeChallenge,
      expiresAt: now + CODE_TTL_MS,
    });
  u.searchParams.set("code", code);
  return { clientName: r.clientName, redirect: u.toString() };
});

// ---- Token ----------------------------------------------------------------------------------

async function issue(uid: string, grantId: string, clientId: string) {
  const access = token();
  const refresh = token();
  const now = Date.now();
  const batch = db().batch();
  batch.set(db().doc(`oauthTokens/${sha(access)}`), {
    kind: "access",
    uid,
    grantId,
    clientId,
    expiresAt: now + ACCESS_TTL_MS,
  });
  batch.set(db().doc(`oauthTokens/${sha(refresh)}`), {
    kind: "refresh",
    uid,
    grantId,
    clientId,
    expiresAt: now + REFRESH_TTL_MS,
  });
  await batch.commit();
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: Math.floor(ACCESS_TTL_MS / 1000),
    refresh_token: refresh,
    scope: SCOPE,
  };
}

const grantAlive = async (uid: string, grantId: string) => (await db().doc(`users/${uid}/mcpGrants/${grantId}`).get()).exists;

export async function tokenEndpoint(req: Request, res: Response) {
  const b = (req.body ?? {}) as Record<string, string | undefined>;
  const clientId = b.client_id ?? "";
  if (b.grant_type === "authorization_code") {
    const ref = db().doc(`oauthCodes/${sha(b.code ?? "")}`);
    // One use only, even if two requests race.
    const code = await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.exists) tx.delete(ref);
      return s.exists ? s.data() : null;
    });
    if (!code || (code.expiresAt as number) < Date.now()) return oauthError(res, 400, "invalid_grant");
    if (code.clientId !== clientId || code.redirectUri !== b.redirect_uri) return oauthError(res, 400, "invalid_grant");
    const challenge = createHash("sha256").update(b.code_verifier ?? "").digest("base64url");
    if (!b.code_verifier || challenge !== code.codeChallenge) return oauthError(res, 400, "invalid_grant", "PKCE check failed.");
    if (!(await grantAlive(code.uid as string, code.grantId as string))) return oauthError(res, 400, "invalid_grant");
    return json(res, 200, await issue(code.uid as string, code.grantId as string, clientId));
  }
  if (b.grant_type === "refresh_token") {
    const ref = db().doc(`oauthTokens/${sha(b.refresh_token ?? "")}`);
    const old = await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.exists) tx.delete(ref);
      return s.exists ? s.data() : null;
    });
    if (!old || old.kind !== "refresh" || (old.expiresAt as number) < Date.now() || old.clientId !== clientId)
      return oauthError(res, 400, "invalid_grant");
    if (!(await grantAlive(old.uid as string, old.grantId as string))) return oauthError(res, 400, "invalid_grant");
    return json(res, 200, await issue(old.uid as string, old.grantId as string, clientId));
  }
  return oauthError(res, 400, "unsupported_grant_type");
}

// ---- Checking a bearer token on /mcp --------------------------------------------------------

export interface McpUser {
  uid: string;
  email: string;
  name: string;
  grantId: string;
  clientName: string;
}

/** The person behind a bearer token, or null (expired, disconnected, or no longer approved). */
export async function verifyAccess(header: string | undefined): Promise<McpUser | null> {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "");
  if (!m) return null;
  const t = await db().doc(`oauthTokens/${sha(m[1]!.trim())}`).get();
  if (!t.exists || t.get("kind") !== "access" || (t.get("expiresAt") as number) < Date.now()) return null;
  const uid = t.get("uid") as string;
  const grantRef = db().doc(`users/${uid}/mcpGrants/${t.get("grantId") as string}`);
  const grant = await grantRef.get();
  if (!grant.exists || !(await isApprovedEmail(grant.get("email") as string))) return null;
  const last = (grant.get("lastUsedAt") as number | null) ?? 0;
  if (Date.now() - last > 10 * 60_000) void grantRef.update({ lastUsedAt: Date.now() }).catch(() => {});
  return {
    uid,
    email: grant.get("email") as string,
    name: (grant.get("name") as string) || "",
    grantId: grant.id,
    clientName: (grant.get("clientName") as string) || "Claude",
  };
}
