# AETHER / AERIS Firestore Security Specification

## 1. Access Control Invariants
- **Default Deny**: Root catch-all `match /{document=**} { allow read, write: if false; }` denies every unmapped collection.
- **Strict Tenant Isolation**: Every document under `/users/{userId}` and its subcollections (`conversations`, `projects`, `tasks`, `library`, `brainMemories`, `knowledgeEntries`) is readable and writable **only** when `request.auth != null && request.auth.uid == userId`.
- **No Unauthenticated Writes or Reads**: Anonymous/unauthenticated callers cannot read, list, create, update, or delete any user document.
- **Field Ownership & Immutability**: Every document must carry `ownerId == userId` on create and keep `request.resource.data.ownerId == resource.data.ownerId` on update. Document `id` fields in subcollections must match the wildcard path ID.
- **Allowlist & Bounds**: Every entity enforces `keys().hasAll(...)` and `keys().hasOnly(...)` plus strict string length, list size, numeric bounds, and enum/type validation.
- **Health Check Sentinel**: `/test/connection` allows single-document `get` by authenticated users only (`allow list, write: if false;`), storing no sensitive data.

## 2. Adversarial Verification Plan ("Dirty Dozen" Payloads)
1. Unauthenticated read/list on `/users/{uid}/conversations` -> DENIED.
2. Cross-tenant read/write by User B on User A's `/users/{uidA}/knowledgeEntries/{id}` -> DENIED.
3. Mass-assignment injection adding unmapped `admin: true` or `role: "superadmin"` -> DENIED by `hasOnly`.
4. Ownership spoofing (`ownerId: uidOther`) on create or update -> DENIED.
5. ID mismatch (`id` != path `{conversationId}`) -> DENIED.
6. Oversized payload (`title` > 300 chars or `content` > 200,000 chars or `messages` > 2000 items) -> DENIED.
7. Invalid status/category enum or negative timestamps (`updatedAt <= 0`) -> DENIED.
8. Path traversal characters in document ID (`../foo`) -> DENIED by `isValidId`.
