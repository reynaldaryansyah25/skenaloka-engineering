# Referensi API Engineering

[Beranda](../README.md) · [Arsitektur](arsitektur.md) · [Kontrak OpenAPI](../contracts/openapi.json)

Seluruh jalur di halaman ini relatif terhadap `/api/v1`. Gunakan alamat yang sesuai dengan instalasi.

| Akses | Alamat dasar |
|---|---|
| Docker Compose melalui Nginx | `http://127.0.0.1:8080/api/v1` |
| Uvicorn langsung | `http://127.0.0.1:8810/api/v1` |
| Dokumentasi interaktif Uvicorn | [Swagger UI](http://127.0.0.1:8810/docs) |

Server menerima `POST` dengan `Content-Type: application/json` dan ukuran maksimum 512 KiB. ID wave dan pesanan dikirim sebagai string. Parameter waktu bersatuan detik kecuali dinyatakan lain. Paket demo statis tidak menyediakan endpoint ini.

## Contoh permintaan

Jalankan contoh PowerShell berikut dari direktori utama saat Uvicorn aktif. Untuk Docker, ganti port 8810 dengan 8080.

### Memeriksa skenario tanpa menyimpan

```powershell
$api = 'http://127.0.0.1:8810/api/v1'
Invoke-RestMethod "$api/health" | Format-List
Invoke-RestMethod "$api/catalog?status=all&q=33871&limit=5" | Select-Object -ExpandProperty total
$scenario = @{
    waves = @('33871', '33168', '33169')
    picker_count = 3
    cart_capacity_units = 24
    strategy = 'two_opt'
    dispatch = 'batch'
    stock_policy = 'strict'
    release_interval_s = 0
    aisle_capacity = 1
    outbound_enabled = $false
} | ConvertTo-Json
$preview = Invoke-RestMethod -Uri "$api/shifts/preview" -Method Post -ContentType 'application/json' -Body $scenario
$preview | Format-List reason, plan_error
```

`plan_error` menunjukkan kendala penyusunan rencana. `reason` menjelaskan pembatasan prediksi. Contoh tiga wave di atas berada di luar profil prediksi satu wave, tetapi tetap dapat disimulasikan.

### Menjalankan dan membuka kembali shift

Permintaan berikut **menyimpan satu simulasi pribadi**. Gunakan variabel dari contoh sebelumnya.

```powershell
$result = Invoke-RestMethod -Uri "$api/shifts" -Method Post -ContentType 'application/json' -Body $scenario
$result.summary.kpis | Select-Object delivered_units, makespan_s, distance_source_units
$id = $result.summary.run_id
$replay = Invoke-RestMethod "$api/shifts/$id"
$replay.summary.kpis.delivered_units
```

Dengan katalog dan parameter bawaan, hasilnya 72 unit diserahkan, durasi 501 detik, dan jarak gabungan 9.026 satuan sumber. Gunakan `summary.run_id` untuk memuat rekaman yang sama. Mengirim `POST /shifts` lagi membuat rekaman baru.

### Memvalidasi CSV pilot

Kirim isi berkas dalam properti `content`. Server mengembalikan baris tervalidasi yang dapat digunakan pada properti `pilot` dalam permintaan shift.

```powershell
$csv = Get-Content -Raw -Encoding utf8 data/sample/pilot.csv
$body = @{ content = $csv } | ConvertTo-Json
$lines = Invoke-RestMethod -Uri "$api/pilot/validate" -Method Post -ContentType 'application/json' -Body $body
$lines.Count
```

## Daftar operasi

### Status, katalog, dan data lapangan

| Metode | Jalur | Fungsi |
|---|---|---|
| GET | `/health` | Memeriksa akses riwayat dan katalog, versi API, serta jumlah wave. |
| GET | `/status` | Membaca konfigurasi operasi, sampel, mode asisten, dan status kalender. |
| GET | `/diagnostics` | Membaca statistik proses API lokal. |
| GET | `/catalog` | Mencari wave dengan `q`, `status`, `offset`, dan `limit`. Filter awal `ready`. Gunakan `all` untuk menampilkan semua status. |
| GET | `/catalog/{number}` | Membuka satu wave dengan rincian tugas dan pesanan. |
| GET | `/orders/{order_id}` | Menelusuri SKU dan wave terkait pada katalog sumber. |
| GET | `/inventory` | Mencari stok pada snapshot menurut lokasi atau referensi. |
| POST | `/pilot/validate` | Memeriksa format CSV dan kecocokan tugas dengan katalog. |
| POST | `/pilot/reconcile` | Membandingkan skenario pilot dan peristiwa WMS menggunakan `scenario`, `content`, dan `tolerance_s` opsional. |

### Simulasi dan eksperimen

| Metode | Jalur | Fungsi |
|---|---|---|
| GET, POST | `/runs` | Membaca ringkasan terbaru atau menjalankan dan menyimpan simulasi sampel satu wave. |
| GET | `/runs/{run_id}` | Membuka replay satu wave. |
| GET | `/compare` | Membandingkan dua rekaman satu wave melalui `baseline_id` dan `alternative_id`. |
| POST | `/shifts/preview` | Memeriksa rencana dan kelayakan estimasi sebelum eksekusi. |
| GET, POST | `/shifts` | Membaca 20 shift aktif terbaru atau menjalankan dan menyimpan satu shift. |
| GET | `/shifts/{run_id}` | Membuka replay shift beserta laporan lengkap. |
| GET | `/shifts/{run_id}/orders/{order_id}` | Mendiagnosis pesanan pada hasil shift tertentu. |
| POST | `/shifts/sensitivity` | Menguji sensitivitas proses transfer. |
| POST | `/shifts/optimize` | Menguji dan menyimpan alternatif konfigurasi shift. |
| POST | `/shifts/compare/{policy}` | Membandingkan dan menyimpan hasil untuk satu kebijakan. |
| POST | `/studies/staffing` | Membandingkan jumlah picker dan biaya tanpa menyimpan shift. |
| POST | `/studies/risk` | Mengulang simulasi dengan variasi parameter tanpa menyimpan shift. |

Pilihan `policy` adalah `storage`, `release`, `staging`, `adaptive`, `schedule`, `disruption`, dan `transfer`. [ShiftRequest](../src/skenaloka_warehouse/contracts/shift.py) membatasi satu permintaan hingga 100 wave, 24 picker, dan 200 unit per troli. Daftar `outbound` mengatur arah ruas. Penanda `outbound_enabled` mengaktifkan proses setelah staging.

### Model dan asisten

| Metode | Jalur | Fungsi |
|---|---|---|
| GET | `/ml/picking` | Mengambil cakupan, nilai evaluasi, dan versi model. |
| GET | `/ml/picking/{number}` | Memperkirakan durasi satu wave yang memenuhi syarat. |
| POST | `/ml/picking/{number}/verify` | Menjalankan simulasi pembanding dan menyimpan replay verifikasi. |
| GET | `/forecast` | Memeriksa hasil evaluasi permintaan dan kelayakan kalender. |
| POST | `/agent/order-study` | Meninjau rencana investigasi atau menjalankan dan menyimpan alternatif bila `execute` aktif. |
| POST | `/assistant/prepare` | Meminta ringkasan tindakan dan tiket persetujuan. |
| POST | `/assistant` | Mengajukan pertanyaan atau menjalankan tindakan yang disetujui. |

Tindakan `experiment`, `test_recommendation`, dan `optimize_shift` melalui asisten memerlukan persetujuan. Setelah pengguna menyetujui ringkasan, kirim isi permintaan yang sama ke `/assistant` dengan tiket pada header `X-Confirmation`. Tiket berlaku satu kali selama 120 detik pada proses API yang menerbitkannya. Pertanyaan baca-saja tidak memerlukan tiket.

### Riwayat pribadi

| Metode | Jalur | Fungsi |
|---|---|---|
| GET, POST | `/library/{kind}` | Menelusuri atau mengubah nama, catatan, favorit, dan status arsip. Nilai `kind` adalah `runs` atau `shifts`. |
| GET, POST | `/library/bulk/{action}` | Meninjau atau menerapkan tindakan massal terhadap riwayat wave dan shift. |

Gunakan `archived=true` untuk membaca sampah. `archive_all` memindahkan riwayat aktif ke sampah, sedangkan `empty_trash` menghapus isinya secara permanen. Sebelum perubahan massal, `GET` mengembalikan jumlah rekaman, jumlah favorit, dan `revision`. Setelah konfirmasi pengguna, `POST` memerlukan `revision` yang sama serta `confirm` bernilai `true`. Jika riwayat berubah, ulangi pratinjau. Berkas demo tidak ikut dalam pemilihan.

## Menangani kegagalan

| HTTP | Pemeriksaan |
|---|---|
| 403 | Periksa asal permintaan. Server menolak permintaan browser yang ditandai lintas situs. |
| 404 | Periksa ID dan apakah rekaman masih aktif atau telah dipindahkan ke sampah. |
| 409 | Baca `detail` untuk konflik stok, rute, kondisi pembanding, tiket, atau revisi riwayat. |
| 413, 415 | Periksa ukuran isi dan tipe media JSON. |
| 422 | Periksa tipe data, batas parameter, dan format CSV. |
| 503 | Periksa ketersediaan penyedia model. Diagnosis dan simulasi lokal tetap dapat digunakan. |

[Kontrak OpenAPI](../contracts/openapi.json) memuat skema setiap respons. Gunakan kontrak ini untuk membuat klien atau memeriksa perubahan kompatibilitas.
