# State 2931 SvS Battle Attendance Tracker

Members of State 2931 say when they can fight in the SvS castle battle (12:00 to 17:00 UTC, in half hours), and can add their Chief Profile and troops. Alliance representatives verify the entries, see insights, and copy the rows for the state sheet. State planners get a shortlist of rally leads and a board to put leads and joiners in groups by time.

- **The page** is plain HTML, CSS and JavaScript, with no build step. Without a backend it runs as a demo with made-up players.
- **The data** lives in a private Google Sheet, reached through `backend/Code.gs`. Setup: [docs/SETUP.md](docs/SETUP.md).
- **The live Rally Plan** is in Firebase, where every open page sees a change at once. Only staff get in, with a pass from that script ("Who gets into Firebase" below).
- **Auto Mode** reads game screenshots on the player's device: [docs/READER.md](docs/READER.md).

This repository is public. Real player names, IDs, screenshots, passwords, PINs and the Sheet's link stay out of it.

| File | What it does |
|---|---|
| `index.html`, `style.css`, `app.js` | The page |
| `i18n.js`, `lang/` | 12 languages for all pages, the admin pages included. The key of each text is its English text. Texts with a number hold their forms, split by a bar (`P` in `i18n.js`). No native speaker has checked them. In English in every language: what is stored, copied or exported, the Assignment names, player names, Helios and Exalted. The state sheet's own words stand small beside their translation |
| `shared.js`, `shared.css`, `guests.js` | Header, language window, turtle and mascots, copied from the Event Guide by `tools/sync_from_guide.js`. Edit only `guests.js` |
| `core.js` | Rules: slots, halves, gear and charm levels, insights, state sheet rows |
| `roster.js` | The Roster table |
| `castle.js`, `castle.css`, `castle-page.js` | The Castle Map: its rules and drawing, and loading and saving it |
| `battle.js`, `battle.css`, `battle-page.js` | Live Battle: its rules, and the page |
| `logs.js` | Logs: who changed what, and when |
| `came.js` | History, and the list where State Admins mark who came |
| `popup.js` | The pop-up over the page: a player's details, and an Assignment's choices on touch screens |
| `demo.js` | Made-up players for the demo |
| `config.js` | Address of the backend, and which addresses are test pages |
| `screens.js`, `poll-reader.js`, `data/`, `vendor/` | The screenshot reader |
| `backend/Code.gs` | Sign-in, saving, roles, inside the private Sheet |
| `firebase-plan.js`, `firestore.rules` | The live Rally Plan in Firebase, and who may do what there |

## Live Battle

One page for the hours of the castle battle (asked by JP, 2 January 2027): who holds the castle, which rallies are on their way, what each of ours has to do, and whether the battle can still be won. Whoever sees the Rally Plan can watch, whoever edits it can enter.

- **Screenshots first.** The War page and Castle Battle are read on the device by the tracker's own text reader (`loadReader` in `app.js`). Several at once, or pasted on a PC. Somebody looks before it goes on the board. A newer picture updates a rally that is there already (`sameRally`). A picture's age comes from its file name or date, from a rally that is on the board already, or for Castle Battle from its own countdown.
- **Everything is saved on its own** in `battle_boards/<battle>/items`: a rally, a change of the castle, the totals, a leader's march times. So several people can work at once. Different fields both stay, and for the same field the last one counts. Undo leaves alone what somebody else has changed since. Nothing is ever erased, only marked as `gone`.
- **March times are what the leaders read in the game**, in seconds, without and with the speed pet (JP, 2 January 2027). They hold for the spot they were read at. After the city moved the page asks again. The Castle Map's formula gives an estimate only, is marked as one everywhere, and never comes into a wave by itself.
- **Start times** go into the in-game chat in the planners' own form (`post`), because many play on one phone and never open the page. Start = landing - 5:00 - march. A pet that ends before the troops leave gives the slower march.
- **Two setups by JP** (3 January 2027). Both sides always rally for 5 minutes and a main leader marches about 30 seconds with the pet, which is also the shortest march to plan with. A start that is typed more than half an hour ahead counts with every pet on, and its message says PETS ON; closer to the start a pet counts as it really runs. The switch **Speed pet** overrules both.
  - **Recapture** (`recapture`): a planner types when the main leader starts (`utc`, `landFrom`), or takes the earliest time. BLS lands in one second, their counter-rally is expected 2 seconds later, and all of DAZ lands together 2 seconds behind that. DAZ is timed from the last of their landings (`blow`), never from the start of BLS. One chat message for both (`postBoth`), by start time, so that DAZ stands by before BLS starts. It takes 2 rallies of BLS and 3 of DAZ (JP), and planners can change both. A second wave only when there are two whole ones.
  - **Defend** (`standby`, `tooLate`): DAZ has to start about 2 seconds after they do, which no screenshot and no message can trigger. So a standby message goes out before, one button stamps their start, and whatever is late is shown with the seconds it lands behind.
  - When their rally is on the board, `shiftFor` says by how much those of DAZ who haven't started have to move, and `stillCan` who can step in for somebody.
  - Assumed: they have filled the castle after about 6 seconds (`CLOSE`), and an enemy leader nobody knows marches 30 seconds (`MAIN`).
- **The players' view** (`paintPlain`) is only on the beta page so far. Players see who holds the castle, the enemy's rallies and the counter, never a rally of ours. Whether the live tracker gets it is JP's choice. It would need its own pass and its own added rules, because today only who sees the Rally Plan may read the board.
- **The win counter** (`race`): the longest total counts, or 2:30:00 in a row. While the enemy holds the castle every second costs two. An alliance of ours other than the one that fights for it costs one.
- **The time** comes from our own server (`setClock`), because a device's clock can be seconds off.
- **Not confirmed in the game yet:** how late a rally can still be recalled, and what happens when a rally lands on a castle that its own alliance holds.
- `firestore.rules` has an added part for it, and its older parts are unchanged. Without it the page says that the rules have to be published first. Checks: `tools/check_battle.js`, and the board in `tools/check_rules.js`.

**The Castle Map, live:** each change also goes to `battle_boards/<battle>/desks` at once, so that other open maps show it in about a second. The Sheet stays the truth: each page asks it right after and then lets the news go (`heard` in `castle-page.js`). Without Firebase the map works as before, with a question every 20 seconds.

## Signing in

With the Account ID and a password or a 6-digit PIN, in the same box, or with a 16-digit long code alone (passwords asked by JP, 2 January 2027; since 34.21.0). Somebody new has the password as the first choice. Under **Account > Password and sign-in** everybody can change their password, or change from any of these ways to another. That signs out their other devices.

- **Nothing changed for older accounts.** PINs, long codes and sign-ins from before go on, and nobody has to take a password.
- **Rules:** 8 to 64 characters, in any writing. Refused are well-known passwords, rows such as 12345678, the alliance tag or chief name alone, and anything with the Account ID in it (`password_` and `easy_` in `Code.gs`). Capitals, digits or signs aren't asked for, because length helps more. Spaces at the ends don't count, as phones add them.
- **Five wrong tries** lock the account for 15 minutes, for a password as for a PIN.
- **Lost:** a representative or admin resets it in the Roster. That gives a PIN for one sign-in, after which the player has to choose for themselves.
- **How it is kept:** only as a hash. It goes through the script's own secret first, which isn't in the Sheet, and then through 20,000 rounds of PBKDF2. So nobody can read a password, the owner of the Sheet neither. It is never in the log, in Firebase or in the browser's storage.
- **With an older script in the Sheet** the page offers no password and everything else works. It hears that from the script's plain answer when somebody starts to register (`knowWays` in `app.js`).

## Roster

One table for the State Admins, with the columns of the state's Google Sheet: Chief Name, Availability, Infantry, Lancer, Marks, Assignment. Then Auto-Help, power with the Furnace's sign, Chief Gear with the three charm levels beside each piece, and the check.

- **Assignment** changes in its cell and saves by itself. Choices are the groups of the Rally Plan, as joiner or as lead, or any own words. It is the same data as the Rally Plan, so both always agree. Own words are kept beside it (`texts`).
- **A player's details** open in a pop-up, from the name or from the check. A note that was begun under "Ask to fix" stays until it is sent or cancelled. In the Google Site a pop-up goes by our frame and not by the screen, and a phone's keyboard covers its lower half without telling us, so what is typed in moves to the top of the pop-up (`popup.js`).
- **On a touch screen** an Assignment opens as a pop-up too, with a button for each choice. The keyboard comes only for own words. With a mouse or a keyboard it stays the list in the cell.
- **Two admins at once:** every change says what the cell held before. If the Sheet holds something else by then, that one change is refused and the page says what is there now.
- **Players who haven't registered** can be added one by one, or pasted from the state's sheet. Only admins and state planners see them. When somebody registers with the same alliance and name, the row becomes theirs and keeps its Assignment. An admin can also say who it is.
- Troops show the game's Fire Crystal sign, the tier, and Helios (T11) or Exalted (T12). Wherever the page names one of these two tiers, its name stands with it (`tier` in `app.js`). What is copied or saved stays "FC9 T11", as in the state's sheet. Both ways can be typed or pasted.
- Players can add every tier they have, with its number. The numbers are seen only by the player, their representative, state planners and admins. With one tier of a type the number is optional; with several, each needs one. In the Roster, "Troop numbers" shows the number of the tier that counts.
- Representatives see only their own alliance, and no Assignments.
- **Size of the table:** minus, plus, and the percentage, which goes back to 100%. "Fit width" makes the table just small enough to show every column, and shows only where that is possible at 50% or more. Only the table changes (`--z`, with `zoom` in `style.css`), so its heading and the names stay in place. The choice is kept on the device (`svs_roster_zoom`). Safari keeps letters at 9 pixels or more, so 70% is its smallest size.
- **Power** has the Furnace's sign beside it. Its heading sorts by power and its filter goes by Furnace. Neither is copied for the state's sheet, which has only the first six columns and the alliance.
- **Groups** are added, renamed and removed under "Add or edit groups", in the card "Players per group".
- **Auto-Help** has its own column after Assignment, with a filter and sorting. "No answer" is never shown as "Not active". The column is not copied, because the state's sheet doesn't have it.

### Auto-Help by SvS alliance and group

DAZ and ASH are real alliances. Players move there for the battle, play under them, and go back to their own alliance afterwards (JP, 1 January 2027). So a group belongs to an SvS alliance, and that is separate from a player's own tag, which nothing here changes.

- `allianceOfGroup` in `core.js` finds the alliance from the group's name: DAZ, ASH, or the tag of a registered alliance as its first word. Anything else stands under "Other groups".
- `helpByGroup` counts the players, each answer, and who with Auto-Help can come in each half hour. A player in two groups of one alliance counts once for it. Insights shows it to those who may see the Rally Plan, for the next battle only.

### The tier that counts

A player often has several tiers of one troop type. **For each type, the highest tier with at least 100,000 troops counts** (JP, 27 December 2026). A joiner sends 140,000 to 200,000 troops into a rally, so that group carries most of it.

| Infantry | Counts |
|---|---|
| 5,000 at T11, 1,000,000 at T10 | T10 |
| 100,000 at T11, 1,000,000 at T10 | T11 |
| 60,000 at T11, 80,000 at T10 (none has 100,000) | T10, the largest group. With equal numbers, the higher tier |
| 50,000 at T10, 1,000,000 at T6 | T10. T1 to T6 don't count beside T7 or higher |


- `deciding` in `core.js` is the rule, and `mainTroop` works it out from what is saved, for every page: the Roster with its colors, sorting, filter and copy, the State Sheet, Insights and the Rally Plan. Nothing saved is rewritten for it.
- In the Roster cell, troops above that tier stand small under it: "+5K T11 (Helios)" is somebody who is still promoting. The details list every tier with its number and mark the one that counts.
- With one tier, or no numbers, the entered troop counts, as before. Where a missing number leaves it open (only possible in older records), the troop entered as the main one counts until the player completes it.
- A record keeps one troop of each type in `troops.inf`, `lan` and `mrk`, and the others in `troops.more`. Records from before v26 have the highest tier in front, newer ones the tier that counted when they were saved (`packTroops`). That way it also shows to representatives of other alliances, who don't get the numbers. For older records these still see the highest tier.
- Saving the same troops again keeps their places in the record, so no check is lost by it.

### My profile

The Account page, which the name badge in the header opens, shows players what is saved about them: city power, Furnace, the six pieces with their charm levels, all troops with the tier that counts, and what is still missing (`profile` in `app.js`). It is for looking only; "Change" leads to Chief Profile and Troops. The table of troops is the one from the Roster's pop-up (`army`).

### The six pieces, placed as in the game

Chief Profile, the Account page, a player's details and the admins' editor show the gear where the game's Chief Profile has it: Helm and Watch at the top, Coat and Pants in the middle, Ring and Cane at the bottom (asked by JP, 1 January 2027; `stage` in `app.js`). Under each piece stand its three charms. Each is the game's gem for its troop type and level, and the number on it is the level (`images/charms.webp`: infantry, lancer, marksman from left to right, levels 1 to 18 downward; cut from the game's Charm Guide, which JP sent on 1 January 2027). The Roster table keeps plain numbers.

- **Changing:** every picture has the real box (`<select>`) over it, invisible, so a tap opens the device's own list. `paintStage` keeps the pictures in step. The open list keeps dark words on white, whatever color stands around it (`select, option` in `style.css`; `tools/check_page.js` measures it for every dropdown). What was read from a screenshot has a green edge, what is empty a dashed one, what is not saved yet an orange dot.
- **Somebody new** sees how it works, Auto or Manual Mode, and where the screenshots come from. **A returning player** sees their gear at once, with Save, the number of changes and Undo beside it, and a small place for new screenshots (`chief` in `app.js`).
- **Set every empty charm to** shows while two or more charms are empty, and never changes one that has a level.
- **In the middle** stand the Furnace's sign and the city power, and both are changed there. The city pictures of the Castle Map are too small for it: enlarged they looked blurred (JP, 1 January 2027).
- It stays left to right in Arabic too, because the game's places do.

### The troops, laid out like the gear

The Troops page follows Chief Profile (asked by JP, 2 January 2027; `troops` in `app.js`): one card, the picture on the left, then saving with the number of changes and Undo, the screenshots, and the way to them folded away. The save bar, the top of the page and the CSS are the same ones (`saveBar`, `savedHead`, `.chief`).

- **The picture** (`troopStage`) has a row for each tier: the portrait of the troop, the game's sign for the FC level, and the number. Portrait and sign have the real box over them, as the gear has. There is no Auto or Manual Mode here, because everything can be tapped or typed in the picture. The admins' editor shows the same picture.
- **The portraits** are the game's own, from the row in the training camps (asked by JP, 2 January 2027): `images/troops.webp`, 12 columns for T1 to T12 and a row each for infantry, lancer and marksman, 144 x 180 pixels a place. They come from JP's screenshots, T7 to T11. To add one, put it into its empty place, with the frame where the others have it, and raise the `?v=` in `style.css`. Nothing else has to change: the drawn portrait that lies under every place shows only while the place is empty (T1 to T6 and T12 for now; its colors there are a choice, not checked in the game).
- **Lancer T11** is the grey portrait that the game shows while a tier is locked, with the brightness of an unlocked one and the red of the two other Helios portraits. The colors are made, the drawing is the game's. A screenshot from somebody who has it should replace it.
- **The tier that counts** has a white edge and the word Counts, as soon as a type has several tiers with their numbers. The line under the type says why.
- **Somebody new** gets the same card, with one sentence on where the list is in the game. On a phone the screenshots come before the empty picture.

### Clear, earlier versions and My Progress

Members can clear their own Chief Profile or troops, bring an earlier version back, and see what they upgraded from one SvS to the next. One list in the Sheet serves all of it (`_versions`, one row per player; the rules stand in `Code.gs`, "Earlier versions").

- **Kept:** the newest 10 versions of each part, where the player started, and the last one before each battle. The same values again add nothing. A version is a few hundred characters, and the list is read only when that player saves or opens it.
- **Clear** asks first, and then offers Undo. Bringing back the verified values also brings back the check.
- **My Progress** (`progress` in `core.js`): a round is everything saved until one battle ends, so an upgrade counts for the SvS before which it was saved. Only values that both states have are compared: a piece that was entered later is no upgrade. Corrections within an hour of the first save belong to the start.
- Each player gets only their own list. Representatives and admins don't get it from the page. The owner of the Sheet can see the hidden tab.
- **Before the first version:** the list starts with what the record still knows (the verified values, those before an admin's change, and the ones now). An older copy of the Sheet adds more: docs/SETUP.md, "Later".
- With an older script in the Sheet, none of this shows.

### Chief names

A name is kept letter by letter as the player typed or pasted it, with every sign the game allows: `༺Frost_Fox༻`, `『ꜱɴᴏᴡʏ ᴅꫀꫀʀ』`, Arabic, Korean, emoji. Only what nobody can see is taken out: line breaks, the marks that turn the writing direction, and halves of characters (`name_` in `Code.gs`).

- **Rare signs:** many devices have no letters for signs such as ꫀ, ༺ or ꧁. `index.html` offers fonts for them (`--rare` in `style.css`), and a browser fetches one only when such a sign shows.
- **Finding and sorting** go by plain letters: "deer" finds `『ꜱɴᴏᴡʏ ᴅꫀꫀʀ』` (`simple` in `core.js`).
- **Among other words** a name stands in `<bdi>`, or in `apart(name)` where only text fits. Otherwise a name from right to left, or one that starts with ༺, disturbs the words around it.
- The screenshot reader often misreads decorated names. The player checks and corrects them.

**An admin can correct a name for the Roster**, in the player's details. The page Logs lists every correction: what changed, when, and who did it.

| Where | Name |
|---|---|
| Roster, State Sheet, Rally Plan, Insights, History, and every copy | The corrected one. The Roster marks it with ✎, and the details show the registered one below it |
| The player's own profile and header, the check, the tab `Members` | The registered one |

- The player's record keeps both: `name`, and `fixed` with the corrected name and the registered name it was made for (`named` in `core.js`, `shownName_` in `Code.gs`).
- A correction never undoes a check.
- **When the player saves another name themselves**, that one counts and the correction ends. The log says so. Their alliance or rank can change without ending it.
- An admin can take a correction back at any time.
- **Two admins at once**, or a player who was faster: a correction made from an old view is refused, and the page shows the name as it is now.
- The tab `Name corrections` in the Sheet keeps every step. A removed player's rows go too.
- With an older script in the Sheet the page says that names can't be corrected yet.

### Logs

One list of what staff changed, newest first, with who, what, and the time as `Jan 1, 2027 - 3:51 PM [UTC]` (the seconds show under the mouse). It can be filtered by category and searched (asked by JP, 1 January 2027).

- **Two sources:** the Sheet's tab `Log`, which `Code.gs` writes with every change and the page reads 1,000 rows at a time (`logs_`), and the Rally Plan's own log in Firebase (`planLogs`), for the newest three battles. Assignments saved there stand under Roster.
- **Who sees it:** Super Admins. They can turn on **View Logs** for others in the access editor. The Sheet checks it too. Whoever has it sees the edits of all alliances.
- **Stays up to date:** while the page is open and seen, it looks for new entries after 5 seconds, then every 30, and when one comes back to it. It also notices a script that was deployed meanwhile.
- **Alliance chips:** who made the edit, and who it was about. Castle Map and Roster entries keep the name alone, so there the alliance is the one the player is in now, and only when one player has that name.
- **New, Edited, Deleted, Restored:** each line starts with what happened, and then says it as a sentence. Where an entry can't tell whether something was there before, such as a place on the Castle Map from before 34.15.0, it says Edited. Since 34.15.0 `Code.gs` notes the earlier place and sphere too (", was X:600 Y:590" or ", new"). The page reads both.
- **The Rally Plan's Edit log** shows its entries in the same words and with the same chips (`planLines`).
- Entries are stored in English, and `read` in `logs.js` sorts old and new ones into categories. A new `log_` text in `Code.gs` needs a line there when none fits.
- Passwords, PINs, long codes and the registration code are never in the log. What players save about themselves isn't either.
- The Sheet's part can be trusted, because the script knows who is signed in. In Firebase the rules compare the name in each entry with the writer's pass. Entries from before the rules of 34.20.0 were not compared.
- With an older script in the Sheet, only the Rally Plan's part shows, and the page says so.

### Super Admins and site settings

"Super Admin" was called Master Admin until 34.12.0. In the code it is still `site_admin` and `isMasterAdmin`.

The battle date, closing the registration, the default for older representatives and the registration code are for Super Admins only. For anybody else a Super Admin has to turn on "Manage site settings & registration code". Until 34.12.0 every State Admin had that by default, and the saved records couldn't tell a default from a choice. So it counts only together with `settingsGiven`, which the switch sets since then.

### First and later checks

The Sheet remembers what was verified last (`verified` in a player's record), so after a change only the new part needs a check.

| Status | Means |
|---|---|
| Not checked | Nobody has verified this player, as far as the Sheet remembers |
| Changed, check again | Verified once, and something is new since. The pop-up shows the new values beside the verified ones, and folds away the rest |
| To fix | Somebody asked the player to fix something, and they have not saved since |
| Verified | All details are as they were verified |

- Alliance, rank, name, Chief Profile and troops count, the numbers of troops too. The battle time and the way something was entered don't.
- **Back to the verified values:** the player is verified again by itself, with the first check's name and date, and the Log says so. Nothing is new then. The same goes for saving again without a change. Only when somebody asked for a fix since, a person has to look, and the request stays in view.
- **Take back** goes one step back: to the check before, or to Not checked.
- "Only verified players" on the State Sheet leaves out those who changed something.
- Checks from before 27 December 2026: a player who was verified then stays verified, and that becomes the remembered state at their next change. One whose check was already cleared stays Not checked.
- With an older script in the Sheet the page shows Not checked, Verified and To fix as before.
- The rules are in `core.js` and `backend/Code.gs`, twice. `tools/check_backend.js` compares them.

### Availability

The word comes from the half hours a player saved, in the words of the state sheet's own list. The state has not confirmed what its words mean, so the rule is ours (`word` in `core.js`):

| Half hours | Word |
|---|---|
| All ten | Full Battle, or Full time (chosen on the State Sheet page) |
| Only before 14:30 UTC | First Half |
| Only from 14:30 UTC | Second Half |
| Both halves, with a gap | On and off |
| Both, no gap, more missing at the start than at the end | Middle/Second Half |
| Both, no gap, otherwise | First Half/Middle |

An admin can choose another word. It is saved for everyone, marked with ✎, and ends when the player changes their times.

## Times

Dates read "Jan 2, 2027" in English, and as usual in each other language.

Where the game's time and the player's own stand together, each has its own line:

- Game Time: UTC 12:00 - 17:00
- Your Time: Sat 8:00 PM - Sun 1:00 AM

`when` in `app.js` makes this list, and the switch in the header decides which line comes first. Choices, tables, chart axes and the Rally Plan's warnings show only the clock of the switch. The half-hour buttons have both lines without the bullets.

## Rally Plan

The State Admins decide who leads and who joins, and tell the players. The tracker only helps: it lists every registered player, and anyone can be picked.

- The game takes the attacker's bonuses from the chief who calls the rally. Of those, players give their Chief Gear and charms here, so that is the first order: Attack and Defense of the gear plus Lethality and Health of the charms, as an average of the three troop types. Heroes, research and pets are missing in it.
- Players with something missing are listed after the ranked ones, with what is missing.
- 14 joiners per rally comes from a player guide whose author looked it up in the game (wosunraveled.com). It needs all Rally Expansion research. "Four joiner skills count" comes from player guides too (wosunraveled.com, wosformations.com).
- Members had a Rally page until 27 December 2026. Its code is still there, switched off (`RALLY_PAGE` in `app.js`).

### A lead who takes over during the battle

The main lead stands on top. Under it, each row says who takes over, when, and why: pet buffs end, the lead has to leave, or a planned swap. When and why are optional. It is information only: nobody is moved by it.

- There is no field of its own. Whoever takes over is a lead in `g.leads` with words in `timing`, such as "from 14:00 UTC · pet buffs end" (`switchTiming` in `chat-format.js`). So Firebase, the Sheet, Clear, Undo and the messages treat it as any other timing. The swap-in marks from 34.5.0 and before count as such rows too.
- `leadSwitches` finds whom they replace: the nearest lead before them who is not Plan B/+, Backup or Flexible.
- When the new lead leads another rally until then, a button puts the replaced lead there with the same timing. Both then stand in two rallies on purpose.
- The messages say it in the lead order. A lead note replaces that order, so each row gets its own line then.

**A saved plan can't get lost unnoticed** (since 34.10.0):

- **Every save keeps the whole plan.** `savePlan` and `assignCells` in `firebase-plan.js` write, in one step, the plan, its line in the edit log, and a full copy. The copy is the document `rally_plans/<id of the log line>`, which the published rules already allow, so nothing has to be deployed. It can't be deleted from the page. A plan that an older page saved without a copy gets one just before the next save replaces it.
- **Edit log > See this version** shows a copy, and **Bring this version back** saves it as a new version. So bringing back can be undone the same way. Only those who may edit the plan have the buttons.
- **Before a save that takes something out,** the page names the players who would be in no group and the groups that would be empty or gone (`planLoss` in `core.js`), and asks.
- **The top of the page** says whether the plan is saved, when, by whom, and how many leads and joiners it has. Without Firebase it says that the plan goes to the Sheet.
- **Before the live plan has arrived** the page shows the Sheet's plan for a moment. What is typed then can't replace the live plan: the save is refused with "saved a newer plan while you were editing". A save, an Assignment or a group from that moment waits until Firebase has connected or failed, and doesn't go to the Sheet instead (since 34.20.1: `liveReady` and `liveRev` in `app.js`). Until then, the same version number in the Sheet and in Firebase was enough to replace the live plan without a word.
- **If the rules refuse a copy,** the plan is still saved, and the page says that there is no copy.
- **Limits:** the Sheet, which is used only when Firebase can't be reached, keeps no copies of its own; Google's version history of the Sheet has them. Nobody can change a copy. One that was changed before the rules of 34.20.0 has a `rev` above 1 and is not brought back.

### Who gets into Firebase (since 34.20.0)

Firebase doesn't know our members, and the script does. So the script gives each member of the staff a **pass**, and Firebase takes it as their sign-in. Nobody's own sign-in changes.

- **What it says:** the Account ID, name and alliance, whether they may see or edit the plan, whether they see the Logs, and until when it counts (`firebasePass_` in `Code.gs`). It is signed with a key that only the script has.
- **The rules** go by the pass alone (`firestore.rules`). Without one, nothing can be read or written. Everything that is written carries the writer's own name.
- **Two hours, renewed every hour** while the plan is open. So the script can be out of reach for an hour without anyone noticing, and a role that was taken away ends here within two hours.
- **Three hours at most:** the rules end every sign-in 3 hours after it was made, whatever its pass says. So passes that somebody made with a stolen key end soon after the key is deleted.
- **Members never get one.** Nothing of theirs is in Firebase: Auto-Help is in the Sheet. The answers from the days before that, for battles until Jan 2, 2027, are still in `battle_extras`, and staff can read them. `staff_access`, an old copy of the roles, is closed.
- **Without a key in the script** the page signs in without a name, as before. That works until the new rules are published, so page, key and rules can go live one after the other. Afterwards such a page says that the live plan can't be reached.
- **Setting it up, and going back:** docs/SETUP.md, "Protect the Rally Plan". Settings shows the owner of the script how far it is, and **Check the protection** tries to get in as a visitor.

## Castle Map

The page **Castle Map** (`castle.js` draws it, `castle-page.js` loads and saves it, both only when somebody opens the page): a map on which admins give the rally leads and joiners their spots. Everybody else takes any free spot in the quadrant of their SvS alliance, so a player without a spot is no error.

- **Placing (JP, 1 January 2027):** tap a spot, then pick the player in the pop-up, which lists those without a spot first and the placed ones after them. Somebody who already has a spot moves, and swaps with whoever is there. Tapping a city opens its details. Dragging, and starting from the player list, work too.
- **Positions:** the castle is 6 x 6 tiles at X 597 to 602 and Y 597 to 602, each turret and city 2 x 2, the Alert Zone 8 tiles around the 12 x 12 of castle and turrets. WOSTools and WOS Guru, two player tools, have the same sizes. At the west and east corners lie two wreckage sites (WOSTools calls them mountains). JP saw both in the game on 1 January 2027. Their size, and that no city fits on them, are from WOSTools alone.
- **March time:** WOSTools' formula with half speed in the ruins, without march speedups. Within 2 seconds of WOS Guru's times in the whole Alert Zone, and the same seconds as WOSTools' Rally Timer. To Sunfire Castle only: WOSTools says that its estimate is not for the turrets, so the map offers no turret times. Not timed in our own state.
- **March speed of an alliance (JP, 2 January 2027):** under **March times of the rallies**, one number for each alliance, because the bonus generally applies to all of its members. What counts for a player is their own number, then their alliance's, then the default for everybody. 0 is a number too; only an empty field is passed over. The alliance is the one of the player's group in the Rally Plan, because players change to DAZ or ASH for the battle, and their own alliance only when they are in no group. The Snow Leopard stays with each player. These numbers stay from battle to battle. They need the Code.gs from 34.25.0; with an older one the page says so and the rest works.
- **Snow Leopard:** the skill Lightning Raid gives +15, 17, 19, 21, 23, 25, 27 or 30% march speed (levels 1 to 8) for 2 hours, with a cooldown of 20 hours (WOSTools and heaven-guardian.com). The percent are added to the lead's other Troops March Speed bonus. No source says so: WOSTools' formula just takes one total. March speedups are left out, as they don't apply to rallies (heaven-guardian.com, for other battles).
- **Frost Sphere:** bonuses, ranges and pictures from in-game screenshots. Half a city inside the range is enough, and only the highest sphere counts (heaven-guardian.com).
- **Pictures** (`images/castle`): the castle, the turrets and the cities from FC5 to FC10, cut from JP's in-game screenshots, 1 January 2027. What name plates hid of the front walls is filled in. There is no picture below FC5, so those cities look plain. A Frost Sphere takes the place of the city, as in the game. On the map a red number is the Fire Crystal level, a black Roman one the sphere.
- **Chat messages** use the measured widths in `chat-format.js`. The compass has its own widths, measured in a screenshot of its first version in the game; JP tried the corrected one on 1 January 2027 and is happy with it. There the middle column is straight within about 11 pixels of a 1206 wide screenshot, a little more than calculated. Emojis must stand out from the game's blue bubble, so no 👥.
- **Quadrants (JP, 1 January 2027):** each takes one to three alliances, the first one first, or the other state. AVG, BLS, HOT and RTS can always be chosen, besides ASH, DAZ and those of the Rally Plan's groups. They are kept as one short text, `DAZ•AVG•BLS`, for which the script has 12 characters. In the chat message three take two lines, and several have no emoji, for lack of room. The width of • in the game is a guess, not measured.
- **Castle and turrets (JP, 1 January 2027):** one alliance, or the other state, for each. Its tag stands at the building on the map. Needs the Code.gs from 34.17.0; with an older one the page says so and the rest works.
- **Names of the quadrants on the tactical map** (`territories` in `castle.js`): a crest for each alliance and the title, in one or two lines. They stand behind the middle of the front row and move to the nearest free place in their quadrant when a city, its name or a turret is there. "Our side" always shows ours whole. A name that the edge of the view would cut is left out. The same drawing goes into the saved and copied picture, with the page's fonts inside, because a picture made from an SVG can't reach them. That SVG has to be valid XML: an attribute without a value, such as `hidden`, makes the whole picture fail.
- **Saving:** placements are battle plans, so they stay in the private Sheet (hidden tab `_castle`) and never go to Firebase. One row per battle holds the map, so the next battle starts empty. The row `players` holds each player's Frost Sphere and march speed, and each alliance's march speed, which stay.
- **Two admins at once:** every change saves by itself and says what the page showed before. If the Sheet holds something else by then, or somebody else stands there, that change is left out and the page names who was faster. Changes that belong together, such as two players who swap, count whole or not at all. Undo takes back only the own last change, and not once somebody else has changed it. Open pages ask for news every 20 seconds.
- **Lost connection:** changes wait in the page, in order, and are sent again. The page says so, and the browser asks before it closes.
- **Who may what:** View and Edit are two switches of their own in the access editor, for Super Admins only. Roles from before the map have the same rights there as for the Rally Plan. Editing includes seeing the Rally Plan, because the leads and joiners come from it.
- **Players** see nothing, and the script sends them nothing, until a Super Admin turns on **Show the map to players**. Then every signed-in player sees the whole map and can't change it. This counts for one battle. Their groups come along with each save, because the script can't read a plan that is in Firebase.
- **With an older Code.gs** the tab stays away and everything else works as before.

## History and who really came

The answers say who meant to come. Who was there, a State Admin marks by hand: **History > Mark who came**.

- **Marks:** seen, not seen, or nothing. Nothing means that nobody looked, and never counts as away. How long somebody was there isn't asked.
- **When:** from 12:00 UTC on the day of the battle, and later for any battle in the tracker. The script checks this, and the role, itself.
- **Who marks:** admins only. State planners, and representatives for the players they can see, see the marks in History. Members don't.
- **Two admins at once:** every mark says what the page showed before. If the Sheet holds something else by then, that one mark is left out and the page says what is there. Every save brings along what the others have marked. A tap in the moment another admin's mark appears does nothing, so it can't take that mark back.
- **Undo** and "mark all of them" never change what another admin has marked.
- **History** shows four numbers for each battle: said they'd come and seen, said they'd come but not seen, came without saying so, said they'd come but not marked. A battle without marks shows only what players said, and says so. **Always there** needs two battles with marks, and means seen in every one of them.
- Marks are kept in the tab `Who came`, with who marked and when. A removed player's marks go too. The marks of a row added by hand move to the player when they register, unless they have a mark of their own.

## The short link

`x.gd/2931_svs` stands in the header with a button that copies it, as in the Hero Guide. x.gd sends it on to this page; where it leads is set there, not here. The address is in `index.html` and in `guests.js` (`SHORT_LINK`). On a phone, players who are signed in find it at the end of the page, so their pages don't start lower.

## The beta page

https://beta.wos-svs-2931.pages.dev shows the branch `beta`, so a change can be tried before members get it. Cloudflare builds it by itself after every push. The live page shows `gemini`.

- **No test can touch real data.** `config.js` goes by the address: every address that ends in `.wos-svs-2931.pages.dev` is the demo with made-up players. It never asks the Sheet or Firebase for anything. `node tools/check_beta.js` proves it. Branches from before this change don't have it, and their preview pages still use the real Sheet: bring them up to date before you share their links.
- **Its own login.** `functions/_middleware.js` runs at Cloudflare before any file is sent. Testers log in as `member`, `rep` or `admin` and get the view of a made-up player. Real accounts don't work. The registration form can be tried as practice. `node tools/check_beta_login.js` checks all this.
  - The passwords are in Cloudflare only, never in this repository: **Settings > Variables and Secrets**, for **Preview**, as `BETA_MEMBER_PASSWORD`, `BETA_REP_PASSWORD` and `BETA_ADMIN_PASSWORD`. Each has at least 12 characters and differs from the others, or its login stays closed. A new password counts from the next deployment, and ends the old logins. Without any, the page stays locked.
  - Under **Settings > Runtime**, **Fail open / closed** must be **Fail closed**, so that the files stay locked when the free plan's daily requests are used up.
  - The login keeps strangers out. Between testers it only chooses the view: someone who is in can read the page's code, as on the live page.
  - `functions/` stays on `beta`. Preview pages of other branches, and older ones of `beta`, have no login.
- **What it can't show:** what you change there is gone after a reload, two testers don't see each other's changes, and a change to `backend/Code.gs` or to saving in Firebase needs its own checks.
- **To try a change:** merge its branch into `beta`, give it the next version with `tools/stamp.js`, and push. The page shows BETA and that version beside its title.
- **To go live:** open a pull request from the change's own branch to `gemini`, not from `beta`, which can hold other changes that aren't ready. Afterwards merge `gemini` into `beta`.

## Before publishing a change

1. `node tools/stamp.js 34.2.0` writes the versions into `index.html`, with the next number in place of 34.2.0. Every change to the live page gets one, by its size: the last part for a fix, the middle one for something new, the first one for a big change. Open pages compare them with the live ones and move on to the new version by themselves, unless something is unsaved. The number shows beside the title and at the end of the page.
2. A change to `backend/Code.gs` also has to be pasted into the Sheet (docs/SETUP.md, "Later").

Names of data fields and what is typed into them are in capitals (`style.css`, "Data fields in capitals", and `data-caps` in `app.js`). Chief names stay as in the game.

## The two halves

The battle is split into two halves of 2.5 hours: 12:00 to 14:30 and 14:30 to 17:00 UTC (`FIRST_HALF` in `core.js`). Players save half hours, not halves, so moving the split changes no saved answer, only the word for it.

## Checks

```
node tools/check_core.js
node tools/check_castle.js
node tools/check_backend.js
node tools/check_sign_in.js [folder with jsdom] [an older Code.gs]   # registering, signing in, and changing and resetting passwords, PINs and long codes in the real page; needs jsdom, no browser
node tools/check_firebase.js     # saving the Rally Plan, with stand-ins for Firebase
node tools/check_rules.js <folder>   # the same with Google's Firestore emulator and our firestore.rules, and who is refused; the file says what the folder needs
node tools/check_copies.js <folder>  # two admins save, clear and bring back a plan in the real page with the emulators (tools/firebase_stage.js); needs Playwright
node tools/check_passes.js <folder> <rules from before>   # the pass for the live Rally Plan, and every step of switching it on and back; needs Playwright
node tools/check_castle_page.js  # the Castle Map page: saving, two admins at once, a lost connection, what players see; needs Playwright
node tools/check_access.js       # the two Rally Plan switches, from the access editor to what the person then sees; needs Playwright
node tools/check_logs.js         # Logs, who may see them, the battle date and the site settings; needs Playwright
node tools/check_languages.js    # member and admin pages, and the messages of backend/Code.gs; --missing lists what a new text still needs
node tools/check_embed.js
node tools/check_beta_login.js   # the login in front of the beta page; needs Playwright
node tools/check_beta.js         # the beta page never reaches the real Sheet or Firebase, and the live page still does; needs Playwright
node tools/check_page.js [folder for screenshots] [live | came | own | demo | guests | languages | admin]
```

`check_embed.js` and `check_page.js` need Playwright too. `check_embed.js` uses the page inside another site, as the Google Site shows it. The backend is checked with stand-ins for Google's services (`tools/fake_backend.js`), so only the real setup shows how Google itself behaves.
