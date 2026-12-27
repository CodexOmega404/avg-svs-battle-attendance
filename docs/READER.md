# Reading screenshots (Auto Mode)

Screenshots are read in the player's browser. They are never sent or kept. A value that isn't clear stays empty, and the player checks everything before saving.

| Screen | What is read |
|---|---|
| Chief Profile | Account ID, name, tag, city power, Furnace level, and the level of each Mythic gear piece |
| A tapped gear piece, window at the left or right | The piece, its level, its three charm levels. Below a window that stands high also city power and Furnace level |
| Bonus Overview | Tech, Chief Gear, Hero and Pet Power, Deployment Capacity, and the 16 Attack, Defense, Lethality and Health totals |
| Battle report, Stat Bonuses | The 12 bonuses on the player's own side, the left one |
| Infantry, Lancer, Marksman Camp | FC level, and T10 or T11 from the troop's title |

The Bonus Overview and battle reports belong to the old Rally page, which is switched off.

How: `screens.js` finds the parts of a screen by color and place. Words are read by [Tesseract](https://github.com/naptha/tesseract.js) (`vendor/tesseract`), power and Furnace numbers by the shapes of the game's own digits (`poll-reader.js`, `data/poll-digits.json`). Gear and charm levels are compared with the percentages on the same screen, and charm levels that don't add up to the total are dropped. Where two readings of a charm differ, the total decides, if only one choice fits it. Without a readable total, a charm level counts when the text reader and the digit shapes agree.

A dropped digit still looks like a good number (41.52% instead of 411.52%). So numbers from the Bonus Overview and reports count only when two readings agree and the digits, counted by their shapes, fit.

## Pasting

A copied screenshot can be pasted with the Paste button or Ctrl+V. Where the browser or the frame around the page doesn't let a button look at the clipboard, the button opens a box to paste into instead.

## Limits

- **English game only.**
- Built and tested with one player's screenshots, whole and also made smaller and compressed. Other phones are untested.
- Gear that isn't Mythic is not read from the Chief Profile. The tapped piece gives it.
- The tier of troops below T10 is not read.
- Decorated letters in names are often misread.
- A picture cut to a gear window works. One that cuts the window itself may leave values empty.
- Charm levels show only in the window of each piece, so all six are needed.

## Sources of the level tables (`core.js`)

Gear percentages come from outof.games, charm percentages from wiki.wosforge.org. One gear level and one charm level were compared with the game, and matched.

## Pictures of gear and Fire Crystal levels

`images/gear.webp` has six columns (Helm, Watch, Coat, Pants, Ring, Cane) and six rows: Uncommon, Rare, Epic, Mythic, a plain shape for Legendary, and the empty shape. They come from the game's Gear Guide. The page draws the T and the stars itself. In the Gear Guide of a chief who doesn't own them, a padlock covers every Legendary piece, so clean pictures are still needed: one set for Legendary to T3, one for T4, one for T5 and T6.

`images/fire-crystal.webp` has FC1 to FC10 in a row.
