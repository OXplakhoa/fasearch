"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/i18n/provider";
import { Icon } from "@/components/ui/icon";
import { fileToDataUrl } from "@/components/ai/ai-search-shared";
import { authMe } from "@/lib/customer-auth-client";
import { customerAuthHref } from "@/lib/customer-auth-return";
import {
  clearSourcingDraft,
  readSourcingDraft,
  saveSourcingDraft,
  type CropRect,
  type SourcingDraftPhoto,
} from "@/lib/sourcing";
import {
  createSourcingRequest,
  dataUrlToFile,
  SourcingApiError,
  uploadSourcingImage,
} from "@/lib/sourcing-client";
import "./sourcing.css";

export type InitialSourcingPhoto = {
  file: File;
  previewUrl: string;
  crop: CropRect | null;
};

type LocalPhoto = {
  key: string;
  file: File;
  previewUrl: string;
  crop: CropRect | null;
};

export function SourcingRequestModal(props: {
  open: boolean;
  onClose: () => void;
  initialDescription?: string;
  initialPhoto?: InitialSourcingPhoto | null;
  sourceProductId?: number | null;
  returnPath?: string;
}) {
  if (!props.open) return null;
  return <SourcingRequestDialog {...props} />;
}

function SourcingRequestDialog({
  onClose,
  initialDescription = "",
  initialPhoto = null,
  sourceProductId = null,
  returnPath = "/tim-kiem-ai",
}: {
  open: boolean;
  onClose: () => void;
  initialDescription?: string;
  initialPhoto?: InitialSourcingPhoto | null;
  sourceProductId?: number | null;
  returnPath?: string;
}) {
  const t = useT();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [initialSaved] = useState(() =>
    typeof window !== "undefined" ? readSourcingDraft(window.sessionStorage, returnPath) : null,
  );
  const [description, setDescription] = useState(() => initialSaved?.description ?? initialDescription);
  const [sizeWish, setSizeWish] = useState(() => initialSaved?.sizeWish ?? "");
  const [colorWish, setColorWish] = useState(() => initialSaved?.colorWish ?? "");
  const [budgetVnd, setBudgetVnd] = useState(() => initialSaved?.budgetVnd ?? "");
  const [contactEmail, setContactEmail] = useState(() => initialSaved?.contactEmail ?? "");
  const [contactPhone, setContactPhone] = useState(() => initialSaved?.contactPhone ?? "");
  const [photos, setPhotos] = useState<LocalPhoto[]>(() =>
    !initialSaved && initialPhoto
      ? [{ key: `init-${Date.now()}`, file: initialPhoto.file, previewUrl: initialPhoto.previewUrl, crop: initialPhoto.crop }]
      : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draftRestored] = useState(Boolean(initialSaved));

  useEffect(() => {
    let active = true;
    if (initialSaved && initialSaved.photos.length > 0) {
      void Promise.all(
        initialSaved.photos.slice(0, 5).map(async (p, idx) => {
          const f = await dataUrlToFile(p.dataUrl, p.fileName);
          return {
            key: `draft-${idx}-${Date.now()}`,
            file: f,
            previewUrl: URL.createObjectURL(f),
            crop: p.crop,
          };
        }),
      ).then((restored) => {
        if (active) setPhotos(restored);
      }).catch(() => {});
    }

    void authMe().then((me) => {
      if (!active) return;
      if (me?.email) setContactEmail((prev) => prev || me.email || "");
    }).catch(() => {});

    return () => {
      active = false;
    };
  }, [initialSaved]);

  async function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const next: LocalPhoto[] = [];
    for (const file of Array.from(list)) {
      if (photos.length + next.length >= 5) break;
      if (!file.type.startsWith("image/") || file.size <= 0) continue;
      next.push({
        key: `up-${Date.now()}-${Math.random()}`,
        file,
        previewUrl: URL.createObjectURL(file),
        crop: null,
      });
    }
    setPhotos((prev) => [...prev, ...next].slice(0, 5));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removePhoto(key: string) {
    setPhotos((prev) => prev.filter((p) => p.key !== key));
  }

  async function persistDraftAndRedirectToLogin() {
    const draftPhotos: SourcingDraftPhoto[] = [];
    for (const p of photos.slice(0, 3)) {
      if (p.file.size <= 2 * 1024 * 1024) {
        try {
          const dataUrl = await fileToDataUrl(p.file);
          draftPhotos.push({ dataUrl, fileName: p.file.name, crop: p.crop });
        } catch { /* ignore oversized/unreadable photo in session draft */ }
      }
    }
    const separator = returnPath.includes("?") ? "&" : "?";
    const nextUrl = `${returnPath}${separator}sourcing=1`;
    saveSourcingDraft(window.sessionStorage, {
      description,
      sizeWish,
      colorWish,
      budgetVnd,
      contactEmail,
      contactPhone,
      sourceProductId,
      photos: draftPhotos,
      returnPath,
    });
    router.push(customerAuthHref(nextUrl, "/dang-nhap"));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const cleanDesc = description.trim();
    if (!cleanDesc) {
      setError(t("Vui lòng nhập mô tả món đồ bạn muốn tìm."));
      return;
    }
    const parsedBudget = budgetVnd.trim() ? Number(budgetVnd.trim()) : null;
    if (parsedBudget !== null && (!Number.isFinite(parsedBudget) || parsedBudget < 1000)) {
      setError(t("Ngân sách dự kiến phải từ 1.000đ trở lên."));
      return;
    }

    setBusy(true);
    setError("");
    try {
      const identity = await authMe().catch(() => null);
      if (!identity) {
        await persistDraftAndRedirectToLogin();
        return;
      }
      if (identity.role !== "CUSTOMER") {
        setError(t("Chỉ tài khoản Khách hàng mới có thể gửi yêu cầu tìm hàng."));
        setBusy(false);
        return;
      }

      const uploadedPhotos: Array<{ imageUrl: string; crop: CropRect | null }> = [];
      for (const p of photos) {
        const url = await uploadSourcingImage(p.file);
        uploadedPhotos.push({ imageUrl: url, crop: p.crop });
      }

      const created = await createSourcingRequest({
        description: cleanDesc,
        sizeWish: sizeWish.trim() || undefined,
        colorWish: colorWish.trim() || undefined,
        budgetVnd: parsedBudget,
        contactEmail: contactEmail.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        sourceProductId: sourceProductId ?? undefined,
        photos: uploadedPhotos,
      });
      clearSourcingDraft(window.sessionStorage);
      onClose();
      router.push(`/tai-khoan/yeu-cau-tim-hang/${created.id}`);
    } catch (failure) {
      if (failure instanceof SourcingApiError && failure.status === 401) {
        await persistDraftAndRedirectToLogin();
        return;
      }
      setError(failure instanceof Error ? t.error(failure) : t("Không gửi được yêu cầu tìm hàng."));
      setBusy(false);
    }
  }

  return (
    <div className="src-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sourcing-modal-title">
      <div className="src-modal-card">
        <div className="src-modal-head">
          <h2 id="sourcing-modal-title">{t("Gửi yêu cầu tìm hàng")}</h2>
          <button type="button" className="src-close-btn" aria-label={t("Đóng")} onClick={onClose} disabled={busy}>
            <Icon name="x" size={18} />
          </button>
        </div>

        <form className="src-form" onSubmit={submit}>
          {draftRestored ? (
            <p className="src-crop-bar">{t("Thông tin bạn đã nhập trước khi đăng nhập đã được khôi phục.")}</p>
          ) : null}

          <div className="src-field">
            <label htmlFor="src-desc">{t("Mô tả món đồ bạn muốn tìm *")}</label>
            <textarea
              id="src-desc"
              className="src-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              required
              placeholder={t("Kiểu dáng, chất liệu, thương hiệu hoặc chi tiết mong muốn…")}
            />
          </div>

          <div className="src-row-2">
            <div className="src-field">
              <label htmlFor="src-size">{t("Size mong muốn")}</label>
              <input
                id="src-size"
                className="src-input"
                value={sizeWish}
                onChange={(e) => setSizeWish(e.target.value)}
                maxLength={100}
                placeholder={t("VD: M, 41, Free size")}
              />
            </div>
            <div className="src-field">
              <label htmlFor="src-color">{t("Màu sắc mong muốn")}</label>
              <input
                id="src-color"
                className="src-input"
                value={colorWish}
                onChange={(e) => setColorWish(e.target.value)}
                maxLength={100}
                placeholder={t("VD: Đen, Be")}
              />
            </div>
          </div>

          <div className="src-field">
            <label htmlFor="src-budget">{t("Ngân sách dự kiến (VND, không bắt buộc)")}</label>
            <input
              id="src-budget"
              className="src-input"
              type="number"
              min={1000}
              step={1000}
              value={budgetVnd}
              onChange={(e) => setBudgetVnd(e.target.value)}
              placeholder="1500000"
            />
          </div>

          <div className="src-row-2">
            <div className="src-field">
              <label htmlFor="src-email">{t("Email liên hệ")}</label>
              <input
                id="src-email"
                className="src-input"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                maxLength={150}
                placeholder="email@example.com"
              />
            </div>
            <div className="src-field">
              <label htmlFor="src-phone">{t("Số điện thoại liên hệ")}</label>
              <input
                id="src-phone"
                className="src-input"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                maxLength={30}
                placeholder="0901234567"
              />
            </div>
          </div>

          <div className="src-field">
            <label htmlFor="src-photos">{t("Ảnh tham khảo (không bắt buộc, tối đa 5 ảnh)")}</label>
            <input
              ref={fileInputRef}
              id="src-photos"
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => void addFiles(e.target.files)}
            />
            {photos.length > 0 ? (
              <div className="src-photo-list">
                {photos.map((p) => (
                  <div className="src-photo-chip" key={p.key}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                    <img src={p.previewUrl} alt={p.file.name} />
                    {p.crop ? (
                      <span
                        className="src-photo-crop-mark"
                        style={{
                          left: `${p.crop.x * 100}%`,
                          top: `${p.crop.y * 100}%`,
                          width: `${p.crop.width * 100}%`,
                          height: `${p.crop.height * 100}%`,
                        }}
                        title={t("Vùng đã chọn")}
                      />
                    ) : null}
                    <button
                      type="button"
                      className="src-photo-remove"
                      aria-label={t("Xóa ảnh")}
                      onClick={() => removePhoto(p.key)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {error ? <p className="src-error" role="alert">{error}</p> : null}

          <div className="src-actions">
            <button type="button" className="src-btn-secondary" onClick={onClose} disabled={busy}>
              {t("Hủy")}
            </button>
            <button type="submit" className="src-btn-primary" disabled={busy}>
              {busy ? t("Đang gửi…") : t("Gửi yêu cầu tìm hàng")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
