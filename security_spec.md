# RainPulse Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership & Identity Integrity**: Every `/users/{userId}` document, `/users/{userId}/private/contact` document, and `/users/{userId}/rainRecords/{recordId}` document must have `uid == request.auth.uid == userId`.
2. **Verified Identity Gate**: Only authenticated users verified via Google (`request.auth.token.email_verified == true`) or Firebase Phone SMS OTP (`request.auth.token.firebase.sign_in_provider == 'phone'`) may write or read their own records.
3. **PII Isolation**: Email addresses and mobile phone numbers are stored exclusively under `/users/{userId}/private/contact` and never exposed on `/users/{userId}` or `/users/{userId}/rainRecords/{recordId}`.
4. **Master Gate Enforcement**: Any write or read inside `/users/{userId}/private/{docId}` or `/users/{userId}/rainRecords/{recordId}` verifies that the parent `/users/{userId}` profile document exists via `exists(...)` (except atomic batch creation when parent exists).
5. **Immutable Ownership & Timestamps**: `uid`, `id`, `authProvider`, and `createdAt` are immutable once created. All `createdAt` and `updatedAt` fields must equal `request.time`.
6. **Strict Schema & Bounds**: Unknown/ghost keys are rejected (`keys().hasOnly(...)` + `affectedKeys().hasOnly(...)`). All strings enforce `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`. Numeric meteorological metrics enforce realistic physical bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Anonymous client attempts `setDoc(/users/u1, ...)` -> DENIED.
2. **Identity Spoofing on Create**: User `u1` attempts `create` on `/users/u2` or `/users/u1/rainRecords/r1` with `uid: "u2"` -> DENIED.
3. **Ghost / Shadow Field Injection**: User `u1` includes `isAdmin: true` or `role: "admin"` in `/users/u1` create or update -> DENIED.
4. **PII Cross-User Access**: User `u1` attempts `get` on `/users/u2/private/contact` -> DENIED.
5. **Cross-User Rain Record List**: User `u1` attempts `list` on `/users/u2/rainRecords` -> DENIED.
6. **ID Poisoning (Oversized Path Variable)**: User `u1` attempts `create` on `/users/u1/rainRecords/<200-char-invalid-id!@#>` -> DENIED.
7. **Timestamp Forgery**: User `u1` submits a backdated `createdAt` or `updatedAt` instead of `serverTimestamp()` (`request.time`) -> DENIED.
8. **Immutable Field Mutation**: User `u1` attempts to update `createdAt` or `authProvider` on `/users/u1`, or `uid`/`id` on `rainRecords` -> DENIED.
9. **Type Poisoning**: User `u1` sends `rainfallMm: "heavy"` or `latitude: 999` on `rainRecords` -> DENIED.
10. **String Overflow (Denial of Wallet)**: User `u1` sends a 5,000-character `notes` or `regionLabel` field -> DENIED.
11. **Unverified Email Bypass**: A user with `email_verified: false` (and not `phone` sign-in) attempts to create a `rainRecord` -> DENIED.
12. **Orphan Subcollection Write**: User `u1` writes `/users/u1/rainRecords/r1` when parent `/users/u1` does not exist -> DENIED.
