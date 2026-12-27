# State 2931 SvS Battle Attendance Tracker

Members of State 2931 say when they can fight in the SvS castle battle (12:00 to 17:00 UTC, in half hours), and can add their Chief Profile and troops. Alliance representatives verify the entries, see insights, and copy the rows for the state sheet. State planners get a shortlist of rally leads and a board to put leads and joiners in groups by time.

- **The page** is plain HTML, CSS and JavaScript, with no build step. Without a backend it runs as a demo with made-up players.
- **The data** lives in a private Google Sheet, reached through `backend/Code.gs`. Setup: [docs/SETUP.md](docs/SETUP.md).
- **Auto Mode** reads game screenshots on the player's device: [docs/READER.md](docs/READER.md).

This repository is public. Real player names, IDs, screenshots, PINs and the Sheet's link stay out of it.

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page |
| `i18n.js`, `lang/` | 12 languages for the member pages. The key of each text is its English text. No native speaker has checked them |
| `shared.js`, `shared.css`, `guests.js` | Header, language window, turtle and mascots, copied from the Event Guide by `tools/sync_from_guide.js`. Edit only `guests.js` |
| `core.js` | Rules: slots, halves, gear and charm levels, insights, state sheet rows |
| `demo.js` | Made-up players for the demo |
| `config.js` | Address of the backend |
| `screens.js`, `poll-reader.js`, `data/`, `vendor/` | The screenshot reader |
| `backend/Code.gs` | Sign-in, saving, roles, inside the private Sheet |

## Rally Plan

The State Admins decide who leads and who joins, and tell the players. The tracker only helps: it lists every registered player, and anyone can be picked.

- The game takes the attacker's bonuses from the chief who calls the rally. Of those, players give their Chief Gear and charms here, so that is the first order: Attack and Defense of the gear plus Lethality and Health of the charms, as an average of the three troop types. Heroes, research and pets are missing in it.
- Players with something missing are listed after the ranked ones, with what is missing.
- 14 joiners per rally and "four joiner skills count" come from player guides (wosunraveled.com, wosformations.com).
- Members had a Rally page until 27 December 2026. Its code is still there, switched off (`RALLY_PAGE` in `app.js`).

## Before publishing a change

1. `node tools/stamp.js <pull request number>` writes the versions into `index.html`. Open pages compare them with the live ones and move on to the new version by themselves, unless something is unsaved. The number shows at the end of the page.
2. A change to `backend/Code.gs` also has to be pasted into the Sheet (docs/SETUP.md, "Later").

Names of data fields and what is typed into them are in capitals (`style.css`, "Data fields in capitals", and `data-caps` in `app.js`). Chief names stay as in the game.

## An assumption to know about

First half means before 15:00 UTC, second half from 15:00. The state has not confirmed this. To change it: `FIRST_HALF` in `core.js`.

## Checks

```
node tools/check_core.js
node tools/check_backend.js
node tools/check_languages.js
node tools/check_embed.js
node tools/check_page.js [folder for screenshots]
```

The last two need Playwright. `check_embed.js` uses the page inside another site, as the Google Site shows it. The backend is checked with stand-ins for Google's services (`tools/fake_backend.js`), so only the real setup shows how Google itself behaves.
