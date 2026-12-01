/** The desktop category menu: names, addresses and pictures only. The browser asks for it when the menu is first
 *  opened, so ordinary pages carry just the main category names. */
export type MenuEntry = { id: string; name: string; href: string; picture?: string | undefined };
export type MenuSection = MenuEntry & { subcategories: MenuEntry[] };
export type MenuMain = MenuEntry & { sections: MenuSection[] };
export type CategoryMenuData = { mains: MenuMain[] };
export const categoryMenuPath = (locale: 'en' | 'ar') => `/api/category-menu?locale=${locale}`;
/** Shared by the browser and the hosting edge for a short time; a change by staff shows within a few minutes. */
export const categoryMenuCache = 'public, max-age=60, s-maxage=120';
