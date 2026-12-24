# Project Status — CCMM Kas Manager

> **Terakhir diperbarui:** 23 Desember 2026
> **Fase saat ini:** Wave 1 (Milestone 0–4) **SELESAI** → siap masuk **Wave 2** (lihat [WAVE_2_ROADMAP.md](WAVE_2_ROADMAP.md))

Dokumen ini menjadi sumber kebenaran progres untuk developer maupun AI coding agent agar langsung memahami bagian mana yang **sudah selesai**, **sudah teruji**, dan **belum dikerjakan**.

---

## Ringkasan Milestone

| Milestone | Deskripsi | Status |
| --- | --- | --- |
| **Milestone 0** | Inspeksi repo & environment, setup Neon project | **SELESAI** |
| **Milestone 1** | Database foundation (Prisma, migration SQL, constraint, seed di Neon) | **SELESAI** |
| **Milestone 2** | Auth adapter lokal (siap Clerk), Organization, RBAC server-side | **SELESAI** |
| **Milestone 3** | Financial core (`TransactionService`, `BalanceService`, `ReportService`, `AuditService`, idempotency) | **SELESAI** |
| **Milestone 4** | Website UI tema Hitam–Kuning tech (semua halaman inti) | **SELESAI** |
| **Wave 2 — Tahap 1** | Reset DB (OWNER only), Kustomisasi User/Member, Branding (Logo/Favicon/Nama), Event + Foto Nota/Barang (**SeaweedFS S3** via `@aws-sdk/client-s3`), Share Publik `/share/[code]` | **SELESAI** (detail: [WAVE_2_FEATURES_SPEC.md](WAVE_2_FEATURES_SPEC.md)) |
| **Wave 2 — Tahap 2** | Migrasi auth adapter lokal → **Clerk** (`@clerk/nextjs 7.15.3`, middleware, sign-in/up, webhook sync terdaftar, Reset DB session support) | **SELESAI** |
| **Wave 2 — Tahap 3** | **Onboarding** (`/onboarding`: Create Org jadi `OWNER` / Join via kode unik + Approval `OWNER`/`ADMIN` w/ dropdown role & jabatan di `/members`) | **SELESAI** (detail: [ONBOARDING_SPEC.md](ONBOARDING_SPEC.md)) |
| **Milestone 5** | Integrasi WhatsApp (**Evolution API**) + Redis/BullMQ worker | BELUM |
| **Milestone 6** | Workflow Builder (`@xyflow/react`) + server runtime engine | BELUM |
| **Milestone 7** | Hardening, E2E test, backup/restore drill, release produksi | BELUM |

---

## Detail Yang Sudah Selesai (Wave 1)

### 1. Database (Neon PostgreSQL)
- Linked ke project Neon **`CCMM-Kas-Manager`** (`young-surf-02575438`, branch default `production`).
- File konfigurasi Neon (`neon.ts`, `.neon`) sudah aktif; kredensial disimpan di `.env.local` (di-ignore git).
- `prisma/schema.prisma` menggunakan `DATABASE_URL` (pooled) dan `directUrl = env("DATABASE_URL_UNPOOLED")`.
- **14 model aktif** di `prisma/migrations/0001_init/migration.sql` (sudah di-apply ke Neon):
  - Identity/Org: `User` (sudah punya `clerkUserId` nullable unique & `passwordHash` nullable), `Organization`, `OrganizationMember`, `OrganizationInvitation`
  - Financial Core: `CashAccount`, `Category`, `CashTransaction`, `TransactionDraft`, `TransactionRevision`
  - Supporting: `OrganizationSetting`, `AuditLog`, `ApiIdempotency`, `ImportJob`, `ImportRowError`
- **SQL Constraints & Indexes aktif:**
  - `transaction_amount_positive` (`amount > 0`)
  - `draft_amount_positive` (`amount > 0`)
  - `void_requires_reason` (`status <> 'VOIDED' OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL)`)
  - Partial index `transactions_posted_by_date` (`WHERE "status" = 'POSTED'`)
  - Composite foreign key `(organizationId, ...)` untuk isolasi tenant di level DB.
- **Seed idempotent (`prisma/seed.ts`)** sudah dijalankan ke Neon (`CCMM Pusat` & `CCMM Cabang Timur`, 5 akun uji).

### 2. Backend, Domain Services & API
Seluruh domain service berada di `src/modules/` dan terpisah dari komponen React:
- `src/modules/auth/`: `auth-adapter.ts` (HMAC-SHA256 cookie + `bcryptjs`), `permissions.ts` (`OWNER`, `ADMIN`, `TREASURER`, `VIEWER`), `tenant-guard.ts`.
- `src/modules/organizations/organization-service.ts`
- `src/modules/accounts/account-service.ts`
- `src/modules/categories/category-service.ts`
- `src/modules/transactions/transaction-service.ts` (create idempotent, update metadata, void, full reversal, atomik dengan `TransactionRevision` + `AuditLog`, tanpa hard delete).
- `src/modules/balance/balance-service.ts` (`openingBalance + SUM(POSTED income) - SUM(POSTED expense)`).
- `src/modules/reports/report-service.ts` (dashboard, period summary, cashflow, categories, daily, monthly, CSV export).
- `src/modules/audit/audit-service.ts` (redaction key sensitif otomatis).

**22 route handler `/api/v1/**`** sudah dibangun mengikuti `04_API_CONTRACT.md`:
- Auth & Profile: `/auth/login`, `/auth/logout`, `/auth/dev-accounts`, `/me`
- Organisasi & Akses: `/organizations`, `/organizations/[orgId]`, `/members`, `/members/[userId]`, `/invitations`, `/settings`, `/audit-logs`
- Finansial: `/accounts`, `/accounts/[id]`, `/categories`, `/categories/[id]`, `/transactions`, `/transactions/[id]`, `/transactions/[id]/void`, `/transactions/[id]/reverse`, `/transactions/export`
- Dashboard & Laporan: `/dashboard`, `/reports/summary`, `/reports/cashflow`, `/reports/categories`, `/reports/daily`, `/reports/monthly`

### 3. Website UI
- Tema **Hitam–Kuning tech** (`#09090B` obsidian, `#111114` surface, `#242429` border, `#FACC15` electric yellow, `#22C55E` income, `#F43F5E` expense) dengan font **Inter** dan **JetBrains Mono**.
- Komponen di `src/components/`: `app-shell.tsx`, `org-context.tsx`, `transaction-modal.tsx`, `ui.tsx`, `api-client.ts`, `types.ts`.
- Halaman: `/login`, `/dashboard`, `/transactions`, `/accounts`, `/categories`, `/reports`, `/members`, `/audit-logs`, `/settings` (+ redirect `/`).
- Tidak ada tombol hard delete transaksi di UI; menggunakan dialog **Void** dan **Reversal** dengan alasan wajib.

### 4. Keputusan Produk yang Sudah Dikunci
- Package manager: **pnpm** (single Next.js App Router + TypeScript).
- Database: **Neon PostgreSQL** (bukan Postgres lokal).
- `TREASURER` boleh mengelola rekening dan kategori (`permissions.ts`).
- Hanya **reversal penuh** dan tanpa transfer antar rekening di v1.
- Auth lokal dipakai hanya untuk uji dev; migrasi target ke **Clerk**.
- WhatsApp & Workflow Builder ditunda ke Wave 2.

---

## Status Verifikasi Terakhir

| Perintah | Hasil |
| --- | --- |
| `pnpm db:generate` | PASS (exit 0, Prisma Client v6.19.3) |
| `pnpm typecheck` | PASS (exit 0, 0 error) |
| `pnpm lint` | PASS (exit 0, 0 error, 2 warning minor) |
| `pnpm test` | PASS (exit 0, 4 file test / 19 test lulus) |
| `pnpm build` | PASS (exit 0, Next.js 15.5.31, 18 static pages + 22 API routes) |
| Manual login smoke test | PASS (setelah `AUTH_SECRET` & `ALLOW_DEV_LOGIN=true` ditambahkan ke `.env.local`) |

**Known minor warnings / catatan:**
- `src/components/ui.tsx:534` memiliki 2 warning ESLint unused variables (`_message`, `_variant`).
- `typescript` sengaja di-pin ke `^5.8.3` (`5.9.3`) karena `next@15.5.31` & `eslint-config-next@15.5.31` belum mendukung TypeScript 7.x.
- `ALLOW_DEV_LOGIN` dan `AUTH_SECRET` harus selalu dikonfigurasi di `.env.local` (lihat `.env.example`).

---

## Yang Belum Dikerjakan (Wave 2)
- **Tahap 1 (Prioritas Berikutnya — detail di [WAVE_2_FEATURES_SPEC.md](WAVE_2_FEATURES_SPEC.md)):**
  - Reset Database per organisasi (khusus `OWNER`, 3 pengaman + hapus file R2).
  - Kustomisasi User (`/profile`: avatar R2, HP, jabatan, bio) & `OrganizationMember` (`displayTitle`, `division`).
  - Branding Organisasi di `/settings` (Nama, Logo R2, Favicon R2/fallback Logo).
  - Pengeluaran By Event + `quantity`/`unit` + Foto Nota (`RECEIPT`) & Foto Barang (`ITEM`) via Cloudflare R2 (private bucket).
  - Laporan Belanja Publik `/share/[code]` (kode pendek custom, rate-limited, tanpa login, download CSV/foto + print PDF).
- **Tahap 2:** Migrasi autentikasi ke **Clerk** (`@clerk/nextjs` + webhook sync `User.clerkUserId` + re-auth Reset DB).
- Import CSV dengan preview & validasi di UI (tabel `ImportJob` & `ImportRowError` sudah ada di DB).
- **WhatsApp Integration (Evolution API)** + Redis/BullMQ worker (`05_WHATSAPP_EVOLUTION.md`).
- **Workflow Builder (`@xyflow/react`)** + runtime engine server (`06_WORKFLOW_ENGINE.md`).
- Rate limiting global, Playwright E2E, observability, security review, dan backup/restore drill (`07_IMPLEMENTATION_PLAN.md` Milestone 7).
