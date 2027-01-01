# Project rules for agents

## Data freshness in the workshop (warsztat) – one way only

Do not poll. Do not refetch on window focus. Data is fetched once, kept in the SWR cache, and refreshed only when it actually changes:

1. **Own changes (saves in the panel):** call `mutate(...)` with the response from the API. Do not refetch the whole list.
2. **Changes made by someone else (customers, other staff):** a Postgres trigger calls `private.broadcast_workshop_refresh('<topic>')`, which sends a bare `refresh` signal on a **private Broadcast topic** (`workshop:*`). The client subscribes with `useBroadcastRefresh(topic, keys)` from `lib/use-broadcast-refresh.ts`, which revalidates those SWR keys. No data travels in the message.
   - Add the topic and its roles to the `workshop_broadcast_read` policy on `realtime.messages` (copy the whole current policy, then add one clause).
   - Postgres Changes are disabled on purpose (`lib/realtime-mode.ts`). Do not add tables to the `supabase_realtime` publication.
   - Existing topics: `workshop:orders`, `workshop:delivery`, `workshop:menu`, `workshop:settings`, `workshop:points`, `workshop:reviews`.
3. **Everything else (stats, settings, configuration):** the shared SWR config in the marketing panel (`MARKETING_SWR` in `components/warsztat/marketing/workshop-marketing.tsx`): `revalidateOnFocus: false`, `revalidateIfStale: false`, `keepPreviousData: true` — no timers; settings load once and are updated with `mutate` after a save. Stats, dashboard and promotion results use `STATS_SWR` (`lib/marketing-dashboard.ts`): every visit sends one conditional request; the server keeps the computed result in `unstable_cache` keyed by `marketing_version()` (a DB counter bumped by triggers on every table these views read, plus `analytics_version`) and answers 304 with no body while it is unchanged (`lib/marketing-version-server.ts`). A new table read by the stats needs a `zz_marketing_version` trigger.

Never add `refreshInterval` for badges or counters. If a badge must react to an outside change, add a trigger + Broadcast topic as described above.

## Reports, VAT and analytics – one source of truth

- VAT is snapshotted per order line (`orders.items[].vat`, added by `vatOf()` in `lib/workshop-order-lines.ts` and `app/api/orders/route.ts`). Every new code path that builds order lines must spread `...vatOf(product)`. Never read the current `menu_products.vat` for past orders.
- Day/month/cash reports are always computed live from `orders` + `order_documents` via `day_report_rows(...)`. Do not add summary or snapshot tables for totals; editing a past order must change the report immediately.
- Heavy analytics (`analytics_report`, marketing stats) are cached server-side keyed by `analytics_version()` / `marketing_version()`. Any new table those views read needs a `zz_analytics_version` / `zz_marketing_version` trigger, otherwise results go stale.
- Verify a change with a rolled-back test: run the update inside a `DO` block that ends with `raise exception` (auto-rollback) and print the version counter and day total before/after.

## Order types

`orders.type` is `'Dostawa' | 'Odbiór osobisty' | 'Na miejscu'`. Dine-in used to be stored as `'Stacjonarnie'`; read incoming values through `normalizeOrderType()` (`lib/order-type.ts`) and never write the old name.

## Database changes

Keep every schema change as a file in `supabase/migrations/` (`YYYYMMDD_name.sql`) and apply it through the Supabase Management API (`SUPABASE_ACCESS_TOKEN`, project ref from `NEXT_PUBLIC_SUPABASE_URL`).

## Copy and typography

- Never use long dashes (`—` em-dash or `–` en-dash) in UI copy, placeholders, labels, or assistant replies. Always use a standard short hyphen `-`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
