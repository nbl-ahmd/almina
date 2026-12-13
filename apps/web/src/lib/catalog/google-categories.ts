// Each shop category (the one staff pick in Basics) mapped to Google's product taxonomy, so every product reaches Google with
// a category and staff never type one. A product's own "Google product category" (More details) still wins when it is filled in.
//
// To cover a new category: add a line below with the category's name and the ID from Google's list
// (https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt). Categories left out are not guessed: Google works
// the category out itself, as it does for the crawled products. Medicine categories, Sexual Wellness and the adult "Diaper" category
// are left out on purpose (healthcare and adult policies).
const googleCategories: Record<string, readonly [id: number, path: string]> = {
  // Beauty Care
  'Skincare': [567, 'Health & Beauty > Personal Care > Cosmetics > Skin Care'],
  'Hair Care': [486, 'Health & Beauty > Personal Care > Hair Care'],
  'Sun Care': [567, 'Health & Beauty > Personal Care > Cosmetics > Skin Care'],
  'Lip Care': [482, 'Health & Beauty > Personal Care > Cosmetics > Skin Care > Lip Balms & Treatments'],
  'Cosmetics': [473, 'Health & Beauty > Personal Care > Cosmetics'],
  'Nail Care': [478, 'Health & Beauty > Personal Care > Cosmetics > Nail Care'],
  'Fragrances': [479, 'Health & Beauty > Personal Care > Cosmetics > Perfume & Cologne'],
  // Home Healthcare
  'Medical Devices & Monitors': [491, 'Health & Beauty > Health Care'],
  'Medical Supplies': [491, 'Health & Beauty > Health Care'],
  'First Aid': [508, 'Health & Beauty > Health Care > First Aid'],
  'Orthopedic Supports': [523, 'Health & Beauty > Health Care > Supports & Braces'],
  'Wheel Chair and Walkers': [519, 'Health & Beauty > Health Care > Mobility & Accessibility'],
  'Health Monitors': [494, 'Health & Beauty > Health Care > Biometric Monitors'],
  // Mother & Baby Care
  'Baby Care': [537, 'Baby & Toddler'],
  'Baby Feeding': [561, 'Baby & Toddler > Nursing & Feeding'],
  'Baby Milk & Nutrition': [562, 'Baby & Toddler > Nursing & Feeding > Baby & Toddler Food'],
  // Nutrition & Supplements
  'Vitamins & Supplements': [525, 'Health & Beauty > Health Care > Fitness & Nutrition > Vitamins & Supplements'],
  'Nutrition': [2890, 'Health & Beauty > Health Care > Fitness & Nutrition'],
  // Personal Care
  'Oral Care': [526, 'Health & Beauty > Personal Care > Oral Care'],
  'Body Care': [2915, 'Health & Beauty > Personal Care'],
  'Deodorants': [484, 'Health & Beauty > Personal Care > Deodorant & Anti-Perspirant'],
  'Foot Care': [515, 'Health & Beauty > Personal Care > Foot Care'],
  'Feminine Care': [485, 'Health & Beauty > Personal Care > Feminine Sanitary Supplies'],
  'Condoms': [775, 'Health & Beauty > Health Care > Condoms'],
  'Mens Care': [2915, 'Health & Beauty > Personal Care'],
  // Sports Nutrition
  'Proteins': [2890, 'Health & Beauty > Health Care > Fitness & Nutrition'],
  'Amino Acids': [2890, 'Health & Beauty > Health Care > Fitness & Nutrition'],
  'Protein Bars & Drinks': [2890, 'Health & Beauty > Health Care > Fitness & Nutrition'],
  'Pre-Workout & Energy': [2890, 'Health & Beauty > Health Care > Fitness & Nutrition'],
  'Weight Management': [2890, 'Health & Beauty > Health Care > Fitness & Nutrition'],
  'Sports Accessories': [988, 'Sporting Goods'],
};
const key = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const byName = new Map(Object.entries(googleCategories).map(([name, [id]]) => [key(name), String(id)]));

/** Google's category ID for a shop category name, or undefined when it is not mapped. Spelling, case and "&" vs "and" do not matter. */
export function googleCategoryFor(categoryName: string): string | undefined {
  return byName.get(key(categoryName));
}
export const googleCategoryMap = googleCategories;
