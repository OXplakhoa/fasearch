// Ranh giới dữ liệu của Home.
//
// Demo AI dùng một câu mô tả cố định + sản phẩm THẬT trong catalog (xem
// `@/lib/home-feed`: id đã kiểm, dữ liệu sống thay ảnh chụp đầu tiên). Không còn
// sản phẩm/ảnh minh họa giả trên Home.

/** Bước của demo tích hợp (ba bước, chuyển tay được). */
export type HomeDemoStep = "describe" | "suggest" | "explore";

export const HOME_DEMO_STEPS: Array<{ id: HomeDemoStep; index: string; label: string }> = [
  { id: "describe", index: "01", label: "Mô tả" },
  { id: "suggest", index: "02", label: "Gợi ý" },
  { id: "explore", index: "03", label: "Xem món đồ" },
];

/** Câu mô tả + nhãn đối chiếu của demo (khớp với các áo khoác đen thật ở `HOME_DEMO_IDS`). */
export const HOME_DEMO = {
  query: "Áo khoác đen minimal, hợp đi chơi mùa đông.",
  tags: [
    { label: "Danh mục", value: "Áo khoác" },
    { label: "Màu", value: "Đen" },
  ],
} as const;

/**
 * Vòng demo (MOTION-SPEC p23-r5, bản lặp): khung đầu đã điền sẵn (`intro`, bước 01)
 * nên khối không bao giờ trống; khi vào khung nhìn: intro (01) → tags (02) →
 * processing (02) → result (03) → typing (01) → tags (02) → processing (02) →
 * result (03) → … `describe`/`suggest`/`complete` là khung tĩnh khi chọn tay
 * hoặc khi tắt/giảm chuyển động.
 */
export type DemoStage = "intro" | "typing" | "tags" | "processing" | "result" | "describe" | "suggest" | "complete";

export const INITIAL_DEMO_STAGE: DemoStage = "intro";

/** Thời gian giữ mỗi khung tự chạy (ms). `typing` tự đếm theo ký tự. */
export const DEMO_HOLD_MS: Partial<Record<DemoStage, number>> = {
  intro: 2800,
  tags: 2200,
  processing: 1200,
  result: 4800,
};

/** Khung kế tiếp của vòng tự chạy (luôn đi 01 → 02 → 03). */
export function nextDemoStage(stage: DemoStage): DemoStage | null {
  switch (stage) {
    case "intro": return "tags";
    case "typing": return "tags";
    case "tags": return "processing";
    case "processing": return "result";
    case "result": return "typing";
    default: return null;
  }
}

/** Bước (0..2) đang sáng trên thanh ba bước cho mỗi khung. */
export function demoStepIndex(stage: DemoStage): 0 | 1 | 2 {
  if (stage === "intro" || stage === "typing" || stage === "describe") return 0;
  if (stage === "result" || stage === "complete") return 2;
  return 1;
}

/** Khung hiển thị thực tế (tôn trọng tắt/giảm chuyển động nhưng luôn bắt đầu ở 01). */
export function resolveShownDemoStage(stage: DemoStage, motionOn: boolean, manual: boolean): DemoStage {
  return !motionOn && !manual ? "describe" : stage;
}
