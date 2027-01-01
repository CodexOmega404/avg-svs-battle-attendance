# Setting up the tracker

Needed once, by the owner of the private Google Sheet. Best done on a computer. It takes about 10 minutes.

Until step 5 is done, the page is a demo with made-up players.

## 1. Make the Sheet

Open [sheets.new](https://sheets.new) in the Google account that should own the data. Name it, for example, "SvS Tracker (private)". Don't share it by link.

## 2. Add the code

1. In the Sheet: **Extensions > Apps Script**.
2. Delete what is in `Code.gs`, and paste everything from [backend/Code.gs](../backend/Code.gs).
3. Save, then close the Apps Script tab and reload the Sheet. A menu **SvS Tracker** appears after a few seconds.

## 3. Set up

1. **SvS Tracker > 1. Set up**.
2. Google asks for permission, because this code will write to your Sheet. It also warns that the app isn't verified. That is normal for a script you added yourself: **Advanced > Go to … (unsafe) > Allow**.
3. If nothing happens after that, choose **1. Set up** again. "Ready" means it worked.

The tabs `Members`, `Attendance`, `Rally Plan` and `Log` are for reading. The page keeps its own records in the hidden tabs `_data`, `_plan` and `_castle`, so changing a cell by hand changes nothing on the page. `Members` has the names as the players registered them. The tab `Name corrections` is the log of the names that admins corrected for the Roster. The tab `Who came` holds whom the admins saw in the battle. Change that on the page too, under **History > Mark who came**.

## 4. Put it online

1. **Extensions > Apps Script**, then **Deploy > New deployment**.
2. Beside "Select type", choose **Web app**.
3. Execute as: **Me**. Who has access: **Anyone**.
4. **Deploy**, and copy the **Web app URL**. It ends in `/exec`.

"Anyone" means anyone may ask the script. The script then checks the sign-in and role itself. Nobody can open the Sheet with this address.

## 5. Connect the page

Put the address in `config.js`:

```js
window.SVS_BACKEND = 'https://script.google.com/macros/s/…/exec';
```

This file is public, and so is the address. The Sheet's own link must never go in here.

## 6. Become the admin

1. Register on the page like every member. Leave **Registration code** empty, because there is none yet. Save the PIN or long code it shows you.
2. In the Sheet: **SvS Tracker > 2. Make someone an admin**, and enter your Account ID.
3. Reload the page. Roster, Insights, History, State Sheet and Settings appear.

## 7. Choose the representatives and state planners

They register first. Then open them in the **Roster**, tap **Change role**, and ask them in the game whether they really registered. The tracker can't prove who typed an Account ID.

A representative sees and verifies only the alliance you give them. In **Settings** you can let all representatives look at every alliance.

A **state planner** sees every alliance and the Rally Plan, but can't verify, remove or reset anyone.

## Later

- **New version of `Code.gs`:** paste it over the old one and save. Then **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy**. The address stays the same. A *new* deployment would get a new address. New tabs appear in the Sheet by themselves, and nothing that is there changes. The page works with an older script meanwhile, and says in the Roster, in History or in Settings when it needs the new one.
- **Back to the version before:** **Deploy > Manage deployments > Edit (pencil) > Version**, choose the earlier number, then **Deploy**. The address stays the same, and so does everything in the Sheet.
- **Someone lost their PIN:** Roster, open the player, **Reset PIN**. This works for a lost long code too. If you lost your own, another admin can do it, or you: in the Sheet, **SvS Tracker > 3. Reset a sign-in**.
- **Starting points from an older version of the Sheet** (for My Progress): **File > Version history > See version history**, the three dots beside a version, **Make a copy**. Copy the link of that copy. Then, in the tracker's own Sheet: **SvS Tracker > 4. Add starting points from an older copy**, and paste the link. It only adds earlier versions to the members' lists and changes nothing that is saved now. Delete the copy afterwards, because it holds the members' data too.
- **Registration code:** Settings, **Turn it on**. The tracker makes the code. Share it in the alliance chats only, and make a new one if it gets out. It is only asked when someone registers, never to sign in.
- **The battle moves:** Settings, **Next battle**.
