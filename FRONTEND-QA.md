# RUPAARI frontend verification

This pass covered storefront and admin UI. No backend, credentials, request formats, endpoints or payment integration changes were made. The API client, authentication, catalogue, live orders, admin API and inbox API files matched their hashes from the start of this pass.

| Phase | Result |
| --- | --- |
| 1. Product and checkout | Disabled sold-out choices, reset size after colour changes, validated cart lines and quantities, and blocked repeat submission during processing. |
| 2. Pricing and delivery | Kept INR formatting. Marked totals and shipping as estimates. PIN checks describe format only. |
| 3. Forms | Checked Indian delivery numbers, account inputs, resend controls and busy states. Removed the redundant contact verification form for signed-in checkout. |
| 4. Admin | Dashboard navigation and non-order sections remain available during order failures. Search respects screen permissions. Unsupported order and refund controls are disabled. Reports label order value and include unverified orders. |
| 5. Customer experience | Added collection retry states, clearer order confirmation fallbacks and image recovery. Corrected the hero poster path. |
| 6. Responsive layouts | Fixed overflow in account forms, product controls, navigation and fulfilment cards. |
| 7. Accessibility and cleanup | Added gallery focus handling, Escape and arrow keys, improved focus outlines and removed unused UI code. |
| 8. Verification | TypeScript, whitespace checks, 26 logic checks and the isolated production build passed. All 71 static pages generated. One earlier build failed in the Google Fonts loader and later builds passed. |

## Browser coverage

Headless Chrome used an isolated local production build, anonymous and simulated signed-in sessions, and intercepted API responses. The final sweep covered 31 page and role combinations at widths of 320, 375, 425, 768, 1024, 1280, 1440 and 1920 CSS pixels. Checkout address and payment screens were also checked. No document-level horizontal overflow, JavaScript exceptions or failed local resources were observed in that sweep. All 60 discovered local link paths returned successful HTTP responses.

Targeted checks covered invalid login, unavailable colours, size reset, checkout navigation, payment choices, admin order failure and retry, and the unverified order state. A separate test verified gallery focus and Escape restoration. Two fast clicks on the COD code button produced one preflight and one POST.

## Remaining limitations

- The existing order mapping combines pending payment and confirmed orders. Checkout confirmation is remembered in memory for the current visit. After refresh or on another device, a genuinely confirmed first-stage order may show as unverified. No new payment status was inferred.
- The catalogue exposes size and colour availability separately. The UI cannot guarantee stock for every combination. The existing checkout integration can still substitute a colour if stock changes.
- Finance does not have individual order access. The reports page explains when aggregate data is unavailable. Existing preview-only settings, manual order restrictions and other unsupported writes remain in place.
- Cart, wishlist and address drafts still clear on refresh. No business data persistence was added.
- Tests did not submit live payments, send real OTPs, verify a production database, or cover every browser, screen reader or physical device.
