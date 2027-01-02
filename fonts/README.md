# Font files

The shared font set of the State 2931 tools. The rule is in `AGENTS.md`. Every file is cut down to the letters the tools use and is the same in every tool.

| File | Font | Used for |
|---|---|---|
| `fraunces`, `fraunces-ext` | Fraunces | Titles (basic letters; extra letters for Turkish and others) |
| `onest`, `onest-ext`, `onest-ru` | Onest | All other text (basic, extra, Russian) |
| `title-ru` | Literata | Russian titles |
| `title-ar`, `text-ar` | El Messiri, Noto Sans Arabic | Arabic titles and text |
| `title-ko-a`, `title-ko-b` | Hahmlet | Korean titles |
| `title-zh-a`, `title-zh-b` | Noto Serif SC | Chinese titles |
| `title-ja-a`, `title-ja-b` | Kaisei Opti | Japanese titles |

The `-a` files hold the letters found in short texts. The `-b` files hold the rest and load only when a title needs them. A letter that is in neither shows in the phone's own font.

All fonts are free to use under the SIL Open Font License 1.1, in `LICENSES.txt`.
