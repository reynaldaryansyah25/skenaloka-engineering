# Pengoperasian dan pemeliharaan

[Beranda](../README.md) · [Arsitektur](arsitektur.md) · [Referensi API](api.md)

Contoh perintah menggunakan PowerShell dari direktori utama repositori. Gunakan Docker Compose untuk instalasi lokal lengkap. Untuk mengubah kode, gunakan Python dan Node.js secara langsung. Paket demonstrasi statis hanya memerlukan server HTTP setelah proses build selesai.

## Instalasi lokal dengan Docker

```powershell
docker compose up -d --build --wait
docker compose ps
Invoke-RestMethod 'http://127.0.0.1:8080/api/v1/health'
```

Buka [aplikasi](http://127.0.0.1:8080/). Respons sehat memuat `status` bernilai `ok` serta jumlah wave dalam katalog. Untuk melihat log, gunakan `docker compose logs --tail 100 engineering web`. Untuk menghentikan layanan sambil mempertahankan data, gunakan `docker compose stop`.

[Compose](../compose.yaml) mengikat port web ke alamat lokal. Riwayat berada di `/runs/engineering.sqlite3` dalam volume `engineering-runs`. Penghapusan volume, termasuk melalui `docker compose down -v`, akan menghapus riwayat tersebut.

## Lingkungan pengembangan

Versi acuan [CI](../.github/workflows/ci.yml) adalah Python 3.12 dan Node.js 24. [Paket Python](../pyproject.toml) mensyaratkan Python 3.11 atau lebih baru. Jalankan perintah berikut saat menyiapkan lingkungan pertama kali.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -c infrastructure/constraints.txt -e '.[test]'
python -m pip check
npm --prefix apps/web ci
```

Jalankan API dari direktori utama agar path relatif menuju katalog, model, dan sampel dapat ditemukan.

```powershell
python -m uvicorn --factory skenaloka_warehouse.api.main:create_app --host 127.0.0.1 --port 8810
```

Di terminal lain, jalankan aplikasi web.

```powershell
npm --prefix apps/web run dev -- --host 127.0.0.1
```

Buka alamat yang ditampilkan Vite. [Konfigurasi Vite](../apps/web/vite.config.ts) meneruskan `/api` ke `http://127.0.0.1:8810`. Periksa [Swagger UI](http://127.0.0.1:8810/docs) untuk menguji API secara langsung.

## Konfigurasi

Untuk Compose, gunakan [.env.example](../.env.example) sebagai acuan dan letakkan pengaturan lokal di `.env`. Pertahankan nilai yang sudah ada ketika menambahkan variabel. Jika Uvicorn dijalankan langsung, tetapkan variabel di lingkungan proses sebelum menjalankannya.

| Variabel | Fungsi |
|---|---|
| `SKENALOKA_DB` | Lokasi SQLite. Uvicorn langsung memakai `artifacts/engineering/runs.sqlite3` secara bawaan. Compose menetapkan path di volume. |
| `SKENALOKA_SAMPLE` | Direktori enam CSV untuk simulasi satu wave. Nilai awal `data/sample/wave_33871`. |
| `SKENALOKA_API_ORIGIN` | Tujuan proxy API pada server pengembangan dan pratinjau Vite. |
| `VITE_ENGINEERING_API_BASE` | Alamat dasar API yang dibaca aplikasi web saat build. Nilai awal `/api/v1`. Variabel ini terlihat oleh browser. |
| `SKENALOKA_FORECAST_DATA` | Berkas volume harian. Nilai awal `data/sample/daily_order_observations.csv`. |
| `SKENALOKA_CALENDAR_VERIFIED` | Penanda verifikasi kalender. Biarkan `0` sampai hari kosong ditelusuri dan kalender dikonfirmasi. |
| `SKENALOKA_BOOST` | Nilai `1` mengaktifkan pembanding LightGBM jika tersedia. Image backend menyertakan dependensi ini. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Mengaktifkan Gemini pada backend. Model bawaan `gemini-flash-lite-latest`. |
| `SKENALOKA_LLM_BASE_URL`, `SKENALOKA_LLM_MODEL`, `SKENALOKA_LLM_API_KEY` | Alternatif penyedia yang kompatibel. Konfigurasi Gemini diprioritaskan bila kuncinya terisi. |

Aplikasi membaca kunci dari proses backend. Jangan menggunakan awalan `VITE_` untuk kunci, menyertakan `.env` dalam paket, atau menyalin SQLite ke direktori publik. Konfigurasi tambahan di Compose perlu diteruskan ke layanan terkait melalui blok `environment`.

## Paket statis

```powershell
npm --prefix apps/web run build:demo
python -m http.server 4175 --bind 127.0.0.1 --directory apps/web/dist-demo
```

Buka [demo statis](http://127.0.0.1:4175/). Untuk distribusi, gunakan hanya isi `apps/web/dist-demo/`. Buka melalui HTTP agar pemuatan JSON dan model GLB berjalan. Perintah `npm --prefix apps/web run build` menghasilkan `apps/web/dist/` untuk penggunaan bersama API.

## Pengujian

Setelah mengaktifkan lingkungan Python, jalankan pemeriksaan berikut.

```powershell
python -m pytest
npm --prefix apps/web test
npm --prefix apps/web run build
npm --prefix apps/web run build:demo
```

Build TypeScript juga memeriksa variabel lokal, parameter yang tidak digunakan, dan kode yang tidak dapat dicapai. Untuk pengujian browser, pasang Chromium satu kali dari `apps/web`.

```powershell
Push-Location apps/web
npx playwright install chromium
Pop-Location
```

**Gunakan basis data khusus pengujian.** Tes Engineering mencakup perubahan dan penghapusan riwayat. Hentikan API pengembangan pada port 8810 terlebih dahulu. Di terminal uji pertama, jalankan API dengan berkas SQLite baru dan tanpa kunci penyedia.

```powershell
$env:SKENALOKA_DB = Join-Path $env:TEMP ("skenaloka-" + [guid]::NewGuid() + ".sqlite3")
$env:GEMINI_API_KEY = ''
$env:SKENALOKA_LLM_API_KEY = ''
python -m uvicorn --factory skenaloka_warehouse.api.main:create_app --host 127.0.0.1 --port 8810
```

Di terminal uji kedua, jalankan Playwright. Pastikan port 4173 tersedia agar Playwright dapat memulai Vite dengan tujuan API yang sesuai.

```powershell
$env:SKENALOKA_E2E_BASE_URL = ''
$env:SKENALOKA_API_ORIGIN = 'http://127.0.0.1:8810'
$env:SKENALOKA_TEST_ENGINEERING = '1'
npm --prefix apps/web run test:e2e
```

Untuk memeriksa paket statis, jalankan server demo pada port 4175 seperti di atas, lalu gunakan terminal uji terpisah.

```powershell
$env:SKENALOKA_TEST_ENGINEERING = '0'
$env:SKENALOKA_E2E_BASE_URL = 'http://127.0.0.1:4175'
npm --prefix apps/web run test:e2e
```

Tes yang membutuhkan API dilewati pada mode statis. [Workflow CI](../.github/workflows/ci.yml) memeriksa kedua jalur dan membandingkan hasil ekspor ulang dengan berkas yang dilacak Git.

## Memperbarui katalog, model, dan rekaman

Perintah berikut menulis ulang artefak. Jalankan hanya untuk komponen yang berubah dan tinjau selisih hasil sebelum memasukkannya ke rilis.

| Kebutuhan | Perintah dari direktori utama |
|---|---|
| Membentuk katalog dari ZIP sumber | `python -m skenaloka_warehouse.data.catalog "lokasi/arsip-sumber.zip"` |
| Menghasilkan fitur serta label SimPy | `python -m skenaloka_warehouse.ml.picking_dataset` |
| Memasang dependensi opsional LightGBM | `python -m pip install -c infrastructure/constraints.txt -e '.[test,forecast]'` |
| Melatih model dan membandingkan LightGBM | `python -m skenaloka_warehouse.ml.train_picking --boost` |
| Mengekspor rekaman, jaringan rute, dan kontrak | `python -m skenaloka_warehouse.experiments.publish_demo` |

Pembuat katalog memeriksa keenam CSV terhadap checksum di manifest. Setelah katalog berubah, periksa status wave dan kesesuaian model. Mulai ulang proses API agar katalog yang tersimpan dalam memori dimuat kembali.

Ekspor demo menulis [public/demo](../apps/web/public/demo/), [network.json](../apps/web/src/engine/scene/network.json), OpenAPI, serta skema replay dan shift. Opsi `--output` mengubah tujuan rekaman satu wave dan direktori induk untuk rekaman lain. Jaringan dan kontrak tetap ditulis pada path tetap di repositori. Gunakan salinan kerja terpisah untuk memeriksa reproduksibilitas tanpa mengubah berkas aktif.

### Model pekerja

Browser menggunakan model GLB yang sudah tersedia di repositori. Blender hanya diperlukan jika geometri, warna, atau rangka pekerja diubah. Dengan Blender 4.3 pada `PATH`, perintah berikut membuat ulang `apps/web/public/picker.glb` dari [skrip sumber](../assets/warehouse/source/picker.py).

```powershell
blender --background --factory-startup --python-exit-code 1 --python assets/warehouse/source/picker.py
```

Periksa gerak tangan saat mengambil barang, posisi kaki saat berjalan, dan kontak dengan troli. Gunakan rekaman pesanan #92053 untuk menguji transisi antara picking, serah terima, pengemasan, dan pemuatan.

## Riwayat dan pencadangan

Riwayat lokal Uvicorn dan riwayat Compose berada di lokasi berbeda. Gunakan fitur arsip untuk memindahkan simulasi ke sampah. Pulihkan hasil yang masih dibutuhkan sebelum mengosongkan sampah.

Untuk membuat salinan konsisten dari SQLite Compose yang aktif, jalankan dari direktori utama. Perintah memakai mekanisme pencadangan SQLite dan menyalin hasilnya ke direktori lokal yang diabaikan Git.

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
New-Item -ItemType Directory -Force artifacts/engineering | Out-Null
docker compose exec -T engineering python -c "import sqlite3; src=sqlite3.connect('file:/runs/engineering.sqlite3?mode=ro',uri=True); dst=sqlite3.connect('/tmp/backup-$stamp.sqlite3'); src.backup(dst); print(dst.execute('PRAGMA integrity_check').fetchone()[0]); dst.close(); src.close()"
docker compose cp "engineering:/tmp/backup-$stamp.sqlite3" "artifacts/engineering/backup-$stamp.sqlite3"
```

Pastikan pemeriksaan menghasilkan `ok`. Untuk memeriksa pemulihan, buat salinan kedua dari cadangan lalu arahkan `SKENALOKA_DB` pada proses Uvicorn terpisah ke salinan tersebut. Periksa beberapa rekaman sebelum mengganti penyimpanan aktif. Simpan cadangan di lokasi dengan pembatasan akses yang setara dengan basis data asli.

## Kinerja 3D

Untuk mengukur pemutaran pesanan pada demo statis, gunakan [skrip benchmark](../apps/web/scripts/benchmark.mjs). Jalankan server statis terlebih dahulu dan tutup pengujian browser lain.

```powershell
$env:SKENALOKA_BENCH_ORDER = '1'
$env:SKENALOKA_BENCH_MS = '66000'
npm --prefix apps/web run benchmark -- http://127.0.0.1:4175/
```

Pada [pengukuran pesanan #92053](assets/benchmark.json), Chrome berjalan tanpa jendela pada NVIDIA GeForce GTX 1650 dengan kanvas 1.920 × 1.080 dan mode hemat daya nonaktif. Pemutaran berakhir dengan empat unit berstatus dikirim.

| Indikator | Hasil |
|---|---:|
| Waktu sampai tampilan gudang siap | 5,36 detik |
| Durasi pengamatan | 66 detik |
| Persentil ke-95 jeda pengiriman frame ke renderer | 7,1 milidetik |
| Kehilangan konteks WebGL | 0 |

Jeda pengiriman frame tidak mengukur langsung laju gambar yang terlihat pada layar. Bandingkan hasil pada perangkat, ukuran kanvas, dan skenario yang sama. Pengaturan `SKENALOKA_BROWSER_PATH` dapat digunakan untuk menentukan lokasi berkas aplikasi Chrome atau Chromium.

## Pemecahan masalah

| Gejala | Pemeriksaan awal |
|---|---|
| Engineering tidak tersedia | Pastikan build yang digunakan mendukung API. Periksa `/api/v1/health` dan tujuan proxy. |
| Riwayat tampak kosong | Periksa mode, path SQLite, volume Compose, dan status arsip. |
| Rak terlihat tetapi tidak dilalui | Periksa wave, akses lorong, serta tugas yang dialokasikan kepada picker terpilih. |
| Hasil picking lengkap tetapi pengiriman kurang | Telusuri nomor pesanan lintas wave dan status konsolidasi. |
| Estimasi tidak tersedia | Periksa alasan di pratinjau dan [profil model](analisis.md). |
| Model 3D gagal dimuat | Periksa server HTTP, dukungan WebGL, dan ketersediaan `picker.glb`. Gunakan denah 2D untuk melanjutkan pemeriksaan. |
