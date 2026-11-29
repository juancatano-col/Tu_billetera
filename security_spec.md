# Security Specification — Tu billetera

## 1. Data Invariants
1. **Strict Account Isolation**: Every document under `/users/{userId}` (including `budgets` and `expenses` subcollections) is owned exclusively by `userId == request.auth.uid`. Cross-account reads, lists, creates, updates, and deletes must be rejected.
2. **Master Gate Integrity**: Subcollection single-document reads/writes (`budgets`, `expenses`) require the parent `/users/{userId}` profile document to exist.
3. **Immutable Ownership & Creation Timestamps**: `uid` and `createdAt` can never change after creation.
4. **Server Temporal Authority**: `createdAt` and `updatedAt` must strictly equal `request.time`.
5. **Bounded Payload & Schema Safety**: All strings, numeric amounts (`1..100000000`), categories, dates (`YYYY-MM-DD`), and month keys (`YYYY-MM`) are strictly type- and size-checked with zero shadow fields allowed (`hasAll` + `hasOnly`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Profile Read**: Anonymous client attempts `get(/users/userA)`.
2. **Cross-Account Expense Read**: Authenticated `userB` attempts `get(/users/userA/expenses/exp1)`.
3. **Cross-Account List Scraping**: Authenticated `userB` attempts `list(/users/userA/expenses)`.
4. **UID Spoofing on Create**: Authenticated `userB` attempts to create `/users/userB/expenses/exp1` with `{ uid: "userA", ... }`.
5. **Shadow Field Injection (Profile)**: `userA` attempts `create` on `/users/userA` with an extra `{ isAdmin: true }` field.
6. **Shadow Field Injection (Expense)**: `userA` attempts `update` on `/users/userA/expenses/exp1` with an extra `{ verified: true }` field.
7. **Immutable UID Mutation**: `userA` attempts `update` on `/users/userA/expenses/exp1` changing `uid` to `"userB"`.
8. **Immutable CreatedAt Mutation**: `userA` attempts `update` on `/users/userA/expenses/exp1` altering `createdAt`.
9. **Client Timestamp Forgery**: `userA` creates an expense with a backdated `updatedAt` (`!= request.time`).
10. **Negative / Overflow Amount**: `userA` creates `/users/userA/expenses/exp1` with `amount: -50` or `amount: 999999999999`.
11. **Invalid Category / Date Format**: `userA` creates an expense with `category: "crypto"` or `date: "not-a-date"`.
12. **Resource Poisoning / Oversized Document ID**: `userA` creates an expense with a 300-character ID or invalid characters `../admin`.
