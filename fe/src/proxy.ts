import { NextResponse, type NextRequest } from "next/server";
import { storefrontRoute } from "@/i18n/config";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-fasearch-route", storefrontRoute(request.nextUrl.pathname));
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/quan-tri/:path*", "/kenh-ban/:path*", "/((?!api|_next/static|_next/image|.*\\.[^/]+$).*)"] };
