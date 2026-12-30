// ONE place to wire every photo and video.
// Slots that are `{}` have no photo yet and show the animated woven art. To add a photo, put the file in /public/images
// and replace `{}` with p("/images/<file name>", "alt text").
// 1. Put files in /public using the exact names below (see IMAGE_GUIDE.md for sizes + prompts).
// 2. Flip USE_PHOTOS (and USE_VIDEOS) to true. Until then the animated woven art shows.

import { imageOf, type Product } from "./products";

export const USE_PHOTOS = true;
export const USE_VIDEOS = true;

export interface Slot {
  image?: string;
  video?: string;
  poster?: string;
  alt?: string;
}

const p = (image: string, alt = ""): Slot => (USE_PHOTOS ? { image, alt } : {});
const v = (video: string, poster: string, alt = ""): Slot =>
  USE_VIDEOS ? { video, poster } : USE_PHOTOS ? { image: poster, alt } : {};

/** Product photo slot: the picture uploaded in the admin (otherwise the woven placeholder). */
export const productSlot = (product: Pick<Product, "id" | "name"> & { image?: string; colours?: Product["colours"] }, colour?: string): Slot => {
  const pick = colour ? product.colours?.find((c) => c.name === colour)?.image : undefined; // the chosen colour's picture
  const own = pick ?? product.image ?? imageOf(product.id); // pictures added in the admin
  return own ? { image: own, alt: product.name } : {}; // no stock photos: pictures come from the admin
};

export const images = {
  /** Home hero: 16:9 (video 1920x1080, poster still 2560x1440) */
  hero: v("/videos/hero2.mp4", "", "Silk saree with gold zari border"),

  /** Header "Sarees" menu feature card (The Bridal Edit): 3:2 (1200x800) */
  nav: {
    bridal: {},
    kurti: {},
  },

  /** Home category cards: 2:3 (1600x2400), keyed by category slug */
  collections: {
    sarees: p("/images/collection-sarees.png", "Silk sarees"),
    kurtis: p("/images/collection-kurtis.png", "Handwoven silk kurtis"),
    "gift-craft": p("/images/collection-gift-craft.png", "Saree gift packaging"),
  } as Record<string, Slot>,

  /** Home "shop by weave" tiles: 1:1 (1000x1000), keyed by weave slug */
  weaves: {
    kanjivaram: {},
    mysore: {},
    kasavu: {},
    gadwal: {},
    pochampally: {},
    uppada: {},
  } as Record<string, Slot>,

  /** Home "shop by occasion" cards: 4:5 (1600x2000), keyed by occasion slug */
  occasions: {
    wedding: {},
    festive: {},
    office: {},
    gifting: {},
  } as Record<string, Slot>,

  /** /occasions cards: 3:2 (1320x880). Reuses the home occasion photos until dedicated wide ones are added. */
  occasionCards: {
    wedding: {},
    festive: {},
    office: {},
    gifting: {},
  } as Record<string, Slot>,

  /** Collections pages: banner 2560x642 (burgundy overlay is added in code) */
  collectionBanner: p("/images/collections-banner.jpeg"),

  /** /collections cards: 4:5 (1600x2000), keyed by collection slug */
  collectionCards: {
    kanjivaram: p("/images/collection-kanjivaram.png", "Kanjivaram Heritage"),
    mysore: p("/images/collection-mysore.png", "Mysore Silk"),
    kasavu: p("/images/collection-kasavu.png", "Kerala Kasavu"),
    gadwal: p("/images/collection-gadwal.png", "Gadwal and Dharmavaram"),
    pochampally: p("/images/collection-pochampally.png", "Pochampally Ikat"),
    uppada: p("/images/collection-uppada.png", "Uppada and Venkatagiri"),
  } as Record<string, Slot>,

  /** Sign in / sign up / reset password panel: portrait 4:5 (1200x1500), a burgundy overlay is added in code */
  auth: [
    { kicker: "The Kanchipuram Edit", line: "Woven in gold, kept for generations." },
    { kicker: "The Mysore Edit", line: "Soft silk, made for long days." },
    { kicker: "The Bridal Edit", line: "Chosen with care, for a new chapter." },
  ] as (Slot & { kicker: string; line: string })[],

  /** Home closing consultation banner: 16:9 (2560x1440) */
  cta: {},

  /** Inner page hero bands: 2:1 (2560x1280), subject in the centre */
  pages: {
    about: {},
    craft: {},
    sustainability: {},
    contact: {},
    sarees: {},
    kurtis: {},
    "gift-craft": {},
  } as Record<string, Slot>,

  /** About page portrait: 4:5 (1600x2000) */
  aboutStory: {},

  /** Craft page pair: 4:3 (1600x1200) */
  craft: [{}, {}] as Slot[],

  /** Sustainability page pair: 4:5 (1600x2000) */
  sustainability: [{}, {}] as Slot[],
};
