import type { CSSProperties } from "react";
import manifest from "../data/imageManifest.json";

type Entry = { w: number; h: number; stem: string; widths: number[] };
const images = manifest as Record<string, Entry>;

type PictureProps = {
  src: string;
  alt: string;
  /** CSS sizes attribute: how wide the image renders at each breakpoint. */
  sizes?: string;
  priority?: boolean;
  className?: string;
  style?: CSSProperties;
};

/**
 * Responsive image. Bundled photography gets WebP srcsets and its intrinsic size
 * (so layout is reserved before it loads); seller-uploaded URLs are served as-is.
 */
export function Picture({ src, alt, sizes = "100vw", priority = false, className, style }: PictureProps) {
  const entry = images[src];
  const loading = priority ? "eager" : "lazy";
  const fetchPriority = priority ? "high" : "auto";
  if (!entry) {
    return <img className={className} style={style} src={src} alt={alt} loading={loading} decoding="async" fetchPriority={fetchPriority} />;
  }
  const srcSet = entry.widths.map((width) => `/images/opt/${entry.stem}-${width}.webp ${width}w`).join(", ");
  return (
    <picture>
      <source type="image/webp" srcSet={srcSet} sizes={sizes} />
      <img
        className={className}
        style={style}
        src={src}
        alt={alt}
        width={entry.w}
        height={entry.h}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority}
      />
    </picture>
  );
}

type FrameProps = PictureProps & { zoom?: boolean; reveal?: boolean; lens?: boolean; cursor?: string; frameClassName?: string; frameStyle?: CSSProperties };

/** A rounded, clipped image frame: optional hover zoom, cursor lens (drift + light) and scroll reveal. */
export function Frame({ zoom = false, reveal = false, lens = zoom, cursor, frameClassName = "", frameStyle, ...picture }: FrameProps) {
  return (
    <div
      className={`frame${zoom ? " frame--zoom" : ""} ${frameClassName}`.trim()}
      style={frameStyle}
      data-reveal={reveal ? "image" : undefined}
      data-lens={lens ? "" : undefined}
      data-cursor={cursor}
    >
      <Picture {...picture} />
    </div>
  );
}
