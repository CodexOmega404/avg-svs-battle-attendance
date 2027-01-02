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

1. Register on the page like every member. Leave **Registration code** empty, because there is none yet. Choose a password. If you take a PIN or a long code instead, save what the page shows you.
2. In the Sheet: **SvS Tracker > 2. Make someone an admin**, and enter your Account ID.
3. Reload the page. Roster, Insights, History, State Sheet and Settings appear.

## 7. Choose the representatives and state planners

They register first. Then open them in the **Roster**, tap **Change role**, and ask them in the game whether they really registered. The tracker can't prove who typed an Account ID.

A representative sees and verifies only the alliance you give them. In **Settings** you can let all representatives look at every alliance.

A **state planner** sees every alliance and the Rally Plan, but can't verify, remove or reset anyone.

## 8. Protect the Rally Plan

The live Rally Plan is in Firebase. With these steps only your staff can open it. Do them in this order, and not on a battle day: every step works with the one before it, so nobody is locked out in between. It takes about 15 minutes, on a computer.

**Before you start:** the live page has to show version 34.20.1 or higher. From the moment it does until part D is done, don't open the tracker in Google AI Studio: it can publish the new rules by itself, and before the key is in place they shut everybody out of the live plan.

**A. Make the key**

1. Open [Service accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=gen-lang-client-0620717123) in the Google account that owns the Firebase project.
2. **Create service account**. Name: `svs-sign-in`. Then **Create and continue**.
3. Give it **no role**: leave the next two parts empty, and choose **Done**. So the key can't open the database itself. But whoever has it can sign in as anybody in this Firebase project, also in your other app there. So treat it like a password.
4. Open the new account in the list, then **Keys > Add key > Create new key > JSON > Create**. A file is downloaded.

This file is a secret. Never send it to anyone, and never put it on GitHub or in a chat.

**B. Give it to the script**

1. Update `Code.gs` in the Sheet and deploy it as a new version (below, "New version of `Code.gs`"). Reload the Sheet.
2. **SvS Tracker > 5. Connect the live Rally Plan**. Open the file in a text editor, copy everything, paste it, **OK**. "Done" means it worked. Anything else says what is wrong, and then nothing was changed.
3. Delete the file, and empty the trash.

**C. Check it**

1. Reload the tracker and open **Settings**. Under "Protection of the live Rally Plan" it has to say **The script signed you in to the live plan**. If it doesn't, stop here. Everything still works as before.
2. Open the Rally Plan, change a note, save it, and change it back.
3. Ask everybody who uses the Rally Plan to reload the page. A page that stays open from before can't save the plan after the next step.

**D. Publish the rules**

1. Open [the rules in Firebase](https://console.firebase.google.com/project/gen-lang-client-0620717123/firestore/databases/ai-studio-avgsvsbattleatte-3b2b7445-8010-47d7-9270-fe9cd88bbbfe/rules). Copy what is there into a text file, in case you want to go back.
2. Replace everything with [firestore.rules](../firestore.rules), then **Publish**. It can take a minute to count.
3. In the tracker: **Settings > Check the protection**. It has to say **Protected**. Then save a note in the Rally Plan once more. If that is refused, go back (below).
4. Look through the Edit log once for names or changes that you don't know.

Leave **Anonymous** sign-in on in Firebase. It counts for the whole project, so your other app may need it, and with these rules it gives nobody anything here. With it off, **Check the protection** can't really try.

**Going back:** publish the earlier rules again. That alone is enough, and it can be done at any time. Plans, edit log and copies stay as they are, in both directions.

**From then on**

- You can go on using Google AI Studio for the tracker, but it doesn't see rules that were changed in the console, and can publish its own over them. So let it load the newest version from GitHub before you work in it, don't let it change the rules, and press **Settings > Check the protection** each time you are done there. If it doesn't say **Protected**, do part D again.
- If the key file ever gets out: delete the key in the same place (Keys), make a new one, and do B.2 and B.3 again. Passes made with the old key end within 3 hours.
- Whoever can open the Sheet's script can read the key. Keep the Sheet to yourself.

## Later

- **New version of `Code.gs`:** paste it over the old one and save. Then **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy**. The address stays the same. A *new* deployment would get a new address. New tabs appear in the Sheet by themselves, and nothing that is there changes. The page works with an older script meanwhile, and says in the Roster, in History or in Settings when it needs the new one.
- **Back to the version before:** **Deploy > Manage deployments > Edit (pencil) > Version**, choose the earlier number, then **Deploy**. The address stays the same, and so does everything in the Sheet. A version from before 34.21.0 doesn't know passwords: whoever has one stays signed in, but needs a reset in the Roster to sign in again.
- **Someone lost their password or PIN:** Roster, open the player, **Reset password or PIN**. This works for a lost long code too. It gives you a PIN for them, and with it they choose a new password or PIN. Nobody can look a password up, you neither. If you lost your own, another admin can do it, or you: in the Sheet, **SvS Tracker > 3. Reset a sign-in**.
- **Starting points from an older version of the Sheet** (for My Progress): **File > Version history > See version history**, the three dots beside a version, **Make a copy**. Copy the link of that copy. Then, in the tracker's own Sheet: **SvS Tracker > 4. Add starting points from an older copy**, and paste the link. It only adds earlier versions to the members' lists and changes nothing that is saved now. Delete the copy afterwards, because it holds the members' data too.
- **Registration code:** Settings, **Turn it on**. The tracker makes the code. Share it in the alliance chats only, and make a new one if it gets out. It is only asked when someone registers, never to sign in.
- **The battle moves:** Settings, **Next battle**.
