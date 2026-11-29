# Maht Ra — Shopify theme

The Maht Ra site as a Shopify theme for **maht-ra.myshopify.com**. The design is the same as
the site on `main`. Products, stock, the bag, the forms and checkout are Shopify's.

This branch, `shopify-theme`, is the theme: Shopify reads `layout/`, `templates/`, `sections/`,
`snippets/`, `assets/`, `config/` and `locales/`, and ignores this file.

## Connecting it

1. Shopify admin → **Online Store → Themes → Add theme → Connect from GitHub**.
2. Choose the repository `nischel05/mahtra` and the branch **`shopify-theme`**.
3. Preview it, and publish when the store is ready.

Every push to this branch updates the theme. The sync runs both ways, so **do not edit the theme
in Shopify's code editor**. Copy changes in the theme editor (Customize) are fine: Shopify
commits them back to this branch.

## Set up in the admin

The theme hardcodes no products, prices, sizes or stock. It needs these from the admin:

| What | Where | Notes |
|---|---|---|
| The pieces | Products | Featured image first. Sizes as variants (option name "Size"). Description holds the copy that used to be in the detail panel. |
| The drop | Collections | A collection with the handle **`drop-01`** holding the pieces. The homepage grid and the enquiry form's piece list both read it. While it is empty or missing, the grid shows "The next drop is on its way." |
| Fabric line | Settings → Custom data → Products | Add a metafield definition **`custom.fabric`**, single line text (e.g. "Handwoven linen"). Shown under the name when filled in. |
| Header menu | Online Store → Navigation → **Main menu** | Collection → `/#collection`, Editorial → `/#editorial`. Shown in the bar once the hero has scrolled away. |
| Footer menu | Online Store → Navigation → **Footer menu** | About → `/#about`, Contact → `/#enquire`. |
| Legal links | Settings → Policies | Privacy, Terms, Refunds and Shipping are listed in the footer once written. |
| Enquiries | Settings → Store details / Notifications | The enquiry form emails the store's contact address. |
| Newsletter | Customers | Sign-ups arrive tagged `newsletter`. |
| Checkout | Settings → Checkout → Customize | Not part of the theme. Palette: limestone `#F4EEE4`, papyrus `#E3D6C3`, olive `#786547` (buttons), tomb `#241913`. Fonts: Cormorant Garamond for headings, Jost for body. |
| Brand images | Online Store → Themes → Customize → Theme settings → Brand images | Logos, plaster, papyrus, favicon, share image. The files in `assets/` stand in until uploaded. Editorial and About photographs are image settings on their sections. |

Customisation goes with each order as optional line-item properties: `Height (cm)`, `Bust (cm)`,
`Waist (cm)`, `Hips (cm)` and `Notes`. No other options are named until the client confirms what
is offered.

## Copy

Every headline, paragraph and link label is a setting in the theme editor. Visitor-facing text
that is not a setting (field labels, "Add to bag", "Sold out", "Bag (n)") is in
`locales/en.default.json`.

The About panel is the founder's own writing (November 2026), word for word, in six parts:
Opening, The story of Maht & Ra, A note from the founder (on papyrus), The inspiration (with the
Egypt and Greece photographs), What we believe (four Card blocks) and A little note before you
go. Each label, title and lede is a text setting and each body is rich text, under About panel
in the theme editor. Her copy is both the section's defaults and the homepage template's saved
settings (`templates/index.json`). Edit it in the theme editor, which saves to the template.

The editorial overlay ("Inspired by the earth. Drawn to the light."), the enquiry introduction
and the footer's newsletter line also come from her November 2026 copy. The name is "Maht Ra";
the Instagram handle stays @mahtracouture.

**Invented, to replace:** the bag's note ("Shipping and taxes are worked out at checkout."), the
empty-bag and empty-collection lines, the 404 page's heading and text, the password page's
fallback message, and the button and confirmation labels.

## Not included yet

- `templates/gift_card.liquid`: only needed if the store sells gift cards.
- Classic customer account templates: Shopify's new customer accounts (the default for new
  stores) need none. If classic accounts are switched on, they need adding.
