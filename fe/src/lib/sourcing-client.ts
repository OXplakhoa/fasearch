import {
  cropPixelBox,
  type CropRect,
  type SourcingMessage,
  type SourcingDepositAttempt,
  type SourcingQuote,
  type SourcingRequestDetail,
  type SourcingRequestSummary,
} from "./sourcing";

export class SourcingApiError extends Error {
  status: number;
  code: string | number;
  constructor(message: string, status: number, code: string | number = "SOURCING_ERROR") {
    super(message);
    this.name = "SourcingApiError";
    this.status = status;
    this.code = code;
  }
}

type Envelope<T> = {
  success?: boolean;
  code?: number | string;
  message?: string;
  result?: T;
};

export type PageResult<T> = {
  content: T[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  last?: boolean;
  isLast?: boolean;
};

async function readApi<T>(response: Response): Promise<T> {
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    /* non-json */
  }
  if (!response.ok || payload?.success !== true || payload.result === undefined) {
    throw new SourcingApiError(
      payload?.message || "Chưa thực hiện được yêu cầu tìm hàng.",
      response.status || 502,
      payload?.code ?? response.status ?? "SOURCING_ERROR",
    );
  }
  return payload.result;
}

export async function cropImageFileInBrowser(file: File, crop: CropRect | null): Promise<File> {
  if (!crop) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode-failed"));
      img.src = url;
    });
    const { sx, sy, sw, sh } = cropPixelBox(img.naturalWidth, img.naturalHeight, crop);
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "cropped";
    return new File([blob], `${baseName}-crop.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function dataUrlToFile(dataUrl: string, fileName: string): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const type = blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  return new File([blob], fileName || "photo.jpg", { type });
}

export async function uploadSourcingImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/sourcing/images", {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  const res = await readApi<{ imageUrl: string }>(response);
  return res.imageUrl;
}

// ---- Customer API ----

export async function createSourcingRequest(input: {
  description: string;
  sizeWish?: string;
  colorWish?: string;
  budgetVnd?: number | null;
  contactEmail?: string;
  contactPhone?: string;
  sourceProductId?: number | null;
  photos?: Array<{ imageUrl: string; crop: CropRect | null }>;
}): Promise<SourcingRequestDetail> {
  const response = await fetch("/api/sourcing/requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  return readApi<SourcingRequestDetail>(response);
}

export async function listCustomerSourcingRequests(status = "", page = 0, size = 10): Promise<PageResult<SourcingRequestSummary>> {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (status) params.set("status", status);
  const response = await fetch(`/api/sourcing/requests?${params}`, { cache: "no-store" });
  return readApi<PageResult<SourcingRequestSummary>>(response);
}

export async function fetchCustomerSourcingRequest(id: string): Promise<SourcingRequestDetail> {
  const response = await fetch(`/api/sourcing/requests/${encodeURIComponent(id)}`, { cache: "no-store" });
  return readApi<SourcingRequestDetail>(response);
}

export async function postCustomerSourcingMessage(id: string, body: string, imageUrls: string[]): Promise<SourcingMessage> {
  const response = await fetch(`/api/sourcing/requests/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body: body.trim() || null, imageUrls }),
    cache: "no-store",
  });
  return readApi<SourcingMessage>(response);
}

export async function cancelCustomerSourcingRequest(id: string, reason?: string): Promise<SourcingRequestDetail> {
  const response = await fetch(`/api/sourcing/requests/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: reason?.trim() || null }),
    cache: "no-store",
  });
  return readApi<SourcingRequestDetail>(response);
}

export async function acceptSourcingQuote(
  requestId: string,
  quoteId: number,
  idempotencyKey?: string,
): Promise<{ attemptId: number; checkoutUrl: string }> {
  const response = await fetch(
    `/api/sourcing/requests/${encodeURIComponent(requestId)}/quotes/${quoteId}/accept`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: idempotencyKey || `sourcing-deposit-quote-${quoteId}` }),
      cache: "no-store",
    },
  );
  return readApi<{ attemptId: number; checkoutUrl: string }>(response);
}

export async function declineSourcingQuote(requestId: string, quoteId: number, reason?: string): Promise<SourcingRequestDetail> {
  const response = await fetch(
    `/api/sourcing/requests/${encodeURIComponent(requestId)}/quotes/${quoteId}/decline`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: reason?.trim() || null }),
      cache: "no-store",
    },
  );
  return readApi<SourcingRequestDetail>(response);
}

// ---- Admin / Staff API ----

export async function listAdminSourcingRequests(
  params: { status?: string; keyword?: string; page?: number; size?: number } = {},
): Promise<PageResult<SourcingRequestSummary>> {
  const qs = new URLSearchParams({
    page: String(params.page ?? 0),
    size: String(params.size ?? 20),
  });
  if (params.status) qs.set("status", params.status);
  if (params.keyword?.trim()) qs.set("keyword", params.keyword.trim());
  const response = await fetch(`/api/admin/sourcing/requests?${qs}`, { cache: "no-store" });
  return readApi<PageResult<SourcingRequestSummary>>(response);
}

export async function fetchAdminSourcingRequest(id: string): Promise<SourcingRequestDetail> {
  const response = await fetch(`/api/admin/sourcing/requests/${encodeURIComponent(id)}`, { cache: "no-store" });
  return readApi<SourcingRequestDetail>(response);
}

export async function postAdminSourcingMessage(id: string, body: string, imageUrls: string[]): Promise<SourcingMessage> {
  const response = await fetch(`/api/admin/sourcing/requests/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body: body.trim() || null, imageUrls }),
    cache: "no-store",
  });
  return readApi<SourcingMessage>(response);
}

export async function closeAdminSourcingRequest(id: string, reason?: string): Promise<SourcingRequestDetail> {
  const response = await fetch(`/api/admin/sourcing/requests/${encodeURIComponent(id)}/close`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason: reason?.trim() || null }),
    cache: "no-store",
  });
  return readApi<SourcingRequestDetail>(response);
}

export async function markAdminSourcingOrdered(id: string): Promise<SourcingRequestDetail> {
  const response = await fetch(`/api/admin/sourcing/requests/${encodeURIComponent(id)}/mark-ordered`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
    cache: "no-store",
  });
  return readApi<SourcingRequestDetail>(response);
}

export async function draftAdminSourcingQuote(
  requestId: string,
  input: {
    supplierPhotos: string[];
    priceVnd: number;
    leadTimeDays: number;
    validityDays: number;
    chosenSize?: string;
    chosenColor?: string;
    note?: string;
  },
): Promise<SourcingQuote> {
  const response = await fetch(`/api/admin/sourcing/requests/${encodeURIComponent(requestId)}/quotes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  return readApi<SourcingQuote>(response);
}

export async function approveAdminSourcingQuote(quoteId: number, draftRevision: number): Promise<SourcingQuote> {
  const response = await fetch(`/api/admin/sourcing/quotes/${quoteId}/approve`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ draftRevision }),
    cache: "no-store",
  });
  return readApi<SourcingQuote>(response);
}

export async function fetchAdminSourcingDepositAttempts(requestId: string): Promise<SourcingDepositAttempt[]> {
  const response = await fetch(`/api/admin/sourcing/requests/${encodeURIComponent(requestId)}/deposit-attempts`, {
    cache: "no-store",
  });
  return readApi<SourcingDepositAttempt[]>(response);
}

export async function refundAdminSourcingDeposit(attemptId: number): Promise<SourcingDepositAttempt> {
  const response = await fetch(`/api/admin/sourcing/deposit-attempts/${attemptId}/refund`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
    cache: "no-store",
  });
  return readApi<SourcingDepositAttempt>(response);
}

export async function fetchAdminSourcingSettings(): Promise<{ depositPercent: number }> {
  const response = await fetch("/api/admin/sourcing/settings", { cache: "no-store" });
  return readApi<{ depositPercent: number }>(response);
}

export async function updateAdminSourcingSettings(depositPercent: number): Promise<{ depositPercent: number }> {
  const response = await fetch("/api/admin/sourcing/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ depositPercent }),
    cache: "no-store",
  });
  return readApi<{ depositPercent: number }>(response);
}
