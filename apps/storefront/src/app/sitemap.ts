import type { MetadataRoute } from "next";

import { fetchNavCategories } from "@/lib/categories";
import { toPolicyLinks } from "@/lib/policy-content";
import { fetchCatalogProducts } from "@/lib/product-list";
import { fetchRegion } from "@/lib/region";
import { fetchSiteContent } from "@/lib/site-content";
import { toSitemapEntries } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, region, siteContent] = await Promise.all([
    fetchNavCategories(),
    fetchRegion(),
    fetchSiteContent(),
  ]);
  const products = await fetchCatalogProducts({
    sort: "featured",
    regionId: region?.id,
  });

  return toSitemapEntries([
    ...toPolicyLinks(siteContent).map((policy) => policy.href),
    ...categories.map((category) => category.href),
    ...products.map((product) => product.card.href),
  ]);
}
