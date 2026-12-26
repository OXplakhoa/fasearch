// Pure AI full-corpus helpers (CONTRACT.md AI public API).
// Không fetch — validation file ảnh, bounds, status phân biệt, metadata honesty.

export type AiMode = "text" | "image" | "composed";

/** Combined (image + text) search toggle; false hides it everywhere. */
export const AI_COMBINED_ENABLED = true;
export const AI_MODES: AiMode[] = AI_COMBINED_ENABLED ? ["text", "image", "composed"] : ["text", "image"];

/** Loại món AI nhận trong ảnh khách gửi (khớp PHOTO_KINDS của BE) và nhãn tiếng Việt; đặt theo thứ tự hiển thị. */
export const PHOTO_KIND_LABELS = {
  "t-shirt": "Áo thun",
  shirt: "Áo sơ mi",
  polo: "Áo polo",
  sweater: "Áo len",
  hoodie: "Hoodie",
  jacket: "Áo khoác",
  blazer: "Blazer",
  pants: "Quần dài",
  jeans: "Quần jean",
  shorts: "Quần short",
  skirt: "Chân váy",
  dress: "Đầm",
  shoes: "Giày",
  bag: "Túi, balo",
  hat: "Nón",
  other: "Khác",
} as const;
export type PhotoKind = keyof typeof PHOTO_KIND_LABELS;
export const PHOTO_KINDS = Object.keys(PHOTO_KIND_LABELS) as PhotoKind[];

export function toPhotoKind(raw: unknown): PhotoKind | null {
  return typeof raw === "string" && Object.hasOwn(PHOTO_KIND_LABELS, raw) ? (raw as PhotoKind) : null;
}

export type AiDatasetMeta = {
  sourceId: string;
  score: number;
  fileName: string;
  catalog?: string | null;
  imageUrl: string | null;
  tenHienThi?: string | null;
  thuocTinh?: unknown;
  nguonDuLieu?: string | null;
  phienBanDuLieu?: string | null;
  maSpLienKet?: number | string | null;
};

export type AiStatus = {
  ready: boolean;
  modeCapabilities: string[];
  datasetVersion: string | null;
  eligibleImageCount: number | null;
  publicationVersion: string | null;
};

export const AI_MAX_BYTES = 5 * 1024 * 1024;
export const AI_MAX_DIM = 4000;

export function validateImageFile(file: File): void {
  const type = file.type.toLowerCase();
  if (type !== "image/jpeg" && type !== "image/png") {
    throw new Error("Chỉ nhận ảnh JPEG hoặc PNG.");
  }
  if (file.size <= 0) throw new Error("Tệp ảnh rỗng.");
  if (file.size > AI_MAX_BYTES) throw new Error("Ảnh vượt quá 5MiB. Chọn ảnh nhỏ hơn rồi thử lại.");
}

/** Decode thực để kiểm tra ≤4000×4000 trước inference đắt tiền. */
export function checkImageDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("Không đọc được kích thước ảnh. Chọn ảnh JPEG/PNG khác.");
  }
  if (width > AI_MAX_DIM || height > AI_MAX_DIM) {
    throw new Error(`Ảnh ${Math.round(width)}×${Math.round(height)} quá lớn. Chọn ảnh tối đa 4000×4000 pixel.`);
  }
}

/** Tab Kết hợp thiếu một trong hai đầu vào thì chạy như tab còn lại; đủ cả hai mới gọi API kết hợp. */
export function composedFallbackMode(mode: AiMode, query: string, file: File | null): AiMode {
  if (mode !== "composed") return mode;
  const hasText = query.trim().length > 0;
  if (file && !hasText) return "image";
  if (!file && hasText) return "text";
  return mode;
}

export function validateComposed(query: string, file: File | null): { q: string } {
  if (!file) throw new Error("Chế độ kết hợp cần 1 ảnh JPEG/PNG ≤5MiB.");
  validateImageFile(file);
  const q = query.trim();
  if (!q) throw new Error("Chế độ kết hợp cần từ khóa 1–200 ký tự kèm ảnh.");
  if ([...q].length > 200) throw new Error("Từ khóa quá dài (tối đa 200 ký tự).");
  return { q };
}

export function describeAiStatus(status: AiStatus | null): string {
  if (!status) return "Chưa tải được trạng thái AI.";
  if (!status.ready) return "Tìm kiếm AI đang tạm nghỉ. Bạn vẫn mua sắm bình thường.";
  const n = status.eligibleImageCount;
  if (n === 0) return "Chưa có kết quả phù hợp.";
  return "Tìm kiếm AI đã sẵn sàng.";
}

export function isPurchasable(hit: AiDatasetMeta): boolean {
  return hit.maSpLienKet !== null && hit.maSpLienKet !== undefined && String(hit.maSpLienKet).trim() !== "";
}

export function datasetKindLabel(nguonDuLieu: string | null | undefined): string {
  if (!nguonDuLieu) return "Ảnh tham khảo từ AI";
  return `Ảnh tham khảo: ${nguonDuLieu}`;
}
