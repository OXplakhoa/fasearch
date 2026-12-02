export const ANIMATED_NUMBER_DURATION_MS = 420;

/** Ease-out mạnh, cùng họ với --ease-out (cubic-bezier(0.23, 1, 0.32, 1)). */
export function easeOutQuart(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return 1 - Math.pow(1 - p, 4);
}

/** Tiến độ 0..1; `now` từ rAF có thể sớm hơn mốc bắt đầu vài ms nên chặn dưới. */
export function animationProgress(now: number, start: number, duration = ANIMATED_NUMBER_DURATION_MS): number {
  return Math.min(1, Math.max(0, (now - start) / duration));
}

/** Bước làm tròn: 1.000đ khi cả hai đầu đều tròn nghìn, ngược lại 1. */
export function animationStep(from: number, value: number): number {
  return from % 1000 === 0 && value % 1000 === 0 ? 1000 : 1;
}

export function shouldAnimateNumber(from: number, value: number): boolean {
  return Number.isFinite(from) && Number.isFinite(value) && from !== value;
}

export function frameValue(from: number, value: number, progress: number): number {
  if (progress >= 1) return value;
  const step = animationStep(from, value);
  return Math.round((from + (value - from) * easeOutQuart(progress)) / step) * step;
}
