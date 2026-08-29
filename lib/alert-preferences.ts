import { categories, type Category } from "./categories";

export type AlertPreferences = {
  brands: string[];
  categories: Category[];
};

export const defaultAlertPreferences: AlertPreferences = {
  brands: [],
  categories: categories.map((category) => category.value),
};

export function normalizeAlertPreferences(input: Partial<AlertPreferences>): AlertPreferences {
  const validCategories = new Set(categories.map((category) => category.value));

  const normalizedCategories = Array.isArray(input.categories)
    ? input.categories.filter((category): category is Category => validCategories.has(category))
    : defaultAlertPreferences.categories;

  const normalizedBrands = Array.isArray(input.brands)
    ? Array.from(
        new Set(
          input.brands
            .map((brand) => String(brand).trim())
            .filter(Boolean)
            .slice(0, 20),
        ),
      )
    : [];

  return {
    brands: normalizedBrands,
    categories: normalizedCategories.length > 0 ? normalizedCategories : defaultAlertPreferences.categories,
  };
}
