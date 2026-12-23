# 04 --- API Contract

## 1. Konvensi

Base path: `/api/v1`

-   JSON request/response.
-   Session/token authentication.
-   Semua endpoint organisasi menggunakan `/organizations/:orgId`.
-   Server memvalidasi membership dan permission untuk setiap request.
-   Nominal uang dikirim sebagai string decimal.
-   Timestamp ISO 8601 dengan offset atau UTC.
-   Pagination menggunakan `limit` dan `cursor` atau `page`; pilih satu
    konvensi dan terapkan konsisten.
-   Mutasi transaksi menerima `Idempotency-Key`.

Format response sukses:

``` json
{
  "success": true,
  "data": {}
}
```

Format error:

``` json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Anda tidak memiliki izin untuk operasi ini."
  }
}
```

## 2. Endpoint utama

### Auth dan organisasi

  Method   Path                                      Keterangan
  -------- ----------------------------------------- ------------------------
  GET      `/me`                                     Profil dan memberships
  GET      `/organizations`                          Organisasi user
  POST     `/organizations`                          Buat organisasi
  GET      `/organizations/:orgId`                   Detail organisasi
  GET      `/organizations/:orgId/members`           Daftar anggota
  POST     `/organizations/:orgId/invitations`       Undang anggota
  PATCH    `/organizations/:orgId/members/:userId`   Ubah role/status

### Financial

  --------------------------------------------------------------------------------------------------
  Method                  Path                                               Keterangan
  ----------------------- -------------------------------------------------- -----------------------
  GET/POST                `/organizations/:orgId/accounts`                   Daftar/buat rekening

  PATCH                   `/organizations/:orgId/accounts/:id`               Ubah rekening

  GET/POST                `/organizations/:orgId/categories`                 Daftar/buat kategori

  PATCH                   `/organizations/:orgId/categories/:id`             Ubah kategori

  GET/POST                `/organizations/:orgId/transactions`               Daftar/buat transaksi

  GET                     `/organizations/:orgId/transactions/:id`           Detail transaksi

  PATCH                   `/organizations/:orgId/transactions/:id`           Ubah metadata yang
                                                                             diizinkan

  POST                    `/organizations/:orgId/transactions/:id/void`      Void

  POST                    `/organizations/:orgId/transactions/:id/reverse`   Reversal penuh
  --------------------------------------------------------------------------------------------------

### Dashboard dan laporan

  Method   Path                                         Keterangan
  -------- -------------------------------------------- -------------------
  GET      `/organizations/:orgId/dashboard`            Ringkasan
  GET      `/organizations/:orgId/reports/summary`      Ringkasan periode
  GET      `/organizations/:orgId/reports/cashflow`     Cashflow
  GET      `/organizations/:orgId/reports/categories`   Rekap kategori
  GET      `/organizations/:orgId/reports/daily`        Rekap harian
  GET      `/organizations/:orgId/reports/monthly`      Rekap bulanan

### Workflow/settings

  --------------------------------------------------------------------------------------------------
  Method                  Path                                               Keterangan
  ----------------------- -------------------------------------------------- -----------------------
  GET                     `/organizations/:orgId/settings`                   Pengaturan

  GET/POST                `/organizations/:orgId/workflows`                  Daftar/buat workflow

  GET                     `/organizations/:orgId/workflows/:id`              Detail

  PUT                     `/organizations/:orgId/workflows/:id/draft`        Simpan draft

  POST                    `/organizations/:orgId/workflows/:id/publish`      Validasi dan publish

  GET                     `/organizations/:orgId/workflows/:id/executions`   Riwayat execution
  --------------------------------------------------------------------------------------------------

Webhook Evolution berada di luar prefix organisasi karena tenant
ditentukan dari instance yang telah terdaftar:
`POST /api/webhooks/evolution/:instanceName/:webhookToken`

## 3. Create transaction

Request:

``` http
POST /api/v1/organizations/{orgId}/transactions
Idempotency-Key: tx-client-generated-unique-key
Content-Type: application/json
```

``` json
{
  "accountId": "uuid",
  "categoryId": "uuid",
  "type": "INCOME",
  "amount": "150000.00",
  "description": "Iuran anggota",
  "occurredAt": "2026-11-06T08:30:00+07:00"
}
```

Server menentukan `createdByUserId` dari session, bukan dari body.
Server menentukan `source: WEB`, bukan dari input bebas user.

Response:

``` json
{
  "success": true,
  "data": {
    "transaction": {
      "id": "uuid",
      "type": "INCOME",
      "amount": "150000.00",
      "status": "POSTED",
      "description": "Iuran anggota",
      "source": "WEB",
      "occurredAt": "2026-11-06T01:30:00.000Z"
    },
    "balance": {
      "accountId": "uuid",
      "amount": "1150000.00",
      "currency": "IDR"
    }
  }
}
```

## 4. Void transaction

Request:

``` http
POST /api/v1/organizations/{orgId}/transactions/{transactionId}/void
```

``` json
{
  "reason": "Nominal transaksi salah"
}
```

Response:

``` json
{
  "success": true,
  "data": {
    "transactionId": "uuid",
    "status": "VOIDED",
    "voidReason": "Nominal transaksi salah",
    "voidedAt": "2026-11-06T02:00:00.000Z"
  }
}
```

Void hanya berhasil jika transaksi masih POSTED dan aktor memiliki
permission.

## 5. Reverse transaction

Request:

``` http
POST /api/v1/organizations/{orgId}/transactions/{transactionId}/reverse
```

``` json
{
  "reason": "Koreksi transaksi yang salah"
}
```

Response minimal memuat transaksi reversal baru, referensi transaksi
asal, nominal, tipe berlawanan, dan status POSTED. Operasi harus atomik
dan hanya boleh berhasil satu kali untuk reversal penuh.

## 6. Report summary

Request:

``` http
GET /api/v1/organizations/{orgId}/reports/summary?from=2026-11-01&to=2026-11-30
```

Response:

``` json
{
  "success": true,
  "data": {
    "period": {
      "from": "2026-11-01",
      "to": "2026-11-30",
      "timezone": "Asia/Jakarta"
    },
    "openingBalance": "1000000.00",
    "totalIncome": "2500000.00",
    "totalExpense": "750000.00",
    "closingBalance": "2750000.00",
    "currency": "IDR"
  }
}
```

## 7. Error code minimum

-   `UNAUTHENTICATED`
-   `FORBIDDEN`
-   `ORGANIZATION_NOT_FOUND`
-   `RESOURCE_NOT_FOUND`
-   `VALIDATION_ERROR`
-   `INSUFFICIENT_PERMISSION`
-   `IDEMPOTENCY_CONFLICT`
-   `TRANSACTION_ALREADY_VOIDED`
-   `TRANSACTION_ALREADY_REVERSED`
-   `DRAFT_EXPIRED`
-   `DRAFT_ALREADY_CONFIRMED`
-   `RATE_LIMITED`
-   `INTERNAL_ERROR`

Jangan membocorkan apakah resource organisasi lain ada atau tidak;
gunakan response yang tidak mengungkap data tenant lain.
