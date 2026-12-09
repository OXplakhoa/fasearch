"use client";

import { useRef, useState, type PointerEvent } from "react";
import { useT } from "@/i18n/provider";
import { clamp01, normalizeCropDrag, type CropRect } from "@/lib/sourcing";
import "./sourcing.css";

export function PhotoCropper({
  src,
  alt,
  crop,
  onChange,
  disabled = false,
}: {
  src: string;
  alt: string;
  crop: CropRect | null;
  onChange: (next: CropRect | null) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const stageRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [liveCrop, setLiveCrop] = useState<CropRect | null>(null);

  function pointFromEvent(event: PointerEvent<HTMLDivElement>): { x: number; y: number } | null {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const pt = pointFromEvent(event);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = pt;
    setLiveCrop(null);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const pt = pointFromEvent(event);
    if (!pt) return;
    const next = normalizeCropDrag(dragStartRef.current.x, dragStartRef.current.y, pt.x, pt.y);
    setLiveCrop(next);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const pt = pointFromEvent(event);
    const start = dragStartRef.current;
    dragStartRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch { /* ignore */ }
    if (!pt) {
      setLiveCrop(null);
      return;
    }
    const next = normalizeCropDrag(start.x, start.y, pt.x, pt.y);
    setLiveCrop(null);
    if (next) {
      onChange(next);
    }
  }

  const shown = liveCrop ?? crop;

  return (
    <div className="src-crop-wrap">
      <div
        ref={stageRef}
        className="src-crop-stage"
        role="region"
        aria-label={t("Kéo khung để chọn món đồ cần tìm")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { dragStartRef.current = null; setLiveCrop(null); }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- blob/object URL crop preview */}
        <img className="src-crop-img" src={src} alt={alt} draggable={false} />
        {shown ? (
          <div
            className="src-crop-box"
            style={{
              left: `${shown.x * 100}%`,
              top: `${shown.y * 100}%`,
              width: `${shown.width * 100}%`,
              height: `${shown.height * 100}%`,
            }}
            aria-hidden="true"
          />
        ) : null}
      </div>
      <div className="src-crop-bar">
        <span>
          {shown
            ? t("Đã chọn vùng tìm kiếm ({0}% × {1}%)", [Math.round(shown.width * 100), Math.round(shown.height * 100)])
            : t("Kéo một hình chữ nhật trên ảnh để khoanh món đồ cần tìm.")}
        </span>
        {crop ? (
          <button type="button" className="mini-button" onClick={() => onChange(null)} disabled={disabled}>
            {t("Đặt lại vùng chọn")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
