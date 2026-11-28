import { useEffect, useRef, type CSSProperties, type RefObject } from "react";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The brand intro plays once per tab, only for the first couple of seconds after the app loads.
const loadedAt = typeof performance !== "undefined" ? performance.now() : 0;
let introAllowed = true;
try {
  introAllowed = !window.sessionStorage.getItem("rh-intro");
  window.sessionStorage.setItem("rh-intro", "1");
} catch {
  introAllowed = true;
}
export function introActive(): boolean {
  return introAllowed && !reducedMotion() && performance.now() - loadedAt < 2500;
}

/** Page-wide motion: reveal-on-scroll, scroll velocity and header state. Mount once. */
export function useGlobalMotion(): void {
  useEffect(() => {
    if (reducedMotion()) return;
    const root = document.documentElement;
    root.classList.add("motion-on");

    const revealer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-in", "");
          revealer.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    const scan = () => document.querySelectorAll("[data-reveal]:not([data-in])").forEach((node) => revealer.observe(node));
    scan();
    const mutations = new MutationObserver(scan);
    mutations.observe(document.body, { childList: true, subtree: true });

    let lastY = window.scrollY;
    let velocity = 0;
    let frame = 0;
    const tick = () => {
      const y = window.scrollY;
      velocity += (y - lastY - velocity) * 0.18;
      lastY = y;
      root.style.setProperty("--skew", `${clamp(velocity * -0.22, -9, 9).toFixed(2)}deg`);
      root.toggleAttribute("data-scrolled", y > 24);
      if (Math.abs(velocity) > 0.05) frame = requestAnimationFrame(tick);
      else {
        root.style.setProperty("--skew", "0deg");
        frame = 0;
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      revealer.disconnect();
      mutations.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      root.classList.remove("motion-on");
    };
  }, []);
}

/** Homepage choreography: entrance, hero parallax and tilt, magnetic buttons and the page colour morph. */
export function useHomeMotion(ref: RefObject<HTMLElement | null>, delay: number): void {
  useEffect(() => {
    const home = ref.current;
    if (!home) return;
    if (reducedMotion()) {
      home.classList.add("is-ready");
      return;
    }

    let cancelled = false;
    const start = () => {
      window.setTimeout(() => {
        if (!cancelled) home.classList.add("is-ready");
      }, delay);
    };
    void Promise.race([document.fonts.ready, new Promise((resolve) => window.setTimeout(resolve, 900))]).then(start);

    const tones = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) home.dataset.tone = (entry.target as HTMLElement).dataset.tone ?? "paper";
        }
      },
      { rootMargin: "-48% 0px -48% 0px" },
    );
    home.querySelectorAll("[data-tone]").forEach((section) => {
      if (section !== home) tones.observe(section);
    });

    const media = home.querySelector<HTMLElement>("[data-tilt]");
    const magnets = [...home.querySelectorAll<HTMLElement>("[data-magnetic]")];
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let pointer = { x: -1000, y: -1000 };
    let pointerFrame = 0;
    const updatePointer = () => {
      pointerFrame = 0;
      if (media) {
        const rect = media.getBoundingClientRect();
        const inside = pointer.x > rect.left - 80 && pointer.x < rect.right + 80 && pointer.y > rect.top - 80 && pointer.y < rect.bottom + 80;
        const nx = inside ? clamp((pointer.x - rect.left) / rect.width - 0.5, -0.6, 0.6) : 0;
        const ny = inside ? clamp((pointer.y - rect.top) / rect.height - 0.5, -0.6, 0.6) : 0;
        media.style.setProperty("--rx", `${(-ny * 9).toFixed(2)}deg`);
        media.style.setProperty("--ry", `${(nx * 11).toFixed(2)}deg`);
        media.style.setProperty("--ix", `${(nx * -22).toFixed(1)}px`);
        media.style.setProperty("--iy", `${(ny * -22).toFixed(1)}px`);
      }
      for (const magnet of magnets) {
        const rect = magnet.getBoundingClientRect();
        const dx = pointer.x - (rect.left + rect.width / 2);
        const dy = pointer.y - (rect.top + rect.height / 2);
        const near = Math.hypot(dx, dy) < 110;
        magnet.style.setProperty("--mx", near ? `${(dx * 0.32).toFixed(1)}px` : "0px");
        magnet.style.setProperty("--my", near ? `${(dy * 0.4).toFixed(1)}px` : "0px");
      }
    };
    const onPointer = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (!pointerFrame) pointerFrame = requestAnimationFrame(updatePointer);
    };
    if (finePointer) window.addEventListener("pointermove", onPointer, { passive: true });

    const hero = home.querySelector<HTMLElement>(".hero");
    let scrollFrame = 0;
    const updateScroll = () => {
      scrollFrame = 0;
      const height = hero?.offsetHeight ?? window.innerHeight;
      home.style.setProperty("--hp", clamp(window.scrollY / height, 0, 1.2).toFixed(4));
    };
    const onScroll = () => {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    updateScroll();

    return () => {
      cancelled = true;
      tones.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(pointerFrame);
      cancelAnimationFrame(scrollFrame);
    };
  }, [ref, delay]);
}

/** Splits a heading into words that rise out of a mask, one after another. */
export function SplitWords({ text, step = 1, offset = 0 }: { text: string; step?: number; offset?: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="sw">
        {words.map((word, index) => (
          <span className="sw__w" key={`${word}-${index}`}>
            <span className="sw__i" style={{ "--wi": offset + index * step } as CSSProperties}>{word}</span>
            {index < words.length - 1 ? " " : ""}
          </span>
        ))}
      </span>
    </>
  );
}

/** Words light up one by one as the reader scrolls through the quote. */
export function ScrollWords({ parts, className }: { parts: Array<{ text: string; strong?: boolean }>; className?: string }) {
  const ref = useRef<HTMLQuoteElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const words = [...element.querySelectorAll<HTMLElement>(".mo-w")];
    if (reducedMotion()) {
      words.forEach((word) => word.classList.add("is-on"));
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const { top } = element.getBoundingClientRect();
      const progress = clamp((window.innerHeight * 0.92 - top) / (window.innerHeight * 0.55), 0, 1);
      const lit = Math.ceil(progress * words.length);
      words.forEach((word, index) => word.classList.toggle("is-on", index < lit));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <blockquote className={`mo-wh ${className ?? ""}`} ref={ref}>
      {parts.map((part, partIndex) => {
        const words = part.text.split(/\s+/).filter(Boolean).map((word, index) => (
          <span key={`${partIndex}-${index}`}>
            <span className="mo-w">{word}</span>{" "}
          </span>
        ));
        return part.strong ? <strong key={partIndex}>{words}</strong> : <span key={partIndex}>{words}</span>;
      })}
    </blockquote>
  );
}
