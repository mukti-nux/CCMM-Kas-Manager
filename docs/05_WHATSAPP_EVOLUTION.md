# 05 --- WhatsApp Integration: Evolution API

## 1. Batas tanggung jawab

Evolution API menangani koneksi WhatsApp. Aplikasi Kas Manager menangani
identitas, permission, parsing, workflow, draft transaksi, konfirmasi,
dan pencatatan.

Buat provider adapter agar domain service tidak bergantung langsung pada
format payload Evolution API.

## 2. Komponen

-   Webhook route: menerima event dan memvalidasi endpoint token.
-   Payload normalizer: mengubah event provider ke internal DTO.
-   Message log: menyimpan event dan status proses.
-   BullMQ queue: menjalankan pemrosesan secara asynchronous.
-   WhatsApp worker: identity lookup, parsing, workflow, dan response.
-   Evolution client: mengirim pesan dan memeriksa status koneksi.

## 3. Internal DTO

``` ts
export type NormalizedWhatsAppMessage = {
  instanceName: string;
  externalMessageId: string;
  senderPhone: string;
  senderName?: string;
  text: string;
  fromMe: boolean;
  isGroup: boolean;
  messageType: string;
};
```

Normalisasi wajib dipisahkan dari domain logic. Payload asli dapat
disimpan sebagai JSON untuk debugging dengan redaction terhadap data
sensitif yang tidak diperlukan.

## 4. Webhook processing

1.  Terima event yang relevan, misalnya `MESSAGES_UPSERT`.
2.  Validasi instance dan token webhook.
3.  Parse dan normalisasi payload.
4.  Abaikan `fromMe` dan grup untuk scope awal, kecuali produk
    memutuskan lain.
5.  Insert message log dengan unique `(instanceId, externalMessageId)`.
6.  Jika duplicate, balas sukses tanpa enqueue ulang.
7.  Enqueue job dengan ID message log.
8.  Kembalikan 200/202 dengan cepat.
9.  Worker memproses event dan memperbarui status log.

Jangan menganggap semua pesan masuk berupa teks. Tangani tipe yang tidak
didukung dengan respons yang aman atau status IGNORED.

## 5. Identity dan organization resolution

-   Nomor telepon dinormalisasi ke E.164.
-   Cocokkan dengan `WhatsAppIdentity` yang terverifikasi.
-   Validasi `OrganizationMember.status = ACTIVE`.
-   Validasi role/permission untuk aksi yang diminta.
-   Jika satu nomor terkait beberapa organisasi, minta pemilihan
    organisasi.
-   Jangan mengidentifikasi user hanya berdasarkan nama profil WhatsApp.
-   Proses pesan konfirmasi hanya jika cocok dengan sesi/draft yang
    masih aktif dan token valid.

## 6. Parsing pesan

Contoh: - `masuk 500000 iuran anggota` - `keluar 75k konsumsi rapat` -
`saldo` - `rekap hari ini` - `rekap bulan ini`

Parser menghasilkan DTO tervalidasi:

``` ts
type ParsedTransactionCommand = {
  type: "INCOME" | "EXPENSE";
  amount: string;
  description: string;
};
```

Parsing bukan otorisasi. Setelah parsing tetap wajib memeriksa user,
organization, account, category, permission, dan batas nominal bila
kelak ditentukan.

Jika parser tidak yakin, jangan menebak; tanyakan klarifikasi. Jangan
mengubah input ambigu menjadi transaksi.

## 7. Draft dan konfirmasi

Flow: 1. Buat `TransactionDraft` berstatus PENDING dengan expiry. 2.
Kirim ringkasan jenis, nominal, kategori/rekening bila tersedia, dan
deskripsi. 3. Minta balasan konfirmasi yang terikat ke draft. 4. Saat
konfirmasi diterima, lakukan atomic compare-and-set: draft masih
PENDING, belum expired, token valid. 5. Panggil
`TransactionService.postFromDraft()`. 6. Buat transaksi dan audit dalam
satu DB transaction. 7. Tandai draft CONFIRMED dan tautkan posted
transaction. 8. Kirim notifikasi hasil setelah commit.

Jangan menggunakan jawaban `YA` generik sebagai satu-satunya bukti jika
user memiliki beberapa draft aktif. Gunakan session state atau
confirmation token yang terikat pada draft.

## 8. Provider adapter

``` ts
export interface WhatsAppProvider {
  sendText(
    instanceName: string,
    phoneNumber: string,
    text: string
  ): Promise<void>;

  getConnectionStatus(
    instanceName: string
  ): Promise<string>;
}
```

Implementasikan `EvolutionApiProvider` di layer integration. API key
hanya berada di server. Path dan payload request harus mengikuti versi
Evolution API yang benar-benar dipasang; verifikasi dokumentasi versi
tersebut sebelum implementasi final.

## 9. Reliability dan security

-   HTTPS.
-   Webhook token acak dan disimpan hash.
-   API key tidak pernah dikirim ke browser/log.
-   Idempotency pada event dan job.
-   Retry dengan exponential backoff untuk kegagalan sementara.
-   Dead-letter/failure state untuk job yang gagal permanen.
-   Rate limit per nomor/instance.
-   Batasi panjang pesan dan ukuran payload.
-   Jangan menjalankan SQL atau kode dari pesan pengguna.
-   Log correlation ID, bukan secret.
-   Admin notification number dan user identity adalah konsep terpisah.
