# AGENTS.md — Medusa backend

Medusa 2.18 on port **9000**, admin dashboard at **`/app`**. Shared zod schemas
come from `@craftynp/types`. Repo-wide setup, commands, and conventions are in
the root [AGENTS.md](../../AGENTS.md).

Custom modules live in `src/modules` and are registered in `medusa-config.ts`:
`site-content`, `artwork`, `order-status`, `shipstation` and
`shipstation-fulfillment`, `stripe-tax` (which registers both a module and a
tax provider), `notification-resend`, `auth-auth0`, and
`auth-google-workspace`.

## Layout and config

- **Site-content fields are declared by the `SITE_CONTENT_FIELDS` registry in
  `@craftynp/types`, not by the `siteContent` module.** Adding a field —
  including an `image` field, whose stored value is just the URL string — is a
  registry change, never a migration.
- **A category carries two settings of its own, on its `metadata`**: the
  homepage carousel image below, and `artwork_min_dpi`. Each has its own widget
  on `product_category.details.side.after` — Medusa stacks both — and both must
  spread the existing metadata into their update, because Medusa replaces the
  jsonb column wholesale and an unspread write destroys the other one.
  **Spreading is not enough on its own: each widget must re-read the category
  inside its `mutationFn`, immediately before writing.** A copy fetched when
  the widget mounted is stale the moment its sibling saves, and spreading that
  copy destroys exactly what the sibling just wrote. Cross-invalidating the
  other widget's query key keeps the _displayed_ value honest but does not fix
  the write — invalidation is asynchronous, and the race is what does the
  damage. This was a live bug the moment a second widget joined the zone, and
  it is invisible to `tsc`, to Jest (nothing under `src/admin` is testable) and
  to a single-widget zone; it showed up only on a real save in a real
  dashboard.
- **Category imagery is not site content.** The storefront's homepage carousel
  renders one slide per product category and reads each slide's photo from that
  category's own `metadata.image_url` / `metadata.image_alt`, written by the
  `product_category.details.side.after` widget in
  `src/admin/widgets/category-image.tsx`. Fixed site-content slots cannot track
  a category list the client edits freely. **The widget must spread the existing
  metadata into its update** — Medusa replaces the jsonb column wholesale, so an
  unspread write silently destroys every other key on the category.
- **A product's customization declaration lives on `product.metadata`**, in the
  flat keys the `CUSTOMIZATION_INPUTS` registry in `@craftynp/types` names —
  `customizable` plus one `customization_*` key per configurator input, every
  value a string. Flat strings, not a nested object, so a CSV import and the
  admin's raw metadata editor can both write them. The widget in
  `src/admin/widgets/product-customization.tsx` (zone
  `product.details.side.after`) writes them, and **must spread the product's
  existing metadata into its update** for the same reason the category-image
  widget must.
- **The custom size carries four more keys**, written by the same widget and
  the same patch: `customization_size_min_inches` and
  `customization_size_max_inches` are the bounds the shopper is held to, and
  `customization_size_option` / `customization_size_option_value` name the
  preset option group the storefront's custom-size toggle drives and the value
  on it that means "custom". The two halves split the way the rest of the
  declaration does:
  `resolveProductCustomization` is **tolerant** and falls back to
  `CUSTOM_SIZE_FALLBACK_BOUNDS` on anything it cannot read, while
  `validateProductCustomization` is **strict** and refuses to publish a product
  that asks for a custom size and names no bounds of its own — so the fallback
  is unreachable on a live product and the constant is not a hidden policy.
  `validateCustomization` (`src/lib/validate-customization.ts`) takes those
  bounds as an argument rather than a constant, so the message it throws names
  the same range the shopper was shown. It takes the artwork resolution floor,
  the ordered width and the custom text limit the same way, for the same
  reason. Its one caller is `prepare-cart`, through
  `customizationRulesForVariant` (`src/lib/customization-rules.ts`).
  **The input modes are enforced there too, not only by the storefront's
  gate.** `prepare-cart` validates every line, including one that sent no
  customization, because a required input is exactly what a line can leave
  out. A `required` input that is missing, or an `off` one that is present,
  throws `CustomizationRejection`, answered as a line refusal —
  `400 invalid_customization` with `reason` `missing_required` or `input_off`,
  the input key on that line's entry in `lines`, and the message head
  `invalid_customization:<reason>:<input>@<line>` (see the error-body bullet
  under [Cart, payments, and order placement](#cart-payments-and-order-placement)).
  Blank order notes count as absent.
  The size is held to the server's copy of the storefront's `usesCustomSize`:
  on a product that names its Custom option, a line on the variant carrying
  that value must send `customization.dimensions` and a line on any other
  variant may not. Without the first a `Custom` variant sells at its own
  multiplier price; without the second a size is priced against a cheaper
  preset's base, since `/store/price-quote` quotes dimensions on any variant.
  A product whose own options do not carry the named value counts as naming
  none, as it does for the storefront's `resolveCustomSizeOption`, so the
  dimensions mode alone decides rather than every variant refusing a size.
  Publishing refuses that state (next bullet), so a live product reaches it
  only through an option edit neither publish guard sees, or by having been
  published before CNP-94 shipped.
  Options that did not load are not options that lack it: every Medusa
  product has at least one, so a missing or empty `product_options` means the
  relation never arrived, and the variant alone decides — the rule fails
  closed rather than letting a size onto a cheaper preset.
  Only a line that sent a customization has one stored — an empty one would
  change `customizationSignature` and supersede a cart the shopper could reuse.
- **A published custom size must name its Custom option, and the product must
  carry it (CNP-94).** `validateProductCustomization` refuses to publish a
  product whose `customization_size` is `optional` or `required` unless both
  `customization_size_option` and `customization_size_option_value` are set,
  and `validateCustomSizeOption` refuses one whose own `product_options` have
  no option with that title carrying that value, naming whichever is missing.
  Both match exactly, as `isCustomSizeVariant` and the storefront's
  `resolveCustomSizeOption` do. Without them the Custom-variant rule above is
  null, a size is accepted on any variant and priced against that variant's
  base — a custom size at a cheaper preset's price — and the storefront sends
  exactly that without any tampering, because it cannot find a Custom value to
  select. A `required` product with no preset sizes is held to it too: it
  needs a one-value `Size: Custom` option to name. The second check needs the
  product's options, which `validateProductCustomization` never sees, so the
  admin product middleware and the product hook each query `product_options`
  themselves (see [Migrations and seeds](#migrations-and-seeds)) — the same
  relation `src/lib/customization-rules.ts` reads, rather than
  `options.values`. In 2.18 an option's values are shared at the model level.
  The product module narrows `options.values` to this product's own values
  only on product-rooted reads (`listProducts`, `retrieveProduct` and
  `listAndCountProducts` run `filterOptionValues`), not on variant-rooted ones
  such as prepare-cart's, so `product_options` is the relation that is right
  from every entry point. Both checks are publish-only, like the bounds, so a
  draft may name a value its options do not carry yet.
  **Option and value edits bypass both guards.** The
  `/admin/product-options/:id`, `/admin/product-options/:id/values/:value_id`
  and `/admin/products/:id/options/batch` routes neither reach the middleware
  nor fire `productsUpdated`, and `option_ids` on a product update is not a
  guarded key, so only the hook sees it, after `updateProductsStep` has run.
  Renaming or removing a published product's Custom value therefore still
  silently brings the null rule back; from then on every save of that product
  through `updateProductsWorkflow` is refused, naming the missing value,
  because the hook checks `product_options` on every run. On
  `POST /admin/products/:id` a body touching a guarded key is refused by the
  middleware before the write; any other body (images, tags, categories,
  collection, sales channels, variants, handle) reaches the hook only after
  `updateProductsStep` has run. It saves normally again once the value is
  restored under Options, the names are corrected in the widget, custom size
  is switched off, or the product is unpublished. That is why the runtime
  tolerance above stays.
- **The custom size carries two more keys again, and they are money:**
  `customization_size_rate_per_sq_inch` and `customization_size_price_floor`,
  written by the same widget and patch. They are what `areaUnitPrice` in
  `@craftynp/types` multiplies and floors. They split like the bounds rather
  than like the text limit — `resolveProductCustomization` reads them as
  **null** where the bounds fall back to `CUSTOM_SIZE_FALLBACK_BOUNDS`, and
  `validateProductCustomization` refuses to publish a custom-size product that
  names neither. **There is deliberately no fallback rate**: a bound is a guard
  and has a sane default, a price does not, and a constant here would be the
  hidden pricing policy the story exists to remove. An unconfigured rate makes
  `/store/price-quote` refuse to price rather than invent a number.
- **Custom text carries a fifth customization key,
  `customization_text_max_length`**, written
  by the same widget and patch — how many characters that product allows.
  It splits the same way the size bounds do, but the halves sit differently:
  `resolveProductCustomization` falls back to
  `CUSTOM_TEXT_FALLBACK_MAX_LENGTH` (120) on anything it cannot read, and
  `validateProductCustomization` refuses only a value it could not honour —
  a non-integer, or one past `CUSTOM_TEXT_LENGTH_CEILING` (1,000), which is
  what `customTextSchema` will store. **It does not insist the key be set**,
  because unlike a size bound the fallback is a sane answer rather than a
  hidden policy, so a product may publish without naming one. A limit past the
  ceiling is refused rather than clamped: honouring part of it would hide the
  mistake. `checkTextLength` in `@craftynp/types` holds the comparison and the
  message, so the storefront's counter and this rejection cannot disagree —
  and both count graphemes through `textLength`, not UTF-16 code units, so an
  emoji is one character on both sides.
- **`min_order_quantity` is a product key that is not a customization key.**
  It is the fewest units a shopper may order, and it applies to a ready-made
  product exactly as it does to a made-to-order one — so it is deliberately
  outside `ProductCustomization` and outside `customizationMetadataPatch`, for
  the reason `resolveArtworkMinDpi` sits outside them:
  `resolveProductCustomization` answers `READY_MADE_PRODUCT` for a product that
  is not customizable, and a shared constant has nowhere to keep a per-product
  number. The widget writes it as its own key beside the patch rather than
  through it, because the patch is derived from a `ProductCustomization` and
  switching Made to order off resets that — riding the patch would wipe the
  minimum of the very products this key exists for. It splits the way the text
  limit does: `resolveMinOrderQuantity` falls back to 1 on anything it cannot
  read, and `validateProductCustomization` refuses a value it could not honour —
  a fraction, a zero, a word — rather than rounding it, but **does not insist
  the key be set**, because one is a sane answer rather than a hidden policy.
  That check sits before the customizable-only clauses on purpose, so a
  ready-made product is held to it too.
- **`tsconfig.json` must keep `medusa-config.ts` in `include`, with `rootDir`
  at `./`.** `medusa build` emits exactly `tsConfig.fileNames`, so scoping the
  root to `src` leaves the built `.medusa/server` with no `medusa-config.js` and
  `medusa start` there dies with "Cannot find module …/medusa-config". Nothing
  local catches it: `medusa develop` reads `src/` directly, so only a deployment
  ever runs the built output. The emitted layout is then `medusa-config.js`
  beside a `src/` directory, which is what Medusa's own loaders expect.
- **`src/admin` typechecks separately.** It is the only `.tsx` here and needs
  DOM lib types the Node-only backend doesn't carry, so `tsconfig.json` excludes
  it and `typecheck` runs a second `tsc -p src/admin --noEmit`. Put a file that
  needs DOM types under `src/admin`, and nothing else there. Its React 18 component
  libraries find `@types/react` only through the `packageExtensions` peers in
  `pnpm-workspace.yaml`; a new admin dependency whose JSX fails with TS2786 on
  some installs and not others belongs in that list.
- **Admin extensions use `@medusajs/ui`, `@medusajs/admin-sdk`, and
  `@tanstack/react-query`.** Never import storefront components — they are
  HeroUI on React 19 and will not run in the React 18 admin bundle.
- **Site-content and product imagery goes to a public S3 bucket, never
  `file-local`.** A deployed container's filesystem is ephemeral, so
  `file-local` would destroy every image the owner uploaded on the next deploy,
  silently and without an error anywhere. The provider is configured from
  `FILE_STORAGE_*`; `FILE_STORAGE_PUBLIC_URL` is the base that ends up in every
  image URL, so the storefront needs the same value as
  `NEXT_PUBLIC_MEDIA_BASE_URL` or its optimizer rejects the host.
  **`acl: false` is load-bearing** — it omits
  the ACL header, where omitting the option sends `public-read`, which R2
  rejects.
- **Route a `@craftynp/types` schema through `unknown` before passing it to
  `validateAndTransformBody`** (see `api/admin/site-content/middlewares.ts`).
  `@medusajs/framework` bundles its own zod instance, and comparing the two
  schema types structurally hits `TS2589` or OOMs `tsc` outright rather than
  reporting anything readable.

## Auth and admin access

Customers sign in through **Auth0**; admins through a custom **Google
Workspace** OAuth provider. `authMethodsPerActor` closes `emailpass` over HTTP
for both actors.

- **Never build credential UI in this repo.** Auth0's Universal Login owns
  sign-in, sign-up, "Continue with Google", and password reset; the module only
  exchanges the authorization code for a Medusa JWT.
- **Both providers key the auth identity's `entity_id` on the lowercased
  verified email, never the provider `sub`**, and reject `email_verified: false`
  outright. Keying on `sub` — the conventional choice — forks one person into
  two identities and can't be matched to an existing Medusa user.
- **Never delete a test customer from the admin while testing sign-in.** Medusa's
  delete flow leaves `app_metadata.customer_id` present-but-`null`, which
  permanently poisons the auth identity and 404s every later sign-in for that
  address, with nothing surfaced to the customer. Use a fresh email per run, or
  `pnpm run reset-auth0-account <email>` — the email is a bare trailing
  argument, with no `--` before it, or the script sees no argument at all. It
  does not touch Auth0 itself. `src/lib/purge-customer-identity.ts` is the
  cleanup that actually avoids the poisoned-identity trap (delete addresses,
  then `provider_identity`, then orphaned `auth_identity`, then the customer
  row, leaving orders untouched) — both the reset script and the storefront's
  self-serve close-account route call it rather than duplicating the sequence.
  That route (`DELETE /store/customers/me`, under
  `src/api/store/customers/me/`) needs no explicit auth middleware: core
  already authenticates `ALL /store/customers/me*` and takes the identity from
  `req.auth_context.actor_id`, never the request body.
- **`auth-auth0/lib.ts` duplicates `auth0_sub` into `user_metadata`** as well as
  `provider_metadata`. Only `user_metadata` reaches the storefront's JWT
  (`provider_metadata` never leaves this module), and the storefront needs the
  sub to tell an email/password customer from a Google one on the account page.
- **Never register `@medusajs/auth-google`.** It is a dependency but is
  deliberately unregistered: it ignores the `hd` claim, so any personal Gmail
  account would authenticate as an admin. The real gate is server-side in
  `auth-google-workspace/lib.ts` and requires both the verified `hd` claim and
  the email's own domain to match — the `hd` param on the authorize URL is only
  a UI hint. Do not collapse that two-part check.
- **`auth-google-workspace` has two callers, and the second is not the admin.**
  The storefront's `/design/*` gate signs in through this same provider (see
  [apps/storefront/AGENTS.md](../storefront/AGENTS.md)), passing its own
  `callback_url`. `authenticate()` honours it only on an exact match with
  `GOOGLE_ADMIN_CALLBACK_URL` or an entry in `GOOGLE_ADMIN_ALLOWED_CALLBACK_URLS`
  (`src/lib/callback-url.ts`); anything else falls back to
  `GOOGLE_ADMIN_CALLBACK_URL` and logs `[auth:callback-url-ignored]`. The URL it
  settles on is stashed in the OAuth state for the token exchange. The admin
  sends none, so its flow is unchanged. **Both callback URLs have to be
  registered on the Google Cloud OAuth client, and the storefront's listed in
  the allowlist** — unlisted, the design sign-in returns to the admin login
  page instead. The storefront needs no Medusa
  `user` row: it only reads the email off the resulting token, so an actorless
  token is a success there where the admin flow would go on to `/admin-sso/link`.
- **`auth-auth0` applies the same `callback_url` allowlist** through
  `AUTH0_ALLOWED_CALLBACK_URLS`, with `AUTH0_CALLBACK_URL` always accepted. The
  storefront's `/auth/login` sends `${siteUrl}/auth/callback`, which is that
  configured URL, so the list normally stays empty. A storefront whose site URL
  disagrees with `AUTH0_CALLBACK_URL` is sent back to the configured callback.
- **There is no admin auto-provisioning.** Google sign-in produces an actorless
  token; the login widget then calls `POST /admin-sso/link`, which links only an
  existing Medusa `user` matched by verified email. Create the admin with
  `medusa user -e <email>` first.
- **Keep `@medusajs/medusa/auth-emailpass` registered while leaving it out of
  `authMethodsPerActor.user`.** `medusa user` calls
  `authService.register("emailpass", …)` in-process, so removing the
  apparently-unused provider breaks admin user creation entirely. The
  dashboard's "Accept invite" flow goes over HTTP and is therefore unusable —
  use `medusa user -e <email>`, not `--invite`.
- **`/admin-sso/link` must stay outside `/admin/*`**, whose default protection
  requires a registered actor that a post-Google token is not yet, which is why
  its middleware passes `allowUnregistered: true` to `authenticate`. The route
  must take the identity only from `req.auth_context.auth_identity_id`, never
  from the request body, or a caller could name who they link as.
- **The login widget's callback effect must claim its `useRef` guard and clear
  the query string _before_ awaiting `sdk.auth.callback`**, not in the `.then`.
  Google rejects a replayed authorization code, so any re-run of that effect
  inside the ~400ms exchange — a StrictMode double-mount, a changed `navigate`
  identity — fires a second exchange that 400s and renders "Failed to
  authenticate with Google" over a sign-in that actually succeeded.
- **Deleting an admin `user` strands its Google auth identity** the same way a
  deleted customer does — `setAuthAppMetadataStep` throws when
  `app_metadata.user_id` is merely present, including present-and-`null` — and
  there is no reset script for admins.
- **Lockout recovery:** a misconfigured Google OAuth client leaves no way into
  `/app`. Temporarily add `"emailpass"` to `authMethodsPerActor.user` and
  restart (the provider itself is already registered), fix the Google Cloud
  client, then revert.

**No in-repo representation.** These live only in external dashboards, so don't
search the repo for them: Auth0's password policy, its "Require Email
Verification" Post-Login Action, and Attack Protection; the Auth0
`custom-email-provider` Action that sends password-reset mail through Resend —
never add it under `src/`, it would not run there (see
[docs/auth0-custom-email-provider.md](docs/auth0-custom-email-provider.md));
the Google Cloud OAuth Web client whose redirect URI must exactly match
`GOOGLE_ADMIN_CALLBACK_URL`;
the Workspace org's 2-Step Verification policy; and Stripe Tax's nexus and
per-state registrations. Workspace 2SV is the real MFA enforcement — Medusa's
TOTP is config-only and opt-in per identity, so do not implement enrolment.

## Abuse and rate limiting

Eight store routes are reachable with no session at all. `/store/tax-quote`
bills a Stripe Tax calculation on every call, `/store/custom-quotes` emails the
owner on every call, and `/store/shipping-rates` no longer calls ShipStation
but still signs a quote checkout depends on.

- **`/store/custom-quotes` is called straight from the browser**, like the
  artwork presign, so its limit (`RATE_LIMIT_CUSTOM_QUOTES_PER_MINUTE`,
  default 3) is per shopper rather than shared by everyone behind the
  storefront's egress IP. A filled-in `company` field is the honeypot: the
  route answers `202` and sends nothing. The email goes to the
  `custom_quote_email` site-content field with `data.reply_to` set to the
  shopper, which the Resend provider sends as `reply_to` in place of
  `RESEND_REPLY_TO`. It stores no replay content, so the retry job exhausts a
  failed one instead of resending it: the route answers `502` and the shopper
  is told to try again, which would otherwise risk the owner getting it
  twice.

- **`rateLimit()` from `src/lib/rate-limit.ts` goes on every new anonymous store
  route that costs money or sends mail.** It is wired in the route's
  `middlewares.ts`, **before** `validateAndTransformBody`, so a flood of
  malformed bodies is rejected without parsing them.
- **It fails open.** A missing or throwing cache calls `next()` rather than
  refusing the request — a broken cache must never take checkout down with it.
  That is the right trade here and the reason this is a second line of defence
  behind Cloudflare, not the only one.
- **It keys on `cf-connecting-ip` first.** Cloudflare strips any client-supplied
  copy of that header, so it is the one value a caller cannot forge;
  `x-forwarded-for` is the fallback for a non-Cloudflare proxy and **is**
  spoofable. **If Medusa is ever reachable directly, bypassing Cloudflare, the
  limiter is trivially defeated by forging that header** — the origin must only
  accept traffic through the proxy. That is what `originGuard()` in
  `src/lib/origin-guard.ts` is for: a Transform Rule sets a shared secret header
  on the API hostname and the guard refuses anything without it, wired first in
  `src/api/middlewares.ts` on `/*`. Its `ORIGIN_GUARD_MODE` is three-state and
  **anything unrecognised disables it**, deliberately — a typo must not refuse
  every request including the platform's healthcheck. Do not exempt the webhook
  routes from it; they come through Cloudflare and carry the header.
  **`/health` is exempt and must stay exempt** — the platform's healthcheck
  reaches the container directly, so it carries no header, and enforcing there
  fails every future deploy. The guard reads `req.originalUrl`, not `req.path`:
  the latter is relative to the mount point and is `"/"` for every request,
  which makes it useless for both matching and logging.
- **The window counter lives in `Modules.CACHE`, which is Redis-backed wherever
  `REDIS_URL` is set** — so the counters are shared across the server, the
  worker and any future replica, and the `RATE_LIMIT_*` values are the real
  global ceiling rather than a per-replica one. Without `REDIS_URL` the cache
  is in-memory and the counters go back to being per-process and reset on
  deploy, which is fine for local development and is what CI runs on. The
  fail-open behaviour above now also covers a Redis outage, which is
  deliberate: a cache blip must never take checkout down.
- Limits are per-IP per-minute and come from `RATE_LIMIT_*` env vars, documented
  in `.env.example`. A non-positive-integer value is ignored rather than
  applied, so a typo cannot lock every caller out.

**Cloudflare is the first line and has no in-repo representation** — like the
Auth0 and Stripe Tax dashboard state above, don't search for it here. The
rate-limiting rule on `/store/tax-quote`, `/store/shipping-rates`,
`/store/price-quote`, `/store/checkout/*` and `/store/artwork/*` lives there and
sheds volume long before it reaches this limiter. It is one rule on the Free
plan, so those paths share one counter per client (see
[docs/dns.md](../../docs/dns.md)).

- **Medusa is served from `api.thecraftynp.com`, a different zone from the
  storefront's `thecraftynp.org`, and Bot Fight Mode is deliberately off on
  that zone.** On the Free plan Bot Fight Mode is zone-wide and cannot be
  skipped — Cloudflare documents that Skip, Bypass and Allow "have no effect"
  on it — so in front of this app it would challenge the Stripe and ShipStation
  webhooks and the storefront's server-side fetches. Every one of those fails
  silently: payment succeeds at Stripe and no order appears, tracking never
  updates. The split zone is what keeps the API challenge-free while the
  storefront keeps the protection. The alternative — grey-clouding the API so
  Cloudflare never sees it — was rejected because it leaves the limiter with
  only the forgeable `x-forwarded-for` to key on. See
  [README.md](../../README.md), which also records that the `.com` zone still
  carries the live mail records and is not safe to delete.

## Money, units, and external APIs

- **Weights are grams and dimensions centimetres everywhere.** Medusa enforces
  no units of its own, so `SHIPSTATION_WEIGHT_UNIT` / `_DIMENSION_UNIT` must
  agree with how products are actually stored or a rate silently quotes the
  wrong parcel.
- **Every amount is decimal major units.** `src/modules/stripe-tax` is the only
  place minor units exist, crossed solely by `toMinorUnits` / `fromMinorUnits`
  in its `lib.ts`. Leaking cents outside that module multiplies money by 100.
- **Resolve weight, dimensions, and `calculated_price` server-side via
  `query.graph`.** Store request bodies carry only `{ variantId, quantity }`
  plus the dimensions an area price is computed from — a top-level
  `dimensions` on `/store/price-quote` and `/store/tax-quote`, and on
  `prepare-cart` only the line's `customization.dimensions`, since CNP-85.
  Never accept a client-supplied weight or price on a `/store` route. The one
  exception is the authenticated admin parcel override on
  `/admin/orders/:id/shipment/rates` and `/buy`: the shop owner is looking at
  the packed box and the product defaults are only a guess, so she may correct
  the weight and dimensions. She may never name a **price** — the label is
  always priced by ShipStation and the amount actually charged is what gets
  recorded. The destination is still resolved from the order server-side on
  both routes.
- **Checkout charges one flat shipping rate, set by the owner.**
  `/store/shipping-rates` answers a single `flat_rate` rate priced from the
  `shipping_flat_rate` site-content field (a `money` field, validated as a
  dollar amount on save and read through `flatShippingAmount` in
  `@craftynp/types`), signed into the same quote token as before, so
  `prepare-cart`, the tax quote and the storefront's shipping step are
  unchanged. It calls ShipStation not at all and needs no product weight or
  size, which is why products publish without them. `src/lib/flat-shipping.ts`
  holds the rate and the shipping option's name, which
  `update-shipping-option-flat-rate.ts` renamed from `Live USPS Rate` because
  it is what the confirmation page and email print.
  `SHIPPING_OPTION_DEFAULT_AMOUNT` / `_LABEL` is still only a seeded catalogue
  price, not what checkout charges.
- **An unverifiable quote is re-priced at the current flat rate, within
  tolerance.** `calculatePrice` charges a valid token's signed amount; for an
  expired or mismatched one it reads the flat rate again and accepts it only
  within `withinShippingTolerance` of the quoted amount, so an owner raising
  the rate mid-checkout blocks that cart rather than silently overcharging it.
  A token for any other service code is refused.
- **An all-digital cart pays no shipping (CNP-108).** A product is digital
  when `metadata.digital` is `"true"` (`isDigitalProduct` in `@craftynp/types`;
  anything else, or no product at all, is physical), written by the Shipping
  widget in `src/admin/widgets/product-digital.tsx`, which re-reads and
  spreads the metadata like every other metadata widget. `/store/shipping-rates`
  reads each variant's `product.metadata` and answers one `no_shipping` rate at
  `$0` only when every item is digital (`isAllDigital`); a mixed cart pays the
  flat rate once. The request never says what is digital — zod strips any such
  field and the route would ignore it. The `$0` is re-checked three times
  after the quote: `prepare-cart` refuses a `no_shipping` token whose products
  are no longer all digital (`400 invalid_shipping_quote` reason
  `not_digital`) and records the **signed** `rid`/`svc` on the shipping method,
  not the request's; `calculatePrice` refuses method data naming a different
  service from its signed quote and never re-prices an unverifiable
  `no_shipping` quote; and `src/workflows/hooks/validate-digital-shipping.ts`
  re-reads the products on `completeCartWorkflow`'s `validate` hook, so the
  Stripe-webhook placement path is covered as well as `/checkout/complete`.
  An order is digital when its shipping method's `data.serviceCode` is
  `no_shipping` (`isDigitalOrder` in `src/lib/digital-shipping.ts`); it still
  uses the `Flat rate shipping` option, so the confirmation renames it.
- **A line must sit in the flat-rate option's shipping profile, and
  `prepare-cart` says so before any cart exists.** Medusa prices a method over
  only the items in its option's profile, and `validateShippingStep` refuses at
  completion any item whose profile no method covers. So a product in another
  profile fails every cart at completion. A digital product with no profile
  fails the `no_shipping` quote, because `calculatePrice` sees an empty cart
  and the signature never matches. `prepare-cart` refuses both as a line
  refusal, `400 unshippable` reason `shipping_profile`, naming the line, and
  logs `[checkout:unshippable]` with the product id. It never falls back to
  the flat rate. A physical product with no profile is left alone: Medusa
  marks it `requires_shipping` only through its inventory, and the flat-rate
  re-price already covers it. **The admin's create form marks the profile
  optional**, so this is easy to reach. The Shipping widget warns on a digital
  product that has none.
- **`ShipStationModuleService.getUspsRates` (the `/v2/rates/estimate` call) is
  unused while checkout is flat-rate**, kept so live rates can return. Its
  response is not purchasable and excludes surcharges; `/v2/rates` is the
  separate, authoritative call the fulfilment workspace uses, and it is
  **deliberately uncached** — the owner is choosing what to spend.
- **`purchaseLabel` must never retry a timeout or a network error.** ShipStation
  documents no idempotency key on `POST /v2/labels`, so a retry can buy a second
  label and spend real money twice. Only a 429 — refused before any label
  exists — is safe to retry. An unconfirmed timeout is reconciled by reading
  `GET /v2/labels` and matching on our own `external_shipment_id`, then on
  ship-to name plus postal code plus service within the window.
- **Voiding restores the inventory reservations.** The first fulfillment
  consumes them, and the Medusa fulfillment survives a void because a shipped
  one cannot be cancelled — so without this, `createOrderFulfillmentWorkflow`
  fails the next time with "No stock reservation found" and an order that came
  back to `packing` can never be shipped again. `restoreReservationsStep`
  rebuilds them from the order's managed variants at the existing
  fulfillment's location, skipping any line item that still has one so a retry
  cannot double-reserve. A reservation must carry `line_item_id` or the
  fulfillment workflow will not find it.
- **Voiding calls ShipStation before writing anything, and a refusal is an
  answer.** Both a 200 carrying `approved: false` and a **4xx** are the carrier
  saying no — they record `void_approved: false` plus its message, stamp
  `voided_at`, and return the order to `packing`, because we know the label was
  not voided. Only a timeout or a 5xx is genuinely unknown, and that throws so
  we never stamp `voided_at` on a label whose real state we cannot see.
  Treating a 4xx as unknown strands the order as `shipped` forever — which is
  what happens with a test label, since ShipStation rejects voiding one.
  `void_approved` is tri-state — null means we never asked.
- **Label PDFs do not go through the file module.** They live in their own
  private S3 bucket — Cloudflare R2 in production, the MinIO container in
  `docker-compose.yml` locally — written by `src/lib/label-storage.ts` and
  served only by `GET /admin/fulfilment/labels/:orderId`. Two things force
  this, and both were found the hard way:
  **`file-local` cannot store anything privately.** Its own source says so:
  "there is no way to serve private files through a static server, we simply
  place them in `static`". A label written with `access: "private"` was
  fetchable at `/static/labels/private-….pdf` with no auth at all.
  **The file module has exactly one provider** (`fileProviderService_`, no
  per-call selection), and R2 has no object-level ACLs, so a bucket is public
  or private as a whole. One provider therefore cannot serve public
  site-content images and private labels. Site content gets the public
  `FILE_STORAGE_*` bucket through the file module; labels get their own private
  one, reached only through `label-storage.ts`, and customer artwork gets a
  third private one reached only through `artwork-storage.ts`. The three
  buckets must never be collapsed.
  `label_file_id` holds the object key. `label_url` holds our own route; it
  falls back to ShipStation's 90-day URL only when storage failed, which is
  exactly what a null `label_file_id` marks.
- **Never make the labels or artwork bucket public**, and never point either at
  the bucket that serves site-content images.
- **Storing the label PDF must never throw.** It runs after the purchase, so
  throwing would trigger the compensating void and cancel a perfectly good label
  because our own disk was full. That is a worse outcome than a link that
  expires.
- **`SHIPSTATION_TEST_LABELS` defaults to `true`**, and only the literal
  `"false"` turns it off, so a fresh clone cannot spend money by accident.
- **The ShipStation rate limiter is a token bucket at file module scope in
  `limiter.ts`**, with one shared "blocked" promise every waiter awaits. Do not
  move that state onto the service instance — DI lifetime would hand out one
  bucket per request — and do not replace it with per-request retry, which makes
  concurrent 429s all retry at the same instant.
- **Keep both rate caches.** The backend `Modules.CACHE` one and the
  storefront's `sessionStorage` one are not redundant: the first protects the
  sandbox rate limit, the second covers back-navigation without a loading flash.
  Only a genuinely priced response is ever cached — never cache a failed call.
- **A state with no tax obligation is a successful `$0.00` calculation, not an
  error.** Do not treat a zero tax amount as a failure the way ShipStation's
  empty rate response is treated; that would block checkout for every shopper in
  an unregistered state.
- **Never point automated tests at the ShipStation or Stripe sandboxes.** Mock
  `global.fetch` at the `ShipStationModuleService` boundary, and spy on the
  Stripe client's own methods rather than the `stripe` module.

`pnpm run list-carriers` prints every connected carrier's `carrier_id`, for
finding `SHIPSTATION_USPS_CARRIER_ID`.

## Pricing the configurator

`POST /store/price-quote` is the only thing that prices a configured line, and
`resolveLinePrice` (`src/lib/resolve-line-price.ts`) is the one derivation
behind it — shared with `/store/tax-quote` and `prepare-cart` so a shopper
cannot be shown one number and charged another.

- **`GET /store/products` can never carry a quantity-break price.** Core's
  `setPricingContext` middleware builds `{ region_id, currency_code, customer
groups }` and `StoreGetProductsParams` has no `quantity`, so a product payload
  always returns the `min_quantity <= 1` tier. That is why this route exists;
  do not try to move quantity pricing back onto the product query.
- **The quantity goes in the `QueryContext`.** `@medusajs/pricing` pulls it out
  and matches `min_quantity <= q <= max_quantity`, which is how a price list's
  tiers apply. Quantity breaks are otherwise stock Medusa — the admin's own
  Pricing section creates the price lists and there is no custom code for them.
- **A Medusa cart already applies tiers by itself**, per item, so an ordinary
  line must be left alone. Only an **area-priced** line gets an explicit
  `unit_price` in `prepare-cart`, because Medusa then marks it
  `is_custom_price` and stops re-pricing it — wanted for an area price, wrong
  for everything else.
- **The tier is baked into the area price rather than left to Medusa**, for
  that reason: `resolveLinePrice` prices the variant twice, at the ordered
  quantity and at one, and passes the ratio to `areaUnitPrice`. The ratio
  multiplies the rate term and **the floor is applied last**, so a volume
  discount can never undercut the floor.
- **The quote token is not the price.** `src/lib/price-quote.ts` signs which
  line was quoted — variant, quantity and dimensions — and `prepare-cart`
  re-derives the amount from the product's metadata rather than reading
  `payload.amt`. A token minted against a rate the owner has since changed
  buys nothing. The client never names a price, here as everywhere.
- **In `prepare-cart`, a custom size has one source of truth: the line's
  validated `customization.dimensions`.** The quote token is verified against
  it, `resolveLinePrice` prices it, the cart-reuse comparison and the stored
  `metadata.dimensions` are taken from it, and it is what gets made. There is
  no second, top-level size to price from — `checkoutLineItemSchema` has none,
  so zod strips one an old client still sends. A line that records a size with
  no token is refused `400 invalid_price_quote` with reason `missing`, and a
  token quoted for any other size is `line_mismatch`, each naming its line.
  Pricing one size while recording another was the under-payment CNP-85
  closed. The storefront re-quotes a stale token before it prepares, so an
  honest cart meets these only through clock skew or a token it could not read.
- **A `/store/price-quote` error's `message` starts with a fixed head**,
  `invalid_line:<reason>` on a 400 (`unknown_variant`, `bad_dimensions`) and
  `price_unavailable:<reason>` on a 502 (`unpriced`, `unconfigured`,
  `misconfigured`). `resolveLinePrice`'s own text follows a space;
  `misconfigured` carries none.
  `sdk.client.fetch` keeps only the status and `message`, so the head is how
  the storefront's checkout tells a line Medusa refuses to price from a
  transient failure. Keep the heads' wording; the storefront reads them.
- **`/store/tax-quote` must keep passing the quantity and the dimensions.**
  Without the quantity it taxes every line at the single-unit tier; without the
  dimensions it taxes a custom size at its variant's price rather than its own.
- `PRICE_QUOTE_SECRET` is its own secret, like the shipping and tax ones.

## Cart, payments, and order placement

- **The fulfillment and tax providers live beside — not instead of — the
  `shipstation` / `stripeTax` custom modules and their `/store/shipping-rates`
  and `/store/tax-quote` routes.** Both paths are live; the store routes still
  serve the pre-cart checkout steps. Do not consolidate them.
- **The client never names a price.** The PaymentIntent is created against the
  payment collection's amount, i.e. `cart.total`, and `calculatePrice`
  recomputes the cart signature from the provider-context cart, never from
  client-supplied `data`. `calculatePrice` throws and blocks the cart refresh
  when a quote can't be verified or re-priced within tolerance.
- **In `prepare-cart`, every read that feeds the payment response must happen
  after all writes that can change `cart.total`.** A cart refresh deletes
  payment sessions, which cancels the PaymentIntent, so a pre-write snapshot
  hands the browser a terminal-state `client_secret` that Stripe Elements
  refuses. A payment collection whose `amount` still equals `cart.total` is the
  proof its session survived.
- **`prepare-cart` must fall through to a fresh cart for an unknown or
  already-completed `cartId`** (logging `[checkout:cart-superseded]`), never
  return 400 — the storefront's stored id outlives its cart, and rejecting it
  wedges a shopper out of checkout permanently. Double-order protection lives in
  `/checkout/complete`'s order lookup, not here.
- **It falls through for changed line items too** (`reason=items_changed`).
  Reuse exists so an address edit keeps the shopper's PaymentIntent alive, and
  `updateCartWorkflow` **cannot change line items** — so a cart whose lines no
  longer match the request would be prepared, and charged, at the configuration
  it was created with. The comparison covers the dimensions and the re-derived
  area price as well as the variant and quantity: every custom size shares one
  `Custom` variant, so the dimensions are the only thing that distinguishes an
  8″ × 10″ line from a 12″ × 16″ one, and a rate the owner has edited since
  makes the frozen `unit_price` stale. It also falls through
  (`reason=shipping_quote_stale`) when the cart's stored `no_shipping` method
  no longer verifies against the new signature: the address changed, or the
  token expired. The refresh inside `updateCartWorkflow` re-prices that stored
  method, and a `no_shipping` quote is never re-priced, so reusing that cart
  throws on every retry. Non-area lines deliberately leave the
  price out of the comparison — Medusa prices and refreshes those itself, so
  including it would report a change the shopper never made.
  **The reuse and fresh branches both need a test that asserts which workflow
  ran.** The suite pinned neither for a long time, because the cart fixture
  carried no `items` and every "reuse" test silently exercised the fresh-cart
  branch while still passing.
  **The customization is in the comparison for the same reason the dimensions
  are.** A shopper who replaces their artwork and then edits their address would
  otherwise keep the cart the first file was added to, and have the first file
  made. `customizationSignature` covers the artwork storage key, the custom text
  and the order notes — everything that changes what gets produced.
- **On the admin order API the line's own metadata is `line_item_metadata`, not
  `metadata`.** `order.items[]` merges the versioned `order_item` snapshot with
  the `order_line_item` it points at, and the snapshot wins the `metadata` name;
  the line item's own copy — the one `prepare-cart` wrote and the one
  `promote-artwork` reads — is exposed beside it as `line_item_metadata`.
  `query.graph({ entity: "order", fields: ["items.metadata"] })` resolves to the
  line item's, so the two surfaces disagree on the same name. A widget reading
  `item.metadata` finds the snapshot and silently renders nothing;
  `order-customization.tsx` reads `line_item_metadata` and falls back.
- **The configured line's metadata is `{ isCustomizable, details, dimensions?,
customization? }`, and the server writes every key.** `details` is the
  rendered half — label/value rows the cart, the confirmation page and the
  order email all print — and `customization` is the structured half the maker
  and the admin widget work from. `prepare-cart` builds `details` with
  `lineItemDetails` from `@craftynp/types`, the function the storefront's cart
  uses too, over the variant's own option values in the product's option order
  (`orderLineFactsForVariant` in `src/lib/customization-rules.ts`) and the
  validated customization, and takes `isCustomizable` from the product's
  declaration. The request's `details` are never read — otherwise a shopper
  could put rows on the confirmation, the email and the admin widget that
  disagree with what gets made (CNP-90). `checkoutLineItemSchema` keeps them
  only as a capped backstop, at most eight rows with a 64-character label and a
  1,000-character value, and has no `isCustomizable` at all. The confirmation's
  detail shape in `order.ts` is deliberately uncapped: a server-built row can
  run past those caps, since order notes allow 500 graphemes and custom text
  1,000. `dimensions` sits at the line's top level as well as inside the
  customization, and both are written from the same validated
  `customization.dimensions` — never from the request, which has had no
  top-level size of its own since CNP-85. The top-level copy is what the
  cart-reuse comparison reads off a stored cart, so it must keep being written
  whenever the customization carries a size: without it every stored
  custom-size line reads as sizeless and supersedes a cart the shopper could
  have reused. **What is stored is the value `validateCustomization` returned,
  not the request's** — the zod-trimmed one, with its artwork facts taken from
  the ledger, is what `promote-artwork` later reads.
- **`prepare-cart` re-attaches the shipping method on every call.** The workflow
  replaces rather than duplicates; skipping it leaves the previous address's
  `quoteToken` attached, which blocks checkout on the next address edit.
- **Error bodies from these store routes must carry a `message` alongside
  `error`/`reason`.** `@medusajs/js-sdk`'s `FetchError` discards everything
  else, so the storefront proxy otherwise sees only a status.
- **`prepare-cart` names every refused cart line in one answer.** Each
  per-line `invalid_customization` or `invalid_price_quote` refusal is
  collected across all the lines and answered once, before any cart is read or
  written, as `400 { error, reason, line, lines, message }`: `line` is the
  first refused request index and `lines` lists every one. **The index must
  ride in `message` as well**, for the `FetchError` reason above, so
  `formatCheckoutLineRefusals` in `@craftynp/types` writes a fixed head,
  `<error>:<reason>[:<input>]@<line>` comma-joined, with free-text detail after
  it — a `rejected` line's DPI, text or size message, an unknown variant's id.
  The storefront reads only the head, through `parseCheckoutLineRefusals`, so
  the two cannot word a refusal differently; a reason missing from
  `CHECKOUT_LINE_REFUSAL_REASONS` does not parse and the shopper gets the
  generic error. Shipping and tax token refusals stay whole-checkout 400s with
  no line. A pricing throw on one line skips the pricing of later lines and is
  a `502 pricing_failed` only when nothing was refused, so a transient failure
  cannot hide a line the shopper can fix. An older storefront proxy wraps all
  of these in a 502, as it always did.
- **`/checkout/complete`'s catch block must re-run the order lookup before
  reporting a failure.** Stripe's webhook can place the order mid-request,
  making `completeCartWorkflow` throw on an already-completed cart — otherwise a
  paid, placed order is reported to the shopper as a failure.
- **Use `describeError` (`src/lib/describe-error.ts`) in catch blocks around
  Medusa workflows.** The engine rejects with values that aren't reliably
  `Error` instances, so `String(error)` yields `[object Object]` in both the log
  and the browser.
- **Do not build a Stripe webhook route.** Medusa core's
  `/hooks/payment/:provider` with `@medusajs/payment-stripe` already places the
  order out-of-band; only `STRIPE_WEBHOOK_SECRET` is needed.
- **`Order` has no `cart_id` column, and `Fulfillment` has no `order_id`
  one.** Both associations are module link tables: query `entity: "order_cart"`
  filtered on `cart_id`, and `entity: "order_fulfillment"` filtered on
  `fulfillment_id`. Filtering `entity: "order"` by `cart_id` makes MikroORM
  throw at runtime rather than returning nothing.
- **The order confirmation route is `/store/order-confirmation/:id`, not
  `/store/orders/:id`** — core already owns that path behind mandatory customer
  auth, and a file there collides with ambiguous precedence. It takes either a
  signed `?token=` (bound to that one order id, which is what stops a valid
  token being re-pointed at somebody else's) or the session's own
  `customer_id`, and its middleware must keep `allowUnauthenticated: true` or
  the guest branch never runs.
- **Every rejection from that route is a 404, never a 403.** A 403 confirms the
  order exists, which is exactly what URL manipulation is fishing for.
- **`ORDER_ACCESS_SECRET` is its own secret** and its tokens live 90 days,
  unlike the 30-minute quote tokens — a link sitting in a guest's inbox has to
  outlive production and shipping.
- **The `order.placed` tax subscriber must keep passing the order id as the
  Stripe transaction `reference`** — that uniqueness constraint is the only
  guard against double-recording on retry. A failure logs and never rolls back
  the paid order.
- **`getTaxLines` returns rates while Stripe Tax returns amounts**, so the
  cart's tax can drift up to ~1¢ per line from the Stripe calculation. That is
  the accepted tradeoff, not a bug, and the tax provider is deliberately
  uncached unlike the sibling module service.

## Customer artwork

A shopper's artwork lands in a **third private bucket** (`ARTWORK_STORAGE_*`),
reached only through `src/lib/artwork-storage.ts`. It cannot go through the file
module for exactly the reason labels cannot — one provider, no object-level
ACLs. The `artwork` module is the ledger; the bytes are never in Postgres.

- **Uploads are two-phase, and the key is the point.** A shopper uploads before
  a cart exists, so there is no order to key on: the object lands at
  `staging/{uploadId}.{ext}`, and the `order.placed` subscriber copies it to
  `artwork/{orderId}/{lineItemId}/{uploadId}.{ext}` once for every line that
  carries it, deleting the staging copy once no line on that upload is still
  waiting for its own. That is what makes every stored file traceable to its
  order and line without consulting the database.
- **`presignArtworkUpload` binds Content-Length and does not bind
  Content-Type.** The length is in the signature, so a URL can only ever write
  the number of bytes it was minted for — that is the ceiling on what one
  presign call can store. The S3 presigner adds `content-type` to its own
  unsignable set and a `signableHeaders` override does not reach the signer, so
  the declared type is advisory. Do not build a check on it. What contains a
  mislabelled file is that the bucket is private and every read is a signed URL
  forcing an attachment disposition — and the inspect route below, which is the
  only thing that ever reads the bytes.
  **The length is the only thing the URL binds, and using it does not spend
  it.** Until it expires (`ARTWORK_UPLOAD_URL_TTL_SECONDS`, an hour at most) the
  same URL can PUT a different file of the same length over one the inspect
  route has already measured. Nothing about the URL closes that; the ETag
  binding below does (CNP-96).
- **`POST /store/artwork/uploads/:uploadId/inspect` is the gate, and the
  storefront calls it straight after the PUT.** It reads the head of the
  staging object over `Range` (`readArtworkHead`), sniffs the real format from
  its magic bytes, and refuses anything whose bytes contradict the type it was
  presigned as. `src/lib/artwork-inspection.ts` is the pure half — PNG's IHDR,
  a JPEG marker walk past EXIF and Photoshop segments, and all three WebP chunk
  types — and is tested against real encoder output rather than fixtures packed
  the way the reader reads.
  **An unmeasurable raster is rejected, not passed.** No dimensions means no
  DPI check means nothing blocks the file, which is the one hole this exists to
  close. **SVG, PDF and AI always bypass the resolution check**: a raster
  wrapped in a PDF falls to the manual backstop (CNP-68) rather than to a PDF
  parser here. `.ai` is accepted as either a PDF or a PostScript header.
  The measurement is written to `artwork_asset`'s existing `width_px` /
  `height_px` columns before the response, so the resolution the shopper was
  gated on is the one an order can be checked against later. There is no `dpi`
  column (CNP-98 dropped one nothing ever wrote): DPI is a function of the
  pixels and the ordered size, and a stored copy could disagree with both.
  **The same write stamps `inspected_at`, and only a success stamps it** — a
  422 or a 502 leaves the column null. The pixels cannot say whether the bytes
  were ever read: a vector file is recorded with null pixels, and so is an
  upload that never reached this route, so a file presigned as SVG, PUT as a
  PNG and never inspected would be indistinguishable from a genuine SVG.
  `inspected_at` is the column that tells them apart, and `staging_key` is
  indexed so `listByStagingKeys` can resolve a request's storage keys in one
  query. The route answers 404 for an upload any order has claimed, filed or
  not, so the measurement an order was checked against cannot be rewritten
  after checkout.
  **The same write stamps `inspected_etag`**, the ETag of the very `GetObject`
  response the measured bytes came from — never a separate HEAD, which a PUT
  could land between (CNP-96). Storage answering with no ETag is a 502 with
  nothing stamped: a null ETag is what a row inspected before the column
  existed looks like, and promotion copies those unconditionally.
  **Inspection is write-once.** A repeat inspect whose ETag still matches
  answers 200 and rewrites nothing; a different ETag answers
  `409 artwork_changed` and keeps the first measurement. Re-measuring would let
  a caller pass `prepare-cart` with one file, PUT a lower-resolution file of the
  same length through the still-live URL, and inspect again, so that
  promotion's ETag check matched the swap. The write's selector carries
  `inspected_etag: null`, so an inspect that reads the row after another
  inspect has committed writes nothing, re-reads the row and answers 409
  unless the stored ETag is its own. It does not serialise two inspects that
  overlap: a Medusa selector update lists the matching rows and then updates
  each by primary key, so both writes can land and the later one wins. That is
  tolerable because every write stores an ETag together with the measurement
  taken under it, so the stored pair always agrees, and promotion's conditional
  copy compares against whichever pair is stored. A row inspected before the
  column existed still has a null ETag, so it can be re-measured once. The
  storefront reads that 409 as its generic `inspect_failed`, which is
  acceptable because its flow presigns, PUTs once and inspects once — an honest
  shopper never re-inspects different bytes.
- **The inspect route is anonymous, and that is the considered position, not an
  oversight.** A shopper uploads before any cart or session exists, so there is
  no identity to bind it to — the same reason the presign route is anonymous.
  The `uploadId` is a v4 UUID and is therefore the capability: it cannot be
  guessed, and knowing one buys only that file's pixel dimensions, never its
  bytes or a URL to them. It is rate-limited like every other anonymous store
  route that spends anything. Do not "fix" this by adding a session check that
  the flow cannot satisfy.
- **The inspect route's second read stops at `ARTWORK_FALLBACK_READ_BYTES`
  (4 MiB), and a raster whose frame marker lies past it is `unreadable`.** The
  first read takes `ARTWORK_HEADER_BYTES`; only a raster it could not measure
  is read again, with `If-Match` set to the first read's ETag so both reads
  describe one version of the object — a PUT between them fails the second
  read with a 412, which answers 502 with nothing recorded. The cap is a
  trade-off, not a guarantee: an ICC profile can span
  many APP2 segments and Extended XMP many APP1, so nothing in the format bounds
  how far in the start-of-frame sits. Most exports put it a few hundred KiB in,
  and a file whose frame lies past 4 MiB is rejected on purpose, because the
  route is anonymous and shares its process with checkout — an uncapped re-read
  would let any caller make Medusa buffer a whole 25 MB upload per request.
  **`readArtworkHead` enforces the cap itself**, whatever byte count it is
  asked for: it clamps the `Range` it sends, and it reads the body as a stream
  and destroys it as soon as it runs past the clamped length in that `Range`,
  keeping only that length, so a bucket that ignores `Range` and answers 200
  still cannot make it hold more than one extra chunk. A response that ends
  exactly at that length — every ordinary 64 KiB head read — is read to its end
  instead: destroying a body cuts its keep-alive socket, and every inspect
  would pay a fresh handshake to R2.
- **The resolution decision is enforced in both places, and `prepare-cart` is
  the server half.** The pixel count is measured here from the stored bytes;
  the comparison against the product's threshold runs in the storefront for
  the shopper and again in `prepare-cart` for the order, which is the last
  point before money and the only server path a configured line reaches.
  `customizationRulesForVariant` (`src/lib/customization-rules.ts`) resolves
  the bounds, text limit, minimum DPI and ordered size that
  `validateCustomization` needs. The artwork input mode is held here too: a
  line missing artwork the product requires is refused
  `invalid_customization:missing_required:artwork`, and artwork on a product
  whose artwork mode is `off` is `invalid_customization:input_off:artwork` (see
  the input modes paragraph under [Layout and config](#layout-and-config)).
  **`prepare-cart` takes the artwork's facts from the upload ledger, never from
  the request.** The request only names which upload it means. The route
  collects the unique storage keys and, only when there are some, resolves them
  in one `listByStagingKeys` call; `artworkFromLedger`
  (`src/lib/artwork-ledger.ts`) then keeps the request's `storageKey` and takes
  the file name, MIME type, size and pixels from the row, so a file claimed as
  an SVG or at 99,999 pixels is held to what inspect actually measured. A key
  with no row, or a row that is purged, already claimed by an order (it has an
  `artwork_claim`, read as `claimed`), of a type the store refuses, or uploaded more than
  `STAGING_WINDOW_DAYS` less `CHECKOUT_ARTWORK_MARGIN_DAYS` ago
  (`checkoutWindowClosedBefore` — a day before its staging object expires, so
  payment and promotion still have time; the sweepers keep the exact window) is
  `artwork_not_found`; a row never stamped `inspected_at`, or a raster row
  without pixels, is `artwork_not_inspected`. Both are line refusals,
  `400 invalid_customization` with that `reason` and the message head
  `invalid_customization:<reason>@<line>`, and a lookup that throws answers
  `502 checkout_unavailable:misconfigured`. The same upload on two lines of one
  request is legal. `artworkReferenceSchema` caps `storageKey` at 128
  characters, which bounds what a request can put into that query, and
  `fileName` at 255, which only bounds the request body — the stored name comes
  from the ledger row.
  **`prepare-cart` deliberately compares no ETags (CNP-96).** It still does no
  storage I/O, and it does not refuse a row inspected before `inspected_etag`
  existed. A HEAD per key would add a storage round trip and a Class B
  operation to an anonymous checkout route without closing anything: the
  upload URL is still live after `prepare-cart`, so a swap can land between it
  and `order.placed`, and promotion's conditional copy is the check that holds
  either way. Refusing null-ETag rows would only catch swaps made before the
  deploy, whose URLs expire within one TTL of it, at the cost of every cart
  already carrying such an upload.
  **The preset case is why the variant query asks for its option values.** The
  payload names a variant, not the option values under it, so a preset size's
  inches are reachable only through `variant.options[].metadata`. It asks for
  `options.option.title` as well, which is how the variant carrying the named
  Custom value is recognised, and `product.product_options` — the product's
  own option values — to confirm the product carries that value at all. Not
  `product.options.values`: a variant query does not narrow those to the
  product, so an option shared across products lists every product's values.
  A typed size always answers DPI — `customization.dimensions` survives the
  mode checks only as the size being made and priced — and a preset
  measurement only when no size was typed, so a measurement left on the Custom
  value cannot stand in for the size the shopper chose.
- **The minimum DPI is `artwork_min_dpi` on product _category_ metadata**,
  written by `src/admin/widgets/category-artwork.tsx` and read through
  `resolveArtworkMinDpi` in `@craftynp/types`, which takes the strictest value
  among a product's categories. Unlike `CUSTOM_SIZE_FALLBACK_BOUNDS`,
  `DEFAULT_ARTWORK_MIN_DPI` (150) **is reachable on a live product** — a
  product need not belong to any category, so nothing can force a threshold to
  be declared. It is deliberate policy, not a hidden one.
  The ordered physical size comes from the shopper's typed dimensions when
  there are any, and otherwise from the size option value's own
  `width_inches` / `height_inches` metadata; see
  [apps/storefront/AGENTS.md](../storefront/AGENTS.md).
  **Both axes are measured, and the coarsest one decides.** A 2400x600 file
  ordered at 8" x 40" clears 300 DPI across and prints at 15 DPI down the
  banner — checking the width alone, which is what the story's acceptance
  criterion literally asks for, would call that acceptable.
- **`artwork_min_dpi` is strict on the way in and tolerant on the way out.**
  `resolveArtworkMinDpi` ignores what it cannot read, because a live category
  must never break a product page — which leaves a typo (`3OO`) reading as no
  threshold and quietly dropping the whole category to the default.
  `validateCategoryArtwork` therefore guards the write:
  `src/api/admin/product-categories/middlewares.ts` runs it on category create
  and update, merging the patch over the stored metadata for the same reason
  the product middleware does. There is no workflow-hook half here — Medusa
  exposes no category equivalent — so a category written by a path that never
  touches HTTP is unguarded.
- **`GET /admin/artwork/:id` returns a signed URL where the label route streams
  bytes.** That divergence is deliberate — a print-resolution file is far larger
  than a label PDF and there is no reason to move it through Medusa. Do not
  "unify" the two routes. **Its id is a claim id**, one per order line: the
  list route returns one entry per claim and the widget downloads by that id.
  The CNP-97 migration gave every claim it backfilled its asset's id, so a
  link built before it still resolves. A claim not yet filed answers 404, and
  the message follows `purge_reason` through `artworkLineState` in
  `@craftynp/types` — never filed (`staging_expired`) and replaced after it was
  checked (`changed_after_inspect`) are not deleted after retention
  (`delivered` / `undelivered`). `order-customization.tsx` renders
  each line from the same function, which is why a line still waiting for its
  copy shows "Still being filed" rather than a Download that cannot work.
  **A failed list request is checked before that function.** It reads a line
  with no entry as unclaimed, so an admin API outage would otherwise tell the
  owner to ask for files that are already filed.
- **Promotion must never throw.** It runs on `order.placed`, after payment, and
  the repo rule that nothing after payment rolls back a paid order applies. It
  swallows every failure, which means the event bus never sees one to retry —
  so `promote-pending-artwork` (every 15 minutes) is the only retry there is.
  Every line is claimed _before_ any copy so a failure part-way through still
  leaves the sweeper a claim for each line, and a failed staging delete is not
  a failed promotion: the R2 lifecycle rule reaps the leftover, and treating it
  as a failure would send the sweeper back to re-copy an object already in
  place.
- **`STAGING_WINDOW_DAYS` must equal the bucket's `staging/` lifecycle rule.**
  Past it the staging object is gone, so a claim with no filed sibling to copy
  from either is given up on once — the sweeper marks that claim
  `staging_expired` and logs `[artwork:promote-abandoned]` — rather than
  emitting a warn every 15 minutes forever on a tag that is an alerting target.
  The same cutoff retires upload rows no order ever claimed (`never_ordered`,
  on `artwork_asset`); those rows are otherwise immortal, since a shopper who
  abandons a cart leaves one behind.
- **One upload can belong to many order lines, so every line has its own
  claim** (CNP-97). `artwork_asset` stays one row per upload — what was
  uploaded, measured and inspected — and `artwork_claim` holds one row per line
  that carries it: `order_id`, a unique `line_item_id`, and that line's own
  `storage_key`, `promoted_at`, `purged_at` and `purge_reason`. The same logo on
  two variants, or a second order placed on an upload before the first order's
  claim was written, is filed for every line under its own key. A copied asset
  row per line was rejected because the upload's facts could drift between the
  copies and `upload_id` would stop being unique; one object shared by many
  lines was rejected because it breaks key-to-order traceability and needs
  purge ref-counting across two orders' delivery clocks.
  **Claimed is derived from the claims, never stored on the asset.**
  `ArtworkAssetRow.claimed` is computed from the `claims` relation, which every
  asset read in the service loads; a stored copy is the drift CNP-98 removed.
  `listAbandonedUploads` asks for "no claims" in the query (`$none`), not in
  JS. `claimLine` inserts first and re-reads by `line_item_id` on a failure
  (the `recordWebhookEvent` pattern), so a redelivered `order.placed` or two
  handlers at once make one claim per line — the unique index is the
  idempotency key, not a read before the write.
  **Staging is deleted only once no claim on the upload is pending.** Every
  claim copies from staging first, and one whose copy answers `NoSuchKey` —
  staging already deleted by another order's promotion, or reaped — copies from
  a filed, unpurged sibling claim's object instead. There is no HEAD first: a
  conditional copy reports a missing source as `NoSuchKey` before it evaluates
  its condition (verified on MinIO), so a HEAD would add a request and a race
  and nothing else; a store that answered 412 for a missing source would still
  reach a filed sibling, through the changed-after-inspect path below. Only
  `isMissingObject` (`NotFound`, `NoSuchKey` or a 404) and that 412 fall back;
  any other storage failure is retried. A second order on an already-claimed
  upload is promoted too, and logged
  `[artwork:promote-shared] asset= order= other_orders=` so the owner can spot
  a possible duplicate purchase: `prepare-cart` already accepted that order,
  and the key is never shown to anyone but the admin. With
  `ARTWORK_RETENTION_DAYS=0` a sibling can be purged before a later claim copies
  from it; that claim then has no source and is given up on at the staging
  window.
  **Known gap:** a line whose subscriber failed before its claim was written —
  the order query or `findByStagingKey` threw — has no claim, so the sweeper
  cannot see it. It is logged `[artwork:promote-failed] order=`, and the widget
  shows it as not picked up for filing, which, unlike a pending claim, nothing
  retries. A deploy that changes the artwork tables is a certain trigger:
  between medusa-server's pre-deploy `db:migrate` and medusa-worker running the
  matching code, `findByStagingKey` throws on whichever side does not match the
  schema, so an artwork order paid in that window has no claim. To recover one,
  run a temporary `medusa exec` script that calls the default export of
  `src/subscribers/promote-artwork.ts` with
  `{ event: { name: "order.placed", data: { id } }, container }` for the order.
  That is safe to repeat, because `claimLine` is insert-first and
  `promoteArtworkClaim` returns early for a filed claim.
- **Promotion files only the bytes the inspect route measured (CNP-96).** The
  staging copy is a `CopyObject` with `x-amz-copy-source-if-match` set to the
  upload's `inspected_etag`, an atomic compare-and-copy with no HEAD-then-copy
  window for a PUT to land in. `copyArtwork` turns any 412 into
  `ArtworkChangedAfterInspectError`: MinIO names it `PreconditionFailed` and the
  SDK has no modelled class for it, so it is matched by name or status, never
  by `instanceof`. Promotion then logs
  `[artwork:changed-after-inspect] claim= asset= order= resolution= …` and
  looks for a filed, unpurged sibling claim on the same upload. That object was
  copied under the check, so its bytes are the inspected ones: the line is
  copied from it and marked promoted (`resolution=sibling`). Only when there is
  no such sibling does promotion file nothing (`resolution=retired`) and mark
  every still-pending claim on that upload `changed_after_inspect`, so the
  sweeper stops retrying a copy that can never succeed and the widget shows
  those lines as replaced after they were checked. Either way the staging
  object is left to the lifecycle rule. If that marking fails it logs
  `[artwork:promote-failed] … outcome=changed_not_retired` and the sweeper
  meets the same 412 on its next run. A copy from a filed sibling carries no
  condition, because that object was itself copied under the check; a row
  inspected before `inspected_etag` existed copies unconditionally and is
  logged `[artwork:promote] … etag=unbound`.
  **The binding is MD5-strength.** For a single-part PUT the ETag on S3, R2 and
  MinIO is the object's MD5, and same-length MD5 collisions between valid
  images are a published technique, so a deliberate collision is the one way
  past it; the presign's Content-Length is what forces that collision to be
  the same length. A ranged `GetObject` returning the whole object's ETag, and
  a stale condition answering 412 on both `CopyObject` and `GetObject`, were
  verified against the local MinIO, which is not evidence for R2.
- **`requestChecksumCalculation: "WHEN_REQUIRED"` on the S3 client is
  load-bearing.** Without it the SDK bakes `x-amz-checksum-crc32=AAAAAA==` —
  the CRC32 of an empty body, because presigning sees no body — into the signed
  query string, where a browser cannot strip it. MinIO ignores the mismatch, so
  this is the shape of bug that passes locally and fails only in production.
- **Retention lives in exactly one file**, `src/lib/artwork-retention.ts`.
  Nothing else reads `ARTWORK_RETENTION_DAYS` or
  `ARTWORK_RETENTION_FALLBACK_DAYS`. A blank value reads as unset rather than as
  zero — set-but-empty is what a half-filled deployment looks like, and zero
  means purge everything on the next run.
- **The window runs from delivery, and the upload fallback is not a ceiling.**
  An order delivered on day 56 still gets its full 30 days and purges on day 86,
  rather than being cut off at the day-61 upload fallback. **This is why R2's own
  lifecycle rules cannot own retention** — they can only age on creation date.
  The native rules cover the `staging/` prefix and a 180-day safety net on
  `artwork/`; that 180 is deliberately far past anything the job can produce and
  is not the policy. See [docs/dns.md](../../docs/dns.md).
- **Delivery has two sources and both count.** `deliveredAtByOrder` takes the
  earlier of the non-voided shipment's `delivered_at` and the `delivered`
  history entry, because the owner can move an order to delivered by hand and
  that leaves the shipment column null. The cross-module join lives in the purge
  job — neither module reaches into the other.
- **The purge job writes `artwork_claim` and nothing else.** That is what makes
  "deleting artwork does not touch the order" structural rather than a promise.
  Keep it that way. It works one claim at a time, deleting that line's own
  object on its own order's delivery clock, so one order's retention never
  removes another order's copy of a shared upload.
- **Both `@aws-sdk` packages move together.** A version split between
  `client-s3` and `s3-request-presigner` puts two copies of `@smithy/types` in
  the tree and `getSignedUrl` stops accepting the `S3Client`, with a type error
  that names neither package.

## Order status and shipment tracking

`order-status` owns the owner-facing lifecycle — received → packing →
(in_production, unused until custom orders) → shipped → delivered, plus
cancelled — with an append-only history, the tracking record, and the webhook
idempotency ledger. The transition table itself lives in `@craftynp/types` so
the storefront types against the same contract.

- **A shipped fulfillment can never be cancelled.**
  `canCancelFulfillmentOrThrow` rejects anything with `shipped_at` or
  `delivered_at` set, at both the workflow and the module-service level. So
  `voidShipmentWorkflow` does not un-ship anything: it stamps `voided_at` on our
  tracking row and returns the order to `packing`. **Medusa's own
  `order.fulfillment_status` stays `shipped` and deliberately disagrees with our
  status.** Ours is the one the admin and storefront render. Do not "fix" the
  divergence by nulling `shipped_at` — that would also erase the history the
  status model exists to keep.
- **Customer-facing tracking reads our `ShipmentTracking` row filtered on
  `voided_at`, never the Medusa fulfillment labels.** Labels cannot be removed
  from a shipped fulfillment, so reading them directly would keep showing a dead
  tracking link after a void.
- **`recordShipmentWorkflow` must keep ending in `createOrderShipmentWorkflow`
  with `labels`.** That native shipment is what emits
  `FulfillmentWorkflowEvents.SHIPMENT_CREATED`, which is what sends the shipped
  email. Writing fulfilment state directly would silently stop the email.
- **The order is associated by an indexed unique `order_id` column, not a module
  link.** The tracking webhook arrives knowing only a tracking number, so it
  reaches the order in one in-module query. This repo still has no `defineLink`.
- **An all-digital order is fulfilled without a label.** The order widget
  and the fulfilment page show `DigitalFulfilPanel` instead of rate and buy,
  and `POST /admin/orders/:id/fulfil-digital` runs `fulfilDigitalOrderWorkflow`:
  it refuses an order that is not digital, not `packing`, or already has a
  shipment, then creates the fulfillment and a label-less
  `createOrderShipmentWorkflow` shipment (which sends the shipped email) and
  moves the order `packing → shipped → delivered`. It holds the Locking
  module's `order-fulfilment:<orderId>` lock throughout, because the status
  check takes no lock of its own: two concurrent runs both passed it and
  created two fulfillments before the lock was added. Delivery of the files
  themselves is manual — the owner emails them.
- **Never poll ShipStation for delivery progress.** It arrives on the `track`
  webhook. Polling on a timer is the usual way to exhaust the rate limit, and
  CNP-65 rules it out explicitly.
- **`/hooks/shipstation/track` needs `bodyParser: { preserveRawBody: true }`**
  in its `middlewares.ts` — the RSA-SHA256 signature covers
  `` `${timestamp}.${rawBody}` ``, so a reserialised body never verifies. Core's
  own `/hooks/payment/:provider` sets the same option; copy it rather than
  inventing one.
- **Once the signature verifies, the receiver answers 200 for everything it
  cannot act on** — unreadable payload, unknown tracking number, voided label,
  cancelled order. A 4xx to a webhook provider buys a retry storm, and each
  retry that got through would spend one of the 100 daily Resend sends. A
  genuine internal failure is the one case that returns 500, and it releases its
  idempotency claim first so the retry can actually reprocess.
- **`medusa db:generate` takes the module's registration name, not its folder
  name** — `orderStatus`, not `order-status`. The wrong one fails with an
  unhelpful "unknown module" and a list you have to read carefully.

## Email and notifications

Transactional email runs through `@medusajs/notification` with a custom Resend
provider in `src/modules/notification-resend`, fired by subscribers on
`order.placed` and `shipment.created`.

- **An all-digital order's emails say nothing about shipping.** For an order
  whose `isDigital` is true, the confirmation drops the shipping row, the
  shipping address, the turnaround and shipping-window notes and the tracking
  line, and the
  shipped email becomes "Order … is complete" with no tracking, carrier or
  address blocks.

- **The email HTML is built in `order-email.ts`, not sent through a
  Resend-hosted template — this reverses an earlier decision.** Resend's REST
  API does not reliably apply `variables` to a `template.id` send on this
  account: every field, not only ones inside an `href`, silently fell back to
  its declared default in production (`#CNP-0000`, `$0.00`, empty line items —
  a `200` throughout, nothing errored). `order-confirmation` and
  `order-shipped` still exist as published Resend templates and render
  correctly in Resend's own dashboard preview — that is now their only
  purpose, as the design reference. **A brand change therefore has to be made
  in three places**, none of which the others can see: `order-email.ts`, the
  Resend templates, and the Auth0 Action in
  [docs/auth0-custom-email-provider.md](docs/auth0-custom-email-provider.md).
  CNP-79 updated all three; the password-reset Action is the easiest to miss,
  because it is the one live customer email with no code in `src/`. See
  [docs/auth0-custom-email-provider.md](docs/auth0-custom-email-provider.md)
  for where this was first found (in the password-reset Action) and confirmed.
- **`createNotifications({ content: { subject, html, text } })`, not
  `template`/`data`.** `content` is a first-class field on Medusa's own
  `CreateNotificationDTO`, so this needed no shape of our own — the provider's
  `send()` prefers `notification.content` when present and posts raw
  `html`/`text`/`subject` to Resend, falling back to `template.id` +
  `variables` only for a caller that doesn't set it. Do not trust that
  fallback path with anything that has a variable — it is the broken one.
- **A notification _provider_, not a bespoke service.** `INotificationProvider`
  is already the swappable seam, and the module's `notification` table records
  `status`, `external_id` and `idempotency_key` per send — the send log without
  a migration of our own. It talks to Resend over raw `fetch`, like
  `shipstation`, so the mock-at-the-module-boundary testing rule applies
  unchanged.
- **That table stores no email body, so both subscribers store their own copy
  in `provider_data.replay_content`** (`replayableEmail` in
  `src/lib/notification-replay.ts`), beside the `content` they send. Medusa's
  `notification` model has no content column, and rebuilding the body later
  cannot work: the order link's token is signed with `Date.now()`, so a rebuilt
  email never matches the first attempt, and Resend answers a changed payload
  under the same key with `409 invalid_idempotent_request`. **It goes in
  `provider_data`, never `data`** — `GET /admin/notifications` returns `data` by
  default and not `provider_data`, and the body holds the shipping address and a
  90-day bearer order link. Default fields are not access control: any admin
  credential — a session or a secret API key — gets the stored body back by
  asking for `fields=+provider_data`, so what keeps it private is that the copy
  is short-lived. The retry job writes
  `replay_content: null` once a row is sent, refused, or past the retry window
  — whether it failed there or was left `pending` by a send that never recorded
  an outcome — so a sent email's copy normally goes within 15 minutes and any
  other's within 24 hours and one run. The job looks back only seven days, so a
  worker down for longer leaves those copies in place, and account deletion
  (`purgeCustomerIdentity`) never touches this table.
- **`order-email-render.ts` still truncates a long order to a "+N more items"
  row**, now purely to keep one email a sane size — the original reason
  (Resend's 2,000-character template-variable cap) no longer applies, since
  nothing here is sent as a template variable.
- **A line's customization details get one line each, in both bodies, and a
  value's own newlines are carried.** Order notes may run to several lines
  (CNP-38), and joining every detail with `" · "` into one span was where
  those breaks died. The HTML path converts `\n` to `<br>` **after**
  `escapeHtml`, never before, or the escape would eat the tag; the plain-text
  path re-indents continuation lines by the same two spaces, or the rest of a
  note reads as a new item.
- **Every interpolated value must go through `escapeHtml`** before landing in
  the HTML body — `order-email.ts` builds the email as a literal JS template
  string, so an unescaped value is a direct injection, not a framework quirk.
  `ORDER_ITEMS_HTML`/`SHIPPING_ADDRESS_HTML` are pre-escaped HTML fragments
  from `order-email-render.ts` and must not be escaped a second time; a
  shopper-supplied field like the customer's first name must be.
- **`shipment.created` carries a _fulfillment_ id, not an order id**, and
  `no_notification: true` means the operator suppressed the customer email.
  `order.fulfillment_created` is the convenient-looking wrong event: it fires
  when a fulfillment is created, not when it ships.
- **Keep the `retry-failed-notifications` job even though the event bus is
  Redis-backed.** The bus retries a subscriber that throws, but a Resend send
  that fails is caught and swallowed by the subscriber (see below), so the bus
  never sees a failure to retry. Without `REDIS_URL` the bus is in-memory and
  does not retry at all, which is the local and CI case. Either way the job is
  the only retry there is — **and it retries only a send that reached
  `createNotifications`.** A subscriber that fails earlier, loading the order
  or the site content, logs `[email:order-failed]` and leaves no row behind.
- **How the job replays.** Every 15 minutes it lists `failure` rows created in
  the last 24 hours and calls `createNotifications` again with the row's own
  `id`, its original `idempotency_key` and the stored `replay_content`
  verbatim. The module reprocesses a key only while its row is `FAILURE`, and
  the `id` is what lands that reprocess on the original row (see
  [Medusa runtime traps](#medusa-runtime-traps)). The body must be
  byte-identical to the first attempt: if that attempt reached Resend, the same
  key with the same payload returns the original response instead of sending
  twice. The 24 hours are Resend's own key retention, and `created_at` precedes
  the first send, so the job's window always closes first — retrying past it
  would start duplicating rather than resuming. A reprocess returns nothing, so
  the outcome is read back with `retrieveNotification`. A second pass over the
  last seven days then nulls `replay_content` on sent rows, and retires any row
  past the window that is still `failure` or `pending`.
- **`[email:retry-exhausted]` is logged once per row, with a `reason`, and the
  row is never replayed after it:** `no_idempotency_key`; `no_stored_content`,
  a row from before the body was stored, which needs a manual resend;
  `rejected status=<n>`, Resend refusing the send itself with a 4xx other than
  401 or 403; `window_expired`, a failure still undelivered after 24 hours; and
  `stuck_pending`, a row still `pending` after 24 hours. That is a send that
  never recorded an outcome — the worker died mid-send, or Medusa's status write
  after it failed — so it may or may not have reached the customer and needs
  checking in Resend. A `pending`
  row inside the window is left alone, since it may still be in flight. "Once"
  is recorded on the row as `provider_data.replay_exhausted` rather than in a
  column, so it needed no migration. Until one of those happens,
  `[email:retry] outcome=still_failing` repeats every run and carries Resend's
  own error.
- **The provider decides what is permanent, and the job reads it from the
  message.** A 5xx, a plain 429, a network error and a 409
  `concurrent_idempotent_requests` (another request holding the key is still
  in flight) are retried in-process and then left for the next run, and so is
  a daily-quota 429. A 401 or 403 — a deleted or deactivated API key, or a
  sending domain that lost verification — is logged under `[email:send-failed]`
  and not retried in-process, but carries no marker, so the job replays it
  every run (`[email:retry] outcome=still_failing`) until it is sent or reaches
  `window_expired`: fixing the key or the domain within 24 hours delivers it.
  Every other 4xx throws `ResendRejectedError`, logs `[email:send-failed]`, and
  ends the replay — including a 409 `invalid_idempotent_request`, which means
  the payload changed under the key, normally because `RESEND_FROM_EMAIL` or
  `RESEND_REPLY_TO` changed between attempts. Medusa rethrows a provider error
  as a new one that keeps only its message, so `permanentRejectionStatus` in
  `notification-resend/lib.ts` parses the `(<status>, will not retry)` marker
  `ResendRejectedError` writes. The two sit side by side and must change
  together.
- **A send failure never rolls back a paid order.** Both subscribers log and
  swallow, like the tax subscriber.
- **Monitoring here means stable warn-level log tags**, because nothing is
  deployed and there is no alerting sink until CNP-16. Attach alerts to
  `[email:send-failed]`, `[email:quota]`, `[email:quota-low]`,
  `[email:quota-daily]`, `[email:retry]`, `[email:retry-exhausted]`,
  `[email:order-failed]`, `[artwork:purge]`, `[artwork:purge-failed]`,
  `[artwork:promote]`, `[artwork:promote-failed]`,
  `[artwork:promote-abandoned]`, `[artwork:promote-shared]`,
  `[artwork:changed-after-inspect]`, `[artwork:inspect-failed]`,
  `[artwork:download-failed]` and `[artwork:upload-url-failed]` rather than
  inventing an alerting system now.
- **`STOREFRONT_URL` is what builds the tokenized order link.** `order-email.ts`
  constructs `/checkout/confirmation?order=&number=&token=` independently of the
  storefront's own `checkoutConfirmationHref()`; the two drifting is the
  realistic bug, so that query contract is written down in both AGENTS files.
- Password reset is **not** sent from here — Auth0 owns it. See
  [docs/auth0-custom-email-provider.md](docs/auth0-custom-email-provider.md).

## Medusa runtime traps

None of these are caught by `tsc` or a mock-based test — they surface only
against a real container, schema, or workflow.

- **An order's totals _and its line quantities_ only come back when `items.*`
  is requested as a wildcard.** Narrowing either to the few columns you actually
  render makes `total`, `item_subtotal`, `shipping_subtotal` and `tax_total`
  all come back as **0** — no error, no warning, just a free order on the page
  and on the receipt. `ORDER_CONFIRMATION_FIELDS` keeps both wildcards for this
  reason.
- **Money fields come back as `BigNumber` instances, not numbers.** They carry
  `numeric_`/`raw_` and serialize to a plain number through `JSON.stringify`,
  so a `typeof x === "number"` check silently reads every amount as 0 while a
  console log of the same value looks correct. Route them through
  `toAmount()` in `order-confirmation.ts`.
- **A module service resolves registrations outside its own Awilix scope only if
  its `medusa-config.ts` entry lists them under `dependencies`** — other modules
  and core keys like `ContainerRegistrationKeys.QUERY` alike. An omission throws
  `AwilixResolutionError` on first call, not at boot.
- **`getTaxLines` must return a real `code` (`"sales_tax"`), never `null`**, even
  though the DTO type permits null — the tax-line tables' `code` column is
  non-nullable, so null passes typecheck and fails the insert.
- **`getTaxLines` is called separately for items and for shipping methods.**
  Stripe rejects an empty `line_items`, so the shipping-only path substitutes a
  placeholder item in the Stripe request only; it must never appear in the
  returned tax lines. It is not dead code.
- **`StripeTaxTaxProvider` uses `StripeTaxProviderOptions`
  (`Omit<StripeTaxOptions, "cacheTtlSeconds">`) with its own validator.** Do not
  merge the two option shapes — the provider is never given `cacheTtlSeconds`,
  so full-shape validation throws the first time a cart needs tax lines.
- **Anything that needs a product's weight or size must re-query variant and
  product dimensions itself** rather than trusting `context.items[].variant`.
  Medusa's cart-refresh context never fetches product-level
  length/width/height, so a variant relying on them always looks incomplete.
- **`createShippingOptionsWorkflow` validates a fulfillment provider against the
  stock locations actually linked to the service zone's fulfillment set**, not
  against `medusa-config.ts` — `link.create` the provider onto the stock
  location first.
- **`update<Model>s({ selector, data })` is not a compare-and-set.**
  `MedusaInternalService.update` runs `list(selector)` inside its transaction
  without a lock, and the repository assigns and persists each row it found,
  so MikroORM flushes `UPDATE ... WHERE id = ?`
  (`ChangeSetPersister.updateEntity` conditions only on the primary key when a
  model has no version or concurrency-check property). Under Postgres' default
  READ COMMITTED, two overlapping calls both see the old row and both writes
  land. Anything that must have one winner — a claim, money — needs a unique
  index and insert-first (the `claimLine` / `recordWebhookEvent` pattern), not
  a narrowed selector.
- **Replaying a notification must pass the row's own `id` to
  `createNotifications`.** Medusa 2.18's `createNotifications_`
  (`@medusajs/notification`, `dist/services/notification-module-service.js`)
  re-admits an `idempotency_key` whose row is `FAILURE`, builds
  `{ id: generateEntityId(), ...entry }`, skips the insert because the key
  exists, calls the provider, and then updates by that id in a `finally`.
  Without an `id` in the entry that update targets a row that was never
  written, and `MedusaInternalService.update` throws
  `Notification with id "noti_…" not found` — from `finally`, so it replaces
  both a successful send and the provider's real error, and the `FAILURE` row
  is never touched. A different id on every run is the tell. Passing `id` works
  only because the spread follows the generated id;
  `retry-failed-notifications.test.ts` runs the real module class over an
  in-memory table whose `update` copies that NOT_FOUND branch, so an upgrade
  that reorders the spread fails there — one that changes
  `MedusaInternalService.update` itself would not. A reprocess also returns no
  row, since only inserted rows are returned.
- **A module service's generated `update` merges a jsonb column instead of
  replacing it** (`manager.assign(…, { mergeObjectProperties: true })`), so a
  key left out of the update survives. To drop one, write it as `null`, which
  is what `withoutReplayContent` does for `provider_data.replay_content`.

Verify provider, seed, and checkout-route changes with `pnpm run db:migrate` and
a real `pnpm run dev` checkout, not `tsc`/`jest` alone.

## Migrations and seeds

`pnpm run db:migrate` runs every script in `src/migration-scripts/` and prints
the `pk_…` publishable key the storefront needs (from `seed-defaults.ts`). There
is no `db:seed` — the Medusa starter seed and its demo data were deleted in
CNP-79.

- **Add a new seed as a new file, never an edit to an existing one.** The ledger
  tracks each script independently, so a new file still runs against an
  already-migrated database while an edit to an already-run script does nothing.
- **The `script_migrations` ledger keys on the script's basename, not its
  path.** Renaming a script re-runs it, and deleting one leaves its ledger row
  behind, so a database migrated before a deletion keeps whatever that script
  created. That is why dev databases seeded before CNP-79 still carry the
  Europe region and the four demo products; see the cleanup section in
  [README.md](../../README.md).
- **Scripts run in filename order** — name a new one so it sorts after any seed
  whose data it depends on.
- **`createDefaultsWorkflow` runs at application start, not during
  `db:migrate`.** `medusa db:migrate` forks `db:migrate:scripts`, which loads
  the modules but never calls it, so the default sales channel, store, and
  publishable key do not exist while the seeds run. `seed-defaults.ts` runs it
  itself, which is why that script must keep sorting first: `seed-us-region.ts`
  hard-fails on a missing "Default Sales Channel". It also corrects the store's
  `supported_currencies` to USD-default, because core's `createDefaultStoreStep`
  hardcodes EUR-only.
- **Every environment gets exactly one region, United States.** A second region
  is not a harmless addition — it changes the currency the storefront quotes in
  and which shipping options a cart is offered, both silently.
- **`db:migrate` needs a fully populated `.env`.** `seed-us-region.ts` throws on
  a missing `SHIP_FROM_*` or `SHIPPING_OPTION_DEFAULT_*`, so a partly-filled
  environment fails the migration rather than half-configuring the store.
- **The ship-from address comes from `SHIP_FROM_*` env**, never hard-coded into
  a migration script, so the client's real address stays out of git.
- **Product validation is a workflow hook** on `createProductsWorkflow` /
  `updateProductsWorkflow`, not route middleware — a status-only publish,
  `/admin/products/batch`, CSV import, and custom workflows all bypass HTTP.
  Add any similar guard to `src/workflows/hooks/validate-products.ts`, which is
  where the customization and Custom-option guards run. There is no longer a
  weight-and-size guard: checkout is flat-rate, and the fulfilment workspace
  asks for the parcel when a product has none saved. The hook's `products` payload carries no reliable options, so the
  Custom-option guard queries `product_options` for those products through
  the handler's `{ container }`. **It has to be that one file:** Medusa throws
  on a second handler for a hook it has already registered, so a new guard is
  a call added inside the existing handler, never a new hook file.
- **That hook rejects the save but cannot undo it, which is why
  `src/api/admin/products/middlewares.ts` exists as well.** The only hooks
  core exposes are `productsCreated` / `productsUpdated`, both of which run
  _after_ the write, so a guard throwing there relies on the workflow
  compensating. `updateProductsStep` compensates only its `products: [{ id }]`
  branch; `POST /admin/products/:id` — the dashboard's own save — calls the
  workflow with `selector` + `update`, whose compensation restores nothing.
  The result was a 400 in the admin with the bad metadata written anyway, and
  a product then wedged: the stored value failed the guard on every later save,
  so it could not be corrected from the UI. Verified against a real container
  in both shapes; the batch shape does roll back.
  The middleware therefore re-runs **the same two `assert*` functions** on
  the incoming update merged over the stored product, before the route reaches
  the workflow. It loads the stored product with its `product_options`
  (`PRODUCT_OPTION_FIELDS`, shared with the hook) and the merge carries them
  through untouched. The body's `option_ids` can relink the product's options,
  but it is not a guarded key and the middleware does not resolve a new option
  set from it, so such a save is checked only by the hook, after
  `updateProductsStep` (see the Custom-option bullet in
  [Layout and config](#layout-and-config)). Both the middleware and hook
  queries must stay unpaginated: with `skip` or `cursor`, `query.graph` calls
  `listAndCountProducts`, which, like `retrieveProduct`, strips
  `product_options`, and the publish check then refuses the product as having
  no such option. **It duplicates no rules** — the rules stay in
  `@craftynp/types` and the `src/lib` guards — and it must keep merging rather
  than validating the body alone, because Medusa merges product metadata (a
  patch of one key leaves the rest in place). Deleting it does not fail a test that mocks the
  workflow; it fails only against a real save, which is how this was found.
  The hook stays as the catch-all for every path that never touches HTTP.
- **A malformed customization declaration is rejected at any status; an
  incomplete one only on publish.** A contradictory record — the flag off with
  an input still on — or a value outside the registry's vocabulary is wrong
  whatever the status. A product that is customizable but asks for nothing is a
  draft mid-setup, and is refused only when it is published. A custom size whose Custom option is unnamed,
  or named but not on the product, is incomplete in the same way.

## Testing

Node environment, `@swc/jest`, no jsdom. Tests live **beside the code they
cover** (`src/lib/validate-customization.ts` →
`src/lib/validate-customization.test.ts`); `roots` is `["<rootDir>/src"]`, so
that is the only place they are picked up. Nothing under `src/admin` can be
rendered here.

`jest.config.js` maps `@craftynp/types` to the package's `src/` rather than its
`dist/` on purpose, so tests need no prior build — do not "correct" it.
