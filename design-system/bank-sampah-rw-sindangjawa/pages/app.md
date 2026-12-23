# Page Override: Aplikasi Utama (`app`) — Bank Sampah RW Sindangjawa

Overrides `MASTER.md` with the grounded warm-paper ledger direction produced by the `unslop` pass (methodology adapted from Damir Sokolovsky `@heydamir`, CC BY 4.0).

## Warm Paper Ledger Palette
- `--color-background: #F6F3EC` (warm paper)
- `--color-card: #FCFBF8` (passbook leaf)
- `--color-muted: #EFECE4` (warm stone surface)
- `--color-border: rgba(28, 25, 21, 0.10)` (quiet hairline)
- `--color-border-input: rgba(28, 25, 21, 0.22)` (outdoor-readable field border)
- `--color-foreground: #1C1915` (primary ink, >16:1 on card)
- `--color-secondary-fg: #575047` (secondary text, >7:1)
- `--color-muted-foreground: #736B60` (muted meta & icons, ~4.9:1)
- `--color-primary: #1F6A43` (deep timbangan moss green, ~6.5:1 with `#FFFFFF`)
- `--color-primary-hover: #185435`
- `--color-danger: #B91C1C` / `--color-danger-bg: #FDF2F2`

## Typography
- Interface: `"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif` (weights 400–600, sentence case everywhere)
- Figures, dates, and folio stamps: `"IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace` with `font-variant-numeric: tabular-nums`

## Layout & Signature
- Mobile (`< 960px`): fixed bottom navigation bar with safe-area clearance, minimum `48px` touch targets.
- Desktop (`>= 960px`): sticky `232px` left sidebar + fluid workspace capped at `1360px`.
- Weighing tab (`>= 1120px`): 2-column workbench (`7fr` transaction form beside `5fr` recent ledger).
- Signature details: folio stamp (`RT 01 · N-001`) and dotted ledger leader on the weighing slip (`Total berat timbangan`, `Nilai masuk tabungan`).
- Recap composition: single unified stacked bar (`.share-bar`) where rank #1 uses `#1F6A43` and other waste streams use warm neutral steps.
