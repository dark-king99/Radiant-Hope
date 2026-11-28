import { useEffect, useRef, useSyncExternalStore } from "react";

/* ------------------------------------------------------------------------
   Shared motion preference: one switch pauses every slideshow on the site.
   Reduced-motion visitors start paused; the choice is remembered per device.
   ------------------------------------------------------------------------ */

const KEY = "rh-motion-paused";
const listeners = new Set<() => void>();

function readPaused(): boolean {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored !== null) return stored === "1";
  } catch {
    // storage unavailable — fall through to the system preference
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let paused = typeof window === "undefined" ? false : readPaused();

export function setMotionPaused(value: boolean): void {
  paused = value;
  try { localStorage.setItem(KEY, value ? "1" : "0"); } catch { /* ignore */ }
  listeners.forEach((listener) => listener());
}

export function useMotionPaused(): boolean {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => paused,
    () => false,
  );
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const finePointer = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/* ------------------------------------------------------------------------
   Cinema layer — pointer-driven responses, written straight to transforms
   on the element under the cursor (one rAF per frame, no React re-renders):
   • [data-lens]   photographs drift against the cursor and a soft light follows it
   • .btn, [data-magnetic]  buttons lean toward the cursor
   • cursor ring   a gold ring that trails the pointer and names what it is over
   ------------------------------------------------------------------------ */

type Lens = { element: HTMLElement; x: number; y: number; tx: number; ty: number; active: boolean };

export function CinemaLayer() {
  const ring = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!finePointer() || prefersReducedMotion()) return;
    document.documentElement.classList.add("cinema-pointer");
    const cursor = { x: window.innerWidth / 2, y: window.innerHeight / 2, rx: window.innerWidth / 2, ry: window.innerHeight / 2 };
    const lenses = new Map<HTMLElement, Lens>();
    let magnet: HTMLElement | null = null;
    let frame = 0;
    let visible = false;

    const tick = () => {
      frame = 0;
      let busy = false;
      // Cursor ring follows with a little lag
      cursor.rx += (cursor.x - cursor.rx) * 0.2;
      cursor.ry += (cursor.y - cursor.ry) * 0.2;
      if (ring.current) ring.current.style.transform = `translate3d(${cursor.rx}px, ${cursor.ry}px, 0)`;
      if (Math.abs(cursor.x - cursor.rx) > 0.2 || Math.abs(cursor.y - cursor.ry) > 0.2) busy = true;
      // Lenses ease toward their targets, and back to rest when left
      for (const lens of lenses.values()) {
        lens.x += (lens.tx - lens.x) * 0.12;
        lens.y += (lens.ty - lens.y) * 0.12;
        lens.element.style.setProperty("--lx", lens.x.toFixed(3));
        lens.element.style.setProperty("--ly", lens.y.toFixed(3));
        if (Math.abs(lens.tx - lens.x) > 0.002 || Math.abs(lens.ty - lens.y) > 0.002) busy = true;
        else if (!lens.active) {
          lens.element.style.removeProperty("--lx");
          lens.element.style.removeProperty("--ly");
          lenses.delete(lens.element);
        }
      }
      if (busy) frame = requestAnimationFrame(tick);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(tick); };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      if (!visible) {
        visible = true;
        cursor.rx = cursor.x; cursor.ry = cursor.y;
        ring.current?.setAttribute("data-visible", "true");
      }
      const target = event.target as Element | null;

      // Lens
      const lensEl = target?.closest?.<HTMLElement>("[data-lens]") ?? null;
      for (const lens of lenses.values()) if (lens.element !== lensEl && lens.active) { lens.active = false; lens.tx = 0; lens.ty = 0; lens.element.removeAttribute("data-lensing"); }
      if (lensEl) {
        const rect = lensEl.getBoundingClientRect();
        const lens = lenses.get(lensEl) ?? { element: lensEl, x: 0, y: 0, tx: 0, ty: 0, active: true };
        lens.active = true;
        lens.tx = (event.clientX - rect.left) / rect.width - 0.5;
        lens.ty = (event.clientY - rect.top) / rect.height - 0.5;
        lensEl.setAttribute("data-lensing", "true");
        lensEl.style.setProperty("--light-x", `${((event.clientX - rect.left) / rect.width) * 100}%`);
        lensEl.style.setProperty("--light-y", `${((event.clientY - rect.top) / rect.height) * 100}%`);
        lenses.set(lensEl, lens);
      }

      // Magnetic buttons
      const button = target?.closest?.<HTMLElement>(".btn:not(:disabled), [data-magnetic]") ?? null;
      if (magnet && magnet !== button) { magnet.style.removeProperty("translate"); magnet = null; }
      if (button) {
        const rect = button.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        button.style.translate = `${(dx * 0.18).toFixed(1)}px ${(dy * 0.3).toFixed(1)}px`;
        magnet = button;
      }

      // Cursor ring label
      const labelled = target?.closest?.<HTMLElement>("[data-cursor]");
      const text = labelled?.dataset.cursor ?? "";
      const hovering = Boolean(text) || Boolean(target?.closest?.("a, button, [role=button], label, select, input"));
      if (ring.current) {
        ring.current.dataset.mode = text ? "label" : hovering ? "hover" : "idle";
        if (label.current && label.current.textContent !== text) label.current.textContent = text;
      }
      schedule();
    };
    const onLeave = () => {
      visible = false;
      ring.current?.setAttribute("data-visible", "false");
      for (const lens of lenses.values()) { lens.active = false; lens.tx = 0; lens.ty = 0; lens.element.removeAttribute("data-lensing"); }
      if (magnet) { magnet.style.removeProperty("translate"); magnet = null; }
      schedule();
    };
    const onDown = () => ring.current?.setAttribute("data-press", "true");
    const onUp = () => ring.current?.removeAttribute("data-press");

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    return () => {
      document.documentElement.classList.remove("cinema-pointer");
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="cursor-ring" ref={ring} aria-hidden="true" data-visible="false" data-mode="idle">
      <span ref={label} />
    </div>
  );
}
