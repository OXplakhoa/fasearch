import type { NextRequest } from "next/server";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { promotionId, promotionsUpstream } from "@/lib/server/promotions-bff";

const reasons = new Set(["ISSUED_IN_ERROR", "MISUSE", "POLICY_CHANGE", "RESOLVED"]);

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string; codeId: string }> }) {
  const route = await params;
  const id = promotionId(route.id);
  const codeId = promotionId(route.codeId);
  const parsed = await readBoundedJsonObject(request, 1024);
  const fail = (status: number) => Response.json({ success: false, code: "INVALID_REQUEST", result: null },
    { status, headers: { "cache-control": "no-store" } });
  if (!parsed.ok) return fail(parsed.reason === "TOO_LARGE" ? 413 : 400);
  const { status, reason, revision } = parsed.body;
  if (!id || !codeId || (status !== "ACTIVE" && status !== "DISABLED") || typeof reason !== "string" || !reasons.has(reason)
    || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) return fail(400);
  return promotionsUpstream(request, `/api/v1/khuyen-mai/${id}/codes/${codeId}/status`, "PUT", { status, reason, revision });
}
