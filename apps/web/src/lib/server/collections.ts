import "server-only";
import { cache } from "react";
import { CatalogUnavailable } from "./catalog-response";
import { getProducts } from "./catalog";
import { settled } from "./shared-render";
import {
  collectionProducts,
  type HomeCollection,
} from "../catalog/merchandising";
export const getCollectionProducts = cache(
  async (collection: HomeCollection) => {
    // On a cached page one failed query fails the render (a shelf missing part of its range must not be stored).
    const results = await settled(
      collection.queries.map((q) => getProducts({ q, sharedSearch: true })),
    );
    if (
      results.some((result) => result.status === "rejected") &&
      !results.some(
        (result) =>
          result.status === "fulfilled" && result.value.products.length > 0,
      )
    )
      throw new CatalogUnavailable("connection");
    return collectionProducts(
      collection,
      results.flatMap((result) =>
        result.status === "fulfilled" ? result.value.products : [],
      ),
    );
  },
);
