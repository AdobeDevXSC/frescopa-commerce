# Omnichannel (app channel)

Adds the [Omnichannel](https://github.com/martinbuergi/omnichannel) app to the Fréscopa site (`AdobeDevXSC/frescopa-commerce`). It tracks which **app** content was generated from which page and tells authors when the source changed.

We use the **hosted** app. No app code lives in this repo; `docs/omnichannel/` holds only the setup guide, the agent skills and the schema. It is excluded from delivery (`.hlxignore`).

- Upstream: <https://github.com/martinbuergi/omnichannel>. It is moving to [adobe-rnd/aem-apps](https://github.com/adobe-rnd/aem-apps/tree/main/tools/apps/omnichannel) ([PR #101](https://github.com/adobe-rnd/aem-apps/pull/101)); update the app URLs below when that lands.
- Full app: <https://da.live/app/martinbuergi/omnichannel/tools/omni/omni#/AdobeDevXSC/frescopa-commerce>
- `skills/omni-link/SKILL.md` and `skills/omni-setup/SKILL.md` are copied verbatim from upstream (Apache-2.0, © the upstream authors). `skills/push-to-app/SKILL.md` is adapted from upstream `examples/push-to-app` (Apache-2.0) for Fréscopa's block markup.

## Scope

- Channel: **app** only.
- Agent: Coworker in Experience Workspace.
- Source pages: homepage `/`, category pages (`/coffee`, `/tea`, `/drinkware`, `/equipment`, `/pantry-and-treats`, `/gifts` and their subcategories), `/learn` and the four guides. Product detail pages are excluded (their content comes from Adobe Commerce Optimizer).
- Mapping: homepage `hero.arch` (+ optional `story.dawn|tasting|personal` highlights); category pages hero + intro, with the product-list-page category/filter reduced to a `deeplink` (products are never listed); learn guides hero + first content section.
- Nothing is published to `.live`. The output docs live under `/omnichannel/app/` in DA.

## Files in this folder

| File | Purpose |
| --- | --- |
| `schemas/channel-app.json` | `channel-app` structured-content schema (upstream `schema.da.json` format). Saved in DA as `/.da/forms/schemas/channel-app.html` (JSON inside `<pre><code>`). |
| `skills/omni-link/SKILL.md` | Agent skill that owns `/.da/omni/links.json`. Upstream, unchanged. |
| `skills/push-to-app/SKILL.md` | Agent skill that builds the app doc from a page. |
| `skills/omni-setup/SKILL.md` | Optional upstream quick-setup skill. |

## Configuration (DA, site `AdobeDevXSC/frescopa-commerce`)

Content files (`https://da.live/sheet#/AdobeDevXSC/frescopa-commerce/.da/omni/...`):

| File | Content |
| --- | --- |
| `/.da/forms/schemas/channel-app.html` | the schema in `schemas/channel-app.json` |
| `/.da/omni/channels.json` | sheet `name \| skill \| path \| prompt` with one row: `app \| push-to-app \| /omnichannel/app \|` (empty prompt = built-in) |
| `/.da/omni/links.json` | empty sheet with the upstream columns (`target, channel, source, sourceBlocks, unlinked, localEdits, unlinkedAt, syncedAt, linkedAt, schema, targetHash, snapshot`); written only by omni-link |

Site config (`https://da.live/config#/AdobeDevXSC/frescopa-commerce/`), rows added only when missing:

| Sheet | Row |
| --- | --- |
| `apps` (`title \| description \| image \| path`) | `Omnichannel`, description, `https://main--omnichannel--martinbuergi.aem.live/tools/omni/omni-card.svg`, `https://da.live/app/martinbuergi/omnichannel/tools/omni/omni#/AdobeDevXSC/frescopa-commerce` |
| `library` (`title \| path \| experience`) | `Omnichannel`, `https://main--omnichannel--martinbuergi.aem.live/tools/omni/omni.html`, `inline` |
| first sheet (`key \| value`) | `editor.path` = `/AdobeDevXSC/frescopa-commerce/omnichannel=https://da.live/form#` |

## Permissions (EW access control)

| Who | Needs write on | For |
| --- | --- | --- |
| Admins | `/.da/omni/channels.json` | the app's **Settings** button |
| Authors | `/.da/omni/links.json` | Link, Keep current version, Unlink, Relink, and the skills' link step |
| Authors (via the agent) | `/omnichannel/**` | skills saving app docs |
| Site admins | site config | adding the Apps card, editor panel and form editor rule |

## Manual steps in Coworker

1. Install `skills/omni-link/SKILL.md` and `skills/push-to-app/SKILL.md` as skills (omni-setup is optional).
2. Connect the **brand governance** skill (Experience Context). The skill reads the active `…app-output` rules and applies them to plain text only. If none exist, it lists the active rule IDs and changes nothing; it never invents rules.

## Author workflow

1. Open a page, Library → **Omnichannel** → **+ Create linked content** → **app**. Send the prompt in Coworker (it runs `push-to-app`, saves `/omnichannel/app/<page-slug>.html` and links it).
2. In the full app press **Check again**: the doc shows *Up to date*.
3. After the page changes, press **Check again**: the doc shows *Updates available*. Review the diff and **accept updates** (re-run the skill) to overwrite the same doc, or **Keep current version** to stay as is.

Nested paths keep their folders (`/learn/pour-over` → `/omnichannel/app/learn/pour-over.html`).
