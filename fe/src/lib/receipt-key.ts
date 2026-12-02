export type ReceiptKeySlot = { current: { body: string; key: string } | null };

/** Same body keeps the same Idempotency-Key, so a resubmit after a lost response replays the first receipt. */
export function receiptKey(slot: ReceiptKeySlot, body: unknown, newKey: () => string = () => crypto.randomUUID()): string {
  const serialized = JSON.stringify(body);
  if (slot.current?.body !== serialized) slot.current = { body: serialized, key: newKey() };
  return slot.current.key;
}
