# State 2931 SvS Battle Attendance Tracker

Members of State 2931 say when they can fight in the SvS castle battle (12:00 to 17:00 UTC, in half hours), and can add their Chief Profile and troops. Alliance representatives verify the entries, see insights, and copy the rows for the state sheet.

- **The page** is plain HTML, CSS and JavaScript, with no build step. Without a backend it runs as a demo with made-up players.
- **The data** lives in a private Google Sheet, reached through `backend/Code.gs`. Setup: [docs/SETUP.md](docs/SETUP.md).
- **Auto Mode** reads game screenshots on the player's device: [docs/READER.md](docs/READER.md).

This repository is public. Real player names, IDs, screenshots, PINs and the Sheet's link stay out of it.

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page |
| `core.js` | Rules: slots, halves, gear and charm levels, insights, state sheet rows |
| `demo.js` | Made-up players for the demo |
| `config.js` | Address of the backend |
| `screens.js`, `poll-reader.js`, `data/`, `vendor/` | The screenshot reader |
| `backend/Code.gs` | Sign-in, saving, roles, inside the private Sheet |

## An assumption to know about

First half means before 15:00 UTC, second half from 15:00. The state has not confirmed this. To change it: `FIRST_HALF` in `core.js`.

## Checks

```
node tools/check_core.js
node tools/check_backend.js
node tools/check_page.js [folder for screenshots]
```

The last one needs Playwright. The backend is checked with stand-ins for Google's services (`tools/fake_backend.js`), so only the real setup shows how Google itself behaves.
