import 'server-only';
import { categoryImage } from './catalog';
import { getWebEnvironment } from './env';
import { publicImage } from '../catalog/image-delivery';
import type { MainNode, SectionNode, Subcategory } from '../catalog/taxonomy';

/** Which picture each level shows: the one staff uploaded, else a product photo. */

/** Product photos keyed by section and subcategory id, used where staff have not uploaded a picture. */
export type CategoryPhotos = Map<string, string>;
/** A picture staff uploaded for a main category or subcategory. */
export function uploadedPicture(url: string | undefined) {
  const { CLOUDINARY_CLOUD_NAME: cloudName, APP_ENV } = getWebEnvironment();
  return publicImage(url, cloudName, APP_ENV === 'production');
}
export function sectionPicture(section: SectionNode, photos: CategoryPhotos) {
  const curated = categoryImage(section.image, section.cloudinaryImages?.[0]);
  return curated !== '/product-placeholder.svg' ? curated : photos.get(section._id);
}
export const subcategoryPicture = (subcategory: Subcategory, photos: CategoryPhotos) => uploadedPicture(subcategory.cloudinaryImages?.[0]) ?? photos.get(subcategory._id);
/** A main category's own picture, else the first picture found among its sections. */
export const mainPicture = (main: MainNode, photos: CategoryPhotos) => uploadedPicture(main.iconImage) ?? main.sections.map(section => sectionPicture(section, photos)).find(Boolean);
