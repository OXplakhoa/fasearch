// Chuẩn hoá ảnh ở trình duyệt trước khi tải lên: giải mã, xoay đúng chiều EXIF,
// thu nhỏ cạnh dài ≤ AI_UPLOAD_MAX_SIDE và nén JPEG. Máy chủ vẫn giữ giới hạn riêng.

export const AI_UPLOAD_MAX_SIDE = 1600;
export const AI_UPLOAD_QUALITY = 0.88;

/** Kích thước đích: giữ tỉ lệ, cạnh dài ≤ maxSide, không phóng to. Độc lập chiều ảnh. */
export function fitWithin(width: number, height: number, maxSide: number = AI_UPLOAD_MAX_SIDE): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("invalid-size");
  }
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch { /* thử đường <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("decode-failed"));
      image.src = url;
    });
    // <img> hiện đại tự áp dụng EXIF orientation (image-orientation: from-image mặc định).
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => {} };
  } finally {
    // Ảnh đã nạp xong vào bộ nhớ; thu hồi URL sau khi vẽ không cần thiết vì ta giữ bitmap qua image.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Trả về File JPEG đã thu nhỏ. Ném Error("undecodable") nếu trình duyệt không đọc được ảnh. */
export async function normalizeImage(file: File): Promise<File> {
  let decoded: Decoded;
  try {
    decoded = await decode(file);
  } catch {
    throw new Error("undecodable");
  }
  try {
    const size = fitWithin(decoded.width, decoded.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("undecodable");
    ctx.fillStyle = "#ffffff"; // PNG/WebP trong suốt → nền trắng
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
    const blob = await toBlob(canvas, "image/jpeg", AI_UPLOAD_QUALITY);
    if (!blob || blob.size === 0) throw new Error("undecodable");
    const base = (file.name || "anh").replace(/\.[^.]+$/, "") || "anh";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    throw new Error("undecodable");
  } finally {
    decoded.close();
  }
}
