import { useEffect, useRef } from "react";

const INTERACTIVE = "a[href],button,[role='button'],summary,select,label[for],input[type='checkbox'],input[type='radio'],input[type='range']";
const TEXT_FIELD = "input:not([type='checkbox']):not([type='radio']):not([type='range']):not([type='button']):not([type='submit']),textarea,[contenteditable='true']";

type Box = { x: number; y: number; w: number; h: number; r: number };

const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

/**
 * Cursor: a precise dot plus a ring that follows with a spring feel. The ring snaps to the shape of
 * links and buttons, becomes a labelled disc over elements with data-cursor, squashes with speed,
 * shrinks on press and sends a pulse on click. Fine pointers only; off for reduced motion.
 */
export function Cursor() {
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fine.matches || reduced.matches) return;

    const ring = ringRef.current!;
    const label = labelRef.current!;
    const dot = dotRef.current!;
    const root = document.documentElement;
    root.classList.add("has-cursor");

    const mouse = { x: -100, y: -100 };
    const dotPos = { x: -100, y: -100 };
    const cur: Box = { x: -100, y: -100, w: 36, h: 36, r: 18 };
    const goal: Box = { ...cur };
    let mode: "idle" | "link" | "label" | "hide" = "idle";
    let pressed = false;
    let seen = false;
    let speed = 0;
    let angle = 0;
    let raf = 0;
    let lastX = 0;
    let lastY = 0;

    function setMode(next: typeof mode, labelText = "") {
      if (mode !== next) {
        mode = next;
        ring.dataset.mode = next;
        dot.dataset.mode = next;
      }
      if (label.textContent !== labelText) label.textContent = labelText;
    }

    function aim(target: Element | null) {
      if (!target || target.closest(TEXT_FIELD)) {
        setMode("hide");
        root.classList.add("cursor-native");
        return;
      }
      root.classList.remove("cursor-native");

      const interactive = target.closest(INTERACTIVE) as HTMLElement | null;
      if (interactive && !(interactive as HTMLButtonElement).disabled) {
        const rect = interactive.getBoundingClientRect();
        const compact = rect.width < 360 && rect.height < 120;
        if (compact) {
          const radius = parseFloat(getComputedStyle(interactive).borderTopLeftRadius) || 0;
          goal.w = rect.width + 14;
          goal.h = rect.height + 10;
          goal.r = Math.min(radius + 6, goal.h / 2);
          // Pull the ring a little toward the pointer so snapping feels magnetic.
          goal.x = rect.left + rect.width / 2 + (mouse.x - (rect.left + rect.width / 2)) * 0.14;
          goal.y = rect.top + rect.height / 2 + (mouse.y - (rect.top + rect.height / 2)) * 0.2;
          setMode("link");
          return;
        }
      }

      const labelled = target.closest("[data-cursor]") as HTMLElement | null;
      if (labelled) {
        goal.w = 92;
        goal.h = 92;
        goal.r = 46;
        goal.x = mouse.x;
        goal.y = mouse.y;
        setMode("label", labelled.dataset.cursor ?? "");
        return;
      }

      goal.w = interactive ? 56 : 36;
      goal.h = goal.w;
      goal.r = goal.w / 2;
      goal.x = mouse.x;
      goal.y = mouse.y;
      setMode(interactive ? "link" : "idle");
    }

    function onMove(event: PointerEvent) {
      if (event.pointerType !== "mouse" || reduced.matches || !fine.matches) return;
      mouse.x = event.clientX;
      mouse.y = event.clientY;
      if (!seen) {
        seen = true;
        dotPos.x = cur.x = mouse.x;
        dotPos.y = cur.y = mouse.y;
        lastX = mouse.x;
        lastY = mouse.y;
        root.classList.add("cursor-visible");
      }
      aim(event.target as Element | null);
    }

    function onDown(event: PointerEvent) {
      if (event.pointerType !== "mouse" || reduced.matches || !fine.matches) return;
      pressed = true;
      ring.dataset.pressed = "true";
      const pulse = document.createElement("div");
      pulse.className = "cursor-pulse";
      pulse.style.left = `${event.clientX}px`;
      pulse.style.top = `${event.clientY}px`;
      document.body.appendChild(pulse);
      pulse
        .animate(
          [
            { transform: "translate(-50%,-50%) scale(0.2)", opacity: 0.9 },
            { transform: "translate(-50%,-50%) scale(2.6)", opacity: 0 },
          ],
          { duration: 700, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        )
        .finished.finally(() => pulse.remove());
    }

    function onUp() {
      pressed = false;
      delete ring.dataset.pressed;
    }

    function onLeave() {
      root.classList.remove("cursor-visible");
      seen = false;
    }

    // A scroll or a page change moves elements under a still pointer, so re-aim every so often.
    function reaim() {
      if (seen) aim(document.elementFromPoint(mouse.x, mouse.y));
    }

    function frame() {
      const dx = mouse.x - lastX;
      const dy = mouse.y - lastY;
      lastX = mouse.x;
      lastY = mouse.y;
      speed = lerp(speed, Math.hypot(dx, dy), 0.2);
      if (speed > 1.5) angle = Math.atan2(dy, dx);

      dotPos.x = lerp(dotPos.x, mouse.x, 0.6);
      dotPos.y = lerp(dotPos.y, mouse.y, 0.6);
      dot.style.transform = `translate3d(${dotPos.x}px, ${dotPos.y}px, 0)`;

      if (mode === "idle") {
        goal.x = mouse.x;
        goal.y = mouse.y;
      } else if (mode === "label") {
        goal.x = mouse.x;
        goal.y = mouse.y;
      }
      const follow = mode === "link" ? 0.26 : 0.2;
      cur.x = lerp(cur.x, goal.x, follow);
      cur.y = lerp(cur.y, goal.y, follow);
      cur.w = lerp(cur.w, goal.w, 0.22);
      cur.h = lerp(cur.h, goal.h, 0.22);
      cur.r = lerp(cur.r, goal.r, 0.22);

      const stretch = mode === "idle" ? 1 + Math.min(speed / 70, 0.5) : 1;
      const squash = 1 / Math.sqrt(stretch);
      const press = pressed ? 0.82 : 1;
      ring.style.width = `${cur.w}px`;
      ring.style.height = `${cur.h}px`;
      ring.style.borderRadius = `${cur.r}px`;
      ring.style.transform = `translate3d(${cur.x - cur.w / 2}px, ${cur.y - cur.h / 2}px, 0) rotate(${mode === "idle" ? angle : 0}rad) scale(${stretch * press}, ${squash * press})`;
      raf = requestAnimationFrame(frame);
    }

    const reaimTimer = window.setInterval(reaim, 250);
    window.addEventListener("scroll", reaim, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    document.documentElement.addEventListener("pointerleave", onLeave);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(reaimTimer);
      window.removeEventListener("scroll", reaim);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      root.classList.remove("has-cursor", "cursor-visible", "cursor-native");
    };
  }, []);

  return (
    <div className="cursor" aria-hidden="true">
      <div className="cursor__ring" ref={ringRef} data-mode="idle">
        <span ref={labelRef} className="cursor__label" />
      </div>
      <div className="cursor__dot" ref={dotRef} data-mode="idle" />
    </div>
  );
}
