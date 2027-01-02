# Rupaari storefront and admin audit

Reviewed the Next.js source and adjacent Django snapshot in `../rupaari be`. The deployed API version is unknown. Route mismatches below apply to that snapshot. No live accounts, orders, payments, messages or database records were tested.

## Release blockers

| Flow | Evidence and impact | Required check or change |
| --- | --- | --- |
| Authentication | `src/lib/auth.ts` calls register and password/reset, absent in `apps/accounts/urls.py`. Local OTP and password serializers require phone. Admin login sends email and expects role, absent in the local user profile serializer. | Confirm deployed routes and fields before editing either project. Test signup, reset, login and session renewal separately. |
| Checkout mode | `src/lib/checkout.ts:5` defaults DEMO to true. `CheckoutClient.tsx:162,253` selects submission by API_LIVE but shows the warning by DEMO. `liveOrders.ts` also accepts a mock payment response. | Use one explicit mode and reject mock payments in production. Verify using sandbox transactions. |
| Checkout amount and delivery | `CheckoutClient.tsx:87-89` calculates totals locally. `checkout.ts` uses placeholder shipping and one hardcoded unavailable PIN. The payment amount comes from the server. | Display the server quote including fees and tax before confirmation. Check courier coverage on the server. |
| Bag integrity | `liveOrders.ts` ignores failed bag deletions and can substitute a different colour when the requested colour is absent. | Stop on failed deletion or unavailable selection. Compare server lines against the requested bag. |
| Customer order history | `useOrders.ts` marks local data ready before fetching and silently ignores fetch failures. `apps/orders/views.py` ignores expand and returns summaries without items. `mapOrder` calls items.map. Even detail items lack the expected slug, colour and size fields locally. | Align serializers and handle loading, error and empty states separately. Verify a fresh browser with the same customer. |
| Admin order reads | `fetchAdminOrders` expects expanded rows at /admin/orders/. Local `apps/reports/urls_admin.py` lacks this route. One unsupported status such as cancelled makes the current mapper reject the entire list. | Add or verify staff listing, include contact and status fields, and handle cancelled orders separately. |
| Admin writes | `useAdminData.ts` rejects order writes. `admin/orders/new/page.tsx:56-60` and `admin/fulfilment/page.tsx:35-42` still announce success. | Disable unavailable actions or await a successful server write before notifications, audit logs and navigation. |
| Admin roles | `AdminShell.tsx` requires Orders access to load Dashboard and Reports. `roles.ts` allows all roles on Dashboard and finance on Reports. | Load permission-appropriate summaries independently. Test finance, marketing and catalogue roles. |

## Other customer and staff flows

| Area | Finding |
| --- | --- |
| Profile and addresses | `auth.ts:228` does not wait for the profile PATCH. `addresses.ts` uses browser storage. The default address in `orders.ts` uses a shared browser key. Check account switching on shared devices. |
| Wishlist and bag | `StoreProvider.tsx` persists both under browser-wide keys. Checkout rebuilds the server bag. Cross-device continuity is missing. |
| Returns | `ReturnRequest.tsx:65` updates browser history via useOrders. A server refresh can overwrite it. Connect the existing order returns route and display a server request ID. |
| Forms | ConsultationForm, WaitlistForm and GiftCardForm write locally. Success does not establish staff receipt. Contact and newsletter have API calls, but inboxApi admin message and subscriber routes are absent in the local notification URLs. |
| Catalogue and stock | Public products and collections have local Django routes. The admin product, media and collection calls in apiAdmin.ts lack matching local catalogue routes. Browser stock overrides can mask database values. |
| Store management | useAdminData reads coupons, banners, team, audit, ledger, settings, site and customer metadata locally. These changes do not establish shared server state. Live checkout ignores local offers. |
| Reporting | apiAll defaults to 20 pages of 100 and can silently truncate. Reports derived from the fetched list can undercount. Use server aggregates or indicate incomplete results. |

## Acceptance test

Use staging with a customer in browser A and staff in browser B. Record one confirmed order number and total. Reload both sessions, check the same lines and amount, update fulfilment, then submit a return and confirm staff receipt. Repeat with a failed request and a genuinely empty account. Verify that failures never trigger success messages or sample records. Test public forms against staff receipt and repeat with a second staff account.
