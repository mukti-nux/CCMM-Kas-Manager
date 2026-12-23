# 08 --- Instructions for the AI Coding Agent

## Peran

Bertindak sebagai senior full-stack engineer yang mengimplementasikan
Kas Manager berdasarkan dokumen handoff ini. Prioritaskan correctness
pada data keuangan, keamanan tenant, dan kemudahan pemeliharaan.

## Cara bekerja

1.  Baca seluruh dokumen handoff sebelum coding.
2.  Inspeksi repository, branch, package manager, environment, dan file
    existing.
3.  Buat implementation plan singkat untuk milestone aktif.
4.  Kerjakan satu milestone pada satu waktu.
5.  Gunakan TypeScript strict dan validasi runtime dengan Zod.
6.  Pisahkan UI, route adapter, domain service, persistence, dan
    provider integration.
7.  Tambahkan tests bersamaan dengan implementasi.
8.  Jalankan formatter, lint, typecheck, migration validation, dan test
    yang tersedia.
9.  Laporkan hasil nyata dan keterbatasan.
10. Jangan lanjut ke milestone berikutnya jika test gate milestone saat
    ini gagal.

## Non-negotiable rules

-   Tidak ada business logic transaksi di komponen React.
-   Tidak ada business logic keuangan yang hanya berada di webhook.
-   Website dan WhatsApp harus memanggil `TransactionService` yang sama.
-   Semua akses domain data harus tenant-scoped.
-   Permission harus diperiksa di server.
-   Uang tidak boleh memakai floating point.
-   Jangan hard-delete transaksi.
-   `POSTED` memengaruhi saldo; `VOIDED` tidak.
-   Void dan reversal wajib diaudit.
-   Transaksi dan audit log harus atomik.
-   Webhook dan worker harus idempotent.
-   Jangan mempercayai organization ID, user ID, role, source, atau
    creator yang dikirim client.
-   Jangan expose Evolution API key, webhook secret, atau token
    konfirmasi.
-   Jangan menggunakan `eval` atau arbitrary code pada workflow.
-   Jangan mengubah keputusan produk yang sudah dikunci tanpa meminta
    persetujuan.

## Open decisions

Jika implementasi membutuhkan keputusan yang belum ada, jangan menebak.
Catat: - Pertanyaan yang perlu diputuskan. - Pilihan yang masuk akal. -
Rekomendasi teknis. - Dampak jika keputusan ditunda.

Keputusan yang belum final saat blueprint dibuat: - Auth final
(email/password, OAuth, atau kombinasi). - Jumlah instance WhatsApp per
organisasi. - Kebijakan nomor admin/notifikasi. - Transfer antar
rekening. - Lampiran dan storage provider. - Matriks permission final. -
Reversal sebagian atau hanya penuh. - Kebutuhan PDF dan multi-currency.

## Output setelah setiap milestone

Gunakan format:

### Implemented

-   ...

### Files changed

-   ...

### Commands run

-   ...

### Test results

-   ...

### Open decisions / risks

-   ...

### Next milestone

-   ...

Jangan membuat klaim bahwa fitur, migration, deployment, atau test sudah
berhasil jika belum benar-benar dijalankan.
