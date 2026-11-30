import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PolicyArticle, StoreUnavailable } from "@/components";
import { MedusaUnavailableError } from "@/lib/medusa-error";
import { pageMetadata } from "@/lib/page-metadata";
import { toPolicyPage } from "@/lib/policy-content";
import { SITE_NAME } from "@/lib/site";
import { fetchSiteContent } from "@/lib/site-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const siteContent = await fetchSiteContent().catch(() => null);
  const page = siteContent && toPolicyPage(siteContent, "return");
  if (!page) return {};

  return {
    title: page.heading,
    description: `How returns and exchanges work at ${SITE_NAME}, including custom and personalized pieces.`,
    ...pageMetadata(page.href),
  };
}

export default async function ReturnPolicyPage() {
  let page;
  try {
    page = toPolicyPage(await fetchSiteContent(), "return");
  } catch (error) {
    if (error instanceof MedusaUnavailableError) return <StoreUnavailable />;
    throw error;
  }
  if (!page) notFound();

  return (
    <main id="main-content" tabIndex={-1}>
      <PolicyArticle heading={page.heading} sections={page.sections} />
    </main>
  );
}
