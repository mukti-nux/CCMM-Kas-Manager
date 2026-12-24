# Spesifikasi Onboarding — Create / Join Organisasi + Approval Owner/Admin

> **Status:** Disetujui (24 Desember 2026) — **Wave 2 Tahap 3**

## Keputusan yang Dikunci
1. **Default role & jabatan saat Approve:** Dropdown pilihan role (`VIEWER` default, `TREASURER`, `ADMIN`) **+** input opsional jabatan (`displayTitle`) sebelum klik **Setujui**.
2. **Yang berhak mengelola Kode Gabung & Approval:** `OWNER` dan `ADMIN`.
3. **Akses `/onboarding` untuk user existing:** Diperbolehkan (melalui tombol **"Buat / Gabung Organisasi"** di org switcher sidebar) untuk membuat atau bergabung ke organisasi tambahan.
4. **Auto-redirect:** User yang sudah login tetapi belum memiliki membership aktif (`memberships.length === 0`) otomatis diarahkan ke `/onboarding`.

## Schema Database (`0003_onboarding_join_requests`)
- Tambahan pada `Organization`:
  - `joinCodeHash String? @unique`
  - `joinCodeDisplay String?`
  - `joinEnabled Boolean @default(true)`
- Enum `JoinRequestStatus`: `PENDING | APPROVED | REJECTED | CANCELLED`
- Model `OrganizationJoinRequest`:
  - `id`, `organizationId`, `userId`, `status`, `note?`, `assignedRole?`, `reviewedByUserId?`, `reviewedAt?`, `rejectReason?`, `createdAt`, `updatedAt`
  - Partial unique index: maksimal 1 request `PENDING` per `(organizationId, userId)`.

## API Routes
- `POST /api/v1/onboarding/join` (rate-limited, authenticated user)
- `GET /api/v1/onboarding/requests` (status pengajuan milik user)
- `DELETE /api/v1/onboarding/requests/[id]` (batalkan pengajuan `PENDING` milik sendiri)
- `GET/PATCH /api/v1/organizations/[orgId]/join-code` (`OWNER`/`ADMIN`)
- `POST /api/v1/organizations/[orgId]/join-code/regenerate` (`OWNER`/`ADMIN`)
- `GET /api/v1/organizations/[orgId]/join-requests` (`OWNER`/`ADMIN`)
- `POST /api/v1/organizations/[orgId]/join-requests/[id]/approve` (`OWNER`/`ADMIN`, atomik buat `OrganizationMember` + `AuditLog`)
- `POST /api/v1/organizations/[orgId]/join-requests/[id]/reject` (`OWNER`/`ADMIN`, + `AuditLog`)

## Keamanan
- User berstatus `PENDING` tidak pernah mendapat akses ke data keuangan organisasi.
- Rate limit pada `POST /api/v1/onboarding/join` untuk mencegah brute-force tebak kode.
- Kode gabung disimpan hash SHA-256 (`joinCodeHash`) untuk lookup aman dan bisa di-regenerate / dinonaktifkan kapan saja.
