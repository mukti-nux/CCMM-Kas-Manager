# Spesifikasi Fitur Baru — Wave 2 (Tahap 1 & Tahap 2)

> **Status:** Disetujui melalui `/grill-me` (24 Desember 2026)
> **Urutan eksekusi:** **Tahap 1 selesai & teruji → baru lanjut Tahap 2 (Clerk)**

---

## Ringkasan Keputusan yang Sudah Dikunci

1. **Reset Database (Tahap 1):** Per **organisasi aktif** (bukan seluruh database), menyisakan akun `OWNER` dan record organisasi, menghapus file R2 milik organisasi tersebut (default aktif), dengan 3 pengaman (`OWNER` only, verifikasi password ulang, frasa konfirmasi `RESET <slug-org>`, tombol backup CSV sebelum reset), serta mencatat 1 entri `AuditLog` (`DATABASE_RESET`).
2. **Kustomisasi User & Member (Tahap 1):**
   - Profil pribadi user (`/profile`): Nama, Foto Profil (Cloudflare R2), Nomor HP, Jabatan/Posisi, Bio singkat.
   - Kustomisasi oleh `OWNER`/`ADMIN` di `OrganizationMember`: `displayTitle`, `division`, `role`, `status`.
   - Foto profil & nama tampil di daftar anggota, tabel transaksi ("dicatat oleh"), dan audit log.
3. **Branding Organisasi (Tahap 1):** Di `/settings` (`OWNER`/`ADMIN` only), dapat mengubah **Nama Organisasi**, upload **Logo Organisasi** (R2), dan **Favicon** (R2, fallback otomatis ke Logo jika kosong). Disajikan via endpoint proxy aman tanpa membuka bucket R2 ke publik.
4. **Pengeluaran By Event & Foto Nota/Barang (Tahap 1):**
   - Model `Event` (`name`, `description`, `startDate`, `endDate`, `budget` opsional, `status`: `ACTIVE | COMPLETED | ARCHIVED`).
   - Field opsional baru di `CashTransaction`: `eventId`, `quantity` (`DECIMAL(12,3)`), `unit`.
   - Model `TransactionAttachment` (`kind`: `RECEIPT | ITEM`, multi-file per transaksi).
   - Total pengeluaran Event selalu dihitung dinamis dari transaksi `POSTED` via `decimal.js`.
5. **Link Share & Laporan Belanja Publik `/share/[code]` (Tahap 1):**
   - Model `PublicReportLink` dengan **kode pendek custom** (`4–32` karakter, huruf kecil/angka/`-`, unik global, disimpan hash SHA-256 + prefix/label tampilan untuk admin).
   - Dilindungi **rate limiting**, `isActive` (revoke kapan saja), dan `expiresAt` opsional.
   - Tanpa login: menampilkan header org/logo/Event, tabel item (deskripsi, qty/satuan, nominal, sumber dana, kategori, tanggal), galeri & lightbox Foto Nota + Foto Barang (downloadable), **Total Pengeluaran** di bawah (+ sisa budget bila ada), tombol **Download CSV**, dan **Cetak / Save as PDF**.
6. **S3-Compatible Object Storage — SeaweedFS (Tahap 1 — TERINTEGRASI):**
   - Menggunakan **`@aws-sdk/client-s3`** di [src/lib/storage.ts](../src/lib/storage.ts) dengan `forcePathStyle: true` default agar kompatibel penuh dengan **SeaweedFS S3 Gateway** (serta tetap mendukung MinIO, AWS S3, atau Cloudflare R2).
   - Bucket **private**; semua akses dashboard dan laporan publik melalui endpoint proxy aman `/api/public/share/[code]/attachments/[id]` & `/api/v1/.../attachments/[id]` (menghindari masalah CORS dan URL bucket terbuka).
   - Batas: **5 MB/file**, MIME: `image/jpeg`, `image/png`, `image/webp`, dan `application/pdf` (khusus `RECEIPT`).
   - Env: `S3_ENDPOINT`, `S3_REGION` (default `us-east-1`), `S3_FORCE_PATH_STYLE` (default `true`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_NAME`. Jika env belum diisi, upload mengembalikan `503 STORAGE_NOT_CONFIGURED`.
7. **Migrasi Auth ke Clerk (Tahap 2 — setelah Tahap 1 hijau):**
   - Swap adapter di `src/modules/auth/auth-adapter.ts` + webhook Svix sync ke `User.clerkUserId` + integrasi re-auth Clerk untuk Reset Database.

---

## Rancangan Perubahan Schema Prisma (`0002_events_branding_r2`)

### Model yang Diperbarui
- **`User`**:
  - `avatarStorageKey String?`
  - `phone String?`
  - `jobTitle String?`
  - `bio String?`
- **`Organization`**:
  - `logoStorageKey String?`
  - `faviconStorageKey String?`
- **`OrganizationMember`**:
  - `displayTitle String?`
  - `division String?`
- **`CashTransaction`**:
  - `eventId String? @db.Uuid` (composite FK `(organizationId, eventId)` → `Event(organizationId, id)`)
  - `quantity Decimal? @db.Decimal(12, 3)`
  - `unit String?`

### Model Baru
- **`Event`**
  - `id UUID PK`, `organizationId UUID`, `name`, `description?`, `startDate?`, `endDate?`, `budget Decimal(18,2)?`, `status EventStatus (ACTIVE|COMPLETED|ARCHIVED)`, `createdByUserId`, `createdAt`, `updatedAt`
  - `@@unique([organizationId, id])`
- **`TransactionAttachment`**
  - `id UUID PK`, `organizationId UUID`, `transactionId UUID`, `kind AttachmentKind (RECEIPT|ITEM)`, `storageKey`, `originalName`, `mimeType`, `sizeBytes Int`, `uploadedByUserId`, `createdAt`
  - Composite FK `(organizationId, transactionId)` → `CashTransaction(organizationId, id)`
- **`PublicReportLink`**
  - `id UUID PK`, `organizationId UUID`, `title`, `codeHash String @unique`, `codeDisplay String` (untuk admin melihat kode yang sedang aktif), `scope PublicReportScope (EVENT|DATE_RANGE)`, `eventId String? @db.Uuid`, `fromDate DateTime?`, `toDate DateTime?`, `isActive Boolean @default(true)`, `expiresAt DateTime?`, `createdByUserId`, `createdAt`, `revokedAt DateTime?`

### SQL Check Constraints Tambahan
- `CashTransaction.quantity IS NULL OR quantity > 0`
- `Event.budget IS NULL OR budget >= 0`
- `TransactionAttachment.sizeBytes > 0 AND sizeBytes <= 5242880`

---

## Kontrak Endpoint Baru

### Storage / Cloudflare R2
- Helper server: `src/lib/r2.ts` (menggunakan `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`).
- Jika env R2 belum diisi, endpoint upload mengembalikan `AppError` yang jelas (`503` / pesan konfigurasi R2 belum diisi), sementara halaman & fitur non-upload tetap berjalan normal.

### Reset Database
- `POST /api/v1/organizations/[orgId]/reset`
  - Khusus role `OWNER`.
  - Validasi `password` ulang (Tahap 1 lokal; Tahap 2 re-auth Clerk) + `confirmPhrase === "RESET " + org.slug`.
  - Opsi `deleteR2Files` (default `true`).
  - Atomik dalam `prisma.$transaction`: hapus data operasional org, sisakan `OWNER` aktif + record `Organization`, lalu tulis 1 `AuditLog` (`DATABASE_RESET`).

### Profil User & Kustomisasi Member
- `GET/PATCH /api/v1/me/profile`
- `POST /api/v1/me/avatar` (upload via R2)
- `GET /api/v1/me/avatar` (proxy/presigned read)
- Perbarui `PATCH /api/v1/organizations/[orgId]/members/[userId]` untuk menerima `displayTitle` & `division`.

### Branding Organisasi
- `PATCH /api/v1/organizations/[orgId]/settings` (update `name`, `currency`, `timezone`)
- `POST /api/v1/organizations/[orgId]/branding/logo` & `/favicon`
- `GET /api/public/branding/logo?org=<slug>` & `/api/public/branding/favicon?org=<slug>` (proxy read aman)

### Events & Foto Nota/Barang
- `GET/POST /api/v1/organizations/[orgId]/events`
- `GET/PATCH /api/v1/organizations/[orgId]/events/[id]` (ringkasan total pengeluaran `POSTED`, sisa budget, daftar transaksi & lampiran)
- `POST /api/v1/organizations/[orgId]/transactions/[id]/attachments` (`kind: RECEIPT | ITEM`)
- `GET /api/v1/organizations/[orgId]/transactions/[id]/attachments/[attachmentId]` (presigned/proxy read)
- `DELETE /api/v1/organizations/[orgId]/transactions/[id]/attachments/[attachmentId]` (hapus file lampiran saja — transaksi tetap tidak pernah hard-delete)

### Public Share Report (Tanpa Login)
- `GET/POST /api/v1/organizations/[orgId]/share-links`
- `PATCH /api/v1/organizations/[orgId]/share-links/[id]` (toggle `isActive` / ubah `expiresAt`)
- `GET /api/public/share/[code]` (rate-limited, cek `isActive` & `expiresAt`)
- `GET /api/public/share/[code]/export` (download CSV)
- `GET /api/public/share/[code]/attachments/[attachmentId]` (proxy file R2 hanya bila attachment milik transaksi dalam cakupan link share aktif)
- Halaman UI publik: `/share/[code]`

---

## Halaman UI Baru / Diperbarui (Tahap 1)

1. **`/profile`** — edit nama, foto profil (R2), nomor HP, jabatan, bio.
2. **`/events`** & **`/events/[id]`** — daftar Event, ringkasan anggaran vs realisasi `POSTED`, daftar item belanja + foto nota & barang, tombol **Bagikan Laporan** (buat kode share custom).
3. **`/share/[code]`** — halaman publik tanpa login (tema Hitam–Kuning rapi, print-friendly untuk PDF, galeri & download foto nota/barang, CSV download, total pengeluaran di bawah).
4. **`/transactions`** — tambah input opsional `Event`, `Jumlah (qty)`, `Satuan`, dan upload **Foto Nota** & **Foto Barang** + tampilkan thumbnail & avatar pencatat.
5. **`/members`** — form kustomisasi `displayTitle`, `division`, `role`, `status` oleh `OWNER`/`ADMIN` + tampilkan foto profil.
6. **`/settings`** — seksi **Branding Organisasi** (Nama, Logo, Favicon), seksi **Link Share Publik**, dan zona bahaya **Reset Database** (khusus `OWNER` dengan 3 pengaman).
7. **Layout & App Shell** — dinamis menampilkan Nama & Logo Organisasi + `<link rel="icon">` favicon dinamis.

---

## Test Gate Tahap 1 (Wajib Lulus Sebelum Lanjut ke Clerk)
- `pnpm db:format`, `pnpm db:validate`, `pnpm db:generate`, `pnpm exec prisma migrate deploy` berhasil ke Neon.
- Unit tests baru: validasi kode share, rate limiter, kalkulasi total Event (`decimal.js`), guard Reset Database (`OWNER` only + confirm phrase + password check), validasi file upload R2 (MIME & 5 MB).
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` hijau (`exit 0`).
- Verifikasi isolasi tenant: link share `/share/[code]` tidak pernah membocorkan transaksi/lampiran di luar cakupan Event/periode & organisasi tersebut.
