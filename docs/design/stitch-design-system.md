---
name: HollyFilms Aurora Cinema
colors:
  surface-0: '#080f1b'
  surface-1: '#0d1726'
  surface-2: '#132238'
  surface-muted: '#142235'
  surface-secondary: '#1a2a3e'
  surface-3: '#142e3d'
  glass-solid-fallback: '#101b2bf5'
  background: '#080f1b'
  foreground: '#f4f7fc'
  card: '#0d1726'
  popover: '#132238'
  muted: '#142235'
  muted-foreground: '#a4b6cb'
  secondary: '#1a2a3e'
  accent: '#142e3d'
  accent-foreground: '#b0f5e8'
  primary: '#4ade80'
  primary-foreground: '#080f1b'
  brand-start: '#4ade80'
  brand-end: '#3b82f6'
  highlight-mint: '#b0f5e8'
  link: '#7dded8'
  ring: '#7dd3fc'
  border-subtle: '#233247'
  border-input: '#627b96'
  success: '#86efac'
  destructive: '#fda4af'
  destructive-foreground: '#080f1b'
  glass: '#0d1726d9'
  glass-strong: '#0d1726ed'
  glass-control: '#ecf4fb0a'
  glass-edge: '#ecf4fb1f'
typography:
  display-hero:
    fontFamily: DM Sans
    fontSize: 56px
    fontWeight: '800'
    lineHeight: 60px
    letterSpacing: -0.03em
  headline-xl:
    fontFamily: DM Sans
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 44px
    letterSpacing: -0.025em
  headline-lg:
    fontFamily: DM Sans
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: DM Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 26px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: DM Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 22px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: DM Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: -0.005em
  body-md:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: DM Sans
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
    letterSpacing: 0.01em
  overline-tracked:
    fontFamily: DM Sans
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.15em
  badge-tech:
    fontFamily: DM Sans
    fontSize: 10px
    fontWeight: '700'
    lineHeight: 12px
    letterSpacing: 0.08em
  label-btn:
    fontFamily: DM Sans
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.01em
rounded:
  lg: 8px
  card: 16px
  panel: 24px
  control: 9999px
shadows:
  glass: 'inset 0 1px 0 #ecf4fb1f, 0 16px 48px #03081040'
  glass-control: 'inset 0 1px 0 #ecf4fb14, 0 4px 16px #03081020'
  aurora-hover: '0 16px 36px -10px rgb(59 130 246 / 25%), 0 0 24px 2px rgb(74 222 128 / 18%)'
zIndex:
  backdrop: -1
  base: 0
  card-overlay: 10
  topbar: 20
  dropdown: 30
  preview: 40
  intro: 50
  dialog: 60
  player: 70
  popover: 80
  tooltip: 90
  skip-link: 100
spacing:
  gutter: 1.5rem
  margin: 3rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system defines an immersive, cinematic private streaming platform tailored for discerning cinephiles. It deliberately departs from generic administrative dashboards and flat SaaS interfaces in favor of a theater-like atmosphere dominated by deep midnight shades and soft, luminous aurora lighting.

### Personality & Tone

- **Prestigious & Exclusive:** Uncompromising fidelity, meticulous editorial curation, and a sense of private collection ownership.
- **Cinematic & Moody:** Deep, rich black-blues that yield absolute visual primacy to cover art, key stills, and high-definition dynamic range.
- **Precision Engineered:** Ultra-crisp data badges, sharp typographic scale, and disciplined metadata presentation (audio stream specs, technical formats, critic ratings).

### Design Movement

- **Atmospheric Glassmorphism & Aurora Luminescence:** Translucent frosted panes (`backdrop-blur-md bg-white/[0.04] border border-white/[0.08]`) accented by diffused directional glows shifting smoothly between emerald, electric teal, and deep cinema blue.

## Colors

The palette is built upon a nocturnal continuum ranging from void-like navy to elevated crystalline surfaces, accented by an energetic cinematic spectrum running from emerald green through electric teal into radiant cobalt blue.

### Foundation Tones

- **Canvas Base / Surface 0 (`#080f1b`, `--hf-surface-0`):** The foundational viewport ground, soaking in backdrop light without true-black harshness.
- **Surface Container / Surface 1 (`#0d1726`, `--hf-surface-1`):** The contextual plane for rails, navigation bars, and grouped content zones.
- **Card Elevated / Surface 2 (`#132238`, `--hf-surface-2`):** Raised interactive containers, popovers, and card envelopes.
- **Muted / Secondary / Accent (`#142235`, `#1a2a3e`, `#142e3d`, `--hf-surface-muted` / `--hf-surface-secondary` / `--hf-surface-3`):** Subtle structural bands, secondary controls, and active surface accents.
- **Glass Solid Fallback (`#101b2bf5`, `--hf-glass-solid-fallback`):** Opaque fallback surface when reduced transparency or light performance mode disables backdrop blur.

### Aurora Spectrum

- **Primary Aurora (`#4ade80`, `--hf-brand-start`):** Emerald accent representing live activity, playback progress, positive matches, and primary CTA accents.
- **Secondary Aurora (`#3b82f6`, `--hf-brand-end`):** Electric blue for subtle lighting backdrops, secondary navigation focal points, and focus states.
- **Highlight Mint (`#b0f5e8`, `--hf-highlight-mint`):** Ultra-bright pale mint reserved strictly for typographic pips, pristine ratings, and high-priority badge highlights.
- **Interactive Link & Focus Ring (`#7dded8` `--hf-link`, `#7dd3fc` `--hf-ring`):** Crisp cyan-mint links and sky focus rings across all interactive primitives.

### Functional States

- **Text Primary (`#f4f7fc`, `--hf-text-primary`):** High-contrast luminous foreground against midnight grounds.
- **Text Muted / Metadata (`#a4b6cb`, `--hf-text-muted`):** 7.7:1+ AAA contrast over `--hf-surface-0` for disciplined data density.
- **Borders & Status (`#233247` `--hf-border-subtle`, `#627b96` `--hf-border-input`, `#86efac` `--hf-success`, `#fda4af` `--hf-destructive`):** WCAG 1.4.11 compliant input borders (`>= 3:1` across `--hf-surface-0`..`--hf-surface-2` and glass controls) and accessible semantic status tones.
- **Glass Shimmer:** `#0d1726d9` (`--hf-glass-bg`), `#0d1726ed` (`--hf-glass-strong`), `#ecf4fb0a` (`--hf-glass-control-bg`), and outer rim stroke `#ecf4fb1f` (`--hf-glass-edge`).

## Typography

Typographic rhythm relies on `DM Sans` throughout the entire interface to maintain high-precision modernity without shifting font personalities across contexts.

### Typographic Rules

- **No Italics:** Italics compromise the architectural geometry of modern cinematic UI; emphasis is created via weight and tracking instead.
- **Title Tracking:** Headlines and displays utilize tight negative tracking (`-0.02em` to `-0.03em`) to mimic contemporary high-budget film posters.
- **Overline Badges & Categories:** Category labels, franchise headers, and metadata badges are rendered in uppercase using `overline-tracked` with generous tracking (`0.15em`) in Slate 400.

## Layout & Spacing

The layout is optimized for high-end wide displays (primary target: 1440px viewport) utilizing an asymmetric edge-to-edge content stage with fixed left navigation dock and fluid rail structures.

### Grid & Composition

- **Main Canvas:** 1440px nominal canvas with 48px outer stage margins (`margin: 3rem`) ensuring media posters have breathing room from screen boundaries.
- **Catalog Rails:** Horizontal scrolling carousels with uniform 24px column gaps (`gutter: 1.5rem`).
- **Aspect Ratios:**
  - **Resume / In-Progress:** Strict 16:9 ratio with bottom-anchored scrub progress indicators.
  - **Catalog Posters:** Strict 2:3 vertical film poster ratio.
  - **Hero Feature Showcase:** Dynamic 21:9 panoramic billboard container with left-aligned editorial content and gradient right-fade.

## Elevation & Depth

Depth is created through ambient luminous backsplashes and layered frosted panes rather than traditional drop shadows.

### Atmospheric Planes & Elevation

- **Tier 0 (Base Canvas):** Flat `#080f1b` with subtle static noise and soft radial ambient blurs (`radial-gradient(circle at 15% 10%, rgba(74, 222, 128, 0.08) 0%, transparent 40%)`).
- **Tier 1 (Surface Containers):** Solid `#0d1726` with 1px border `var(--hf-border-subtle)` (`#233247`).
- **Tier 2 (Glass Floating Shells):** `.glass-panel` (`shadow-glass`, `inset 0 1px 0 #ecf4fb1f, 0 16px 48px #03081040`) and `.glass-control` (`shadow-glass-control`, `inset 0 1px 0 #ecf4fb14, 0 4px 16px #03081020`).
- **Tier 3 (Active Focus / Hover Elevation):** Transform scale `1.03` accompanied by `shadow-aurora-hover` (`0 16px 36px -10px rgb(59 130 246 / 25%), 0 0 24px 2px rgb(74 222 128 / 18%)`).

### 10-Layer Z-Index Scale

- `z-backdrop` (`-1`), `z-base` (`0`), `z-card-overlay` (`10`), `z-topbar` (`20`), `z-dropdown` (`30`), `z-preview` (`40`), `z-intro` (`50`), `z-dialog` (`60`), `z-player` (`70`), `z-popover` (`80`), `z-tooltip` (`90`), `z-skip-link` (`100`).

## Shapes

A balanced curvature framework maintains sleek architectural discipline without feeling cartoonish or aggressive.

### Shape Hierarchy

- **Base Controls & Input Elements:** 8px border radius (`rounded-lg`, `--hf-radius-lg`).
- **Poster Cards & Section Containers:** 16px border radius (`rounded-card`, `--hf-radius-card`).
- **Dialogs & Floating Panels:** 24px border radius (`rounded-panel`, `--hf-radius-panel`).
- **Pill Badges & Media Action Buttons:** Full pill geometry (`rounded-control`, `--hf-radius-control`: `9999px`) to clearly demarcate clickable commands from content containers.

## Components

### Action Buttons

- **Bouton de lecture principal ("Lire"):**
  - High-impact CTA filled either with pure crisp white (`#ffffff` text `#080f1b`) or a linear aurora gradient (`linear-gradient(135deg, #4ade80, #38bdf8, #3b82f6)` with dark slate text).
  - Shape: `rounded-full`, height 44px, padding 0 24px, icon leading gap 8px.
- **Bouton secondaire ("Voir la fiche"):**
  - Frosted surface: `backdrop-blur-md bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/[0.12]`.
  - Shape: `rounded-full`, height 44px, padding 0 20px.

### Badges & Metadata Chips

- **Format Technique (4K HDR, Dolby Atmos):**
  - Ultra-compact pill badges with dark slate-900 glass fill, border in `rgba(255, 255, 255, 0.15)`, text `badge-tech` in `#f8fafc`.
- **Scores Critiques (RT 94%, TMDB 8.6):**
  - High-fidelity inline pill with custom accent glow: TMDB uses vibrant electric blue pip; RT uses emerald `#4ade80` accent text.
- **Audio & Sous-titres (FR / VOSTFR):**
  - Uppercase tracked tag with micro icon indicating multi-audio availability.

### Media Cards

- **Reprendre (16:9 Ratio):**
  - Integrated persistent progress bar along bottom card edge: track background `rgba(255, 255, 255, 0.2)`, filled with gradient from `#4ade80` to `#38bdf8`.
  - Hover state reveals quick action overlay with frosted floating play button in center.
- **Affiche Catalogue (2:3 Ratio):**
  - Rich corner-anchored tech badges (4K, Atmos) positioned top-right with `top: 10px; right: 10px`.
  - Title and year hover reveal sliding up from bottom with subtle gradient mask `rgba(8, 15, 27, 0.95)`.

### Form Controls & Search Field

- **Barre de Recherche:**
  - Full pill frosted container with subtle inner glow, leading magnifier icon in `#94a3b8`, placeholder text "Rechercher un film, réalisateur, saga..." in `#64748b`.
