type StockPhoto = { src: string; id: string; label: string };

function photos(section: string, ids: string[]): StockPhoto[] {
  return ids.map((id, index) => ({
    src: `/images/rotations/${section}-${index + 2}.jpg`,
    id,
    label: `${section} rotation ${index + 2}`,
  }));
}

export const categoryRotations: Record<string, StockPhoto[]> = {
  clothing: photos("clothing", [
    "1558769132-cb1aea458c5e", "1769981281734-4d8cf9fe7b75",
    "1532453288672-3a27e9be9efd", "1777915836952-3c54a7888145",
  ]),
  food: photos("food", [
    "1550989460-0adf9ea622e2", "1761839257664-ecba169506c1",
    "1610832958506-aa56368176cf", "1579113800032-c38bd7635818",
  ]),
  bodycare: photos("bodycare", [
    "1631730486572-226d1f595b68", "1616750819456-5cdee9b85d22",
    "1581182800629-7d90925ad072", "1600857544200-b2f666a9a2ec",
  ]),
  household: photos("household", [
    "1556911220-e15b29be8c8f", "1773526535649-e89045ea57c0",
    "1605117012605-b68dedd4accc", "1610128361323-6e941c97f023",
  ]),
  footwear: photos("footwear", [
    "1542291026-7eec264c27ff", "1633464129147-777bdcc97c1d",
    "1603487742131-4160ec999306", "1758274406801-53151bcb4af7",
  ]),
};

export const offerRotation = photos("offer", [
  "1441984904996-e0b6ba687e04", "1612817288484-6f916006741a",
  "1509023667260-6677209e6fdf", "1565814636199-ae8133055c1c",
]);

export const storyRotation = photos("story", [
  "1583847268964-b28dc8f51f92", "1770736158887-9a0f3702416e",
  "1632927126546-e3e051a0ba6e", "1616046229478-9901c5536a45",
]);

export const rotationCredits = [...Object.values(categoryRotations).flat(), ...offerRotation, ...storyRotation];
