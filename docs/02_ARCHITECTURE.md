# 02 --- Architecture and Technical Decisions

## 1. Stack

  -----------------------------------------------------------------------
  Layer                               Pilihan
  ----------------------------------- -----------------------------------
  Web                                 Next.js App Router + TypeScript

  Styling/UI                          Tailwind CSS + shadcn/ui

  Workflow editor                     `@xyflow/react`

  API                                 Next.js Route Handlers, REST
                                      `/api/v1`

  Validation                          Zod

  ORM                                 Prisma

  Database                            PostgreSQL

  Authentication                      Auth.js atau solusi session setara

  Queue                               Redis + BullMQ

  WhatsApp                            Evolution API

  Charts                              Recharts

  Tests                               Vitest/Jest + integration tests;
                                      Playwright untuk UI bila diperlukan
  -----------------------------------------------------------------------

Jika repository telah memiliki stack yang berjalan, jangan menggantinya
tanpa alasan teknis dan persetujuan.

## 2. Logical architecture

``` text
Website ───────┐
               ├── API / Application Layer ── Domain Services ── PostgreSQL
Evolution API ─┘             │
                             └── Redis/BullMQ ── Worker
```

Domain services: - `TransactionService` - `BalanceService` -
`ReportService` - `AuditService` - `OrganizationService` -
`WhatsAppService` - `WorkflowEngine`

Website route handler dan WhatsApp worker hanya menjadi adapter.
Business rule tidak boleh berada di komponen React atau webhook handler.

## 3. Tenant isolation

-   Semua query domain wajib dibatasi `organizationId`.
-   Ambil organisasi dari membership yang telah diverifikasi; jangan
    percaya `organizationId` dari body tanpa authorization.
-   Gunakan composite foreign key untuk relasi yang harus berada dalam
    tenant yang sama.
-   Pertimbangkan PostgreSQL Row Level Security sebagai defense-in-depth
    setelah pola koneksi dan transaksi Prisma diuji.
-   Jangan memakai ID resource saja sebagai bukti authorization.
-   Background job wajib membawa `organizationId` dan memvalidasi ulang
    resource terkait.

## 4. Transaction boundary

Pembuatan transaksi dan audit log berada dalam satu database
transaction: 1. Validasi user, membership, role, rekening, kategori. 2.
Klaim idempotency key. 3. Insert transaksi `POSTED`. 4. Insert audit
log. 5. Simpan hasil idempotency. 6. Commit. 7. Hitung saldo terkini dan
susun response.

Jangan mengirim pesan WhatsApp di dalam transaksi database. Gunakan
outbox/job setelah commit jika diperlukan.

## 5. Saldo

Saldo rekening:

`openingBalance + SUM(POSTED income) - SUM(POSTED expense)`

Gunakan `DECIMAL/NUMERIC`, bukan `float` atau `double` untuk uang. API
mengirim nominal sebagai string desimal.

Untuk laporan periode: - opening balance periode dihitung dari opening
balance rekening ditambah transaksi POSTED sebelum awal periode; -
income/expense periode hanya transaksi POSTED dalam rentang waktu; -
closing balance = opening + income - expense.

Perjelas aturan timezone dan batas tanggal menggunakan timezone
organisasi.

## 6. Idempotency dan concurrency

-   API transaksi menerima `Idempotency-Key`.
-   Webhook dideduplikasi dengan unique
    `(instanceId, externalMessageId)`.
-   Konfirmasi draft harus atomik: satu draft hanya boleh diposting
    sekali.
-   Reversal harus dikunci/diuji agar satu transaksi tidak mendapatkan
    reversal penuh lebih dari satu kali.
-   Tangani unique conflict dan serialization conflict secara eksplisit.
-   Job queue harus aman untuk retry; handler harus idempotent.

## 7. Audit

Audit minimal mencatat: - organizationId - actor type dan actor ID bila
ada - action - entity type dan entity ID - metadata perubahan yang
aman - request/correlation ID - timestamp

Jangan menyimpan password, API key, token konfirmasi, atau secret di
audit metadata. Batasi akses baca audit dan jangan menyediakan operasi
edit/delete audit untuk pengguna biasa.

## 8. Deployment topology

Minimum: - Next.js web/API process. - PostgreSQL. - Redis. - Worker
process terpisah. - Evolution API (bisa external atau self-hosted). -
Persistent storage untuk attachment bila fitur attachment diaktifkan.

Sediakan health check, structured logs, backup PostgreSQL, dan
dokumentasi restore sebelum produksi.
