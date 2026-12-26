# Viet Restaurant · Editorial dining design

Current direction (27 Dec 2026): a refined, contemporary Vietnamese dining identity with a warm ivory canvas, wine-colored accents, expressive photography and a quieter, data-first operational workspace. This supersedes the moss-green polish on branch `design/qr-polish-20261227` (commit 90c46d8). The customer sees a restaurant, not a generic technology landing page. Operational staff still see an efficient POS and kitchen workflow.

## Visual system
- Wine `#76273e` / dark wine `#5c192e` for primary actions, active navigation and major report highlights. Warm ivory `#f8f2e7`, cream paper `#fdfaf4`, ink `#302421`, subdued brass `#a77b47` for framing. Keep status colors independently meaningful (green for availability/success, amber for warnings, red for failed/destructive; use text as well as color).
- Serif Playfair Display for editorial headlines and dish names, Be Vietnam Pro for navigation, forms, operational data and body. Reuse the project's fonts and optimised food photography. Do not add decorative large image payloads or external packages.
- Wordmark: circular V monogram, Viet / RESTAURANT; consistent guest and operations branding. Do not replace with arbitrary generated brand marks.
- Simple 6–12px card corners, thin warm dividers, tabular monetary values, 44px minimum primary mobile controls, visible keyboard focus. Motion only when it conveys useful state.

## Components and page layout
- Home: horizontal split hero on desktop, stacked on phones, with existing dish photography in an architectural arch, high-contrast editorial typography and two working calls to action. Use a four-card photo-led featured grid at wide sizes, two where space allows, and a single column on narrow phones. Keep booking, offers, search, cart, chat and 3D actions.
- QR: ivory table identity header, wine category filter, three columns at desktop and two photo-led cards at ordinary phone sizes; narrow phones use horizontal one-column cards. Quantity controls and notes remain adjacent to each dish. The persistent plum cart bar has a gold send button. Do not alter approval, idempotency, pricing or allergy logic.
- Operations: light sidebar with dark wine active item; page titles on a flat neutral workspace instead of uniform dark cards. Dashboard has a wine header and a unified icon-led KPI strip, with revenue highlighted separately. Keep report filters, exports, order/booking actions, table status, inventory, loyalty and staff flows.
- Kitchen: dark wine heading, clear status words, big item quantities and working action controls. Account, login, cart, cashier, payment and attendance use the shared tokens. The invoice remains print-safe.
- Implementation in `frontend/src/EditorialTheme.css`; previous design styles are kept as base and fallback. JSX changes are confined to the presentation layer. Add future UI to these tokens and semantic components instead of introducing another palette.

## Skill sources
Adapted original restaurant design from the photographic layouts and usable surfaces in [Awesome DESIGN.md](https://github.com/VoltAgent/awesome-design-md/blob/990a5dcc995de6690a4af28ad65c2cad0b2eb475/design-md/airbnb/DESIGN.md), [Taste Skill](https://github.com/Leonxlnx/taste-skill/tree/033b4aa63209158a6a8dd90c8a20bc2e782efbca) for art direction/browser review, and [Vercel agent skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97) for accessible interaction and React performance. No third-party component dependency or copied site.

## Verification
22 screens/view states tested with isolated local MySQL 8.4, all 15 migrations, five demo roles and sample restaurant data. 66 viewport renders (320, 390 and 1280 CSS px) loaded without document-width overflow or observed JavaScript exceptions. Tested actual guest QR submission awaiting cashier approval, public menu search, adding to cart, mobile admin drawer and opening the reservation modal. Payment-result error state tested without real VNPAY; camera/GPS hardware and AR rendering not certified. ESLint, 14 frontend unit tests and Vite production build passed. No changes to cloud, real database or payment flows.
