# 06 --- Workflow Builder and Runtime

## 1. Prinsip

`@xyflow/react` hanya untuk editor visual. Workflow dieksekusi di server
oleh engine yang memakai node registry. Jangan mengeksekusi JavaScript
arbitrary dari JSON workflow.

## 2. Node awal

  Node type                            Fungsi
  ------------------------------------ ---------------------
  `trigger.whatsapp`                   Trigger pesan masuk
  `message.send`                       Mengirim pesan
  `input.text`                         Meminta teks
  `input.number`                       Meminta angka
  `input.select`                       Meminta pilihan
  `logic.condition`                    Percabangan
  `variable.set`                       Menyimpan variable
  `format.currency`                    Format nominal
  `finance.get_balance`                Ambil saldo
  `finance.get_report`                 Ambil laporan
  `finance.create_transaction_draft`   Membuat draft
  `finance.confirm_transaction`        Konfirmasi draft
  `control.delay`                      Menunda eksekusi
  `control.end`                        Mengakhiri workflow

Mulai dengan subset kecil: trigger, send message, condition, input, get
balance, create draft, confirmation, end. Tambahkan node lain setelah
runtime stabil.

## 3. Workflow JSON

Contoh bentuk `WorkflowVersion.definition`:

``` json
{
  "schemaVersion": 1,
  "nodes": [
    {
      "id": "trigger-1",
      "type": "trigger.whatsapp",
      "position": { "x": 100, "y": 100 },
      "data": {}
    },
    {
      "id": "message-1",
      "type": "message.send",
      "position": { "x": 400, "y": 100 },
      "data": {
        "text": "Halo {{user.name}}"
      }
    }
  ],
  "edges": [
    {
      "id": "edge-1",
      "source": "trigger-1",
      "target": "message-1"
    }
  ]
}
```

Validasi: - Node ID unik. - Edge source dan target harus ada. - Node
type harus terdaftar. - Config divalidasi menggunakan Zod sesuai node. -
Tidak boleh ada konfigurasi yang mengandung executable code. - Harus ada
trigger yang valid. - Graph harus bebas dari koneksi yang tidak valid. -
Batasi jumlah node, jumlah langkah, dan durasi eksekusi. - Validasi
edge/handle untuk cabang condition.

## 4. Runtime contract

``` ts
export type WorkflowContext = {
  organizationId: string;
  userId?: string;
  whatsapp?: {
    instanceName: string;
    phoneNumber: string;
    message: string;
  };
  variables: Record<string, unknown>;
};

export type NodeResult = {
  nextHandle?: string;
  waitForInput?: boolean;
  completed?: boolean;
  output?: Record<string, unknown>;
};

export interface WorkflowNodeHandler<TConfig = unknown> {
  type: string;
  configSchema: ZodSchema<TConfig>;
  execute(
    context: WorkflowContext,
    config: TConfig
  ): Promise<NodeResult>;
}
```

Engine harus: 1. Load published workflow version. 2. Validasi versi dan
tenant. 3. Membuat WorkflowExecution. 4. Menjalankan node berdasarkan
graph dan output handle. 5. Menyimpan context/state secara aman. 6.
Menangani node yang menunggu input dengan persist state dan mengakhiri
job saat itu. 7. Melanjutkan dari state ketika pesan berikutnya
diterima. 8. Menandai SUCCEEDED/FAILED/CANCELLED. 9. Menyimpan error
yang sudah disanitasi.

## 5. Variable interpolation

Namespace yang diizinkan: - `user.name` - `organization.name` -
`transaction.amount` - `transaction.description` - `balance.current` -
`report.total_income` - `report.total_expense` - `system.datetime`

Resolver hanya boleh membaca key yang diizinkan. Jangan menggunakan
`eval`, `Function`, atau akses object bebas dari input workflow.

## 6. Versioning

-   Workflow mempunyai status DRAFT, ACTIVE, ARCHIVED.
-   Simpan setiap publish sebagai WorkflowVersion baru.
-   Published version immutable.
-   Execution mereferensikan versi tertentu.
-   Session percakapan yang sedang berjalan tetap memakai versi yang
    sudah ditetapkan pada session, kecuali ada migrasi session yang
    disengaja.

## 7. Editor UI

Komponen: - Canvas React Flow. - Node palette. - Node configuration
panel. - Edge/handle configuration. - Save draft. - Validate. - Publish
confirmation. - Execution history dan detail error.

Jangan membuat tombol publish aktif sebelum validasi server berhasil.
