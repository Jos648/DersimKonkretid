# Security Specification & Hardened Rules Audit

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}`, `/uploadedFiles/{fileId}`, `/lessons/{lessonId}`, `/audioRecordings/{recordingId}`, `/quizzes/{quizId}`, `/quizResults/{resultId}`, and `/learningProgress/{userId}` belongs strictly to the authenticated, email-verified user (`request.auth.uid`).
2. **PII Isolation**: User profiles containing `email` under `/users/{userId}` are never listable (`allow list: if false`) and can only be read or written by the exact owner (`request.auth.uid == userId`).
3. **Immutable Ownership & Creation Timestamps**: `ownerId` (or `uid`) and `createdAt` can never change on update. Server timestamps (`request.time`) are mandatory for `createdAt` and `updatedAt` / `completedAt`.
4. **Immutable Quiz Results**: Submitted quiz scores in `/quizResults/{resultId}` cannot be edited after submission (`allow update: if false`).
5. **Bounded Types & Sizes**: Every string, number, and list enforces explicit type checks and upper bounds to prevent payload stuffing or denial-of-wallet attacks.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read on `/lessons/{lessonId}` -> `PERMISSION_DENIED`.
2. Unverified email user writing to `/lessons/{lessonId}` -> `PERMISSION_DENIED`.
3. Spoofed `ownerId` (`ownerId != request.auth.uid`) on `create` in `/uploadedFiles` -> `PERMISSION_DENIED`.
4. Shadow field (`isAdmin: true`) injected on `users/{userId}` `create` or `update` -> `PERMISSION_DENIED`.
5. Oversized document ID (`1500` chars) on `/lessons/{lessonId}` -> `PERMISSION_DENIED`.
6. Blanket `list` query on `/users` -> `PERMISSION_DENIED`.
7. Cross-user `list` query on `/lessons` without `ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
8. Mutating `ownerId` or `createdAt` during `lessons` update -> `PERMISSION_DENIED`.
9. Client-forged `createdAt` timestamp (not equal to `request.time`) -> `PERMISSION_DENIED`.
10. Updating a completed `quizResults/{resultId}` score -> `PERMISSION_DENIED`.
11. Injecting an oversized `extractedText` (> 100,000 chars) or unbounded `formats` array (> 5 items) -> `PERMISSION_DENIED`.
12. Creating a `lesson` with `sourceFileId` referencing a nonexistent or another user's uploaded file (when `sourceFileId != ""`) -> `PERMISSION_DENIED`.
