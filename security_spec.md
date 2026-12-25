# Security Specification — JOEMBE Multi-Store (Per-Akun Toko) Firestore

## 1. Data Invariants
1. **Default Deny**: Any path not explicitly allowed (`/{document=**}`) is denied for both read and write.
2. **Store Ownership (`/stores/{storeId}`)**: Any verified user (`request.auth.token.email_verified == true`) may create **at most one** store document at `/stores/{request.auth.uid}` with `ownerId == request.auth.uid`. Store updates require ownership (`existing().ownerId == request.auth.uid`) or verified admin (`isAdmin()`). `ownerId` and `createdAt` are immutable. Public store docs exclude `ownerEmail` (PII isolation).
3. **Scoped Product Ownership (`/products/{productId}`)**:
   - Public `get` and active-only `list` (`resource.data.active == true`).
   - Verified store owners may create products only when `incoming().storeId == request.auth.uid`, `incoming().ownerId == request.auth.uid`, and `/stores/{request.auth.uid}` exists.
   - Store owners may update or delete only their own products (`existing().ownerId == request.auth.uid`), with `ownerId` and `storeId` immutable.
   - Verified admin (`isAdmin()`) retains full management rights over legacy products (without `ownerId`/`storeId`) and platform moderation.
4. **Scoped Compressed Product Images (`/productImages/{productId}`)**:
   - Mirrors product ownership: active images are publicly listable, data URLs are strictly bounded (`32..150000` chars, `data:image/(jpeg|webp|png);base64,`), `productId == {productId}`.
   - Store owners may write only images where `ownerId == request.auth.uid` and `storeId == request.auth.uid` (and their store doc exists).
5. **Multi-Store Order PII Isolation (`/orders/{orderId}`)**:
   - Every new order binds `buyerId == request.auth.uid`, `buyerEmail == request.auth.token.email`, `storeId`, `storeName`, and `sellerId`.
   - For non-default stores (`storeId != 'joembe-utama'`), creation verifies `/stores/{storeId}` exists and `sellerId == store.ownerId`, preventing spoofed seller routing.
   - Only the buyer (`buyerId == uid`), the assigned seller (`sellerId == uid`), or verified admin (`isAdmin()`) may `get` or `list` an order and its `/items` subcollection.
6. **Master Gate & Atomicity on Order Items**: `/orders/{orderId}/items/{itemId}` inherits read access from the parent `/orders/{orderId}` document. Item creation requires `existsAfter` and `getAfter` verifying the parent order exists in the same atomic batch and belongs to `request.auth.uid`.
7. **Terminal State Locking**: Once an order reaches `Selesai` or `Dibatalkan`, non-admin updates are blocked. Buyers can only cancel (`Dibatalkan`) when current status is `Menunggu Konfirmasi`. Sellers may update `status` and `trackingNumber` only on non-terminal orders for their own store.
8. **Strict Validation, Timestamps & Size Limits**: Every string field has `.size()` bounds; arrays are bounded (`variants.size() <= 10`) with index-0 type check; document IDs satisfy `^[a-zA-Z0-9_\-]+$` (`<= 128` chars); strict `keys().hasAll(...) && keys().hasOnly(...)` rejects shadow fields; `createdAt == request.time` on create and `updatedAt == request.time` on update.

## 2. The "Dirty Dozen+" Attack Payloads
1. **Unverified Seller Store Creation**: Token has `email_verified: false` attempting `create` on `/stores/u1` -> `PERMISSION_DENIED`.
2. **Store ID Spoofing**: User A attempts `create` on `/stores/user-b` or with `ownerId: "user-b"` -> `PERMISSION_DENIED`.
3. **Store PII Shadow Field**: User A injects `"ownerEmail": "a@b.com"` into `/stores/user-a` -> `PERMISSION_DENIED`.
4. **Cross-Store Product Hijack**: Seller A attempts `update` or `delete` on Seller B's `/products/b-item` -> `PERMISSION_DENIED`.
5. **Product Ownership Reassignment**: Seller A creates a product with `storeId: "seller-b"` or `ownerId: "seller-b"` -> `PERMISSION_DENIED`.
6. **Storeless Seller Product Creation**: Verified user without `/stores/{uid}` attempts `create` on `/products/p1` -> `PERMISSION_DENIED`.
7. **Cross-Store Image Tampering**: Seller A writes `/productImages/b-item` with `ownerId: "seller-b"` or oversized >150 KB payload -> `PERMISSION_DENIED`.
8. **Order Seller Spoofing**: Buyer creates an order for `storeId: "toko-a"` with `sellerId: "attacker-uid"` -> `PERMISSION_DENIED`.
9. **Cross-Store Order Scraping**: Seller A attempts `list` on `/orders` without filtering `sellerId == sellerA.uid`, or `get` on Seller B's order -> `PERMISSION_DENIED`.
10. **Cross-Buyer Order Read**: Buyer B attempts `get` on Buyer A's `/orders/order-a` or `/orders/order-a/items/item-1` -> `PERMISSION_DENIED`.
11. **Terminal State Resurrection**: Seller or buyer attempts to change order from `Selesai`/`Dibatalkan` back to `Diproses` -> `PERMISSION_DENIED`.
12. **Pre-approved Status / Math Tampering**: Buyer creates `/orders/o1` with `status: "Selesai"` or `total != subtotal + shippingFee` -> `PERMISSION_DENIED`.
13. **Orphaned Order Item Write**: User creates `/orders/missing/items/i1` outside an atomic batch -> `PERMISSION_DENIED`.
14. **Legacy Product Protection**: Non-admin seller attempts to update/delete a legacy product (without `ownerId`) -> `PERMISSION_DENIED`.

## 3. Verification Matrix
All 14 payloads are verified against `DRAFT_firestore.rules` -> ESLint (`@firebase/eslint-plugin-security-rules`) -> Red Team review -> finalized `firestore.rules` -> `DeployRules` RPC.
