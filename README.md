# CCMM Kas Manager

Aplikasi manajemen kas organisasi **multi-tenant** dan **multi-user** dengan satu sumber kebenaran bisnis (*single source of truth*) — dirancang untuk dua kanal (Website & WhatsApp via Evolution API pada Wave 2).

![License: MIT](https://img.shields.io/badge/License-MIT-FACC15.svg)
![Next.js](https://img.shields.io/badge/Next.js-15.5-09090B.svg)
![Prisma](https://img.shields.io/badge/Prisma-6.19-09090B.svg)
![Database](https://img.shields.io/badge/PostgreSQL-Neon-22C55E.svg)

> **Status saat ini:** **Wave 1 (Milestone 0–4) selesai & terverifikasi.**
> Lihat detail progres di [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) dan rencana lanjutan di [docs/WAVE_2_ROADMAP.md](docs/WAVE_2_ROADMAP.md).

---

## Fitur Utama (Wave 1 — Selesai)

- **Multi-Tenant & RBAC Server-Side:** Data dipisahkan per organisasi dengan composite foreign key PostgreSQL dan guard membership di server (`OWNER`, `ADMIN`, `TREASURER`, `VIEWER`).
- **Financial Core Akurat:** Semua nominal uang memakai `DECIMAL(18,2)` di PostgreSQL dan `decimal.js` di aplikasi (tanpa floating point JS). Saldo hanya menghitung transaksi `POSTED` (`VOIDED` dikecualikan).
- **Audit Trail & Tanpa Hard Delete:** Setiap pembuatan, edit metadata, **Void** (dengan alasan wajib), dan **Reversal penuh** tercatat atomik bersama `TransactionRevision` dan `AuditLog`.
- **Idempotency:** Pembuatan transaksi mendukung header `Idempotency-Key` dengan deteksi replay dan konflik payload.
- **UI Hitam–Kuning Tech:** Tipografi `Inter` + `JetBrains Mono` (`tabular-nums`) dengan halaman Login (+ Dev Quick Login), Dashboard KPI + grafik arus kas Recharts, Transaksi, Rekening, Kategori, Laporan (harian/bulanan/kategori + export CSV), Anggota, Audit Log, dan Pengaturan.
- **Siap Migrasi ke Clerk:** Auth lokal saat ini diisolasi di `src/modules/auth/auth-adapter.ts` dan kolom `User.clerkUserId` sudah tersedia di database.

---

## Tech Stack

| Layer | Teknologi |
| --- | --- |
| Web & API | Next.js 15.5 (App Router) + TypeScript 5.9 (`strict`) |
| UI & Styling | Tailwind CSS v4 + Lucide React + Recharts (`Inter` & `JetBrains Mono`) |
| Validation | Zod v4 |
| ORM & Database | Prisma 6.19 + **Neon PostgreSQL** |
| Money Math | `decimal.js` |
| Auth (Wave 1) | Local HMAC-SHA256 HTTP-only cookie + `bcryptjs` (target Wave 2: **Clerk**) |
| Testing | Vitest |
| Package Manager | `pnpm` |

---

## Struktur Proyek

```text
prisma/
  schema.prisma           # 14 model inti Milestone 1–4
  migrations/0001_init/   # Migration SQL + CHECK constraints + partial index
  seed.ts                 # Idempotent dev seed (2 org, 5 akun uji)
src/
  app/
    (app)/                # Halaman terproteksi: dashboard, transactions, accounts, categories, reports, members, audit-logs, settings
    api/v1/               # 22 REST route handlers sesuai 04_API_CONTRACT.md
    login/                # Login + Dev Quick Login
  components/             # UI primitives, app shell, org switcher, modal transaksi
  lib/                    # money.ts, errors.ts, api-response.ts, env.ts, db.ts, cn.ts
  modules/                # Domain services (auth, organizations, accounts, categories, transactions, balance, reports, audit)
tests/core/               # Unit tests Vitest
docs/                     # Status proyek & roadmap Wave 2
```

---

## Menjalankan Secara Lokal

### Prasyarat
- Node.js >= 20
- `pnpm`
- Project **Neon PostgreSQL** (sudah terhubung via `neon.ts` & `.neon`)

### Langkah Setup
```bash
# 1. Install dependencies
pnpm install

# 2. Siapkan environment variables (.env.local)
# Pastikan berisi:
#   DATABASE_URL=...           (pooled Neon URL)
#   DATABASE_URL_UNPOOLED=...  (direct Neon URL)
#   AUTH_SECRET=...            (minimal 16 karakter acak)
#   ALLOW_DEV_LOGIN=true       (khusus development)

# 3. Generate Prisma Client, deploy migration, dan seed data dev
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 4. Jalankan development server
pnpm dev
```
Buka `http://localhost:3000` (otomatis diarahkan ke `/login`).

> **Windows PowerShell:** Jika `pnpm.ps1` diblokir execution policy, gunakan `pnpm.cmd` atau jalankan lewat CMD.

### Akun Demo Lokal (`DEV ONLY`)
Password untuk seluruh akun demo: **`password123`**

| Organisasi | Email | Role |
| --- | --- | --- |
| CCMM Pusat (`ccmm-pusat`) | `owner@ccmm.local` | `OWNER` |
| CCMM Pusat (`ccmm-pusat`) | `admin@ccmm.local` | `ADMIN` |
| CCMM Pusat (`ccmm-pusat`) | `treasurer@ccmm.local` | `TREASURER` |
| CCMM Pusat (`ccmm-pusat`) | `viewer@ccmm.local` | `VIEWER` |
| CCMM Cabang Timur (`ccmm-cabang-timur`) | `cabang@ccmm.local` | `OWNER` (terisolasi dari Pusat) |

> Jangan pernah mengaktifkan `ALLOW_DEV_LOGIN=true` atau menyimpan akun demo di environment produksi.

---

## Scripts

```bash
pnpm dev           # Development server
pnpm build         # Production build
pnpm start         # Run production server
pnpm typecheck     # TypeScript check (tsc --noEmit)
pnpm lint          # ESLint
pnpm test          # Vitest unit tests
pnpm db:format     # Format schema Prisma
pnpm db:validate   # Validasi schema Prisma
pnpm db:generate   # Generate Prisma Client
pnpm db:migrate    # Jalankan migration Prisma
pnpm db:seed       # Seed data development (idempotent)
```

---

## Dokumentasi

- **Status & Progres Proyek:** [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md)
- **Roadmap Wave 2 (Clerk, WhatsApp, Workflow, Hardening):** [docs/WAVE_2_ROADMAP.md](docs/WAVE_2_ROADMAP.md)
- **Blueprint & Aturan Asli (00–08):** [INDEX.md](INDEX.md)

---

## Lisensi

Proyek ini dirilis di bawah [MIT License](LICENSE).
