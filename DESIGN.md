# Viet Restaurant · Design system

A Vietnamese restaurant with a calm, warm dining-room identity. Use the existing food photographs and moss, cream, brass and burnt-orange palette. Make ordering fast on 4G; the guest should see the table name, dishes and price immediately.

## Design direction
- Public and guest screens: warm cream surroundings, real food photos, quiet white surfaces, an expressive serif heading and readable Vietnamese sans-serif. Avoid fake claims, trendy gradients, excessive badges and decorative animation.
- Operational screens: denser neutral surfaces and clear status labels; prioritize rapid table, kitchen and cashier workflows over decorative imagery.
- Preserve existing brand colors and type from `frontend/src/App.css`: moss #14352a, cream #faf6ef, burnt orange #b84312, brass #c9933b; Be Vietnam Pro with system fallback and Playfair Display for public headings.
- Component language: 12–24px corners, restrained borders, 8/12/16/24px spacing, 44px minimum primary touch targets, visible focus, semantic labels, tabular monetary values.
- QR menu: show a full dish name and price next to the photograph. One column on phones, two on wide screens. Keep quantity and customization together. Cart and send action remain visible, with room below the content and safe-area padding. Preserve approvals, retries, notes and allergy warnings.
- Images must reserve layout space, lazy-load below the fold, and use existing optimized assets; do not add remote fonts, animation packages or new image payloads for decoration.
- Test at 320, 390, and 1280px, Vietnamese and English, empty/selected/filtered cart, keyboard access and disabled states. Keep changes scoped; do not change API, order amounts, authentication or data flows during UI-only work.

## References
Adapted design principles from [Awesome DESIGN.md, Airbnb analysis](https://github.com/VoltAgent/awesome-design-md/blob/990a5dcc995de6690a4af28ad65c2cad0b2eb475/design-md/airbnb/DESIGN.md) (photography, clean surfaces, spacing and touch controls), not its brand, font or exact page layout. [Taste Skill](https://github.com/Leonxlnx/taste-skill/tree/033b4aa63209158a6a8dd90c8a20bc2e782efbca) for art direction and browser verification; [Vercel agent skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97) for web guidelines and React performance.

## Full-site application
- Operations: use the shared neutral administrative shell, white page headers, visually distinct active navigation, compact summary values and semantic status labels. Keep financial totals tabular, retain horizontal scrolling inside data tables where needed, never make the whole page overflow.
- Dashboard: KPIs and report cards use a light canvas and moss/orange accent edges, not large gradients. Show supporting metrics with their labels; preserve date filters and exports.
- Public storefront: prioritize real dish imagery and a readable menu; use responsive cards, restrained motion, obvious booking and cart actions. Keep authentication, cart, profile and payment panels visually consistent.
- Kitchen and cashier: keep buttons large and status text explicit; do not obscure task-critical information or change the existing workflow. Preserve print-specific invoice styling; screen-only rules may improve smaller phones.
- Shared styling is in `frontend/src/DesignPolish.css`; QR-specific styling is in `frontend/src/pages/TableOrderPage.css`. New pages should extend these tokens rather than add competing palettes or component-heavy dependencies.

## UI verification (27 Dec 2026)
Verified 22 route/view states on a local isolated MySQL 8.4 database with 15 migrations, seeded sample orders, menu, tables and five demo roles. Checked each at 320, 390 and 1280 CSS px in Edge: all 66 views rendered with no document-width overflow and zero observed JavaScript exceptions. Search, adding a dish to cart, opening the booking form and opening/closing the mobile admin drawer passed. The payment-result error state was tested without live VNPAY; camera/GPS were not available in headless testing. ESLint, 14 frontend tests and the production Vite build passed. No cloud deployment, credentials, real database or payment were changed.