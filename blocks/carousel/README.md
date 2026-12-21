# Carousel

Scroll-snap slider with previous/next buttons, slide indicators and keyboard
support. No autoplay; no shuffle. Honours `prefers-reduced-motion`.

## DA table structure

| Carousel |   |
|---|---|
| Image | Heading, text, optional button link |
| Image | Heading, text, optional button link |

- One row per slide. First cell is the image (`carousel-slide-image`); second
  cell is the content (`carousel-slide-content`).
- A single row renders one slide without controls.
- Set an accessible name for the region by adding `aria-label` through the
  default "Carousel" label (override in a future variant if needed).

## Accessibility

- Region with `aria-roledescription="carousel"`; slides are list items
  with `aria-roledescription="slide"` and "n of N" labels. Inactive slides are `inert` and `aria-hidden`.
- Left/Right arrow, Home and End move between slides while focus is inside the
  block; the slide indicator buttons expose the active slide via
  `aria-current`. All controls are 44px targets with the global focus ring.
