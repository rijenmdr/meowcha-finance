// One sellable option combination (e.g. Color: Olive, Type: Lined) with its own stock and price.
export interface ProductVariant {
  id: string;
  options: Record<string, string>; // one value per Product.optionNames entry
  quantity: number;
  price: number;
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  optionNames: string[];
  weightKg: number; // shipping weight of one unit
  variants: ProductVariant[];
  imageIds: string[]; // ordered, position 1 is the cover, max 5
}

export interface ProductSubmitValues {
  id?: string;
  name: string;
  categoryId: string;
  optionNames: string[];
  weightKg: number;
  variants: ProductVariant[];
  imageIds: string[];
}

// A variant as the order editor's picker lists it: product and options as one label, with price and stock.
export interface VariantOption {
  id: string;
  name: string;
  details: string;
  label: string;
  price: number;
  quantity: number;
}
