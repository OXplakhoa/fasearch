import type { NextRequest } from "next/server";
import { authError, requireJsonPost } from "@/lib/server/customer-auth";
import { readBoundedJsonObject } from "@/lib/server/bounded-json";
import { commerceUpstream } from "@/lib/server/customer-commerce";
import { shippingQuoteBody } from "@/lib/server/customer-commerce-validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const guard = requireJsonPost(request);
  if (guard) return guard;
  const parsed = await readBoundedJsonObject(request, 12 * 1024);
  if (!parsed.ok) {
    return parsed.reason === "TOO_LARGE"
      ? authError("Dữ liệu gửi lên vượt quá giới hạn.", 413, "BODY_TOO_LARGE")
      : authError("Chưa thực hiện được. Kiểm tra lại thông tin rồi thử lại.", 400, "INVALID_REQUEST");
  }
  const validated = shippingQuoteBody(parsed.body);
  if (!validated.ok) return authError(validated.message, validated.status, validated.code);
  return commerceUpstream(request, "/api/v1/orders/calculate-shipping-fee", {
    method: "POST",
    body: validated.body,
    safeErrors: true,
  });
}
