// Shared identity for the persistent account frame.
// Client navigation between account routes reuses the settled identity held by
// authMe's module memory while it is fresh (TTL); after that, or on demand
// (window focus, tab visible, auth change from this or another tab) it is
// re-validated with one /me. Only a real 401 means "signed out" — transient
// failures (5xx, network) are reported as "error" so callers keep what they have.
import {
  AuthApiError,
  authMe,
  invalidateAuthMemory,
  peekAuthIdentity,
  peekAuthMemory,
  type AuthIdentity,
} from "./customer-auth-client";

export type { AuthIdentity };

export const ACCOUNT_IDENTITY_TTL_MS = 60_000;
export const AUTH_TICK_KEY = "fasearch-auth-tick";

let settledAt = 0;

const now = () => Date.now();
const isFresh = () => settledAt > 0 && now() - settledAt < ACCOUNT_IDENTITY_TTL_MS;

export type AccountIdentityResult =
  | { state: "ready"; profile: AuthIdentity }
  | { state: "signedout" }
  | { state: "error" };

function is401(error: unknown): boolean {
  return error instanceof AuthApiError && error.status === 401;
}

async function fetchFresh(): Promise<AuthIdentity> {
  try {
    const identity = await authMe();
    settledAt = now();
    return identity;
  } catch (error) {
    if (is401(error)) settledAt = now();
    throw error;
  }
}

export function getAccountIdentity(): Promise<AuthIdentity> {
  const mem = peekAuthMemory();
  if (isFresh()) {
    if (mem.kind === "authenticated") return Promise.resolve(mem.identity);
    // A settled guest answer is reused too, so guests don't re-hit /me per click.
    if (mem.kind === "guest") return Promise.reject(new AuthApiError("Cần đăng nhập.", 401, "NO_SESSION"));
  }
  if (mem.kind === "authenticated" && settledAt === 0) {
    // Identity resolved by another consumer (e.g. the header): adopt it as fresh.
    settledAt = now();
    return Promise.resolve(mem.identity);
  }
  return fetchFresh().catch((error: unknown) => {
    // A transient /me failure (5xx, network) must not sign a known user out:
    // keep serving the identity we already hold; only a real 401 propagates.
    const known = peekAuthIdentity();
    if (!is401(error) && known) return known;
    throw error;
  });
}

/** Resolve identity without ever throwing; classifies 401 vs transient failure. */
export async function loadAccountIdentity(opts: { force?: boolean } = {}): Promise<AccountIdentityResult> {
  try {
    const profile = opts.force || !isFresh() ? await fetchFresh() : await getAccountIdentity();
    return { state: "ready", profile };
  } catch (error) {
    return is401(error) ? { state: "signedout" } : { state: "error" };
  }
}

/** True when the cached identity is older than the TTL and should be re-checked. */
export function accountIdentityIsStale(): boolean {
  return !isFresh();
}

export function invalidateAccountIdentity(): void {
  settledAt = 0;
  invalidateAuthMemory();
}

export function peekAccountIdentity(): AuthIdentity | null {
  return peekAuthIdentity();
}

let exiting = false;

/** Set while this tab is deliberately leaving the signed-in state (logout, password change). */
export function beginAccountExit(): void { exiting = true; }
export function cancelAccountExit(): void { exiting = false; }
export function isAccountExiting(): boolean { return exiting; }

/** Identity changed here (password, email verification): refresh this tab and tell the others. */
export function announceAccountChange(): void {
  invalidateAccountIdentity();
  broadcastAuthChange();
  try { window.dispatchEvent(new CustomEvent("fasearch-auth-change")); } catch { /* no window */ }
}

/** Tell other tabs that auth changed (storage event fires only in the others). */
export function broadcastAuthChange(): void {
  try {
    localStorage.setItem(AUTH_TICK_KEY, String(Date.now()));
  } catch {
    /* storage unavailable */
  }
}
