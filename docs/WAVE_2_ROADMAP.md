# Wave 2 Roadmap & Handoff Guide

> Dokumen ini menjelaskan apa saja yang akan dikerjakan pada **Wave 2** setelah fondasi Wave 1 (Milestone 0–4) selesai. Lihat progres saat ini di [PROJECT_STATUS.md](PROJECT_STATUS.md).

---

## Urutan Eksekusi yang Direkomendasikan

```text
Wave 2 Tahap 1 (Reset DB, Profil, Branding, Event, R2, Share Publik) → Wave 2 Tahap 2 (Clerk Auth) → Wave 2B (WhatsApp / Evolution API) → Wave 2C (Workflow Builder) → Wave 2D (Hardening & Release)
```

> **Catatan:** Spesifikasi lengkap **Tahap 1** (schema, endpoint, UI, keamanan R2, kode share custom, dan test gate) ada di [WAVE_2_FEATURES_SPEC.md](WAVE_2_FEATURES_SPEC.md). Setiap sub-fase wajib melalui *test gate* (`typecheck`, `lint`, `test`, `build`, + integration test) sebelum lanjut ke sub-fase berikutnya.

---

## Wave 2A — Migrasi Autentikasi ke Clerk

Auth saat ini sengaja diisolasi di `src/modules/auth/auth-adapter.ts` dan model `User` sudah memiliki kolom `clerkUserId` (nullable, unique) & `passwordHash` (nullable).

### Yang Dikerjakan
1. Install `@clerk/nextjs` dan tambahkan `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET` ke `.env.example` & `.env.local`.
2. Wrap root app dengan `<ClerkProvider>` di `src/app/layout.tsx` dan tambahkan `src/middleware.ts` untuk proteksi route `(app)` & `/api/v1/*`.
3. Ganti implementasi `getCurrentUser()` / `requireAuthenticatedUser()` di `src/modules/auth/auth-adapter.ts` agar membaca session Clerk (`auth()`) dan me-resolve record `User` internal via `clerkUserId`.
4. Buat endpoint webhook `POST /api/webhooks/clerk` (dengan verifikasi signature Svix) untuk sinkronisasi `user.created`, `user.updated`, dan `user.deleted` ke tabel `User`.
5. Bangun halaman `/login` dengan komponen Clerk `<SignIn />` (tema Hitam–Kuning) dan sediakan mekanisme mapping/linking untuk akun existing bila diperlukan.
6. Nonaktifkan Dev Quick Login (`ALLOW_DEV_LOGIN=false`) pada environment staging/production.
7. Pertahankan `requireTenantContext()` & `permissions.ts` — **jangan** pindahkan otorisasi RBAC/tenant ke Clerk metadata saja; membership di PostgreSQL tetap menjadi sumber kebenaran.

### Test Gate 2A
- User baru dari Clerk otomatis tersinkron ke tabel `User`.
- User tanpa `OrganizationMember` aktif tetap ditolak pada `/api/v1/organizations/:orgId/*`.
- Tidak ada regression pada 19 unit test core.

---

## Wave 2B — Milestone 5: Integrasi WhatsApp (Evolution API)

Mengikuti spesifikasi penuh di [05_WHATSAPP_EVOLUTION.md](../05_WHATSAPP_EVOLUTION.md).

### Yang Dikerjakan
1. **Migration Prisma baru (`0002_whatsapp`):**
   - `WhatsAppInstance` (1 instance per organisasi sesuai keputusan awal, `webhookTokenHash`)
   - `WhatsAppIdentity` (pemetaan nomor E.164 terverifikasi ke membership organisasi)
   - `WhatsAppMessageLog` (unique `(instanceId, externalMessageId)` untuk deduplikasi)
   - `WhatsAppConversationSession` (partial unique index 1 sesi `ACTIVE` per `(instanceId, phoneE164)`)
2. **Infrastructure Queue:**
   - Tambahkan Redis (mis. Upstash / managed Redis) + BullMQ.
   - Siapkan worker entrypoint di `src/worker/index.ts`.
3. **Provider Adapter & Webhook:**
   - `src/integrations/evolution/evolution-provider.ts` (API key hanya di server).
   - `POST /api/webhooks/evolution/[instanceName]/[webhookToken]`: validasi token hash, normalisasi payload ke `NormalizedWhatsAppMessage`, abaikan `fromMe` & grup (default v1), simpan log idempotent, enqueue job, balas 200/202 cepat.
4. **Worker Processing & Parser:**
   - Resolve nomor E.164 → `WhatsAppIdentity` → cek membership aktif & permission.
   - Jika nomor terkait beberapa organisasi, minta pemilihan organisasi.
   - Parser perintah: `masuk 500000 iuran anggota`, `keluar 75k konsumsi rapat`, `saldo`, `rekap hari ini`, `rekap bulan ini`.
5. **Draft & Konfirmasi Atomik:**
   - Buat `TransactionDraft` berstatus `PENDING` dengan expiry.
   - Kirim ringkasan ke WhatsApp dan minta konfirmasi terikat token/session.
   - Setelah konfirmasi valid, lakukan atomic compare-and-set lalu **panggil `TransactionService` yang sama** dengan Website.
6. **UI Pengaturan WhatsApp:**
   - Halaman pengaturan koneksi Evolution API, status koneksi, mapping nomor WA anggota, dan nomor admin notifikasi (terpisah dari user pencatat).

### Test Gate 2B
- Replay webhook / duplicate `(instanceId, externalMessageId)` tidak membuat job/transaksi ganda.
- Nomor tak terdaftar ditolak aman.
- Organisasi ambigu memicu pemilihan organisasi.
- Draft expired & konfirmasi ganda ditolak.
- Jalur Website dan WhatsApp memanggil `TransactionService` yang sama.

---

## Wave 2C — Milestone 6: Workflow Builder (`@xyflow/react`)

Mengikuti spesifikasi penuh di [06_WORKFLOW_ENGINE.md](../06_WORKFLOW_ENGINE.md).

### Yang Dikerjakan
1. **Migration Prisma baru (`0003_workflow`):**
   - `Workflow` (`DRAFT`, `ACTIVE`, `ARCHIVED`)
   - `WorkflowVersion` (snapshot immutable JSONB, partial unique index max 1 `PUBLISHED` per workflow)
   - `WorkflowExecution` (status, context, output, sanitized error, reference ke `workflowVersionId`)
2. **Engine & Node Registry (Server):**
   - Node tahap awal: `trigger.whatsapp`, `message.send`, `input.text`, `input.number`, `input.select`, `logic.condition`, `finance.get_balance`, `finance.get_report`, `finance.create_transaction_draft`, `finance.confirm_transaction`, `control.end`.
   - Graph validator + Zod schema per node (larang arbitrary JavaScript/`eval`/`Function`).
   - Variable interpolation whitelist (`user.name`, `organization.name`, `transaction.amount`, `balance.current`, dll.).
   - Persistent execution state untuk node yang menunggu input user.
3. **Editor UI:**
   - Install `@xyflow/react`.
   - Canvas, node palette, configuration panel, validate button, publish confirmation (disabled sebelum validasi server lulus), dan riwayat execution.

### Test Gate 2C
- Invalid graph ditolak saat validasi/publish.
- Versi `PUBLISHED` immutable.
- Workflow tidak bisa bypass RBAC atau `TransactionService`.

---

## Wave 2D — Milestone 7: Hardening, Fitur Pelengkap & Production Release

### Yang Dikerjakan
1. **Fitur Pelengkap Website:**
   - CSV Import dengan halaman preview & validasi (`ImportJob`, `ImportRowError`).
   - Lampiran bukti transaksi (`TransactionAttachment` + Neon Object Storage / S3-compatible).
   - Export PDF laporan (opsional sesuai kebutuhan).
2. **Code Cleanup:**
   - Bersihkan 2 warning ESLint di `src/components/ui.tsx:534`.
3. **Security & Reliability:**
   - Rate limiting pada endpoint login, API mutasi, dan webhook.
   - Verifikasi tidak ada secret di client bundle atau git history.
   - Gunakan Neon branch terpisah untuk `dev`/`staging`/`production`.
   - Uji backup & restore database Neon.
   - Structured logging + correlation ID + health check `/api/health`.
4. **Testing:**
   - Integration test database constraint langsung terhadap branch test Neon.
   - Playwright E2E untuk alur kritis (login, org switch, create/void/reverse transaksi, RBAC `VIEWER`, laporan).

---

## Open Decisions Sebelum Wave 2 Dimulai

Keputusan berikut perlu dikonfirmasi user sebelum Wave 2B/2C/2D dieksekusi:
1. **Hosting Redis & Worker BullMQ:** Upstash Redis + Railway/Fly/Render worker terpisah?
2. **Evolution API:** Self-hosted sendiri atau layanan external? Versi Evolution API mana yang dipakai (penting untuk format payload webhook)?
3. **Nomor WhatsApp:** 1 instance per organisasi sudah final, atau butuh multi-instance?
4. **Lampiran Bukti Transaksi:** Menggunakan Neon Object Storage atau provider S3 lain?
5. **Transfer Antar Rekening & Reversal Sebagian:** Tetap di luar scope Wave 2 atau masuk backlog?
6. **Clerk Plan & Domain Production:** Kapan migrasi Clerk diaktifkan dan domain production mana yang akan didaftarkan?

---

## Aturan Wajib untuk Agent / Developer Wave 2

1. Baca [PROJECT_STATUS.md](PROJECT_STATUS.md) dan `08_AGENT_EXECUTION_RULES.md` sebelum mengubah kode.
2. **Satu `TransactionService`:** Website, WhatsApp, dan Workflow wajib memanggil domain service yang sama.
3. **Tenant scoping & RBAC di server** untuk semua query dan background job.
4. **Tanpa floating point** untuk nominal uang (`DECIMAL(18,2)` + `decimal.js`).
5. **Tanpa hard delete** transaksi dan tanpa `eval`/arbitrary code di workflow.
6. Gunakan **`prisma migrate dev` / `prisma migrate deploy`** (jangan mengandalkan `db push` untuk deployment).
7. Jangan pernah mencetak isi `.env.local`, API key, token webhook, atau secret ke chat/log/commit.
8. Gunakan `pnpm` (di Windows PowerShell pakai `pnpm.cmd` jika `.ps1` diblokir).
