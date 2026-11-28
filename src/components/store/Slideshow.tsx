import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pause, Play } from "lucide-react";
import { Picture } from "../../lib/media";
import { setMotionPaused, useMotionPaused } from "../../lib/cinema";
import type { Slide } from "../../data/imageSets";

type Props = {
  slides: Slide[];
  /** Milliseconds each slide holds. */
  interval?: number;
  /** Delay before the first change, so neighbouring slideshows don't flip together. */
  offset?: number;
  sizes?: string;
  priority?: boolean;
  label: string;
  className?: string;
  style?: CSSProperties;
  /** "rise" wipes up from the horizon (large frames); "fade" dissolves (small frames). */
  transition?: "rise" | "fade";
  controls?: "full" | "progress" | "none";
  lens?: boolean;
  cursor?: string;
  /** Controlled mode (product gallery). */
  index?: number;
  onIndexChange?: (index: number) => void;
  /** Stops after the visitor picks a slide themselves. */
  holdOnInteract?: boolean;
  viewTransitionName?: string;
  /** Advance to the next image when the cursor arrives. */
  hoverAdvance?: boolean;
  /** Marks the stage as the shared element for product page transitions. */
  vtMedia?: boolean;
};

/**
 * Cinematic slideshow: each slide holds for `interval`, drifting slowly (Ken Burns),
 * then the next rises over it. Images load just before they are needed. The cursor
 * arriving plays the next scene at once. Playback pauses off-screen, in background
 * tabs, during keyboard focus, and whenever the visitor presses pause — one switch
 * pauses every slideshow.
 */
export default function Slideshow({
  slides,
  interval = 5000,
  offset = 0,
  sizes = "100vw",
  priority = false,
  label,
  className = "",
  style,
  transition = "rise",
  controls = "progress",
  lens = true,
  cursor,
  index: controlled,
  onIndexChange,
  holdOnInteract = false,
  viewTransitionName,
  hoverAdvance = true,
  vtMedia = false,
}: Props) {
  const [internal, setInternal] = useState(0);
  const index = controlled ?? internal;
  const [previous, setPrevious] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Set<number>>(() => new Set([0, 1]));
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const lastChange = useRef(0);
  const [held, setHeld] = useState(false);
  const globallyPaused = useMotionPaused();
  const root = useRef<HTMLDivElement>(null);
  const count = slides.length;
  const lastIndex = useRef(index);

  const go = (next: number) => {
    const target = ((next % count) + count) % count;
    if (target === index) return;
    if (controlled === undefined) setInternal(target);
    onIndexChange?.(target);
  };

  // Track the outgoing slide so it stays underneath while the new one rises.
  useEffect(() => {
    if (lastIndex.current !== index) {
      setPrevious(lastIndex.current);
      lastIndex.current = index;
      lastChange.current = Date.now();
      setLoaded((current) => new Set(current).add(index).add((index + 1) % count));
      const timer = window.setTimeout(() => setPrevious(null), 1500);
      return () => window.clearTimeout(timer);
    }
  }, [count, index]);

  useEffect(() => {
    const element = root.current;
    if (!element || !("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const [tabHidden, setTabHidden] = useState(() => document.visibilityState === "hidden");
  useEffect(() => {
    const onChange = () => setTabHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const playing = count > 1 && visible && !tabHidden && !globallyPaused && !held && !focused;
  const [started, setStarted] = useState(offset === 0);
  useEffect(() => {
    if (started || !playing) return;
    const timer = window.setTimeout(() => setStarted(true), offset);
    return () => window.clearTimeout(timer);
  }, [offset, playing, started]);

  useEffect(() => {
    if (!playing || !started) return;
    const timer = window.setTimeout(() => go(index + 1), interval);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, interval, playing, started]);

  if (!count) return <div className={`frame ${className}`} style={style} />;

  return (
    <div
      ref={root}
      className={`frame slideshow slideshow--${transition} ${className}`.trim()}
      style={{ ...style, "--interval": `${interval}ms` } as CSSProperties}
      role="group"
      aria-roledescription="slideshow"
      aria-label={label}
      data-lens={lens ? "" : undefined}
      data-cursor={cursor}
      data-playing={playing && started ? "true" : "false"}
      data-first={lastChange.current === 0 ? "" : undefined}
      onPointerEnter={(event) => {
        // Touching a picture plays its next scene straight away (then the rhythm resumes).
        if (event.pointerType === "mouse" && hoverAdvance && count > 1 && !globallyPaused && Date.now() - lastChange.current > 1600) {
          setLoaded((current) => new Set(current).add((index + 1) % count));
          go(index + 1);
        }
      }}
      onFocus={(event) => { if (event.target.matches(":focus-visible")) setFocused(true); }}
      onBlur={() => setFocused(false)}
    >
      <div className="slideshow__stage" style={viewTransitionName ? { viewTransitionName } : undefined} data-vt-media={vtMedia ? "" : undefined}>
        {slides.map((slide, slideIndex) => {
          if (!loaded.has(slideIndex) && slideIndex !== index) return null;
          const state = slideIndex === index ? "active" : slideIndex === previous ? "leaving" : "idle";
          const picture = (
            <Picture src={slide.src} alt={state === "active" ? slide.alt : ""} sizes={sizes} priority={priority && slideIndex === 0} />
          );
          return (
            <div
              key={`${slide.src}-${slideIndex}`}
              className="slide"
              data-state={state}
              data-drift={slideIndex % 4}
              aria-hidden={state !== "active"}
            >
              {slide.href ? (
                <a href={slide.href} tabIndex={state === "active" ? undefined : -1} aria-label={slide.caption ? `View ${slide.caption}` : undefined}>
                  {picture}
                </a>
              ) : picture}
            </div>
          );
        })}
      </div>
      {slides[index]?.caption && slides[index]?.href && (
        <a className="slideshow__caption" key={`caption-${index}`} href={slides[index].href} tabIndex={-1} aria-hidden="true">
          {slides[index].caption}
        </a>
      )}
      {controls !== "none" && count > 1 && (
        <div className="slideshow__controls">
          <div className="slideshow__progress" aria-hidden={controls !== "full" ? true : undefined}>
            {slides.map((_, dot) => {
              const bar = <span key={dot === index ? `${index}-${playing && started}` : dot} />;
              return controls === "full" ? (
                <button
                  key={dot}
                  type="button"
                  className="slideshow__dot"
                  data-active={dot === index}
                  data-done={dot < index}
                  aria-label={`Show image ${dot + 1} of ${count}`}
                  aria-current={dot === index ? "true" : undefined}
                  onClick={() => { go(dot); if (holdOnInteract) setHeld(true); }}
                >
                  {bar}
                </button>
              ) : (
                <span key={dot} className="slideshow__dot" data-active={dot === index} data-done={dot < index}>{bar}</span>
              );
            })}
          </div>
          {controls === "full" && (
            <button
              type="button"
              className="slideshow__toggle"
              data-magnetic
              aria-label={globallyPaused ? "Play slideshows" : "Pause slideshows"}
              aria-pressed={globallyPaused}
              onClick={() => { setMotionPaused(!globallyPaused); setHeld(false); }}
            >
              {globallyPaused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
