/**
 * Six-image sets for the cinematic slideshows. All are temporary Unsplash stand-ins
 * (see /credits) and are atmosphere, never presented as a specific product.
 */
export type Slide = { src: string; alt: string; href?: string; caption?: string };

const set = (alt: string, sources: string[]): Slide[] => sources.map((src) => ({ src, alt }));

export const imageSets: Record<string, Slide[]> = {
  home: [
    { src: "/images/store-story.jpg", alt: "Morning light falling into a calm living room." },
    { src: "/images/rotations/story-3.jpg", alt: "A bright, calm living space." },
    { src: "/images/store-offer.jpg", alt: "A market stall full of fresh fruit." },
    { src: "/images/rotations/story-5.jpg", alt: "Soft daylight across a home interior." },
    { src: "/images/hero-clothing-rack.jpg", alt: "Clothing hanging on a simple rail." },
    { src: "/images/rotations/story-2.jpg", alt: "Morning light across a living room." },
  ],
  story: set("A calm home interior in daylight.", [
    "/images/rotations/story-3.jpg", "/images/rotations/story-2.jpg", "/images/rotations/story-4.jpg",
    "/images/rotations/story-5.jpg", "/images/store-story.jpg", "/images/rotations/offer-2.jpg",
  ]),
  offer: set("Everyday goods arranged in warm light.", [
    "/images/rotations/story-2.jpg", "/images/rotations/offer-3.jpg", "/images/rotations/offer-4.jpg",
    "/images/rotations/offer-5.jpg", "/images/store-offer.jpg", "/images/rotations/offer-2.jpg",
  ]),
  clothing: set("Clothing in a softly lit studio.", [
    "/images/hero-clothing.jpg", "/images/rotations/clothing-5.jpg", "/images/rotations/clothing-2.jpg",
    "/images/rotations/clothing-3.jpg", "/images/hero-clothing-rack.jpg", "/images/rotations/clothing-4.jpg",
  ]),
  food: set("Fresh produce at a morning market.", [
    "/images/hero-groceries.jpg", "/images/food.jpg", "/images/rotations/food-2.jpg",
    "/images/rotations/food-3.jpg", "/images/rotations/food-4.jpg", "/images/rotations/food-5.jpg",
  ]),
  bodycare: set("Bodycare essentials in soft light.", [
    "/images/hero-bodycare.jpg", "/images/bodycare.jpg", "/images/rotations/bodycare-2.jpg",
    "/images/rotations/bodycare-3.jpg", "/images/rotations/bodycare-4.jpg", "/images/rotations/bodycare-5.jpg",
  ]),
  household: set("Homewares in warm golden light.", [
    "/images/hero-household.jpg", "/images/household.jpg", "/images/rotations/household-2.jpg",
    "/images/rotations/household-3.jpg", "/images/rotations/household-4.jpg", "/images/rotations/household-5.jpg",
  ]),
  footwear: set("Shoes photographed in evening light.", [
    "/images/hero-footwear.jpg", "/images/footwear.jpg", "/images/rotations/footwear-2.jpg",
    "/images/rotations/footwear-3.jpg", "/images/rotations/footwear-4.jpg", "/images/rotations/footwear-5.jpg",
  ]),
};

export function categorySet(slug: string): Slide[] {
  return imageSets[slug] ?? imageSets.offer;
}

/** A product reel: real product photographs first, padded to six with the category's atmosphere. */
export function productReel(
  products: Array<{ slug: string; name: string; images: Array<{ url: string; alt: string }> }>,
  slug: string,
  size = 6,
): Slide[] {
  const slides: Slide[] = [];
  for (const product of products) {
    for (const image of product.images.slice(0, products.length > 1 ? 1 : 3)) {
      if (slides.length < size && !slides.some((slide) => slide.src === image.url)) {
        slides.push({ src: image.url, alt: image.alt, href: `/p/${encodeURIComponent(product.slug)}`, caption: product.name });
      }
    }
  }
  for (const slide of categorySet(slug)) {
    if (slides.length >= size) break;
    if (!slides.some((item) => item.src === slide.src)) slides.push(slide);
  }
  return slides;
}
