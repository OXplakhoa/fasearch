import { getT } from "@/i18n/server";
import { normalizeHandoffQuery } from "@/lib/ai-handoff";
import { AiSearchView } from "./search-view";
import { normalizePreview } from "./ai-fixtures";

export async function generateMetadata() {
  const t = await getT();
 return {
  title: t("Tìm kiếm bằng chữ (AI) | FaSearch"),
  description: t("Tìm kiếm ảnh thời trang bằng mô tả chữ qua mô hình AI."),
};
}

export default async function AiTextSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string | string[]; anh?: string | string[]; q?: string | string[]; handoff?: string | string[] }>;
}) {
  const params = await searchParams;
  // `?anh=<mã sản phẩm>`: mở chế độ Ảnh với ảnh của sản phẩm đó đã chọn sẵn (từ Home).
  const anh = Array.isArray(params.anh) ? params.anh[0] : params.anh;
  const photoId = anh && /^\d{1,9}$/.test(anh) && Number(anh) > 0 ? Number(anh) : null;
  const initialQuery = normalizeHandoffQuery(params.q);
  const handoffRaw = Array.isArray(params.handoff) ? params.handoff[0] : params.handoff;
  const initialHandoff = handoffRaw === "1";
  return (
    <AiSearchView
      preview={normalizePreview(params.preview)}
      initialPhotoId={photoId}
      initialQuery={initialQuery}
      initialHandoff={initialHandoff}
    />
  );
}
