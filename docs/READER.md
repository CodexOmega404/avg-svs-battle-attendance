# Reading screenshots (Auto Mode)

Screenshots are read in the player's browser. They are never sent or kept. A value that isn't clear stays empty, and the player checks everything before saving.

| Screen | What is read |
|---|---|
| Chief Profile | Account ID, name, tag, city power, Furnace level, and the level of each Mythic gear piece |
| A tapped gear piece | The piece, its level, its three charm levels |
| Infantry, Lancer, Marksman Camp | FC level, and T10 or T11 from the troop's title |

How: `screens.js` finds the parts of a screen by color and place. Words are read by [Tesseract](https://github.com/naptha/tesseract.js) (`vendor/tesseract`), power and Furnace numbers by the shapes of the game's own digits (`poll-reader.js`, `data/poll-digits.json`). Gear and charm levels are compared with the percentages on the same screen, and charm levels that don't add up to the total are dropped.

## Limits

- **English game only.**
- Built and tested with one player's screenshots, whole and also made smaller and compressed. Other phones are untested.
- Gear that isn't Mythic is not read from the Chief Profile. The tapped piece gives it.
- The tier of troops below T10 is not read.
- Decorated letters in names are often misread.
- Cropped screenshots may leave charm levels empty.

## Sources of the level tables (`core.js`)

Gear percentages come from outof.games, charm percentages from wiki.wosforge.org. One gear level and one charm level were compared with the game, and matched.
