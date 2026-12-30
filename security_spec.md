# Rally Plan Firestore Security Specification

## Auth Model
- Existing State 2931 tracker verifies admin/planner role via Account ID + PIN against the private Google Sheet (`window.SVS_BACKEND`).
- No Google Sign-In prompt is shown to admins or players. Once an admin/planner opens Rally Plan, the client signs in silently via Firebase Anonymous Auth (`signInAnonymously(auth)`).
- Zero PII is stored in Firestore (only in-game chief names, 3-letter alliance tags, hero IDs, troop ratios, and numeric Account IDs).

## Data Invariants
1. Default deny catch-all at root (`match /{document=**} { allow read, write: if false; }`).
2. Every operation requires `request.auth != null` and valid path IDs (`^[a-zA-Z0-9_\-]+$`).
3. `rally_plans/{battleId}`: `allow list: if false` (only exact battle ID fetched), `allow delete: if false`, `rev == 1` on create, `incoming().rev == existing().rev + 1` on update (optimistic concurrency lock), `updatedAt == request.time`, `createdAt` and `battleId` immutable, strict field whitelist (`hasOnly`) and volumetric caps (`groups.size() <= 20`).
4. `rally_plans/{battleId}/presence/{uid}`: only session owner (`request.auth.uid == uid`) can create/update/delete their own presence doc; `uid` and `battleId` immutable on update.
5. `rally_plans/{battleId}/logs/{logId}`: append-only (`allow update, delete: if false`), `byUid == request.auth.uid`, `createdAt == request.time`, `changes` list bounded `1..20` strings (`<= 200` chars), atomicity enforced with `existsAfter(/databases/$(database)/documents/rally_plans/$(battleId))`.

## Dirty Dozen Adversarial Checks
- Unauthenticated read/write -> DENIED.
- Listing all `rally_plans` -> DENIED (`allow list: if false`).
- Deleting a `rally_plans/{battleId}` or `logs/{logId}` -> DENIED.
- Editing an existing `logs/{logId}` -> DENIED.
- Overwriting a newer plan with stale `rev` -> DENIED (`incoming().rev == existing().rev + 1`).
- Spoofing another session's `presence/{otherUid}` -> DENIED (`request.auth.uid == uid`).
- Injecting extra unknown fields or oversized arrays (`groups.size() > 20`) -> DENIED.
- Forging backdated timestamps -> DENIED (`createdAt == request.time`, `updatedAt == request.time`).
