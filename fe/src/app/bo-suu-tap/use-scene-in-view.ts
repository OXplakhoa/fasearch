"use client";

import { useEffect, type RefObject } from "react";

type ObserverCtor = typeof IntersectionObserver;
type VisibilityDoc = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

/** A scene runs only while it is intersecting and the tab is not hidden. */
export function sceneIsActive(intersecting: boolean, visibilityState: string): boolean {
  return intersecting && visibilityState !== "hidden";
}

/**
 * Wires `data-in-view` on an element. Uses the latest observer entry (callbacks can batch
 * several), and returns a cleanup. Injectable so it can be unit tested.
 */
export function observeSceneInView(
  element: Element,
  doc: VisibilityDoc,
  Observer: ObserverCtor | undefined,
): () => void {
  if (!Observer) return () => {};
  let intersecting = false;
  const sync = () => element.toggleAttribute("data-in-view", sceneIsActive(intersecting, doc.visibilityState));
  const observer = new Observer((entries) => {
    const entry = entries.at(-1);
    if (!entry) return;
    intersecting = entry.isIntersecting;
    sync();
  });
  observer.observe(element);
  doc.addEventListener("visibilitychange", sync);
  return () => {
    observer.disconnect();
    doc.removeEventListener("visibilitychange", sync);
  };
}

/**
 * Marks a decorative scene with `data-in-view` only while it is on screen and the tab is
 * visible. CSS keeps every scene animation `paused` unless that attribute is present, so an
 * off-screen or hidden scene costs nothing and resumes from the same frame.
 */
export function useSceneInView(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return observeSceneInView(element, document, typeof IntersectionObserver === "undefined" ? undefined : IntersectionObserver);
  }, [ref]);
}
