<!-- Same text as AGENTS.md, for tools that read GEMINI.md. Change both together. -->
# Rules for anyone editing this tool (people, Claude, Gemini / Google AI Studio)

## Fonts: final, do not change

One font set is used in all State 2931 tools. The site owner chose it on Jan 2, 2027.

- **Fraunces** (600 to 700): page titles, card titles and big numbers. In CSS always `var(--font-title)`.
- **Onest** (400 to 800): all other text, buttons, tables and timers. In CSS always `var(--font-text)`.
- **Other languages:** Fraunces has no Russian, Arabic, Korean, Chinese or Japanese letters, so titles use a matching partner: Literata (ru), El Messiri (ar), Hahmlet (ko), Noto Serif SC (zh), Kaisei Opti (ja). Onest covers Russian. Arabic text uses Noto Sans Arabic. Korean, Chinese and Japanese text uses the phone's own clean font, so nobody downloads hundreds of KB for it.
- **Where:** the files are in `fonts/`, the `@font-face` rules and the two variables are in `<style id="font-set">` in `index.html`. The page's `lang` attribute picks the partners, so keep setting `document.documentElement.lang`.

Rules:

1. Never swap, remove, rename or add a font, and never go back to Google Fonts links, unless the site owner asks for it by name.
2. Speed work (PageSpeed, Lighthouse, lazy loading, bundling) must keep the two preload links, the small script after them, the `font-set` block and `font-display: swap`. Never use `font-display: optional` or `block`: `optional` lets phones skip the fonts.
3. New styles use `var(--font-title)` or `var(--font-text)`, never a font name. Text drawn on a canvas reads the font from `getComputedStyle(document.body).fontFamily`.
4. Codes and short links may stay in a monospace font.
5. The files are cached for a year. If one ever changes, raise the number in its name (for example `.v2` to `.v3`) everywhere.
6. The Noto fonts in `--rare` (`style.css`) and their two Google Fonts links in `index.html` are only for rare signs in chief names. Keep them too. Here `--serif` and `--sans` point to `--font-title` and `--font-text`.
