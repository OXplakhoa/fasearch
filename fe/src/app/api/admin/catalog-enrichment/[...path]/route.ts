import type { NextRequest } from "next/server";
import { authError, readJsonObject } from "@/lib/server/customer-auth";
import { catalogRead, catalogWrite } from "@/lib/server/admin-catalog";

export const dynamic = "force-dynamic"; export const runtime = "nodejs";

// Fixed allowlist of BE catalog-enrichment paths (attributes, translations, AI jobs): no generic passthrough.
const ID = "[1-9]\\d{0,17}";
const READ_PATHS = [/^taxonomy$/, new RegExp(`^products/${ID}/(attributes|translations)$`), /^ai-jobs$/];
const PUT_PATHS = [new RegExp(`^products/${ID}/attributes$`), new RegExp(`^products/${ID}/translations/(en|ja)$`)];
const POST_PATHS = [
  new RegExp(`^products/${ID}/attributes/(accept-all|[a-z_]{1,50}/accept)$`),
  new RegExp(`^products/${ID}/(enrichment|translations)/enqueue$`),
  /^translations\/enqueue-all$/,
];

const matchesEnrichmentPath = (path: string, rules: RegExp[]) => rules.some((rule) => rule.test(path));

type Ctx = { params: Promise<{ path: string[] }> };
const bad = () => authError("Đường dẫn chưa hợp lệ.", 404);

export async function GET(request: NextRequest, { params }: Ctx) {
  const path = (await params).path.join("/");
  if (!matchesEnrichmentPath(path, READ_PATHS)) return bad();
  const query = new URL(request.url).searchParams.get("productId");
  const suffix = path === "ai-jobs" && query && /^[1-9]\d{0,17}$/.test(query) ? `?productId=${query}` : "";
  return catalogRead(request, `/api/v1/admin/catalog/${path}${suffix}`);
}
export async function PUT(request: NextRequest, { params }: Ctx) {
  const path = (await params).path.join("/");
  if (!matchesEnrichmentPath(path, PUT_PATHS)) return bad();
  const parsed = await readJsonObject(request); if (!parsed.ok) return parsed.response;
  return catalogWrite(request, `/api/v1/admin/catalog/${path}`, "PUT", parsed.body);
}
export async function POST(request: NextRequest, { params }: Ctx) {
  const path = (await params).path.join("/");
  if (!matchesEnrichmentPath(path, POST_PATHS)) return bad();
  return catalogWrite(request, `/api/v1/admin/catalog/${path}`, "POST", {});
}
