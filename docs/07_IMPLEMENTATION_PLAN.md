# 07 --- Implementation Plan and Test Gates

## Milestone 0 --- Repository inspection

-   Deteksi package manager dan versi Node.
-   Periksa struktur repo dan konvensi existing.
-   Periksa apakah PostgreSQL/Redis sudah tersedia.
-   Buat ringkasan kondisi awal sebelum perubahan.

**Gate:** tidak ada file existing yang ditimpa tanpa inspeksi.

## Milestone 1 --- Database foundation

-   Setup Prisma dan PostgreSQL.
-   Implementasikan User, Organization, OrganizationMember.
-   Implementasikan CashAccount, Category, CashTransaction.
-   Tambahkan TransactionDraft, TransactionRevision, AuditLog,
    ApiIdempotency.
-   Tambahkan constraint, index, dan migration.
-   Seed data development yang aman.

**Test gate:** - Prisma format/validate/generate berhasil. - Migration
berhasil dari database kosong. - Composite FK/trigger/constraint
diuji. - Tenant A tidak dapat mengakses tenant B.

## Milestone 2 --- Auth, organization, RBAC

-   Login/session.
-   Create organization.
-   Membership dan role.
-   Organization context resolver.
-   Permission guard di server.

**Test gate:** role dan membership diuji pada setiap route sensitif.

## Milestone 3 --- Financial core

-   TransactionService.
-   BalanceService.
-   ReportService.
-   Void dan reversal.
-   Audit log atomik.
-   Idempotency.

**Test gate:** - Income menambah saldo. - Expense mengurangi saldo. -
VOIDED tidak dihitung. - Reversal penuh menetralkan dampak transaksi
asal. - Duplicate idempotency key tidak membuat transaksi kedua. -
Concurrent confirmation tidak double-post.

## Milestone 4 --- Website

-   Dashboard.
-   Daftar/detail/tambah transaksi.
-   Rekening dan kategori.
-   Laporan harian/bulanan.
-   Filter, pagination, empty/error/loading states.
-   CSV export; CSV import setelah preview dan validasi.

**Test gate:** seluruh data berasal dari API tenant-scoped; UI tidak
menjadi sumber otorisasi.

## Milestone 5 --- WhatsApp

-   Evolution API adapter.
-   Webhook verification.
-   Message normalizer/log.
-   Queue dan worker.
-   Identity mapping.
-   Parser.
-   Transaction draft + confirmation.
-   Saldo dan rekap melalui WA.

**Test gate:** replay webhook, duplicate event, unauthorized sender,
ambiguous organization, expired draft, duplicate confirmation.

## Milestone 6 --- Workflow builder

-   React Flow editor.
-   Node registry dan Zod schemas.
-   Graph validator.
-   Workflow versioning/publish.
-   Runtime worker dan persistent session.
-   Execution logs.

**Test gate:** invalid graph ditolak; published version immutable;
workflow tidak bisa bypass permission atau TransactionService.

## Milestone 7 --- Hardening dan release

-   Rate limiting.
-   Secret management.
-   Backup dan restore test.
-   Monitoring/logging.
-   Error handling.
-   Security review.
-   Deployment documentation.

**Release gate:** backup dapat dipulihkan; migration production
reviewed; tidak ada secret di client bundle atau repository.

## Definition of done setiap milestone

Agent harus memberikan: 1. Ringkasan implementasi. 2. Daftar file
dibuat/diubah. 3. Perintah setup dan menjalankan. 4. Hasil test aktual
(jangan mengklaim test lulus jika belum dijalankan). 5. Known issues dan
open decisions. 6. Langkah berikutnya yang paling kecil dan aman.
