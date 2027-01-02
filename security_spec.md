# Who may do what in Firebase

## How somebody signs in
- Members and staff sign in to the tracker with Account ID and a password or PIN, or a long code. The private Google Sheet's script (`backend/Code.gs`) checks it.
- For staff, the script signs a pass (a Firebase custom token, `firebasePass_`). Firebase takes it as their sign-in: `request.auth.uid` is the Account ID, and the claim `svs` holds `until` (ms), `plan` (`'edit'`, `'view'` or `''`), `logs`, `name` and `tag`.
- The key behind it belongs to a service account without any role, and is only in the script's own settings.
- Firestore holds in-game names, alliance tags, heroes, troop ratios and Account IDs. Hashes of passwords and PINs, profiles and roles are in the Sheet alone.

## What the rules hold to
1. Everything that isn't named is refused. Without a pass that still counts, nothing is allowed.
2. `rally_plans/{date}`: one plan at a time, never a list. Seen with `view` or `edit`, saved with `edit`. Each save is the next `rev`, carries the writer's Account ID, name and alliance as in the pass, and the server's time. `battleId` and `createdAt` never change. No deleting. At most 20 groups and 500 own words, and no unknown fields.
3. `rally_plans/{id of a log line}`: a full copy of one saved version. Added with `edit`, always `rev` 1, and never changed or deleted.
4. `rally_plans/{date}/presence/{uid}`: who has the plan open. Each writes their own, with `edit`.
5. `rally_plans/{date}/logs/{id}`: the edit log. Seen with the plan or with `logs`, added with `edit` under the writer's own name, never changed or deleted.
6. `battle_extras/{date}/members/{id}`: Auto-Help answers from before the Sheet kept them. Staff can read them. Nobody writes.
7. `staff_access/{id}`: an old copy of the roles. Closed.

`node tools/check_rules.js` tries all of this with Google's emulator, as eleven kinds of people.
