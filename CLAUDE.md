# Das Khaman — Global Base Rules

**This is the single source of truth for how every section of this project is built.**
When a design or reference is given, build it **exactly** as designed, but always use the
tokens, headings, buttons, spacing, colours and breakpoints defined below. Never invent a new
value if a token already exists.

> **Token source:** no Figma file exists. The tokens are the **proposed** set in `TOKENS.md`,
> confirmed by the user on 2026-12-12. The layout reference is agrumeafarm.it (Agrumea Farm).
> Live site content and dish images come from daskhaman.com.

```
HTML/
├── index.html                      home landing page (only page in scope)
├── global.html                     living style guide + page index
├── CLAUDE.md                       this file
├── TOKENS.md                       confirmed token set
└── assets/
    ├── css/
    │   ├── vendor.css              GLOBAL ONLY — tokens, reset, typography, buttons, breakpoints
    │   ├── global/                 loader.css, header.css, footer.css (not used on the one-fold home), pages-nav.css
    │   └── sections/               ONE FILE PER SECTION (hero.css)
    ├── js/
    │   ├── vendor.js               nav overlay, header solid-on-scroll — all init guarded
    │   ├── sliders.js              data-slider → Slick 1.8.1 — the ONLY slider JS
    │   ├── hero.js                 §8.2 EXCEPTION — preloader + hero dish loop (GSAP)
    │   ├── animations.js           data-anim → GSAP + ScrollTrigger — the ONLY other animation JS
    │   └── global/
    ├── images/                     WebP only (dish-*.webp, logo-das-khaman.webp = white text for dark/red grounds, logo-das-khaman-dark.webp = black "SINCE 1922" for the header, house-of-khaman-1922.svg = header-left badge from daskhaman.com)
    └── fonts/
```

`vendor.css` is closed to section code. Every new section gets its **own** file in
`assets/css/sections/` (see §6.1).

---

## 0. Component Reference — `global.html`

`global.html` is the **living style guide**. Open it first, copy the matching markup, add the
section's own BEM class alongside it. If nothing matches, build something new **and add it to
`global.html`**.

Existing components: page index (`.pages-nav`), colour swatches, display sizes, `h1`–`h6` + `p`,
`.section-title-wrap` (plain / eyebrow + desc / left), `.section-title`, `.heading-accent`,
`.btn-primary` / `.btn-secondary` / `.btn-outline` / `.btn-icon`, `.btn-link` (`.btn-black`,
`.btn-accent`), page shell + script order.

### 0.1 Page index — every new page gets a row
Creating a page and adding its row in `.pages-nav` happen in the same change.

---

## 1. Non-Negotiable Rules

1. **Design accuracy first.** Match the design and reference: layout, order, spacing, sizes, colours, states.
2. **Check `global.html` before writing anything.** Reuse what is there and add anything new to it.
3. **Use standard heading tags.** Use one `<h1>` per page and never skip levels. If the visual size ≠ the semantic level, keep the tag and override the size with a `--f*` token.
4. **Paragraphs use `<p>`.** The global `p` is `--f18` / `--font-poppins`.
5. **Every value comes from a token.** No raw hex and no raw px font sizes in section CSS. The only exceptions are SVG user units inside a `viewBox`, commented as such.
6. **Every section gets its own parent class**, and every child element gets its own class.
7. **Write section CSS with native CSS nesting** under that one parent class (§6).
8. **Make layouts responsive only through the 7 fixed breakpoints** (§7).
9. **No inline `style=""` in markup** (`global.html` excepted). JS may write inline transforms at runtime.
10. **All motion is GSAP 3.12.5, attribute-driven**, except the §8.2 hero exception.
11. **Accessibility is part of "done"**: landmarks, `alt` on every image, `aria-label` on icon-only controls, visible focus, keyboard use, and a way to pause moving content.
12. **Every new section gets its own CSS file** at `assets/css/sections/<section>.css`, linked after `vendor.css`.
13. **No icon fonts.** Every icon is an inline SVG using `currentColor`.
14. **Section titles always use the `.section-title-wrap` block**: a bare `<h2>`, no title CSS (§3.1).
15. **Every new page gets a row in the `global.html` page index.**
16. **All raster images are optimised WebP** in `assets/images/`. Vector art stays SVG.
17. **Every slider is Slick 1.8.1, attribute-driven** (§8.1). The only exception is the hero dish loop (§8.2).

---

## 2. Colours (from `:root`)

| Token | Value | Use |
|---|---|---|
| `--primary-yellow` (`--primary`) | #F2C230 | Primary button fill, ring text, highlights — **never as text on cream** |
| `--primary-yellow-dark` | #D9A916 | Primary hover, scrollbar hover |
| `--accent-green` | #3F7D3A | Accents, accent spans in headings |
| `--accent-red` | #C8402F | Hero shape, loader counter, eyebrows, menu dot |
| `--black` | #1A140E | Deepest text, section-title rules |
| `--ink` (`--text`) | #2B2118 | All text, dark buttons, footer, nav overlay |
| `--white` | #FFFFFF | Text on dark/red |
| `--muted` | #6B5E50 | Secondary text |
| `--line` | #D8CBB3 | Borders, dividers |
| `--surface-cream` | #FBF6EC | Page background (`body`) |
| `--surface-sand` | #EADFC8 | Alternate surfaces |

**Rule:** never write a hex in section CSS. Add the colour to `:root` first.
**Open question:** the logo red is brighter than `--accent-red`. Confirm whether the brand red should follow the logo.

---

## 3. Typography

| Token | Family | Used by |
|---|---|---|
| `--font-gloock` | "Gloock", Georgia, serif | h1–h4, dish names, counters, ring text |
| `--font-poppins` | "Poppins", system-ui, sans-serif | body, p, buttons, labels, h5–h6 |

- **Fixed sizes:** `--f12 --f14 --f16 --f18 --f20 --f24 --f30 --f40`
- **Fluid sizes:** `--f50` (50→40) and `--f70` (70→55)
- **Display size:** `--f90`
- **Line heights:** `--bodyLh` = 1.6 for body text, `--lhTight` = 1.05 for headings.

| Tag | Size | Family | Weight |
|---|---|---|---|
| h1 | `--f90` | Gloock | 600 |
| h2 | `--f50` | Gloock | 600 |
| h3 | `--f30` | Gloock | 600 |
| h4 | `--f24` | Gloock | 600 |
| h5 | `--f20` | Poppins | 700 |
| h6 | `--f18` | Poppins | 700 |
| p | `--f18` | Poppins | 400 |

### 3.1 Section titles — always `.section-title-wrap`
```html
<div class="section-title-wrap">
    <span class="title-eyebrow">Eyebrow</span>
    <h2>Section Heading</h2>
    <div class="section-title-desc"><p>Supporting copy.</p></div>
</div>
```
The `<h2>` is bare. Never write CSS for a section title. Give the `<section>` an `aria-label`.

---

## 4. Buttons & Links

- `.btn`: pill shape (`--r-btn`), `--sp15`/`--sp30` padding, Poppins 700 at `--f16`. It goes full width at ≤575.98px.
- `.btn-primary`: yellow fill with ink text; hover uses the darker yellow.
- `.btn-secondary`: ink fill with white text; hover goes black.
- `.btn-outline`: ink border; on hover it fills with ink and the text turns white.
- `.btn-icon` adds an inline SVG with a gap.
- `.btn-link` is an arrow link. The arrow is the global `::after` mask, so sections write no arrow CSS.

---

## 5. Spacing & Layout

- **Container and gutter:** `--container` 1400px (steps down, see §7) and `--gutter` 40px.
- **Vertical rhythm:** `--sectionGap` (100px) is the section `padding-block`. `main section` also gets `margin-bottom: var(--sectionGap)`, so the hero sets `margin-bottom: 0`.
- **Spacing scale:** `--sp4 8 10 15 20 25 30 40 50 60 80 100`. The grid gap is `--g30`.
- **Radius:** `--r-sm 8`, `--r-md 16`, `--r-lg 24`, `--r-xl 40`, `--r-btn 50`, `--r-full`.
- **Shadow:** `--shadow-sm` and `--shadow-lg`.
- **Z-index:** `--z-sticky 200`, `--z-drop 210`, `--z-modal 300`.

---

## 6. Naming & CSS Authoring

- **6.1** Use one CSS file per section (`assets/css/sections/<block>.css`). Start it with a comment banner and link it after `vendor.css` in page order.
- **6.2** Use BEM: `.block`, `.block__el`, `.block--mod`. The `<section>` carries the block class **and** a matching `id`.
- **6.3** Use semantic tags. Every image is WebP with `alt` + `width`/`height`. Below-the-fold images get `loading="lazy"`.
- **6.4** Write one nested block per file using `&`, at most 3 levels deep, with states nested under their element.
- **6.5** Order properties like this: position → display → size → spacing → background/border → type → motion.

---

## 7. Breakpoints (the only ones allowed)

`1599.98 · 1439.98 · 1365.98 · 1199.98 · 991.98 · 767.98 · 575.98`. These are desktop-first `max-width` queries.

The tokens already step down inside `:root` (full table in `TOKENS.md` §6). Do not re-declare `--container`, `--gutter`, `--sectionGap`, `--g30` or the type tokens in a section. A section's responsive CSS goes at the bottom of its own file, from largest to smallest breakpoint.

---

## 8. Animation — GSAP 3.12.5 + ScrollTrigger (attribute-driven)

**Script order** (all `defer`):
1. `gsap.min.js`, then `ScrollTrigger.min.js` (from `https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/`)
2. Slider pages only: jQuery 3.7.1, then Slick 1.8.1
3. `vendor.js`
4. `sliders.js`
5. `hero.js` (index only)
6. `animations.js`

| Attribute | Effect |
|---|---|
| `data-anim="<preset>"` | Animates the element in on scroll |
| `data-anim-delay` / `data-anim-duration` | Delay under 400 ms / duration 400–900 ms |
| `data-anim-stagger="<preset>"` + `data-anim-stagger-gap` | Animates the direct children in turn |
| `data-anim-counter="579"` | Counts up to the value |

**Presets:** `fade-up`, `fade-down`, `fade-left`, `fade-right`, `fade-in`, `zoom-in`.

**Rules:**
- Attributes only.
- No GSAP outside `animations.js` (and `hero.js`, §8.2).
- No entrance keyframes in section CSS.
- Never delay above-the-fold content.
- The page must work with JS off and with reduced motion.

### 8.1 Sliders — Slick 1.8.1 (attribute-driven)
Use the `data-slider="cards|logos|single"` presets with `data-slider-wrap`, `data-slider-prev`/`-next`, `data-slider-pagination`, `-dots`, `-autoplay`, `-loop` and `-fade`.
- On slider pages, load `slick.min.css` before `vendor.css`. Never load `slick-theme.css`.
- Use only the presets in `sliders.js`.
- Arrows are inline-SVG `<button>`s.
- Slides are the direct children of the track.

### 8.2 DOCUMENTED EXCEPTION — preloader + hero dish loop (`assets/js/hero.js`)
The user approved this on 2026-12-12. The hero copies the reference's endless, draggable product loop, which Slick cannot do.
- **Scope:** `hero.js` is the **only** file besides `animations.js` that may call `gsap`. It drives only `[data-loader]` and `[data-hero]`.
- **Preloader:** dish cut-outs drop in with a bounce while a 0–100% counter runs. The counter waits for the hero images to load, capped at 4 s. Then the loader lifts away and the hero fades in. If JS doesn't run, a CSS failsafe hides the loader after 6 s. With reduced motion the loader is hidden.
- **One-fold home:** the home page is a single screen. No footer, no page scroll, no pin. Wheel, swipe/drag anywhere on the hero, and the arrow / Page keys drive an endless dish loop that snaps to each dish. The Contact menu link is a `tel:` link.
  - The centre dish is scaled up and upright; the others tilt and lift. Fast movement adds a blur.
  - The counter goes to `[data-hero-index]`, the left bar `[data-hero-progress]` fills per dish, and the name goes to an `sr-only` `[data-hero-name]` live region.
- **Stamp-lens name:** two identical `[data-hero-word]` layers show the active dish name, fitted by `hero.js` (transform scale only) to the hero width and kept within the stamp height. `.hero__word--outline` sits under the stamp as ink outline letters; `.hero__word--fill` sits over it, clipped to the stamp circle, as solid cream letters. It sits below the dish row (`--word-drop` × stamp size) and runs parallel to it (`rotate: var(--band-tilt)`), so the bowls never cover it. Letters rise in, staggered, on each change.
- **Stamp:** the red disc (`.hero__shape`) carries the heritage text ring *inside* its edge, between the two stamp lines. The ring rotates slowly and `[data-hero-pause]` stops it (WCAG 2.2.2).
- **Fallback:** without GSAP or with reduced motion, `.hero--static` makes the track a swipe row with the names shown.
- **Adding or removing a dish:** add or remove an `li.hero__dish` (image `assets/images/dish-<slug>.webp` plus `data-name`), and keep the `TILT`/`LIFT` arrays in `hero.js` the same length as the dishes.

---

## 9. Section Delivery Checklist

- [ ] Matches the design/reference at 1600 / 1280 / 390
- [ ] `global.html` checked first; new components added to it
- [ ] Own file `assets/css/sections/<section>.css`; `vendor.css` untouched
- [ ] Block class + matching `id`; every child has a BEM class
- [ ] One `h1` per page; section titles use `.section-title-wrap`; `aria-label` on the section
- [ ] Tokens only: no raw hex, no raw px font sizes
- [ ] Responsive queries at the bottom of the file, largest → smallest
- [ ] Images are WebP with `alt` + `width`/`height`; lazy-loaded below the fold
- [ ] Inline-SVG icons only; hover + `:focus-visible` work; keyboard reachable
- [ ] Motion only via `data-anim*` (or §8.2 for the hero); moving content can be paused
- [ ] No inline `style` attributes; no horizontal scroll at 320px
