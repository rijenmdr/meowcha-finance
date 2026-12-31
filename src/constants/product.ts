// How many options (Color, Type…) a product may vary by. parseProduct enforces it too.
export const MAX_PRODUCT_OPTIONS = 5;

// 0.2 kg, then 0.5 to 10 kg in half-kilo steps. products_weight_kg_check enforces the same.
export const PRODUCT_WEIGHTS_KG = [0.2, ...Array.from({ length: 20 }, (_, i) => (i + 1) / 2)];
export const DEFAULT_PRODUCT_WEIGHT_KG = 0.2;
