# Phase 2a Data Model Design (`DESIGN.md`)

## Decision: Where `skills`, `education`, `experience`, and `achievements` Live

**Decision:** Keep `skills`, `education`, `experience`, and `achievements` (`certifications`) inside `public.portfolio_data.content` (`JSONB`), rather than migrating them into four separate relational tables.

### Reasoning & Migration-Risk Analysis
1. **Lowest Migration Risk:** Existing production data already lives in `public.portfolio_data.content`. Keeping it there avoids a multi-table backfill, dual-read/dual-write code paths, and potential data-loss windows during cutover.
2. **Existing Tooling Compatibility:** `data.js` (`getData()`, `saveData()`, `deepMerge()`), `admin_logs` snapshot undo/revert, and JSON export/import in `/admin` already operate atomically on `portfolio_data.content`. Splitting into four tables would break snapshot rollback unless redesigned across five tables.
3. **Per-Item Visibility & Ordering:** Each array item in `portfolio_data.content` (`about.skills[]`, `education[]`, `experience[]`, `certifications[]`) supports:
   - `visible` (`boolean`, default `true` when omitted so legacy items remain visible)
   - `sort_order` (`integer`, defaults to array index)
   - `learning` (`boolean`, optional on `about.skills[]` categories; no percentage values)
4. **Fallback Read Path:** Public rendering (`script.js`) reads `portfolio_data` (merged over `DEFAULT_DATA`) and filters `item.visible !== false`, sorting by `sort_order`. If `public.settings` is populated, it overrides hero/SEO/availability/resume/location fields while keeping `portfolio_data` as the fallback.

### When to Revisit
Only extract `skills`, `education`, `experience`, or `achievements` into dedicated tables if you later need cross-entity foreign keys (e.g., linking skills directly to `projects` via a join table) or independent per-row public/private RLS filtering at the database layer.
