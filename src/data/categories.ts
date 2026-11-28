export type Category = {
  slug: string;
  name: string;
  image: string;
  alt: string;
  sourceId: string;
};

export const categories: Category[] = [
  {
    slug: "clothing",
    name: "Clothing",
    image: "/images/clothing.jpg",
    alt: "Clothing arranged on a rail.",
    sourceId: "1490481651871-ab68de25d43d",
  },
  {
    slug: "food",
    name: "Food & groceries",
    image: "/images/food.jpg",
    alt: "Fresh food arranged for a meal.",
    sourceId: "1542838132-92c53300491e",
  },
  {
    slug: "bodycare",
    name: "Bodycare",
    image: "/images/bodycare.jpg",
    alt: "An amber personal-care bottle.",
    sourceId: "1608571423902-eed4a5ad8108",
  },
  {
    slug: "household",
    name: "Household",
    image: "/images/household.jpg",
    alt: "Kitchen items arranged on a counter.",
    sourceId: "1556911220-bff31c812dba",
  },
  {
    slug: "footwear",
    name: "Footwear",
    image: "/images/footwear.jpg",
    alt: "Shoes photographed against a neutral background.",
    sourceId: "1543163521-1bf539c55dd2",
  },
];
