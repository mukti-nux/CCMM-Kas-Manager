# 01 --- Product Requirements

## 1. Ringkasan produk

Kas Manager adalah aplikasi pencatatan dan pelaporan keuangan untuk
organisasi. Produk menyediakan website dan WhatsApp sebagai dua
interface dari satu backend.

## 2. Pengguna dan organisasi

-   Satu user dapat menjadi anggota beberapa organisasi.
-   Satu organisasi dapat memiliki banyak user.
-   Role melekat pada membership user di organisasi, bukan pada akun
    global.
-   Semua data keuangan harus mempunyai `organizationId`.
-   Pemilihan organisasi aktif harus eksplisit ketika user memiliki
    lebih dari satu organisasi.

### Role awal

  Kapabilitas                             OWNER   ADMIN   TREASURER   VIEWER
  ------------------------------------- ------- ------- ----------- --------
  Melihat dashboard/transaksi/laporan        Ya      Ya          Ya       Ya
  Membuat transaksi                          Ya      Ya          Ya    Tidak
  Mengubah metadata transaksi                Ya      Ya          Ya    Tidak
  Void/reversal                              Ya      Ya          Ya    Tidak
  Mengelola rekening/kategori                Ya      Ya        Ya\*    Tidak
  Mengelola anggota dan role                 Ya      Ya       Tidak    Tidak
  Pengaturan organisasi/WhatsApp             Ya      Ya       Tidak    Tidak
  Mengelola workflow                         Ya      Ya       Tidak    Tidak
  Melihat audit log                          Ya      Ya       Tidak    Tidak

`*` Matriks ini adalah default usulan. Jadikan permission mapping
terpusat agar mudah diubah setelah keputusan final.

## 3. Fitur website

### Dashboard

-   Saldo per rekening dan total saldo organisasi.
-   Total pemasukan dan pengeluaran pada periode terpilih.
-   Grafik cashflow.
-   Ringkasan pengeluaran per kategori.
-   Transaksi terbaru.

### Transaksi

-   Tambah pemasukan/pengeluaran.
-   Daftar, detail, filter, pencarian, pagination.
-   Metadata transaksi: rekening, kategori, deskripsi, tanggal kejadian,
    pencatat, sumber.
-   Void dengan alasan.
-   Reversal dengan alasan dan referensi ke transaksi asal.
-   Lampiran bukti transaksi dapat menjadi fitur tahap berikutnya.

### Rekening dan kategori

-   CRUD rekening kas/bank.
-   Opening balance dan tanggal awal saldo.
-   Kategori pemasukan dan pengeluaran dipisah berdasarkan tipe.
-   Rekening/kategori yang sudah dipakai transaksi tidak dihapus secara
    fisik; nonaktifkan.

### Laporan

-   Rekap harian dan bulanan.
-   Filter periode, rekening, tipe, kategori.
-   Ekspor CSV.
-   PDF dapat menjadi tahap lanjutan.

### Pengaturan

-   Profil organisasi, mata uang, timezone.
-   Anggota dan role.
-   Konfigurasi Evolution API.
-   Pengaturan nomor WhatsApp admin/notifikasi.
-   Workflow builder.
-   Import/export CSV.
-   Audit log.

## 4. Fitur WhatsApp

Perintah dasar yang direncanakan: - `masuk 500000 iuran anggota` -
`keluar 75000 beli konsumsi` - `saldo` - `rekap hari ini` -
`rekap bulan ini`

Parser dapat mengenali nominal ringkas seperti `50k`, `1jt`, tetapi
hasil parse harus ditampilkan dan dikonfirmasi sebelum diposting.

Alur pencatatan: 1. Terima pesan. 2. Identifikasi instance dan nomor
pengirim. 3. Cocokkan nomor dengan identitas WA terverifikasi. 4.
Tentukan organisasi aktif; jika ambigu, minta user memilih. 5. Periksa
membership dan permission. 6. Parse dan validasi isi transaksi. 7. Buat
`TransactionDraft`. 8. Tampilkan ringkasan dan minta konfirmasi. 9.
Setelah konfirmasi valid, panggil `TransactionService`. 10. Kirim hasil
dan catat audit.

Nomor admin untuk notifikasi boleh berbeda dari nomor pengguna. Jangan
menganggap admin organisasi sama dengan pemilik instance WA.

## 5. Aturan keuangan

-   `amount` harus lebih besar dari nol.
-   Tipe transaksi: `INCOME` atau `EXPENSE`.
-   Status transaksi: `POSTED` atau `VOIDED`.
-   Hanya `POSTED` yang memengaruhi saldo.
-   Jangan menghapus transaksi keuangan secara permanen melalui UI.
-   `VOIDED` wajib memiliki alasan, waktu, dan aktor pembatalan.
-   Reversal penuh membuat transaksi baru dengan tipe berlawanan dan
    referensi transaksi asal. Transaksi asal tetap `POSTED`.
-   Edit transaksi `POSTED` dibatasi pada metadata yang disetujui;
    perubahan nominal/tipe/rekening harus melalui void/reversal dan
    pencatatan baru.
-   Transfer antar rekening belum termasuk scope v1; jangan
    memodelkannya sebagai income/expense tanpa keputusan produk.

## 6. Di luar scope v1

-   Multi-currency dalam satu organisasi.
-   Transfer antar rekening.
-   Reversal sebagian.
-   Akuntansi double-entry penuh.
-   Integrasi bank otomatis.
-   Arbitrary JavaScript di workflow.
-   Aplikasi mobile native.

## 7. Acceptance criteria

1.  Website dapat membuat transaksi dan melihat saldo terbaru.
2.  WhatsApp dapat membuat transaksi melalui draft + konfirmasi.
3.  Kedua kanal menggunakan service yang sama.
4.  Data organisasi terisolasi.
5.  Role membatasi operasi pada server.
6.  Laporan hanya menghitung transaksi `POSTED`.
7.  Duplikasi webhook/API tidak membuat transaksi ganda.
8.  Perubahan keuangan memiliki audit trail.
