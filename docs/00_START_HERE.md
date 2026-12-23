# Kas Manager --- Agent Handoff Pack

> Dokumen eksekusi untuk AI coding agent. Bahasa proyek: Indonesia.
> Status: blueprint v1, belum seluruh keputusan produk dikunci.

## Tujuan

Bangun aplikasi manajemen kas organisasi dengan dua kanal yang
menggunakan satu sumber data dan satu business logic:

1.  Website: dashboard, transaksi, saldo, laporan, anggota, kategori,
    rekening, pengaturan.
2.  WhatsApp: pencatatan pemasukan/pengeluaran, cek saldo, dan rekap
    melalui Evolution API.

**Aturan arsitektur yang tidak boleh dilanggar:** website dan WhatsApp
harus menggunakan `TransactionService` dan domain service yang sama.
Jangan membuat implementasi pencatatan keuangan terpisah untuk
masing-masing kanal.

## Urutan membaca

1.  `01_PRODUCT_REQUIREMENTS.md`
2.  `02_ARCHITECTURE.md`
3.  `03_DATABASE_AND_MIGRATIONS.md`
4.  `04_API_CONTRACT.md`
5.  `05_WHATSAPP_EVOLUTION.md`
6.  `06_WORKFLOW_ENGINE.md`
7.  `07_IMPLEMENTATION_PLAN.md`
8.  `08_AGENT_EXECUTION_RULES.md`

## Keputusan yang sudah ditetapkan

-   Domain produk: kas organisasi.
-   Multi-tenant: data dipisahkan per organisasi.
-   Multi-user: satu organisasi dapat memiliki banyak anggota.
-   RBAC awal: `OWNER`, `ADMIN`, `TREASURER`, `VIEWER`.
-   WhatsApp provider: Evolution API.
-   Website dan WhatsApp menggunakan satu Transaction Service.
-   Saldo dihitung dari opening balance dan transaksi berstatus
    `POSTED`.
-   `VOIDED` tidak memengaruhi saldo.
-   Pembatalan dan koreksi harus memiliki audit trail.
-   Workflow editor menggunakan React Flow (`@xyflow/react`); eksekusi
    workflow berjalan di server.
-   Nominal uang menggunakan decimal, bukan JavaScript floating point.

## Aturan penting untuk agent

-   Jangan mengarang keputusan yang belum disetujui. Catat sebagai
    `OPEN DECISION`.
-   Sebelum mengubah struktur proyek yang sudah ada, periksa repository,
    package manager, dan konvensi yang sudah digunakan.
-   Jangan menimpa atau menghapus data produksi.
-   Buat migration yang dapat direview; jangan mengandalkan `db push`
    untuk deployment.
-   Implementasikan tenant scoping dan authorization di server, bukan
    hanya menyembunyikan tombol di UI.
-   Jangan menyimpan API key Evolution atau secret di client/browser.
-   Jangan membuat transaksi keuangan langsung dari webhook sebelum
    identitas, permission, validasi, dan konfirmasi terpenuhi.
-   Setiap milestone harus memiliki test dan ringkasan file yang
    dibuat/diubah.

## Definisi selesai minimum

Core dianggap layak dilanjutkan jika: - User organisasi A tidak bisa
membaca atau mengubah data organisasi B. - Perhitungan saldo
konsisten. - `VOIDED` tidak dihitung. - Reversal tercatat sebagai
transaksi baru yang terhubung dengan transaksi asal. - Pembuatan
transaksi dan audit log bersifat atomik. - Request duplikat tidak
membuat transaksi ganda. - Website dan jalur WhatsApp memanggil service
yang sama.
