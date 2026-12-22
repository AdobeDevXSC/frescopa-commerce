---
name: push-to-app
description: "Push a Fréscopa page (homepage, category page or learn guide) to the app channel. Builds one structured-content document that follows the `channel-app` schema, applies the brand's app-channel governance rules first, saves it in the channel folder (default /omnichannel/app), then registers the page → document link via the omni-link skill. Use for 'push this page to app', 'create / update / re-sync the app content from a page'."
status: approved
license: Apache-2.0
---

# Push to app (Fréscopa)

Adapted from the upstream [`push-to-app` example](https://github.com/martinbuergi/omnichannel/tree/main/examples/push-to-app) (Apache-2.0) for the block markup of the Fréscopa site (`AdobeDevXSC/frescopa-commerce`).

Copy the page's hero (and, on the homepage, its story highlights) into one structured-content document for the **app** channel.

- Read only the blocks named below. Ignore every other block (cards, store-locator, reward, plp-ad, header, footer, …).
- Never edit the source page or the schema. The only file you write is the output document; the link is registered by the omni-link skill.
- Never invent content. Copy text verbatim, including awkward copy. Leave out a field the page does not support.
- Do not preview or publish the output.
- Product detail pages are not source pages (their content comes from Adobe Commerce Optimizer). Stop and say so if asked.

| What | Where |
| --- | --- |
| Schema | `/.da/forms/schemas/channel-app.html` |
| Output | `<folder>/<page-slug>.html`. `<folder>` is the folder named in the request ("Save it in the folder …"); when updating, overwrite the exact path the request names ("It overwrites …"); otherwise `/omnichannel/app`. `/` → `<folder>/index.html`, `/learn/pour-over` → `<folder>/learn/pour-over.html`, `/coffee/whole-bean/dark-roast` → `<folder>/coffee/whole-bean/dark-roast.html`. Nested source paths keep their folders. |
| Site origin for absolute links and images | `https://main--frescopa-commerce--adobedevxsc.aem.page` |
| Link | via the `omni-link` skill |
| Governance rules | Active rules whose ID ends in `app-output` or that apply to the `app` channel/segment |

Source pages: `/`, `/coffee`, `/tea`, `/drinkware`, `/equipment`, `/pantry-and-treats`, `/gifts` and their subcategories, `/learn` and the four guides under `/learn/`.

## 1. Read

1. `content_read` the schema. The JSON Schema is inside the `<code>` element. Note the properties and which are `required`.
2. `content_read` the source page (default: the current page; `/` is `/index`). For reference, the rendered markup is at `https://main--frescopa-commerce--adobedevxsc.aem.page/<path>.plain.html` (`/index.plain.html` for the homepage).
3. Find the block `div.hero`. Pages differ:

| Page | Hero block | Class on the block |
| --- | --- | --- |
| Homepage `/` | required | `hero arch` (the name in the output is `hero.arch`) |
| Category and subcategory pages (`/coffee`, `/coffee/whole-bean/dark-roast`, …) | required | `hero arch` |
| `/learn` and guides (`/learn/pour-over`, …) | required | `hero` |

If there is no `div.hero`, stop and ask for another page. If there are several, use the first and mention it in the summary.

## 2. Map the hero

Find each field by **what the content is**, not where it sits. Use each element for one field only. Normalise whitespace. Copy text as written; do not rewrite, shorten or translate. Inline emphasis (`em`, `strong`) is dropped; its text stays.

| Field | Rule |
| --- | --- |
| `title` | text of the first `h1` (all text, including emphasised words) |
| `description` | the first text paragraph in the hero that is not the CTA link: on the homepage the note line (e.g. the paragraph under the `h1`); on category and learn pages the intro paragraph. Leave out if there is none |
| `image` | the first `img` in the hero (the café/hero photo) |
| `cta` | `{ label, url }` of the first link in the hero. Leave out if the hero has no link |

- Images: take the `img` `src` as it appears and resolve it against the page URL, so `./media_x.png?width=750&format=png&optimize=medium` on `/` becomes `https://main--frescopa-commerce--adobedevxsc.aem.page/media_x.png?width=750&format=png&optimize=medium`. Keep absolute URLs as they are.
- Links: make root-relative `href`s absolute with the site origin (`/subscription` → `https://main--frescopa-commerce--adobedevxsc.aem.page/subscription`). Keep absolute links (e.g. `https://frescopa.coffee/quiz`) as they are.
- Do not turn pictures with several `source` elements into more than one image; one URL per field.

### Homepage highlights (optional)

On the homepage only, add one `highlights` item per story block that exists, in page order. Blocks: `story.dawn`, `story.tasting`, `story.personal` (a `div.story` whose second class is `dawn`, `tasting` or `personal`). Skip a block that is missing; never add a highlight for one.

| Field | Rule |
| --- | --- |
| `heading` | text of the story's `h2` |
| `text` | the first paragraph that is not a link paragraph |
| `image` | the first `img` in the story (absolute URL, as above) |
| `link` | `href` of the story's link, absolute |

### Category and subcategory pages

- After the hero there is a `product-list-page` block with a `Category` row and, on subcategories, a `Filter` row (e.g. `grind:Whole bean|roast_level:Dark`). Its products come from Adobe Commerce Optimizer. **Never list products.**
- Set `deeplink` to the category page as a link into the storefront: `https://main--frescopa-commerce--adobedevxsc.aem.page/<source path>` (for example `/coffee/whole-bean/dark-roast`). The `Category` and `Filter` values are only used to confirm the page is a category page; do not copy them into any field.
- The intro paragraph in the hero is the `description`. Subcategory pages whose hero holds only the `h1` have no `description`.

### Learn guides

- Map the hero as above (the guide hero has an image, `h1` and intro paragraph).
- Also read the first content section after the hero: the first `h2` becomes one `highlights` item with `heading` = the `h2` text and `text` = the first paragraph, or the items of the first list joined with a line break per item, that follows it verbatim. Ignore every later section, the `cards` block and its links.
- `deeplink` = the guide URL on the site origin.

**Checks.** If one fails, stop, show it and ask the user. Do not fix the value yourself.

- Every `required` schema property (`title`) is filled.
- `cta.url` starts with `http`.
- `deeplink`, if set, starts with `https://main--frescopa-commerce--adobedevxsc.aem.page/`.
- Image URLs contain an image file type (`.jpg`, `.jpeg`, `.png`, `.webp`, `.avif`, `.gif`) before any query string.
- No field contains product names, prices or lists taken from `product-list-page`.

## 3. Governance

Before building anything, apply the brand's rules for the app channel.

Run this step for the app channel on its own, even when other channels are pushed in the same request. Rules for another channel never apply here.

1. Use the **brand governance** skill to get the brand's **governance rules** (brand voice / writing-style guidelines), including **Global** and **Manual** rules. The list of automated brand *checks* is not enough: channel rules are usually Manual rules.
2. Find the rules for the app channel:
   - First look up the rule ID `brand_voice.writing-style.app-output` directly. If the brand has none, do not invent one; continue with the next point.
   - Also include any other Active rule whose ID ends in `app-output`, or whose name or text mentions the app channel ("app output", "App version", …).
   - **Global** rules apply to every page and channel. Do not drop a rule because of its segment.
3. Apply each matching rule to the mapped data.
   - Change only plain text values.
   - Never change URLs, image URLs, the number of items or their order. Never add or remove fields.
   - Add nothing a rule does not require.
4. Compare the result with the data from step 2. If anything other than plain text changed, undo it.
5. Keep the list of applied rule IDs. If no rule matches, list every Active rule ID you received in the summary, so the user can see why nothing applied.

If the brand governance skill is not available, stop and ask the user to connect it. Do not guess rules.

## 4. Build the document

Check the data against the schema: required properties, types and enums.

Then write the EW structured-content HTML in exactly this shape:

```html
<body><header></header><main><div>
<div class="da-form">
  <div><div><h3>title</h3></div><div><p>{title}</p></div></div>
  <div><div><h3>x-schema-name</h3></div><div><p>channel-app</p></div></div>
  <div><div><h3>sourcePage</h3></div><div><p>{source page path, e.g. /}</p></div></div>
  <div><div><h3>sourceBlock</h3></div><div><p>{block name, e.g. hero.arch; see the rules below}</p></div></div>
  <div><div><h3>channel</h3></div><div><p>app</p></div></div>
  <div><div><h3>governanceRules</h3></div><div><p>{rule IDs, comma-separated, or none}</p></div></div>
</div>
<div class="channel-app">
  <div><div><h3>title</h3></div><div><p>{title}</p></div></div>
  <div><div><h3>description</h3></div><div><p>{description}</p></div></div>
  <div><div><h3>image</h3></div><div><p>{image url}</p></div></div>
  <div><div><h3>cta</h3></div><div><p>self://#cta-1</p></div></div>
  <div><div><h3>deeplink</h3></div><div><p>{deeplink}</p></div></div>
  <div><div><h3>highlights</h3></div><div><p>self://#highlights-1</p><p>self://#highlights-2</p></div></div>
</div>
<div class="cta cta-1">
  <div><div><h3>label</h3></div><div><p>{label}</p></div></div>
  <div><div><h3>url</h3></div><div><p>{url}</p></div></div>
</div>
<div class="highlights highlights-1">
  <div><div><h3>heading</h3></div><div><p>{heading}</p></div></div>
  <div><div><h3>text</h3></div><div><p>{text}</p></div></div>
  <div><div><h3>image</h3></div><div><p>{image url}</p></div></div>
  <div><div><h3>link</h3></div><div><p>{url}</p></div></div>
</div>
</div></main><footer></footer></body>
```

- The root block class must be the schema name, `channel-app`.
- The `sourceBlock` row (the upstream contract allows `sourceBlock` or `order`): one block name when only the hero is used (`hero.arch` on the homepage without highlights and on category pages, `hero` on learn pages). When highlights are used, use an `order` row instead, listing the blocks read in page order, comma-separated, e.g. `hero.arch, story.dawn, story.tasting, story.personal` (learn guide: `hero`). Block names use a dot between name and variant.
- A text value is `<p>…</p>`. Escape `&`, `<` and `>`.
- An object value (`cta`) is a reference `<p>self://#{key}-{n}</p>`; its fields go in their own block after the root block. Array items (`highlights`) are one reference per item in the same cell, each with its own block `<div class="highlights highlights-{n}">`. Each number `n` is used once per key per document. Order the blocks as the references.
- Leave out rows for empty fields, and leave out the `highlights` row when there are none.

## 5. Save

Save right away. Do not ask for confirmation.

1. `content_create` the output path, or `content_update` it if it already exists. The same source page always overwrites the same document. Nested source paths keep their folders under the channel folder.
2. `content_read` the saved document. Check that the `title` and `x-schema-name` rows are present and every value you wrote is there.

## 6. Link

Right after saving, register the page → document link so the Omnichannel app can tell when either side changes. Do not ask for confirmation.

Use the **omni-link** skill with operation `link`:

| Input | Value |
| --- | --- |
| `target` | the output path, e.g. `/omnichannel/app/index.html` (the path actually saved) |
| `channel` | `app` |
| `schema` | `channel-app` |
| `source` | the source page path with `.html`, e.g. `/index.html`, `/coffee.html`, `/learn/pour-over.html` |
| `sourceBlocks` | the block names read, comma-separated, e.g. `hero.arch, story.dawn` |

Do not write `/.da/omni/links.json` yourself. If the omni-link skill is not available or reports an error, still finish: say in the summary that the link was not registered and the user should press **Link** in the Omnichannel app.

## 7. Summary

Give a short summary: where it was saved (`https://da.live/form#/AdobeDevXSC/frescopa-commerce<folder>/<page-slug>`), which rules were applied, what governance changed (field: before → after), and whether the link was registered in the Omnichannel app.

## When to ask

Only ask when the skill cannot decide on its own: no `div.hero`, a failed check, a PDP as source, or the brand governance skill is not available. Everything else runs without questions.

## Update from source

When the page changes, run this skill again. It reads the page fresh, applies governance again and overwrites the same document. The link step refreshes the link, so the Omnichannel app shows it as **Up to date** again.
