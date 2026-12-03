# Agent Handoff

## Current Objective

Adding a basisvare from the shopping list should put it on the trip immediately. Branch `issue/330-opt-in-basisvarer` was cut with `--no-track` from `origin/main` at `2a1fdfd` for issue #330. Local `main` was left ahead of the remote.

## Completed

- Each basisvare posts `memberMealPlanId` and `memberSourceKey`. The write sets `includeDespiteStock` on that week, including **Legg til alle** across two plans.
- An opted-in staple stays on the trip until the plan ends, even when its recipe date is already past. Before opt-in it stays in the basisvarer section.
- The row leaves the basisvarer section and appears in its category at once. When the action settles without an error, the trip reloads so the real line and **Basisvarer lagt til** replace the placeholder. A form error puts the staple back and shows the existing banner.
- Same-page POST still skips the loader for checks and other fetcher writes.

## Files To Read First

- `app/components/store-mode-stock-ingredients-reminder.tsx` — the two add forms
- `app/lib/shopping-write.server.ts` — `optInStockShoppingItems` targets
- `app/lib/use-optimistic-stock-opt-in.ts` — hold the row until the loader drops it, then revalidate
- `app/lib/shopping.server.ts` — `mealPlanId` on the stock summary and `isGeneratedItemInTripWindow`

## Validation

- `npx vitest run` on the shopping write, shopping server, store-mode route, reminder, due list, shopping-list client, optimistic hook, and route-state tests — 118 tests passed
- `npx eslint` on the edited files — clean
- `npx tsc --noEmit --pretty false --incremental false` — passed
- `npm run lint` and a full `npm run test:run` were not run
- Dev server is running at `http://localhost:5174/`. The browser session is logged out, so the signed-in click was not exercised

## Open Items

- Confirm on a signed-in Handleliste: **Legg til i handlelisten** moves the staple into a category, and **Legg til alle** does the same for staples from another week when the trip focus is **Neste uke** or **Alle åpne ukeplaner**.
- The optimistic card uses the staple's category until the reload returns the real store section, so it can jump once.

## Next Step

Sign in, open Handleliste, add one basisvare, and confirm it leaves the basisvarer section and shows up in the list with **Basisvarer lagt til**.
