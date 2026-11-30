# Agent Handoff

## Current Objective

MCP can answer which dinners a Europe/Oslo calendar week has, including proposals. Status does not decide whether a week counts.

## Completed

- `get_week_meal_plan` accepts `when` (`current`, `next`, `previous`) or a `date` (`YYYY-MM-DD`). The server resolves Monday–Sunday. `date` wins over `when`. An invalid date is a tool error.
- Any family plan whose dates overlap that week is returned, including `PROPOSED`. If several overlap, the newest `updatedAt` wins. Days without a dinner are empty.
- `get_current_week_meal_plan` uses the same lookup for the current week. Shopping and store mode still use live `DRAFT` / `APPROVED` plans only. `list_meal_plans` still hides proposals.

## Files To Read First

- `app/lib/mcp-handler.server.ts` — `get_week_meal_plan` tool
- `app/lib/mcp-tools.server.ts` — week resolution and dinner payload
- `app/lib/meal-plan-for-date.server.ts` — overlap lookup without a status filter
- `docs/mcp.md` — client-facing tool notes

## Validation

- `npx vitest run app/lib/meal-plan-for-date.server.test.ts app/lib/meal-plan-week.test.ts app/lib/mcp-tools.server.test.ts` — 75 tests passed
- Lint diagnostics on the edited files were clean
- `npm run lint`, `npm run typecheck`, and a full `npm run test:run` were not run

## Open Items

- `temp-delete-later/` is untracked and stays out of the commit.
- Local `main` was already 7 commits ahead of `origin/main` before this commit. Pushing publishes those too.
- A signed-in MCP call against a proposal week was not run.

## Next Step

Call `get_week_meal_plan` with `when: "next"` against a family that has a proposal for next week and confirm the dinners come back.
