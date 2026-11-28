import { useImageRotation } from "../lib/useImageRotation";

type ImageRotationProps = {
  images: string[];
  playing: boolean;
  width: number;
  height: number;
};

export default function ImageRotation({ images, playing, width, height }: ImageRotationProps) {
  const { frameRef, index } = useImageRotation<HTMLSpanElement>(playing, images.length);

  return (
    <span className="image-rotation" ref={frameRef} aria-hidden="true">
      {images.map((src, slideIndex) => (
        <img
          key={src}
          src={src}
          alt=""
          className="image-rotation__slide"
          data-active={index === slideIndex}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
        />
      ))}
    </span>
  );
}
