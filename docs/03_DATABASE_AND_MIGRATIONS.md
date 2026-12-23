# 03 --- Database Design and Migration Requirements

## 1. Prinsip desain

Database PostgreSQL multi-tenant. Mayoritas tabel domain memiliki
`organizationId`. Gunakan UUID untuk entitas domain. Uang menggunakan
`NUMERIC(18,2)`.

## 2. Model dan relasi

### Identity/auth

-   `User`: identitas global user.
-   `Account`, `Session`, `VerificationToken`: tabel adapter Auth.js
    bila menggunakan database adapter.
-   `Organization`: tenant, menyimpan name, slug, currency, timezone.
-   `OrganizationMember`: relasi many-to-many user-organisasi dengan
    role dan status.
-   `OrganizationInvitation`: undangan anggota dengan token hash dan
    expiry.

### Financial core

-   `CashAccount`: rekening/kas dengan opening balance dan opening date.
-   `Category`: kategori bertipe INCOME/EXPENSE.
-   `CashTransaction`: transaksi keuangan.
-   `TransactionDraft`: transaksi belum diposting, khususnya untuk alur
    konfirmasi WhatsApp.
-   `TransactionRevision`: riwayat perubahan/void/reversal.
-   `TransactionAttachment`: metadata file bukti transaksi.

### WhatsApp

-   `WhatsAppInstance`: instance Evolution API per organisasi.
-   `WhatsAppIdentity`: pemetaan nomor WA ke user membership pada
    organisasi.
-   `WhatsAppMessageLog`: event masuk/keluar dan status pemrosesan.
-   `WhatsAppConversationSession`: state percakapan yang dapat
    dilanjutkan oleh worker.

### Workflow

-   `Workflow`: identitas workflow.
-   `WorkflowVersion`: snapshot immutable JSONB dari nodes dan edges.
-   `WorkflowExecution`: status, input, context, output, error, dan
    waktu eksekusi.

### Supporting

-   `OrganizationSetting`: setting organisasi dalam JSONB dengan key
    yang dibatasi.
-   `AuditLog`: audit trail.
-   `ApiIdempotency`: hasil request idempotent.
-   `ImportJob`, `ImportRowError`: proses import CSV.

## 3. Constraint wajib

Buat Prisma schema yang mewakili model di atas. Tambahkan constraint SQL
yang tidak dapat diekspresikan Prisma secara memadai.

### Financial constraints

-   `CashTransaction.amount > 0`.
-   `TransactionDraft.amount > 0`.
-   `VOIDED` harus memiliki `voidedAt` dan `voidReason`.
-   `reversalOfTransactionId` unique untuk reversal penuh satu-ke-satu.
-   `CashTransaction` account harus berasal dari organization yang sama.
-   Creator harus merupakan anggota organisasi.
-   Category, bila terisi, harus berasal dari organization yang sama.
-   Draft yang sudah dikonfirmasi tidak dapat dikonfirmasi lagi.
-   Jangan hard-delete transaksi.

### Tenant constraints

Gunakan unique key `(organizationId, id)` pada tabel parent yang menjadi
target composite foreign key. Contoh: - `(organizationId, accountId)` →
`CashAccount(organizationId, id)`. - `(organizationId, createdByUserId)`
→ `OrganizationMember(organizationId, userId)`. -
`(organizationId, transactionId)` →
`CashTransaction(organizationId, id)`.

Category dan reversal juga perlu tenant consistency. Implementasikan
dengan composite FK atau trigger PostgreSQL yang diuji.

### WhatsApp constraints

-   Unique `(instanceId, externalMessageId)` untuk deduplikasi.
-   Unique `(instanceId, phoneE164)` pada identitas yang sesuai dengan
    kebijakan produk.
-   Token webhook disimpan dalam bentuk hash.
-   Satu sesi ACTIVE per `(instanceId, phoneE164)` melalui partial
    unique index.

### Workflow constraints

-   Unique `(workflowId, version)`.
-   Maksimal satu versi PUBLISHED per workflow melalui partial unique
    index.
-   Published version immutable.
-   Execution mereferensikan versi workflow yang tepat.

## 4. Index minimum

-   `CashTransaction(organizationId, occurredAt DESC)`.
-   Partial index transaksi `POSTED` berdasarkan
    `(organizationId, occurredAt DESC)`.
-   `CashTransaction(organizationId, accountId, occurredAt DESC)`.
-   `CashTransaction(organizationId, status, occurredAt DESC)`.
-   `OrganizationMember(userId, status)`.
-   `WhatsAppMessageLog(instanceId, externalMessageId)` unique.
-   `WhatsAppMessageLog(instanceId, processingStatus)`.
-   `WorkflowExecution(organizationId, status, createdAt)`.
-   `AuditLog(organizationId, createdAt DESC)`.
-   `ApiIdempotency(organizationId, scope, key)` unique.
-   `TransactionDraft(organizationId, status, expiresAt)`.

## 5. Migration strategy

1.  Buat schema Prisma dan jalankan format/validate.
2.  Buat migration awal melalui `prisma migrate dev`.
3.  Review SQL migration hasil generator.
4.  Tambahkan SQL manual untuk check constraint, partial index, trigger,
    dan FK tambahan.
5.  Jalankan migration pada database kosong.
6.  Jalankan integration test untuk constraint.
7.  Uji upgrade migration dari versi sebelumnya jika repository sudah
    berisi data.
8.  Deployment menggunakan `prisma migrate deploy`, bukan `db push`.

Jangan menulis migration yang menghapus tabel/kolom atau mengubah data
existing tanpa backup, rencana backfill, dan persetujuan.

## 6. SQL tambahan contoh

``` sql
ALTER TABLE "CashTransaction"
ADD CONSTRAINT "transaction_amount_positive"
CHECK ("amount" > 0);

ALTER TABLE "TransactionDraft"
ADD CONSTRAINT "draft_amount_positive"
CHECK ("amount" > 0);

ALTER TABLE "CashTransaction"
ADD CONSTRAINT "void_requires_reason"
CHECK (
  status <> 'VOIDED'
  OR ("voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL)
);

CREATE UNIQUE INDEX "workflow_one_published_version"
ON "WorkflowVersion" ("workflowId")
WHERE status = 'PUBLISHED';

CREATE UNIQUE INDEX "whatsapp_one_active_session"
ON "WhatsAppConversationSession" ("instanceId", "phoneE164")
WHERE status = 'ACTIVE';

CREATE INDEX "transactions_posted_by_date"
ON "CashTransaction" ("organizationId", "occurredAt" DESC)
WHERE status = 'POSTED';
```

Nama tabel/kolom harus disesuaikan dengan hasil `schema.prisma` aktual.
Pastikan SQL dapat dijalankan pada PostgreSQL target.

## 7. Penting: validasi schema sebelum coding lanjutan

AI agent wajib menjalankan: - `npx prisma format` -
`npx prisma validate` - generate Prisma Client - migration pada database
development kosong - integration tests constraint dan relasi

Jangan menganggap contoh schema dari diskusi sebelumnya otomatis valid
tanpa validasi. Pastikan seluruh relation field memiliki pasangan, nama
relation self-reference konsisten, dan foreign key composite memiliki
unique target yang tepat.
