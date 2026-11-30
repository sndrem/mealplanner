# Family MCP server

The app exposes a [Model Context Protocol](https://modelcontextprotocol.io) server on the same process as the website (`GET`/`POST` `/mcp`). Production transport is **Streamable HTTP**, not stdio.

Most tools are read-only. Three tools write family data:

- `create_meal_plan_proposal` stores a **proposal** for a week; it never approves a live meal plan.
- `upsert_recipe` creates or updates a **family** recipe. It cannot create or change global recipes. An optional `imageUrl` copies an https cover into storage. `removeCoverImage` clears the cover on update.
- `publish_store_offer_briefing` stores a weekly store-offer briefing (`title`, `subtitle`, `content`). Republishing the same week replaces it. It does not change shopping items or the selected store.

## Mint a token

1. Sign in as a family **admin**.
2. Open the family page → **Familie**.
3. Under **AI-tilgang (MCP)**, create a key.
4. Copy the key immediately. It is shown once. Rotate it if it leaks.

The MCP address is `{origin}/mcp` (local: `http://localhost:5174/mcp` when running `npm run dev`; production: `https://<your-fly-app>.fly.dev/mcp`).

## Client config

Use Streamable HTTP with a Bearer header. Example Cursor MCP config:

```json
{
  "mcpServers": {
    "mealplanner": {
      "url": "https://mealplanner-xzvzow.fly.dev/mcp",
      "headers": {
        "Authorization": "Bearer <paste-the-family-key>"
      }
    }
  }
}
```

For local development, point `url` at `http://localhost:5174/mcp` and use a key minted on that environment.

You can also use [MCP Inspector](https://github.com/modelcontextprotocol/inspector) against the same URL and header.

## Tools

Authenticated clients can call:

- `list_recipes` — family and global recipes (title, description, image URL, tags, servings, prep)
- `get_recipe` — one recipe including ingredients (category id/key/name, preferred store), tags, and reminder suggestions
- `list_ingredient_categories` — global ingredient categories (`id`, `key`, `displayName`) for `upsert_recipe`
- `get_current_week_meal_plan` — this Europe/Oslo calendar week's dinners. Any stored plan counts, including proposals
- `get_week_meal_plan` — dinners for the current, next, or previous Europe/Oslo week, or the week containing `date`. Any stored plan counts, including proposals
- `list_meal_plans` — plan summaries (excludes open proposals)
- `get_shopping_list` — full family shopping projection (includes checked items and the whole covering week)
- `get_active_shopping_list` — unchecked items still due on Handleliste for the saved trip focus
- `get_recent_dinners` — recently used dinner recipes
- `list_freezer_items` — freezer stock
- `create_meal_plan_proposal` — create or replace a proposed dinner plan for a calendar week
- `publish_store_offer_briefing` — store this week's store-offer briefing as title, subtitle, and plain text
- `get_store_offer_briefing` — read the stored briefing for a calendar week
- `upsert_recipe` — create a family recipe, or update one by `recipeId`

`create_meal_plan_proposal` defaults to **next** Europe/Oslo week (Monday–Sunday) when `weekStart` / `weekEnd` are omitted. Re-running for the same week updates the existing proposal in place and returns the same URL. It fails if a live DRAFT or APPROVED plan already covers that week.

The tool returns `proposalUrl`. Put that in email as **Se forslaget i Mealplanner her**. Opening the link (after login) shows the proposal UI, where a family member can adjust dinners and approve. Approval turns the proposal into a live meal plan. MCP cannot approve or reopen plans.

`upsert_recipe` without `recipeId` creates a family recipe (title and at least one ingredient required). With `recipeId`, it patches that family recipe: omitted fields stay unchanged. `tags`, `ingredients`, and `reminderSuggestions` **replace** the stored list when sent. Identify ingredient categories with `categoryKey` (preferred), `categoryId`, or category display name. If `defaultServings` or `prepMinutes` are omitted on create, the web-form defaults apply (2 servings, 45 minutes). Optional `imageUrl` is an https URL of a JPEG, PNG, or WebP image up to 2 MB. The server downloads it and stores it the same way as a cover uploaded on the website. Omit `imageUrl` to leave the current cover unchanged. `removeCoverImage: true` on update clears the cover. Do not send `imageUrl` and `removeCoverImage` together.

`publish_store_offer_briefing` defaults to **next** Europe/Oslo week (Monday–Sunday) when `weekStart` / `weekEnd` are omitted. Send exactly three texts:

- `title`: one short line that names the best main store. Example: `Rema 1000 er beste hovedbutikk`
- `subtitle`: one line on when to shop and when offers expire. Example: `De fleste tilbudene går ut lørdag 17. okt (Kiwi søndag 18.). Handle i helgen.`
- `content`: the full findings as plain text. Start with a short planning paragraph. Then one block per store: the store name on its own line, then one offer per line. End with one line for items that have no offer. Separate blocks with a blank line. Do not use HTML or Markdown.

`get_store_offer_briefing` uses the same week default and returns the stored title, subtitle, and content, or an empty result when that week has no briefing.

`get_week_meal_plan` answers which dinners a calendar week has. The server resolves Monday–Sunday in Europe/Oslo. `when` is `current` (default, denne uken), `next` (neste uke), or `previous` (forrige uke). `date` is any `YYYY-MM-DD` in the week the user means, and it wins over `when`. A plan counts whenever its dates overlap that week, including `PROPOSED`, `DRAFT`, and `APPROVED`. Days without a dinner come back empty. `get_current_week_meal_plan` is the same lookup for the current week. Use `get_week_meal_plan` for week questions. `list_meal_plans` still excludes open proposals.

`get_shopping_list` is the full projection. `get_active_shopping_list` is the shorter Handleliste trip: items still to buy for the saved focus (this week, next week, or all open plans). Use that tool when matching flyers to what the family is about to shop. It follows the MCP user's saved Handletur focus.

The token is scoped to one family.

## Deploy

No extra Fly process, port, or secret. The `/mcp` route deploys with the existing web app. See [deploy-fly.md](./deploy-fly.md).
