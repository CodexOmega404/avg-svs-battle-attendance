# Reading screenshots (Auto Mode)

Screenshots are read in the player's browser. They are never sent or kept. A value that isn't clear stays empty, and the player checks everything before saving.

| Screen | What is read |
|---|---|
| Chief Profile | Account ID, name, tag, city power, Furnace level, and the level of each Mythic and Legendary gear piece |
| A tapped gear piece, window at the left or right | The piece, its level, its three charm levels. Below a window that stands high also city power and Furnace level |
| Bonus Overview | Tech, Chief Gear, Hero and Pet Power, Deployment Capacity, and the 16 Attack, Defense, Lethality and Health totals |
| Battle report, Stat Bonuses | The 12 bonuses on the player's own side, the left one |
| Troops Preview, All tab (avatar, then Troops) | Every troop in the list: type, tier from its name, FC level, and how many |
| Infantry, Lancer, Marksman Camp | FC level, T10 or T11 (Helios) from the troop's title, and how many, from the number under that troop |

The Bonus Overview and battle reports belong to the old Rally page, which is switched off.

How: `screens.js` finds the parts of a screen by color and place. Words are read by [Tesseract](https://github.com/naptha/tesseract.js) (`vendor/tesseract`), power and Furnace numbers by the shapes of the game's own digits (`poll-reader.js`, `data/poll-digits.json`). Gear and charm levels are compared with the percentages on the same screen, and charm levels that don't add up to the total are dropped. Where two readings of a charm differ, the total decides, if only one choice fits it. Without a readable total, a charm level counts when the text reader and the digit shapes agree. The thin 1 of levels 10 to 18 can get lost, so when nothing fits, 2 may also stand for 12, again only if one choice fits the total.

### Where the game is

The game draws itself as if every screen were 920 wide. On an iPhone, an iPad and in BlueStacks its words stood at the same places, within 2 of those 920. So `locate` looks for words such as Chief, Profile, Leaderboard, Preview or Injured, and works out from their places where the game lies in the picture and how large it is. That covers whole desktops, window frames and bars. When the words stand where they would in a picture of the game alone, the picture stays as it is.

Before that, `withoutBars` cuts off what a tablet shows at both sides of the game: one plain colour, or two smooth bars that end in a straight line from top to bottom, equally far from both sides.

A wide picture in which the game isn't found gets a message that says so.

### Training camps

`campRow` looks for the row of five portraits: ten pale lines at fixed distances, which no other screen has. The row gives the place and size of the game, also where the text reader misses the title.

The number counts only when it surely belongs to the troop in the title: its portrait is the only one with a glow, its number is the only white one, and the color behind it fits the tier (orange T10, red T11). Two readings have to agree, as for all large numbers. Numbers of lower tiers in the row are not used.

On one real account, the camp's number and the All tab of Troops Preview were the same for two troops and a handful apart for the third, in pictures taken at different times. When both screens are added, the All tab counts.

### City power

The game always writes one decimal, so a number without one has lost its point (6124M for 612.4M, which would be 6.1B) and is not used. The shapes of the game's digits are read first, six times, because the text reader likes to skip a thin 1. When they give nothing, two looks of the text reader have to agree, no look may contradict them, and the number of characters has to fit. Otherwise the power stays as it was, and the page names it.

Saving a power above 3B, or one more than half as high again or a third lower than the saved one, asks first (`powerOdd` in `core.js`). That covers typed numbers too.

### Gear on the Chief Profile

`gearFrames` looks for the orange frame of Mythic and the red one of Legendary. The frames found give the place of the first row, so a piece that is hidden or of lower quality doesn't stop the others. `readTier` reads the yellow T and its number: the shapes of the game's digits decide, and the text reader has to agree. The gem of a Legendary Ring or Cane is yellow too, so only marks as high as the T, on its line, count. No T means no tier, but only when there is no pale yellow in its place either.

A piece that isn't clear keeps the level that was in the form, and the page names it ("Please check: Ring").

### Gear windows

Between Gear Stats and Charm Stats there can be more rows than Attack and Defense, such as Troops Deployment Capacity on Legendary pieces, which is also a row of the Bonus Overview. So the two headings are looked for first, the rows are found by their names, and the charms are measured from the heading Charm Stats. The width of the headings gives the size, also in a picture cut to the window.

A dropped digit still looks like a good number (41.52% instead of 411.52%). So numbers from the Bonus Overview and reports count only when two readings agree and the digits, counted by their shapes, fit.

In Troops Preview, every troop gets a row in the form. Several screenshots of a long list are put together (`addSeen` in `core.js`): the same type, tier and FC level counts once, with the newer number. A row in which something wasn't read is marked, and the player completes it before saving. A card whose name can't be read at all is counted, and the page says so. What the player corrected stays when the next screenshot shows that troop again. The City and Wilderness tabs show only a part of the troops and are not used.

The second number under Total Troops ("3.6M/3.8M") was the rounded sum of the list on both accounts seen so far. The page compares it with the sum of the form and says when they don't fit. When they do fit, saved troops that the list doesn't show any more are taken out of the form, and the page names them.

## Pasting

A copied screenshot can be pasted with the Paste button or Ctrl+V. Where the browser or the frame around the page doesn't let a button look at the clipboard, the button opens a box to paste into instead.

## Limits

- **English game only.**
- Tested with real screenshots from an iPhone, an iPad and BlueStacks, and with the same pictures put into imitated desktops, frames and bars, made smaller and compressed. A real Android phone, a Mac and a real whole desktop are untested. Of Legendary gear, T0, T1 and T6 were seen in gear windows, and T0, T1 and T2 on a Chief Profile.
- Gear below Mythic is not read from the Chief Profile. The tapped piece gives it.
- Legendary T3 to T6 on the Chief Profile were only tested with made-up pictures: the game's own digits, in yellow, put into a real screenshot.
- In the camps, only the chosen troop is read, not the others in the row. In Troops Preview it comes from the English name: Rookie, Trained, Senior, Veteran, Hardy, Heroic, Brave, Elite, Supreme, Apex (T1 to T10, from player guides), Helios (T11), Exalted (T12). Only Helios and Apex were seen in a real screenshot.
- A troop in the list without a Fire Crystal badge counts as "No FC", if the names stand where they should. Otherwise the level stays empty. That is untested with a real screenshot.
- On narrow screens (about 750 points and less) an FC level in that list is sometimes too small to be sure, and stays empty.
- When the game is small, about 700 points wide or less, Fire Crystal levels often stay empty. On a desktop, a large game window helps.
- Decorated letters in names are often misread.
- A picture cut to a gear window works. One that cuts the window itself may leave values empty.
- Charm levels show only in the window of each piece, so all six are needed.

## Sources of the level tables (`core.js`)

Gear percentages come from outof.games, charm percentages from wiki.wosforge.org. One gear level and one charm level were compared with the game, and matched.

## Pictures of gear and Fire Crystal levels

`images/gear-looks.webp` has six columns (Helm, Watch, Coat, Pants, Ring, Cane) and eight rows: Uncommon, Rare, Epic, Mythic, Legendary to T3, Legendary T4, Legendary T5 and T6, and the empty shape. The page draws the T and the stars itself. The reader doesn't use these pictures.

The pictures come from the game's Gear Guide. There, a padlock covers the middle of every piece that the chief doesn't own. For Legendary to T3 and for the T5 and T6 Helm, Watch, Pants and Cane, the middle comes from the Chief Profile. For all six T4 pieces and the T5 and T6 Coat and Ring it is **redrawn by hand**, until a Chief Profile with those pieces is at hand. A new sheet needs a new file name, because the style sheet and the picture are cached apart.

`images/fire-crystal.webp` has FC1 to FC10 in a row. `node tools/draw_fire_crystals.js` draws it, three times as large as the largest place on the page. When the drawing changes, raise its `?v=` in `style.css`.
