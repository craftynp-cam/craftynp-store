import { resolveSiteContent } from "@craftynp/types";
import type { SiteContentEntrySource } from "@craftynp/types";

import { toPolicyLinks, toPolicyPage } from "@/lib/policy-content";

function content(entries: SiteContentEntrySource[]) {
  return resolveSiteContent(entries);
}

describe("toPolicyPage", () => {
  it("is null while the policy body is empty, so the page 404s", () => {
    expect(toPolicyPage(content([]), "return")).toBeNull();
    expect(
      toPolicyPage(
        content([{ key: "order_policy_body", value: "  \n\n " }]),
        "order",
      ),
    ).toBeNull();
  });

  it("is null when only the custom items section is filled in", () => {
    expect(
      toPolicyPage(
        content([
          {
            key: "return_policy_custom_items",
            value: "Custom items are final.",
          },
        ]),
        "return",
      ),
    ).toBeNull();
  });

  it("splits the owner's blank lines into paragraphs and keeps single line breaks inside one", () => {
    const page = toPolicyPage(
      content([
        {
          key: "order_policy_body",
          value: "Orders ship in a week.\n\nWe accept:\n- cards\n- Link",
        },
      ]),
      "order",
    );

    expect(page).toEqual({
      href: "/order-policy",
      heading: "Order policy",
      sections: [
        {
          heading: null,
          paragraphs: ["Orders ship in a week.", "We accept:\n- cards\n- Link"],
        },
      ],
    });
  });

  it("adds the custom and personalized items section under its own heading", () => {
    const page = toPolicyPage(
      content([
        { key: "return_policy_heading", value: "Returns" },
        { key: "return_policy_body", value: "Returns within 30 days." },
        {
          key: "return_policy_custom_items",
          value: "Custom pieces are final sale.\n\nUnless we made a mistake.",
        },
      ]),
      "return",
    );

    expect(page).toEqual({
      href: "/return-policy",
      heading: "Returns",
      sections: [
        { heading: null, paragraphs: ["Returns within 30 days."] },
        {
          heading: "Custom and personalized items",
          paragraphs: [
            "Custom pieces are final sale.",
            "Unless we made a mistake.",
          ],
        },
      ],
    });
  });

  it("falls back to the default heading when the owner clears it", () => {
    const page = toPolicyPage(
      content([
        { key: "return_policy_heading", value: "   " },
        { key: "return_policy_body", value: "Returns within 30 days." },
      ]),
      "return",
    );

    expect(page?.heading).toBe("Return policy");
  });
});

describe("toPolicyLinks", () => {
  it("links only the policies that have a body, named by their heading", () => {
    expect(
      toPolicyLinks(
        content([
          { key: "order_policy_heading", value: "Ordering" },
          { key: "order_policy_body", value: "Orders ship in a week." },
        ]),
      ),
    ).toEqual([{ name: "Ordering", href: "/order-policy" }]);
  });

  it("lists the return policy before the order policy", () => {
    expect(
      toPolicyLinks(
        content([
          { key: "order_policy_body", value: "Orders ship in a week." },
          { key: "return_policy_body", value: "Returns within 30 days." },
        ]),
      ),
    ).toEqual([
      { name: "Return policy", href: "/return-policy" },
      { name: "Order policy", href: "/order-policy" },
    ]);
  });
});
