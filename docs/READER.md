# Reading screenshots (Auto Mode)

Screenshots are read in the player's browser. They are never sent or kept. A value that isn't clear stays empty, and the player checks everything before saving.

| Screen | What is read |
|---|---|
| Chief Profile | Account ID, name, tag, city power, Furnace level, and the level of each Mythic gear piece |
| A tapped gear piece, window at the left or right | The piece, its level, its three charm levels. Below a window that stands high also city power and Furnace level |
| Bonus Overview | Tech, Chief Gear, Hero and Pet Power, Deployment Capacity, and the 16 Attack, Defense, Lethality and Health totals |
| Battle report, Stat Bonuses | The 12 bonuses on the player's own side, the left one |
| Troops Preview, All tab (avatar, then Troops) | Every troop in the list: type, tier from its name, FC level, and how many |
| Infantry, Lancer, Marksman Camp | FC level, and T10 or T11 from the troop's title |

The Bonus Overview and battle reports belong to the old Rally page, which is switched off.

How: `screens.js` finds the parts of a screen by color and place. Words are read by [Tesseract](https://github.com/naptha/tesseract.js) (`vendor/tesseract`), power and Furnace numbers by the shapes of the game's own digits (`poll-reader.js`, `data/poll-digits.json`). Gear and charm levels are compared with the percentages on the same screen, and charm levels that don't add up to the total are dropped. Where two readings of a charm differ, the total decides, if only one choice fits it. Without a readable total, a charm level counts when the text reader and the digit shapes agree. The thin 1 of levels 10 to 18 can get lost, so when nothing fits, 2 may also stand for 12, again only if one choice fits the total.

The window of a Legendary piece has a third row, Troops Deployment Capacity. It moves the rows above it up, and is also a row of the Bonus Overview, so the headings Gear Stats and Charm Stats are looked for first. The distance between the two headings gives the size, also in a picture cut to the window.

A tablet shows the game in the middle, between two blurred bars. `withoutBars` cuts them off before anything is read, because all places are measured from the game's own edges. It does so only where both bars are smooth and end in a straight line from top to bottom, equally far from both sides.

A dropped digit still looks like a good number (41.52% instead of 411.52%). So numbers from the Bonus Overview and reports count only when two readings agree and the digits, counted by their shapes, fit.

In Troops Preview, the highest tier of each type goes into the form and the others are listed below it. Several screenshots of a long list are put together: the same type, tier and FC level counts once. The City and Wilderness tabs show only a part of the troops and are not used.

## Pasting

A copied screenshot can be pasted with the Paste button or Ctrl+V. Where the browser or the frame around the page doesn't let a button look at the clipboard, the button opens a box to paste into instead.

## Limits

- **English game only.**
- Built and tested with one player's screenshots, whole and also made smaller and compressed, and with Legendary windows of the lower tiers from one tablet. Other devices and the higher Legendary tiers are untested with real pictures.
- Gear that isn't Mythic is not read from the Chief Profile. The tapped piece gives it.
- In the camps, the tier of troops below T10 is not read. In Troops Preview it comes from the English name: Rookie, Trained, Senior, Veteran, Hardy, Heroic, Brave, Elite, Supreme, Apex (T1 to T10, from player guides), Helios (T11), Exalted (T12). Only Helios and Apex were seen in a real screenshot.
- A troop in the list without a Fire Crystal badge counts as "No FC", if the names stand where they should. Otherwise the level stays empty. That is untested with a real screenshot.
- On narrow screens (about 750 points and less) an FC level in that list is sometimes too small to be sure, and stays empty.
- Decorated letters in names are often misread.
- A picture cut to a gear window works. One that cuts the window itself may leave values empty.
- Charm levels show only in the window of each piece, so all six are needed.

## Sources of the level tables (`core.js`)

Gear percentages come from outof.games, charm percentages from wiki.wosforge.org. One gear level and one charm level were compared with the game, and matched.

## Pictures of gear and Fire Crystal levels

`images/gear.webp` has six columns (Helm, Watch, Coat, Pants, Ring, Cane) and six rows: Uncommon, Rare, Epic, Mythic, a plain shape for Legendary, and the empty shape. They come from the game's Gear Guide. The page draws the T and the stars itself. In the Gear Guide of a chief who doesn't own them, a padlock covers every Legendary piece, so clean pictures are still needed: one set for Legendary to T3, one for T4, one for T5 and T6.

`images/fire-crystal.webp` has FC1 to FC10 in a row.
