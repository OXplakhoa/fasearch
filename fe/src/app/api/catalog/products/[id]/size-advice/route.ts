import { catalogUpstreamPost, jsonError, readJson } from "@/lib/catalog-upstream";

export const dynamic = "force-dynamic";

const RANGES = { heightCm: [80, 240], weightKg: [15, 250], chestCm: [40, 180], waistCm: [40, 180] } as const;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[1-9]\d{0,17}$/.test(id)) return jsonError("Mã sản phẩm chưa hợp lệ.", 400);
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return jsonError("Yêu cầu chưa hợp lệ.", 415);
  let raw: unknown;
  try { raw = await request.json(); } catch { return jsonError("Yêu cầu chưa hợp lệ.", 400); }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return jsonError("Yêu cầu chưa hợp lệ.", 400);
  const input = raw as Record<string, unknown>;
  const body: Record<string, number> = {};
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    const value = input[key];
    if (value === undefined || value === null || value === "") {
      if (key === "heightCm" || key === "weightKg") return jsonError("Cần nhập chiều cao và cân nặng.", 400);
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) return jsonError("Số đo chưa hợp lệ.", 400);
    body[key] = value;
  }
  try {
    const upstream = await catalogUpstreamPost(`/api/v1/products/${id}/size-advice`, body);
    const payload = await readJson(upstream);
    return Response.json(payload ?? { success: false, code: upstream.status, message: "Không gợi ý được size.", result: null }, { status: upstream.status || 502 });
  } catch {
    return jsonError("Mạng đang chập chờn. Thử lại nhé.", 503);
  }
}
