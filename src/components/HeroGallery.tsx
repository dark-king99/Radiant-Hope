import { useImageRotation } from "../lib/useImageRotation";

const slides = [
  { src: "/images/hero-clothing.jpg", alt: "Light-colored clothes hanging on a rail.", name: "Clothing" },
  { src: "/images/hero-bodycare.jpg", alt: "Skincare bottles and a jar arranged on a counter.", name: "Bodycare" },
  { src: "/images/hero-household.jpg", alt: "Ceramic dishes and kitchen utensils arranged on a table.", name: "Household" },
  { src: "/images/hero-groceries.jpg", alt: "Fresh fruits and vegetables at a market.", name: "Food and groceries" },
  { src: "/images/hero-footwear.jpg", alt: "People wearing different styles of shoes.", name: "Footwear" },
];

export default function HeroGallery({ playing }: { playing: boolean }) {
  const { frameRef, index } = useImageRotation<HTMLDivElement>(playing, slides.length);

  return (
      <div className="hero__image-frame" ref={frameRef} role="group" aria-label="Store categories">
        <div className="hero__zoom">
          {slides.map((slide, slideIndex) => (
            <img
              key={slide.src}
              className="hero__slide"
              data-active={slideIndex === index}
              src={slide.src}
              alt={slide.alt}
              aria-hidden={slideIndex !== index}
              width="1200"
              height="1800"
              fetchPriority={slideIndex === 0 ? "high" : "auto"}
              loading={slideIndex === 0 ? "eager" : "lazy"}
              decoding="async"
              data-source="stand-in"
              data-subject={slide.name}
            />
          ))}
        </div>
      </div>
  );
}
