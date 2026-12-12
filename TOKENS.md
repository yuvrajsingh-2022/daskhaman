# Das Khaman — Design Tokens (Phase 3 approval gate)

**Project:** Das Khaman · **Pages in scope:** Home landing page (`index.html`) only
**Animation:** GSAP 3.12.5 + ScrollTrigger (bootstrap default)

## Summary

The project has no Figma file and no `Design/` export. **None of these values were read or measured from a design.** They come from the proposal in `REDESIGN-PLAN.md`, sized for the editorial layout of the reference site (agrumeafarm.it). The set has **11 colours, 2 font families, 11 type sizes and 12 spacing steps**. Every value in this file is **proposed, not from design**. Please confirm or correct them.

---

## 1. Colours

| Token | Value | Source / use |
|---|---|---|
| `--primary-yellow` | `#F2C230` | Proposal: khaman yellow. Brand primary: primary buttons, badge, highlights |
| `--primary-yellow-dark` | `#D9A916` | Darker primary for hover and the scrollbar thumb hover (a real darker value, not an alias) |
| `--accent-green` | `#3F7D3A` | Proposal: chutney green. Tags, hover states, slide tints |
| `--accent-red` | `#C8402F` | Proposal: chilli red. "Order" emphasis, slide tints |
| `--black` | `#1A140E` | Deepest text and the boilerplate `--black` uses (section-title rules, slider arrows) |
| `--ink` | `#2B2118` | Proposal: dark brown/charcoal. All body and heading text |
| `--white` | `#FFFFFF` | Plates, cards, text on dark backgrounds |
| `--muted` | `#6B5E50` | Secondary text (meta lines, counters) |
| `--line` | `#D8CBB3` | Borders and dividers |
| `--surface-cream` | `#FBF6EC` | Proposal: page background |
| `--surface-sand` | `#EADFC8` | Proposal: alternate section and card backgrounds |

**Role aliases:** `--text: var(--ink)` · `--primary: var(--primary-yellow)`

**No gradients** are proposed.

---

## 2. Fonts

| Token | Family | Weights | Used by |
|---|---|---|---|
| `--font-gloock` | `"Gloock", Georgia, serif` | 400 (single weight) | h1–h4, dish names, counters |
| `--font-poppins` | `"Poppins", system-ui, sans-serif` | 400, 500, 600, 700 | body, p, buttons, labels, h5–h6 |

Google Fonts link (only the weights above):
`https://fonts.googleapis.com/css2?family=Gloock&family=Poppins:wght@400;500;600;700&display=swap`

---

## 3. Type scale (token name = desktop px)

| Tier | Token | Value |
|---|---|---|
| Fixed | `--f12` | 12px |
| Fixed | `--f14` | 14px |
| Fixed | `--f16` | 16px |
| Fixed | `--f18` | 18px |
| Fixed | `--f20` | 20px |
| Fixed | `--f24` | 24px |
| Fixed | `--f30` | 30px |
| Fixed | `--f40` | 40px |
| Fluid | `--f50` | `clamp(2.5rem, 2.375rem + 0.625vw, 3.125rem)` (50 → 40) |
| Fluid | `--f70` | `clamp(3.4375rem, 3.25rem + 0.9375vw, 4.375rem)` (70 → 55) |
| Display | `--f90` | 90px |

**Line heights:** `--bodyLh: 1.6` · `--lhTight: 1.05`

### Semantic mapping

| Tag | Token | Family | Weight |
|---|---|---|---|
| h1 | `--f90` | Gloock | 600 (hero "Heritage food of Ahmedabad") |
| h2 | `--f50` | Gloock | 600 |
| h3 | `--f30` | Gloock | 600 |
| h4 | `--f24` | Gloock | 600 |
| h5 | `--f20` | Poppins | 700 |
| h6 | `--f18` | Poppins | 700 |
| p | `--f18` | Poppins | 400 |
| body | `--f16` | Poppins | 400 |

The banner's dish name uses `--f70`, applied through its BEM class (rule 3).

---

## 4. Spacing, container and layout

| Token | Value | Note |
|---|---|---|
| `--container` | 1400px | Widest content width |
| `--gutter` | 40px | Side padding |
| `--sectionGap` | 100px | Vertical padding between sections |
| `--sectiongapHalf` | 50px | |
| `--g30` | 30px | Card and grid gap. The design has no 40px gap, so the token is named `--g30` per §2.6 |
| `--sp4` `--sp8` `--sp10` `--sp15` `--sp20` | 4 / 8 / 10 / 15 / 20px | Always included |
| `--sp25` `--sp30` `--sp40` `--sp50` `--sp60` `--sp80` `--sp100` | 25 / 30 / 40 / 50 / 60 / 80 / 100px | |

## 5. Geometry and motion

| Token | Value |
|---|---|
| `--r-sm` | 8px |
| `--r-md` | 16px |
| `--r-lg` | 24px |
| `--r-xl` | 40px |
| `--r-btn` | 50px (pill buttons) |
| `--r-full` | 9999px |
| `--shadow-sm` | `0 6px 16px rgba(43, 33, 24, .08)` |
| `--shadow-lg` | `0 30px 60px rgba(43, 33, 24, .18)` (the plate / dish shadow in the banner) |
| `--z-sticky` / `--z-drop` / `--z-modal` | 200 / 210 / 300 |
| `--ease` / `--ease-out` / `--transition` | bootstrap defaults |

---

## 6. Breakpoint step-down (filled in)

| Token | Base | ≤1599.98 | ≤1439.98 | ≤1365.98 | ≤1199.98 | ≤991.98 | ≤767.98 | ≤575.98 |
|---|---|---|---|---|---|---|---|---|
| `--container` | 1400 | 1345 | 1290 | 1175 | 1065 | 960 | 100% | 100% |
| `--gutter` | 40 | — | — | — | — | — | 30 | — |
| `--sectionGap` | 100 | — | — | — | 60 | — | 50 | — |
| `--g30` | 30 | — | — | — | 25 | 18 | 15 | 12 |
| `--f12` | 12 | — | — | — | — | — | — | — (12px minimum) |
| `--f14` | 14 | — | — | — | 13 | 12 | — | — |
| `--f16` (body) | 16 | — | — | — | 15 | 14 | — (14px minimum) | — |
| `--f18` (p) | 18 | — | — | — | 17 | 15 | 14 | — |
| `--f20` | 20 | — | — | — | 18 | 17 | 16 | — |
| `--f24` | 24 | — | — | — | 20 | — | 19 | — |
| `--f30` | 30 | — | — | — | — | 25 | — | — |
| `--f40` | 40 | — | — | — | 35 | — | 30 | — |
| `--f50` | fluid | — | — | — | 40 | — | — | 30 |
| `--f70` | fluid | — | — | — | 55 | — | — | 40 |
| `--f90` | 90 | — | — | — | 70 | 55 | 40 | 30 |
| `--sp25` | 25 | — | — | — | 20 | 16 | 13 | — |
| `--sp30` | 30 | — | — | — | 25 | 20 | 15 | — |
| `--sp40` | 40 | — | — | — | 30 | 25 | 20 | — |
| `--sp50` | 50 | — | — | — | 40 | 35 | 25 | — |
| `--sp60` | 60 | — | — | — | 50 | 40 | 30 | — |
| `--sp80` | 80 | — | — | — | 65 | 50 | 40 | — |
| `--sp100` | 100 | — | — | — | 80 | 65 | 50 | — |

Rounding follows §2.1: results of 20px and above snap to the nearest 5, and smaller results round to a whole px. The minimums from §2.8 are applied after rounding.

---

## Needs your confirmation

1. **The whole set is proposed, not read from a design.** No Figma or PDF exists. Every colour, size and spacing value above comes from the plan proposal.
2. **The brand colours have not been checked against the Das Khaman logo.** If the logo yellow or red differs, the brand tokens should switch to the logo values.
3. **Page background.** The bootstrap boilerplate sets `body { background: var(--white) }`. The proposal uses cream, so I'd set `body` to `var(--surface-cream)`. This is the one change to the boilerplate.
4. **Primary button text must be `--ink` on yellow.** Yellow `#F2C230` fails contrast as text on cream, so yellow is used only for fills and highlights, never for text.
5. **Banner exception (approved).** The hero is a GSAP-driven endless dish loop with a preloader (`assets/js/hero.js`), modelled on the agrumeafarm.it banner. It is not Slick, so it is recorded as exception §8.2 in `CLAUDE.md`. Slick 1.8.1 remains the rule for every other slider.
6. **Lenis smooth scrolling is dropped.** It was in the plan, but the bootstrap only allows a library when its exact CDN URLs and API are supplied. Send them if you want Lenis back.
7. **Dish photos.** The 12 dish cut-outs and the logo come from daskhaman.com and were converted to WebP. No dish descriptions are used in the banner.

---

**Confirm these tokens and I'll scaffold the project:** `assets/` folders, `vendor.css`, `global.html` and `CLAUDE.md`. Then I'll build the hero banner as the Phase 7 proving section.
