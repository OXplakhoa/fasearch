// Shared client + BFF helpers for public read-only demo accounts (`isDemo: true`).

export const DEMO_READ_ONLY_CODE = "DEMO_READ_ONLY";
export const DEMO_READ_ONLY_NUMERIC_CODE = 4601;
export const DEMO_READ_ONLY_MESSAGE = "Tài khoản demo chỉ xem.";
export const DEMO_READ_ONLY_TOOLTIP = "Tài khoản demo chỉ xem";
export const DEMO_TOAST_EVENT = "fasearch:demo-read-only";

export function isDemoReadOnlyPayload(
  status: number,
  payload: { code?: unknown; errorCode?: unknown } | null | undefined,
): boolean {
  if (status !== 403 || !payload || typeof payload !== "object") return false;
  return (
    payload.errorCode === DEMO_READ_ONLY_CODE ||
    payload.code === DEMO_READ_ONLY_CODE ||
    payload.code === DEMO_READ_ONLY_NUMERIC_CODE
  );
}

export function notifyDemoReadOnly(message: string = DEMO_READ_ONLY_MESSAGE): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ message: string }>(DEMO_TOAST_EVENT, {
      detail: { message: message || DEMO_READ_ONLY_MESSAGE },
    }),
  );
}

type PatchedFetch = typeof window.fetch & { __faDemoCount?: number; __faDemoOrig?: typeof window.fetch };

function isSameOriginApi(input: RequestInfo | URL): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const resolved = new URL(raw, window.location.origin);
    return resolved.origin === window.location.origin && resolved.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

/**
 * Ref-counted window.fetch wrapper that pops a friendly toast whenever any same-origin
 * `/api/*` request receives a 403 `DEMO_READ_ONLY` payload, without altering the Response.
 */
export function installDemoFetchInterceptor(): () => void {
  if (typeof window === "undefined" || typeof window.fetch !== "function") {
    return () => {};
  }
  const current = window.fetch as PatchedFetch;
  if (current.__faDemoOrig) {
    current.__faDemoCount = (current.__faDemoCount ?? 0) + 1;
    return () => {
      current.__faDemoCount = Math.max(0, (current.__faDemoCount ?? 1) - 1);
      if (current.__faDemoCount === 0 && window.fetch === current && current.__faDemoOrig) {
        window.fetch = current.__faDemoOrig;
      }
    };
  }

  const original = window.fetch.bind(window);
  const wrapped: PatchedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await original(input, init);
    if (response.status === 403 && isSameOriginApi(input)) {
      void response
        .clone()
        .json()
        .then((body: unknown) => {
          const payload = body && typeof body === "object"
            ? (body as { code?: unknown; errorCode?: unknown; message?: unknown })
            : null;
          if (isDemoReadOnlyPayload(response.status, payload)) {
            const msg = typeof payload?.message === "string" && payload.message
              ? payload.message
              : DEMO_READ_ONLY_MESSAGE;
            notifyDemoReadOnly(msg);
          }
        })
        .catch(() => {});
    }
    return response;
  };
  wrapped.__faDemoCount = 1;
  wrapped.__faDemoOrig = original;
  window.fetch = wrapped;

  return () => {
    wrapped.__faDemoCount = Math.max(0, (wrapped.__faDemoCount ?? 1) - 1);
    if (wrapped.__faDemoCount === 0 && window.fetch === wrapped && wrapped.__faDemoOrig) {
      window.fetch = wrapped.__faDemoOrig;
    }
  };
}
