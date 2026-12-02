import { useCallback, useEffect, useLayoutEffect, useRef, type ComponentProps, type PointerEvent } from "react";
import { QtyInput } from "@/components/ui/qty-input";
import { useT } from "@/i18n/provider";
import { startQuantityHold } from "./quantity-hold";

type Direction = -1 | 1;
type Hold = { pointerId: number; direction: Direction; stop: () => void };

function directionOf(button: HTMLButtonElement): Direction {
  return button.value === "1" ? 1 : -1;
}

export function QuantityStepper({ value, max, cartFull, onCommit }: {
  value: number;
  max: number;
  cartFull: boolean;
  onCommit: (quantity: number) => void;
}) {
  const t = useT();
  const current = useRef({ value, max, onCommit });
  const hold = useRef<Hold | null>(null);
  const repeatedButton = useRef<HTMLButtonElement | null>(null);
  const stop = useCallback(() => {
    hold.current?.stop();
    hold.current = null;
  }, []);

  useLayoutEffect(() => {
    current.current = { value, max, onCommit };
    if ((hold.current?.direction === 1 && value >= max) || (hold.current?.direction === -1 && value <= 1)) stop();
  }, [value, max, onCommit, stop]);

  useEffect(() => {
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [stop]);

  function step(direction: Direction): boolean {
    const { value, max, onCommit } = current.current;
    const next = Math.min(max, Math.max(1, value + direction));
    if (next !== value) {
      current.current.value = next;
      onCommit(next);
    }
    return direction === 1 ? next < max : next > 1;
  }

  function begin(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || hold.current) return;
    repeatedButton.current = null;
    const button = event.currentTarget;
    const direction = directionOf(button);
    const stopRepeat = startQuantityHold(() => {
      repeatedButton.current = button;
      const keepGoing = button.isConnected && !button.disabled && step(direction);
      if (!keepGoing) stop();
      return keepGoing;
    });
    hold.current = { pointerId: event.pointerId, direction, stop: stopRepeat };
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    if (hold.current?.pointerId === event.pointerId) stop();
  }

  function checkPointer(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" || hold.current?.pointerId !== event.pointerId) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) stop();
  }

  const buttonEvents: ComponentProps<"button"> = {
    onPointerDown: begin,
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: end,
    onLostPointerCapture: end,
    onPointerMove: checkPointer,
    onBlur: (event) => {
      if (hold.current?.direction === directionOf(event.currentTarget)) stop();
    },
    onClick: (event) => {
      if (event.detail > 0 && repeatedButton.current === event.currentTarget) {
        repeatedButton.current = null;
        return;
      }
      step(directionOf(event.currentTarget));
    },
  };

  return (
    <div className="cat-stepper" role="group" aria-label={t("Số lượng")}>
      <button type="button" value={-1} aria-label={t("Giảm số lượng")} disabled={value <= 1} {...buttonEvents}>−</button>
      <QtyInput className="cat-qty-input" label={t("Số lượng")} value={value} max={max} onCommit={onCommit} />
      <button
        type="button"
        value={1}
        aria-label={t("Tăng số lượng")}
        disabled={value >= max}
        title={cartFull ? t("Bạn đã thêm hết số lượng còn lại vào giỏ") : undefined}
        {...buttonEvents}
      >+</button>
    </div>
  );
}
