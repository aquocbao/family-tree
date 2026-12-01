# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Vietnamese family-tree site (gia phả): Vue 3 + TypeScript + Vite SPA, deployed as a Cloudflare Worker with static assets. All user-facing text and API error messages are in Vietnamese. Keep new UI strings in Vietnamese too.

## Commands

- `npm run dev`: Vite dev server. A Vite plugin in `vite.config.ts` serves `/api/family-db` and reads/writes `src/data/family-db.json` (or `family-db.<slug>.json` for other families) directly on disk.
- `npm run build`: `vue-tsc --noEmit` type-check, then `vite build` into `dist/`. This is the only check the project has. There are no tests and no linter.
- Deploy: `npm run build && npx wrangler deploy`. Local Worker: `npx wrangler dev` (secrets go in `.dev.vars`).

## Architecture

### One backend, three implementations

The `/api/family-db` contract (GET, PUT, and POST `/export`) is implemented in **three places**, and they must stay in sync:

1. `vite.config.ts` (`familyDbPlugin`): dev middleware, stores data in `src/data/family-db.json` (other families: `family-db.<slug>.json`).
2. `worker/family-db.ts` (routed by `worker/index.ts`): production. It stores data in Workers KV (`FAMILY_DB_KV`, key `family-db`). When KV is empty it falls back to the bundled `src/data/family-db.json` as seed data.
3. `src/data/family-db-api.ts`: the client. It validates the response and normalizes settings with defaults.

Each one has its own member/settings validation and its own settings defaults. When you add a field to `FamilyMember` or `FamilyTreeSettings` (`src/types/family.ts`), update the validators and defaults in all three files. If you skip one, saves fail with a 400 or loads fail with a 500. `wrangler.toml` routes only `/api/*` to the Worker first, and everything else goes to the SPA.

### Several families (dòng họ)

There are two kinds of family:
- **Built-in** families are listed in `src/families.ts` (`pham-thi`, `vo-thi`). Their paths and keys are `FAMILY_ADMIN_PATHS` and `FAMILY_KEYS` in `src/admin-paths.ts`.
- **Created** families are made by the SSA (super super admin) on its secret page (`SSA_PATH`, password `SSA_KEY` or the `SSA_PASSWORD` secret). They are stored as one JSON record: KV key `families`, or `src/data/families.json` in dev. The server generates their admin keys and passwords. Their URLs are `/<path>`, `/<path>/<adminKey>`, `/<path>/<superAdminKey>` and `/<path>/dong-gop`.

Every family has two names:
- **`slug`** is its fixed ID. It names the data, the passwords, the secrets and the browser keys, and it never changes.
- **`path`** is its public đường dẫn, which the SSA can change. The old value is moved to `oldPaths`, and `/api/families/resolve` redirects it, including the management links under it (`{ kind: 'redirect' }`). Old paths stay reserved, so no other family can take one, but the family itself can take an old path back.

The record also holds the built-in families' paths (`builtIn: { [slug]: { path, oldPaths } }`). A built-in secret path under `/<slug>/` follows the family's path; a top-level one (Phạm's) stays where it is.

Pages: `/` is a generic offline game (`GamePage.vue`, memory cards) that says nothing about the families. The list of families is on a private homepage (`HOME_PATH`, resolved as `{ kind: 'home' }` and rendered by `FamilyPicker.vue`). `GET /api/families` requires `X-Home-Password` (`HOME_KEY`, or the `HOME_PASSWORD` secret).

`worker/family-registry.ts` holds the family list, URL resolution and the SSA API (`/api/families`, `/api/families/resolve`, `/api/families/manage`). Both the Worker and the Vite plugin call it, so it exists once. The router has only `/` (the game) and a catch-all. `FamilyPage.vue` asks `/api/families/resolve?path=` what the URL is. It then renders `App` (with props `family`, `mode` and `paths`), `FamilyPicker.vue` or `SsaPage.vue`, follows redirects, and sends unknown URLs to `/`. This keeps every secret path out of the bundle. `src/admin-paths.ts` is server-only. The API takes `?family=<slug>`; without it, the API uses the first family. The first family keeps the original storage names: KV key `family-db`, `src/data/family-db.json`, and the unsuffixed browser storage keys and secrets. The other families use `family-db:<slug>`, `src/data/family-db.<slug>.json`, `<key>:<slug>` and `APPROVE_PASSWORD_<SLUG>`, and they start from `createSeedDatabase()`. `settings.branding` (title, Hán characters, footer contact, `theme`, `viewStyle`, `entrance`) overrides the family's defaults. Only the values that differ from the defaults are stored (`brandingDiff`), and empty means "use the default", so the server comparison treats missing and empty as equal. Super admins edit only the name. The SSA (`action: 'update'`) edits the name and the look, and the change applies immediately, with no approval. For a created family it rewrites the defaults in the registry. For a built-in family it writes `branding` into both the approved and the pending settings. `FamilyPage.vue` keys `App` by family, so switching families remounts it.

### Color themes

`src/themes.ts` defines the themes. A theme is a hue/saturation/lightness shift applied to the lacquer reds; gold, cream and wood are never changed. In every `<style>` block, each lacquer red is written as `var(--lac-<hex>, #<hex>)`. Without a theme the page therefore looks exactly as before. `App.vue` sets the shifted `--lac-*` variables on `<html>`, and `FamilyPicker` sets them inline on each card. When you add a new red to the CSS, run `node scripts/theme-vars.mjs`, then copy the list it prints into `LACQUER_COLORS`. Reds that mean something (errors, delete, reject, required, lanterns) are listed in `KEEP_RED` in that script and never change with the theme. The first page (`entrance`: Cửa gỗ, Cuốn sách, Cuộn thư, Ấn triện or Hiện đại, listed in `ENTRANCES`) works the same way: `GateDoor.vue` draws each one and opens it onto the same Lời ngỏ page (timings in `ENTRANCE_TIMING`). On "Cửa gỗ" a visitor in áo dài (inline SVG, `.visitor`) waits before the doors and walks in along a path once they open. The SSA chooses colors, first page and view style with `LookPicker.vue`. A new family gets a random theme, view style and first page (`randomLook`). When the SSA edits a family and a look field is missing, the server keeps the current value; only creating a family randomizes it. The view style ("Nhà 3D" or "Kiểu sổ") is the family's default until the reader picks one, which is remembered per family (`src/view-style.ts`).

### Approval workflow (approved vs pending)

The database holds two copies: `members`/`settings` (approved, shown publicly) and `pendingMembers`/`pendingSettings`/`pendingUpdatedAt` (drafts).

- Pages: `/<slug>` is public and shows approved data only (old `/view` links and unknown paths redirect to `/`). Each family has secret admin, super-admin and contributor URLs (see "Several families"). The server resolves them, and `App.vue` gets the mode as a prop.
- Admin edits write only the pending copy, and the PUT needs no password.
- Contributor mode ("Người đóng góp") is a restricted admin: it can add members and edit, hide or delete only *new* members (in pending but not in the approved data, shown with a "Mới" tag), and it cannot change settings, Lễ Tết or Lời ngỏ. This is enforced in `App.vue` (`canManageMember`, provided to `PersonCard`), not on the server.
- In super-admin mode you can approve (pending → approved), reject (discard pending), or download the JSON. The server compares stored data to incoming data with a canonical JSON comparison. Any change to approved data, or dropping pending, requires the `X-Approve-Password` header (`APPROVE_KEY`, or the `APPROVE_PASSWORD` secret). Export requires `X-Download-Password` (`DOWNLOAD_KEY`, or the `DOWNLOAD_PASSWORD` secret/env).
- `src/admin-paths.ts` holds the secret paths and keys. Only server code (`worker/`, `vite.config.ts`) may import it. Never import it from `src/` client code, or the secrets end up in the browser bundle.

### Data model quirks

- Spouses: the current field is `spouseIds` (ordered: Vợ/Chồng 1, 2, …). The older fields `spouseId` and the deprecated `formerSpouseId` are still read. Always resolve spouses through `spouseIdsOf()` in `src/utils/spouses.ts`, not by reading fields directly. Spouse links are kept on both people.
- Parents come from `fatherId`/`motherId`. Sibling order uses `position`, then birth date.
- `deathDateLunar` is free text in `DD-MM` form. Anniversaries (ngày giỗ) and lunar holidays (`settings.lunarEvents`) are calculated with `src/utils/lunar.ts`, `lunar-events.ts`, and `anniversary.ts`, and shown in `AnniversaryBar.vue`. `memorialHostId` points to a living member who hosts the memorial.
- `settings.showDateInfo` is a legacy field that acts as the fallback for `showBirthDate`/`showDeathDate`.

### UI structure

- `src/App.vue` (large) holds all state: loading and saving the database, the admin edit form, settings, approve/reject, and export.
- `src/components/FamilyTree.vue` lays out the tree. It groups members into `FamilyUnit`s (one person plus their spouses, with `host`/`spouses` when there are several spouses), links each unit to its parent unit, and finds the root units. People who married into the family and have no children are handled separately. `FamilyTreeNode.vue` renders a unit recursively, and `PersonCard.vue` renders one person.

### Misc

- `src/counter.ts` and the `src/assets/*.svg` files are leftovers from the Vite template. `_to_delete/` and `functions/` (an empty, old Pages Functions folder) are unused.
