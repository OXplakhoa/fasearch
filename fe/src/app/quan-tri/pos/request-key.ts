import type { PosDraftInput } from "@/lib/pos-client";

type DraftRequest = { storageKey: string; key: string };

export async function getPosDraftRequest(operatorId: number, draft: PosDraftInput): Promise<DraftRequest> {
  const content = JSON.stringify([
    draft.replacesDraftId ?? null,
    draft.customerPhone ?? null,
    draft.note ?? "",
    draft.items.toSorted((left, right) => left.maSku - right.maSku),
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const storageKey = `fasearch:pos-draft:${operatorId}:${hash}`;
  const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
  sessionStorage.setItem(storageKey, key);
  return { storageKey, key };
}

export function forgetPosDraftRequest({ storageKey, key }: DraftRequest): void {
  if (sessionStorage.getItem(storageKey) === key) sessionStorage.removeItem(storageKey);
}
