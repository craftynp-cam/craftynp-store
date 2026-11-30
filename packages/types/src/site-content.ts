import { z } from "zod";

export type SiteContentFieldType =
  "text" | "longText" | "boolean" | "image" | "money" | "email";

export type SiteContentField = {
  key: string;
  type: SiteContentFieldType;
  group: string;
  label: string;
  description: string;
  defaultValue: string;
  maxLength?: number;
};

export const SITE_CONTENT_FIELDS = [
  {
    key: "banner_enabled",
    type: "boolean",
    group: "Announcement bar",
    label: "Show the announcement bar",
    description: "Turn the bar above the header on or off.",
    defaultValue: "false",
  },
  {
    key: "banner_text",
    type: "text",
    group: "Announcement bar",
    label: "Announcement text",
    description: "One line shown across the top of every page.",
    defaultValue: "",
    maxLength: 200,
  },
  {
    key: "workshop_heading",
    type: "text",
    group: "Fresh from the workshop",
    label: "Section heading",
    description: "Sits above the gallery on the homepage.",
    defaultValue: "Fresh from the workshop",
    maxLength: 80,
  },
  {
    key: "workshop_intro",
    type: "text",
    group: "Fresh from the workshop",
    label: "Section intro",
    description: "One line shown under the heading.",
    defaultValue:
      "Real pieces we've made — the customization result, not a mockup.",
    maxLength: 160,
  },
  {
    key: "workshop_image_1",
    type: "image",
    group: "Fresh from the workshop",
    label: "Tile 1 image",
    description:
      "Square works best. Leave empty to hide this tile. Uploads immediately — shows on the site after Save.",
    defaultValue: "",
    maxLength: 512,
  },
  {
    key: "workshop_caption_1",
    type: "text",
    group: "Fresh from the workshop",
    label: "Tile 1 caption",
    description: "Also used as the image's alt text.",
    defaultValue: "",
    maxLength: 80,
  },
  {
    key: "workshop_image_2",
    type: "image",
    group: "Fresh from the workshop",
    label: "Tile 2 image",
    description:
      "Square works best. Leave empty to hide this tile. Uploads immediately — shows on the site after Save.",
    defaultValue: "",
    maxLength: 512,
  },
  {
    key: "workshop_caption_2",
    type: "text",
    group: "Fresh from the workshop",
    label: "Tile 2 caption",
    description: "Also used as the image's alt text.",
    defaultValue: "",
    maxLength: 80,
  },
  {
    key: "workshop_image_3",
    type: "image",
    group: "Fresh from the workshop",
    label: "Tile 3 image",
    description:
      "Square works best. Leave empty to hide this tile. Uploads immediately — shows on the site after Save.",
    defaultValue: "",
    maxLength: 512,
  },
  {
    key: "workshop_caption_3",
    type: "text",
    group: "Fresh from the workshop",
    label: "Tile 3 caption",
    description: "Also used as the image's alt text.",
    defaultValue: "",
    maxLength: 80,
  },
  {
    key: "workshop_image_4",
    type: "image",
    group: "Fresh from the workshop",
    label: "Tile 4 image",
    description:
      "Square works best. Leave empty to hide this tile. Uploads immediately — shows on the site after Save.",
    defaultValue: "",
    maxLength: 512,
  },
  {
    key: "workshop_caption_4",
    type: "text",
    group: "Fresh from the workshop",
    label: "Tile 4 caption",
    description: "Also used as the image's alt text.",
    defaultValue: "",
    maxLength: 80,
  },
  {
    key: "maker_eyebrow",
    type: "text",
    group: "About the maker",
    label: "Eyebrow",
    description: "Small uppercase label shown above the heading.",
    defaultValue: "About the maker",
    maxLength: 40,
  },
  {
    key: "maker_heading",
    type: "text",
    group: "About the maker",
    label: "Heading",
    description: "The section's main heading.",
    defaultValue: "Hi, I'm the one behind every order",
    maxLength: 100,
  },
  {
    key: "maker_body",
    type: "longText",
    group: "About the maker",
    label: "Body copy",
    description: "One paragraph introducing the maker.",
    defaultValue:
      "The Crafty NP started as a kitchen-table hobby and grew into a full workshop. I cut, press, and pack every piece myself — and I'll always send you a proof before anything gets printed.",
    maxLength: 600,
  },
  {
    key: "maker_image",
    type: "image",
    group: "About the maker",
    label: "Portrait",
    description:
      "Portrait orientation works best. Leave empty to hide the photo. Uploads immediately — shows on the site after Save.",
    defaultValue: "",
    maxLength: 512,
  },
  {
    key: "maker_image_alt",
    type: "text",
    group: "About the maker",
    label: "Portrait alt text",
    description: "Describes the photo for screen readers.",
    defaultValue: "The maker at her workbench",
    maxLength: 120,
  },
  {
    key: "maker_link_label",
    type: "text",
    group: "About the maker",
    label: "Link label",
    description: "Text for the link to the about page.",
    defaultValue: "Read the full story",
    maxLength: 40,
  },
  {
    key: "about_eyebrow",
    type: "text",
    group: "About page",
    label: "Hero eyebrow",
    description: "Small uppercase label shown above the hero heading.",
    defaultValue: "The maker",
    maxLength: 40,
  },
  {
    key: "about_heading",
    type: "text",
    group: "About page",
    label: "Hero heading",
    description: "The page's main heading.",
    defaultValue: "Hi, I'm Katherine — every order is made by my hands",
    maxLength: 120,
  },
  {
    key: "about_body",
    type: "longText",
    group: "About page",
    label: "Hero body copy",
    description: "One paragraph introducing the maker and the workshop.",
    defaultValue:
      "The Crafty NP started at my kitchen table and grew into a workshop I'm proud of. No middlemen, no mass factory — just me, my machines, and a lot of care packed into every parcel.",
    maxLength: 600,
  },
  {
    key: "about_image",
    type: "image",
    group: "About page",
    label: "Hero portrait",
    description:
      "Portrait orientation works best. Leave empty to hide the photo. Uploads immediately — shows on the site after Save.",
    defaultValue: "",
    maxLength: 512,
  },
  {
    key: "about_image_alt",
    type: "text",
    group: "About page",
    label: "Hero portrait alt text",
    description: "Describes the photo for screen readers.",
    defaultValue: "The maker in the workshop",
    maxLength: 120,
  },
  {
    key: "about_cta_label",
    type: "text",
    group: "About page",
    label: "Hero CTA label",
    description: "Text for the hero's link to the shop.",
    defaultValue: "Shop the work",
    maxLength: 40,
  },
  {
    key: "about_story_heading",
    type: "text",
    group: "About page",
    label: "Story heading",
    description: "Heading above the maker's story.",
    defaultValue: "How it started",
    maxLength: 80,
  },
  {
    key: "about_story_body",
    type: "longText",
    group: "About page",
    label: "Story body copy",
    description:
      "The maker's story, including the approach to custom work. Separate paragraphs with a blank line.",
    defaultValue:
      "What began as making stickers for friends turned into late nights learning my heat press, my cutter, and every quirk of vinyl and acrylic. Six years later I've shipped thousands of orders — but the promise hasn't changed: I treat your project like it's my own, and I won't print anything until you've seen a proof and love it.\n\nWhether you're grabbing a ready-made favorite or dreaming up something brand new, you're working directly with the person who'll actually make it. That's the whole point of buying handmade.",
    maxLength: 1200,
  },
  {
    key: "about_closing_heading",
    type: "text",
    group: "About page",
    label: "Closing heading",
    description: "Heading for the closing call-to-action band.",
    defaultValue: "Let's make something you'll be proud to hand out",
    maxLength: 120,
  },
  {
    key: "about_closing_body",
    type: "text",
    group: "About page",
    label: "Closing body copy",
    description: "One line under the closing heading.",
    defaultValue: "Browse what's ready to ship, or shop the full catalog.",
    maxLength: 200,
  },
  {
    key: "about_closing_cta_label",
    type: "text",
    group: "About page",
    label: "Closing CTA label",
    description: "Text for the closing band's link to the shop.",
    defaultValue: "Shop the store",
    maxLength: 40,
  },
  {
    key: "order_turnaround_note",
    type: "text",
    group: "Turnaround and shipping",
    label: "Production turnaround",
    description:
      "How long making the order takes. Shown on made-to-order product pages, on the confirmation page and in the confirmation email.",
    defaultValue:
      "Most pieces are made to order and leave the workshop in 3–5 business days.",
    maxLength: 160,
  },
  {
    key: "order_shipping_window_note",
    type: "text",
    group: "Turnaround and shipping",
    label: "Shipping window",
    description:
      "How long delivery takes once the order ships. Shown on every product page, on the confirmation page and in the confirmation email.",
    defaultValue:
      "Once shipped, delivery usually takes another 2–5 business days.",
    maxLength: 160,
  },
  {
    key: "ready_to_ship_heading",
    type: "text",
    group: "Ready-to-ship product pages",
    label: "Panel heading",
    description:
      "Heading of the panel under a ready-to-ship product's details. Leave empty to use the default.",
    defaultValue: "How your order gets to you",
    maxLength: 80,
  },
  {
    key: "ready_to_ship_step_title",
    type: "text",
    group: "Ready-to-ship product pages",
    label: "First step title",
    description:
      "Title of the step that says the piece is already made. Leave empty to use the default.",
    defaultValue: "It's already made",
    maxLength: 60,
  },
  {
    key: "ready_to_ship_step_body",
    type: "text",
    group: "Ready-to-ship product pages",
    label: "First step body",
    description:
      "One line under the first step's title. Leave empty to use the default.",
    defaultValue:
      "This piece was made by hand ahead of time, so there's no production wait.",
    maxLength: 200,
  },
  {
    key: "ready_to_ship_dispatch_note",
    type: "text",
    group: "Ready-to-ship product pages",
    label: "Dispatch time",
    description:
      "How soon a ready-to-ship piece leaves the workshop. Shown under the first step, in place of the production turnaround. Leave empty to hide it.",
    defaultValue:
      "Ready-to-ship pieces usually leave the workshop within a few business days.",
    maxLength: 160,
  },
  {
    key: "contact_phone",
    type: "text",
    group: "Get in touch",
    label: "Phone number",
    description: "Shown in the site footer. Leave empty to hide it.",
    defaultValue: "317.843.1640",
    maxLength: 40,
  },
  {
    key: "contact_email",
    type: "text",
    group: "Get in touch",
    label: "Email address",
    description: "Shown in the site footer. Leave empty to hide it.",
    defaultValue: "hello@thecraftynp.com",
    maxLength: 120,
  },
  {
    key: "contact_hours",
    type: "text",
    group: "Get in touch",
    label: "Hours of operation",
    description:
      "One line shown in the site footer, for example Mon–Fri 9am–5pm ET · Sat by appointment. Leave empty to hide it.",
    defaultValue: "",
    maxLength: 120,
  },
  {
    key: "shipping_flat_rate",
    type: "money",
    group: "Shipping",
    label: "Flat shipping rate (USD)",
    description:
      "What every order pays for shipping at checkout, in dollars — for example 10.00. Changes apply to new checkouts straight away.",
    defaultValue: "10.00",
    maxLength: 8,
  },
  {
    key: "custom_quote_email",
    type: "email",
    group: "Custom quotes",
    label: "Send quote requests to",
    description:
      "Where the Request a custom quote form is emailed. Reply to the email to answer the customer directly.",
    defaultValue: "info@thecraftynp.org",
    maxLength: 254,
  },
  {
    key: "return_policy_heading",
    type: "text",
    group: "Return policy",
    label: "Page heading",
    description:
      "The page's main heading, also used for its link in the site footer.",
    defaultValue: "Return policy",
    maxLength: 80,
  },
  {
    key: "return_policy_body",
    type: "longText",
    group: "Return policy",
    label: "Policy",
    description:
      "The full return policy. Separate paragraphs with a blank line. Leave empty to hide the page and its footer link.",
    defaultValue: "",
    maxLength: 10000,
  },
  {
    key: "return_policy_custom_items",
    type: "longText",
    group: "Return policy",
    label: "Custom and personalized items",
    description:
      "Whether custom and personalized pieces can be returned. Shown under its own heading after the policy. Leave empty to leave the section out.",
    defaultValue: "",
    maxLength: 4000,
  },
  {
    key: "order_policy_heading",
    type: "text",
    group: "Order policy",
    label: "Page heading",
    description:
      "The page's main heading, also used for its link in the site footer.",
    defaultValue: "Order policy",
    maxLength: 80,
  },
  {
    key: "order_policy_body",
    type: "longText",
    group: "Order policy",
    label: "Policy",
    description:
      "The full order policy. Separate paragraphs with a blank line. Leave empty to hide the page and its footer link.",
    defaultValue: "",
    maxLength: 10000,
  },
] as const satisfies readonly SiteContentField[];

export type SiteContentKey = (typeof SITE_CONTENT_FIELDS)[number]["key"];

export const SITE_CONTENT_KEYS = SITE_CONTENT_FIELDS.map(
  (field) => field.key,
) as [SiteContentKey, ...SiteContentKey[]];

export const siteContentKeySchema = z.enum(SITE_CONTENT_KEYS);

export const siteContentEntrySchema = z.object({
  key: siteContentKeySchema,
  value: z.string(),
});
export type SiteContentEntry = z.infer<typeof siteContentEntrySchema>;

export const siteContentUpdateSchema = z.object({
  entries: z.array(siteContentEntrySchema).min(1),
});
export type SiteContentUpdate = z.infer<typeof siteContentUpdateSchema>;

export type SiteContentFieldValue<Field extends SiteContentFieldType> =
  Field extends "boolean" ? boolean : string;

export type SiteContent = {
  [K in SiteContentKey]: SiteContentFieldValue<
    Extract<(typeof SITE_CONTENT_FIELDS)[number], { key: K }>["type"]
  >;
};

function findField(key: SiteContentKey): SiteContentField {
  const field = SITE_CONTENT_FIELDS.find((candidate) => candidate.key === key);
  if (!field) {
    throw new Error(`Unknown site content key: ${key}`);
  }
  return field;
}

export function siteContentDefault(key: SiteContentKey): string {
  return findField(key).defaultValue;
}

const MONEY_PATTERN = /^\d{1,4}(\.\d{1,2})?$/;

export function flatShippingAmount(value: string): number {
  const trimmed = value.trim();
  const source = MONEY_PATTERN.test(trimmed)
    ? trimmed
    : siteContentDefault("shipping_flat_rate");
  return Number(source);
}

function isAllowedImageUrl(value: string): boolean {
  return value.startsWith("/") || /^https?:\/\//i.test(value);
}

export function validateSiteContentValue(
  key: SiteContentKey,
  value: string,
): { success: true; value: string } | { success: false; message: string } {
  const field = findField(key);

  if (field.type === "boolean") {
    if (value !== "true" && value !== "false") {
      return {
        success: false,
        message: `${key} must be "true" or "false"`,
      };
    }
    return { success: true, value };
  }

  const trimmed = value.trim();
  if (field.maxLength != null && trimmed.length > field.maxLength) {
    return {
      success: false,
      message: `${key} must be at most ${field.maxLength} characters`,
    };
  }

  if (field.type === "image" && trimmed !== "" && !isAllowedImageUrl(trimmed)) {
    return {
      success: false,
      message: `${key} must be an image URL`,
    };
  }

  if (
    field.type === "email" &&
    !z.string().email().safeParse(trimmed).success
  ) {
    return {
      success: false,
      message: `${key} must be an email address`,
    };
  }

  if (field.type === "money" && !MONEY_PATTERN.test(trimmed)) {
    return {
      success: false,
      message: `${key} must be a dollar amount such as 10.00`,
    };
  }

  return { success: true, value: trimmed };
}

function coerceFieldValue(
  field: SiteContentField,
  rawValue: string,
): string | boolean {
  if (field.type === "boolean") {
    return rawValue === "true";
  }
  return rawValue;
}

export type SiteContentEntrySource = { key: string; value: string };

export function resolveSiteContent(
  entries: readonly SiteContentEntrySource[],
): SiteContent {
  const values = new Map(entries.map((entry) => [entry.key, entry.value]));

  return Object.fromEntries(
    SITE_CONTENT_FIELDS.map((field) => [
      field.key,
      coerceFieldValue(field, values.get(field.key) ?? field.defaultValue),
    ]),
  ) as SiteContent;
}
