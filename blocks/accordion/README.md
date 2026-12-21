# Accordion

Expandable question-and-answer list built on native `<details>`/`<summary>`.
No JavaScript is needed to open or close an item; JS adds Up/Down/Home/End
keyboard movement between item labels.

## DA table structure

| Accordion |   |
|---|---|
| Item label (text) | Item body (text, lists, links, images) |
| Item label (text) | Item body |

- One row per item. Two cells per row: label, then body.
- Rows missing either cell are dropped.
- Label text becomes the `summary`; the body cell keeps its rich content.

## Keyboard

Enter/Space toggles the focused item. Arrow Up/Down move focus between items
(wrapping); Home/End jump to the first/last item.

## Styling

D1 tokens only. On `roast` and `teal` sections the divider and hover colours
switch to light variants.
