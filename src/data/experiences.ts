/**
 * The five storefront categories as "hours of the day". One CategoryLandingPage renders
 * every category from this configuration: copy, theme hour, hero composition and the
 * atmosphere photography used around the database-driven spotlight product.
 * A category the seller adds later falls back to `defaultExperience`.
 */

export type Hour = "dawn" | "noon" | "market" | "quiet" | "golden" | "evening";
export type HeroLayout = "editorial" | "market" | "still" | "room" | "evening";

export type Experience = {
  hour: Hour;
  hourLabel: string;
  layout: HeroLayout;
  /** Two-tone headline: the second part is set in italic accent. */
  headline: [string, string];
  lead: string;
  short: string;
  /** Atmosphere photograph (temporary stand-in) — never presented as a product. */
  scene: { src: string; alt: string };
  tile: { src: string; alt: string };
  cta: string;
  detailLabel: string;
};

export const experiences: Record<string, Experience> = {
  clothing: {
    hour: "noon",
    hourLabel: "Noon studio",
    layout: "editorial",
    headline: ["Express yourself.", "Wear your confidence."],
    lead: "Discover clothing thoughtfully selected to complement your style, confidence, and everyday expression.",
    short: "Express yourself. Wear your confidence.",
    scene: { src: "/images/hero-clothing.jpg", alt: "Clothing hanging in a softly lit studio." },
    tile: { src: "/images/hero-clothing.jpg", alt: "Clothing hanging in a softly lit studio." },
    cta: "View the piece",
    detailLabel: "Size & fit",
  },
  food: {
    hour: "market",
    hourLabel: "Market morning",
    layout: "market",
    headline: ["Good food. Better moments.", "Everyday living."],
    lead: "Discover everyday essentials and carefully selected products that make the little moments of life more enjoyable.",
    short: "Good food. Better moments.",
    scene: { src: "/images/hero-groceries.jpg", alt: "A busy market stall filled with fresh produce." },
    tile: { src: "/images/hero-groceries.jpg", alt: "A busy market stall filled with fresh produce." },
    cta: "View product",
    detailLabel: "Ingredients & storage",
  },
  bodycare: {
    hour: "quiet",
    hourLabel: "Quiet hour",
    layout: "still",
    headline: ["Make time", "for yourself."],
    lead: "Thoughtfully selected bodycare and personal essentials to make everyday self-care feel special.",
    short: "Make time for yourself.",
    scene: { src: "/images/hero-bodycare.jpg", alt: "A bodycare product resting in soft light." },
    tile: { src: "/images/hero-bodycare.jpg", alt: "A bodycare product resting in soft light." },
    cta: "View details",
    detailLabel: "Ingredients & use",
  },
  household: {
    hour: "golden",
    hourLabel: "Golden hour",
    layout: "room",
    headline: ["Make every space", "feel like home."],
    lead: "Discover thoughtful essentials that bring comfort, convenience, and beauty into your everyday spaces.",
    short: "Make every space feel like home.",
    scene: { src: "/images/hero-household.jpg", alt: "Ceramic kitchenware in warm afternoon light." },
    tile: { src: "/images/hero-household.jpg", alt: "Ceramic kitchenware in warm afternoon light." },
    cta: "View product",
    detailLabel: "Dimensions & materials",
  },
  footwear: {
    hour: "evening",
    hourLabel: "Evening",
    layout: "evening",
    headline: ["Step into", "something new."],
    lead: "Find footwear that brings together comfort, confidence, and personal style.",
    short: "Step into something new.",
    scene: { src: "/images/hero-footwear.jpg", alt: "Shoes photographed in evening light." },
    tile: { src: "/images/hero-footwear.jpg", alt: "Shoes photographed in evening light." },
    cta: "Choose your size",
    detailLabel: "Size & materials",
  },
};

export const defaultExperience: Experience = {
  hour: "noon",
  hourLabel: "New collection",
  layout: "editorial",
  headline: ["Something new", "for every day."],
  lead: "Thoughtfully selected essentials from Radiant Hope Store.",
  short: "Something new for every day.",
  scene: { src: "/images/store-offer.jpg", alt: "A bright shop interior." },
  tile: { src: "/images/store-offer.jpg", alt: "A bright shop interior." },
  cta: "View product",
  detailLabel: "Details",
};

export function experienceFor(slug: string, name?: string, description?: string | null): Experience {
  const found = experiences[slug];
  if (found) return found;
  return name
    ? { ...defaultExperience, headline: [name, "Something new for every day."], lead: description || defaultExperience.lead, short: description || defaultExperience.short }
    : defaultExperience;
}
