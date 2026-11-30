import { siteContentDefault } from "@craftynp/types";
import type { SiteContent, SiteContentKey } from "@craftynp/types";

import type { FooterLink, PolicySection } from "@/components";

import { splitAboutParagraphs } from "./about-content";
import { orderPolicyHref, returnPolicyHref } from "./routes";

export type PolicyKind = "return" | "order";

export type PolicyPageContent = {
  href: string;
  heading: string;
  sections: PolicySection[];
};

type PolicySource = {
  href: string;
  headingKey: SiteContentKey;
  bodyKey: SiteContentKey;
  extraSections: readonly { heading: string; key: SiteContentKey }[];
};

const POLICIES: Record<PolicyKind, PolicySource> = {
  return: {
    href: returnPolicyHref(),
    headingKey: "return_policy_heading",
    bodyKey: "return_policy_body",
    extraSections: [
      {
        heading: "Custom and personalized items",
        key: "return_policy_custom_items",
      },
    ],
  },
  order: {
    href: orderPolicyHref(),
    headingKey: "order_policy_heading",
    bodyKey: "order_policy_body",
    extraSections: [],
  },
};

const POLICY_ORDER: readonly PolicyKind[] = ["return", "order"];

function text(content: SiteContent, key: SiteContentKey): string {
  return String(content[key]).trim();
}

export function toPolicyPage(
  content: SiteContent,
  kind: PolicyKind,
): PolicyPageContent | null {
  const policy = POLICIES[kind];
  const body = splitAboutParagraphs(text(content, policy.bodyKey));
  if (body.length === 0) return null;

  const extras = policy.extraSections.flatMap((section) => {
    const paragraphs = splitAboutParagraphs(text(content, section.key));
    return paragraphs.length === 0
      ? []
      : [{ heading: section.heading, paragraphs }];
  });

  return {
    href: policy.href,
    heading:
      text(content, policy.headingKey) || siteContentDefault(policy.headingKey),
    sections: [{ heading: null, paragraphs: body }, ...extras],
  };
}

export function toPolicyLinks(content: SiteContent): FooterLink[] {
  return POLICY_ORDER.flatMap((kind) => {
    const page = toPolicyPage(content, kind);
    return page ? [{ name: page.heading, href: page.href }] : [];
  });
}
