# Peta implementasi Skenaloka

Tahap 1–8 menjelaskan fondasi satu wave. [Tahap 9–18](releases/v1.0-rc.1.md) mencakup katalog lengkap, simulasi shift, aset GLB, analitik, optimasi, ML, asisten dan pilot CSV.

Ikuti wave `33871` untuk membaca sistem dari awal. Empat SKU menghasilkan tugas **7, 3, 8, dan 6 unit** di sisi kanan blok M. Jalur berangkat dari `CC-08`, melewati koridor tengah hingga `CC-13`, dan masuk ke sisi rak yang dipilih. Setiap pengambilan dan pengembalian barang muncul dalam event Python yang sama untuk Public Demo dan Engineering Mode.

## Tahap 1–4 · Data, navigasi, dan baseline

| Tahap | Analisis dan hasil | File yang bisa dipelajari |
|---|---|---|
| 1. Data | Wave dan stok skenario dapat dicocokkan tanpa menghapus baris picking yang berulang. | `data/manifest.json`, enam CSV di `data/sample/wave_33871/`, `docs/dataset/source-audit.md` |
| 2. Snapshot | Loader mempertahankan urutan sumber, menormalkan SKU, dan memeriksa kuantitas serta stok per SKU–lokasi. | `src/skenaloka_warehouse/domain/models.py`, `data/loader.py` di paket Python, `tests/unit/test_dataset.py` |
| 3. Navigasi | Titik akses berada di koridor yang sama. Perbandingan DWG dan CSV belum menghasilkan skala fisik yang berlaku untuk seluruh jalur. | `src/skenaloka_warehouse/navigation/graph.py`, `tests/unit/test_navigation.py`, `docs/architecture/layout-coordinates.md` |
| 4. Baseline | Satu picker mengantar 24 unit dalam 176,6 detik simulasi. Stok rak turun dari 72 menjadi 48. | `scenarios/warehouse/baseline.json`, `src/skenaloka_warehouse/simulation/engine.py`, `experiments/runner.py` di paket Python, `tests/integration/test_baseline_wave.py` |

Kontrak event didefinisikan di `src/skenaloka_warehouse/contracts/events.py` dan diekspor ke `contracts/v1/event.schema.json`. [Run tahap 4 dan cara cek](simulation/baseline-33871.md)

## Tahap 5 · Replay gudang 3D

Python mengekspor layout, ringkasan, dan event dalam satu paket. Browser menggeser posisi picker sepanjang simpul pada `MOVE_STARTED`, lalu memakai nilai stok pada `PICK_COMPLETED`. Daya tampung visual rak dan jumlah kardus dekoratif tidak digunakan dalam perhitungan stok. KPI jarak tetap memakai satuan sumber.

Denah memuat 18 blok dan 2.292 lokasi dari empat level. Untuk menjaga rute tetap terlihat, tampak atas menyembunyikan 36 lokasi di atas koridor. Pilih kamera Orbit atau cari `M-26-40` untuk memeriksanya. Kamera dekat menyembunyikan deretan rak yang menghalangi objek. Posisi pintu, truk, palet, dan area bongkar muat bersifat ilustratif. Simulasi aktif mencakup empat lokasi picking wave `33871`.

Katalog visual memakai ID, level, dan koordinat dari `Storage_Location.csv` versi 1 karya Rodrigo Furlan de Assis ([Mendeley Data](https://doi.org/10.17632/pf2w725pw3.1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Data disalin ke JSON, lalu sumbu diputar dan skala disesuaikan untuk layar. Tekstur lantai menggunakan [Hangar Concrete Floor](https://polyhaven.com/a/hangar_concrete_floor) oleh Dimitrios Savva, Poly Haven, CC0.

| File | Fungsi |
|---|---|
| `src/skenaloka_warehouse/contracts/replay.py` dan `contracts/v1/replay.schema.json` | Bentuk paket yang dibaca oleh kedua mode. |
| `src/skenaloka_warehouse/experiments/replay.py` | Menggabungkan snapshot, graf, event, dan KPI. |
| `apps/web/src/types/replay.ts` | Tipe replay, KPI, dan permintaan yang dipakai oleh TypeScript. |
| `apps/web/src/engine/playback/replay.ts` | Menghitung tampilan pada waktu yang dipilih dan memulihkannya saat slider digeser mundur. |
| `apps/web/src/engine/scene/storage.json` dan `facility.ts` | Katalog lokasi, transformasi koordinat, zona, dan aturan visibilitas rak. |
| `apps/web/src/engine/scene/building.ts`, `FacilityModel.tsx` dan `hangar_concrete_floor_diff_1k.jpg` | Geometri berulang dengan instancing, tekstur, lampu, marka, dan bayangan. |
| `apps/web/src/engine/scene/WarehouseScene.tsx`, `CameraRig.tsx` dan `Picker.tsx` | Rute dan sorotan interaktif, kamera, animasi pekerja dan muatan troli. |
| `apps/web/src/app/App.tsx`, `Workspace.tsx` dan `Playback.tsx` | Peralihan mode, pencarian, panel, grafik, dan kontrol waktu. |
| `apps/web/src/main.tsx`, `apps/web/src/styles/app.css` dan `apps/web/public/mark.svg` | Titik masuk React, tampilan responsif dan logo. |
| `apps/web/package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, dan `index.html` | Dependensi terkunci, konfigurasi dev/build, proxy API, dan dokumen browser. |

## Tahap 6 · Perbandingan dan Public Demo

Dengan satu picker, troli 24 unit, serta waktu jalan dan picking yang sama, jarak kedua strategi adalah **1.286 satuan sumber** dan makespan **176,6 detik**. Titik-titik akses berada dalam satu koridor. Baseline mulai dari sisi dekat, dan sapuan alternatif mulai dari sisi terjauh. Keduanya kembali dari koridor yang sama dengan total lintasan setara.

| File | Fungsi |
|---|---|
| `src/skenaloka_warehouse/optimization/routing/strategies.py` | Mengatur urutan kunjungan dan membagi tugas jika beberapa picker dipilih. |
| `src/skenaloka_warehouse/analytics/metrics/summary.py` | Menghitung KPI dari perpindahan, pengambilan, dan penyerahan yang selesai. |
| `scenarios/warehouse/route-optimization.json` | Menetapkan sapuan dari ujung dengan asumsi baseline yang sama. |
| `src/skenaloka_warehouse/experiments/publish_demo.py` | Menghasilkan `baseline.json`, `alternative.json`, dan `comparison.json` di `apps/web/public/demo/wave-33871/`. |
| `apps/web/src/services/demo/client.ts` | Memuat paket yang dibundel dalam rilis statis. |
| `apps/web/scripts/benchmark.mjs` | Mengukur frame browser dan mencatat renderer serta ukuran kanvas. |

Uji tampak atas pada build produksi memakai Chromium headless, GTX 1650 melalui ANGLE Direct3D 11, dan kanvas penuh **1920 × 1080**. Selama enam detik replay, browser mencatat 864 interval `requestAnimationFrame` dengan P95 **7,1 ms**. Pengukuran ini menunjukkan frekuensi pemanggilan animasi browser. Jumlah frame yang selesai dirender GPU pada semua kamera perlu diukur terpisah. Untuk mengulang, jalankan `npm run benchmark -- http://127.0.0.1:8080/` dari `apps/web`.

## Tahap 7 · Full Engineering Mode

API menyimpan setiap run selesai sebagai satu transaksi SQLite. Engine memeriksa kebutuhan stok sebelum membagi pekerjaan, membatasi kapasitas tiap troli, dan mengurangi stok bersama ketika event picking selesai. Pengujian juga menjalankan beberapa run secara serentak dengan snapshot terisolasi. Koridor diasumsikan dapat dilalui bersamaan.

Pada contoh **3 picker dengan kapasitas 24 per troli**, semua 24 unit tiba di staging dalam **146,6 detik**. Jarak kumulatif naik menjadi **3.662 satuan sumber**, sehingga pengurangan waktu penyelesaian datang dengan tambahan perjalanan.

| File | Fungsi |
|---|---|
| `src/skenaloka_warehouse/api/main.py` dan `api/v1/simulations.py` di paket Python | Menyediakan rute FastAPI untuk status, pembuatan run, replay, perbandingan, forecast, dan asisten. |
| `src/skenaloka_warehouse/contracts/engineering.py` | Memvalidasi konfigurasi skenario dan masukan asisten. |
| `src/skenaloka_warehouse/application/engineering.py` | Menjalankan operasi yang sama untuk API dan asisten. |
| `src/skenaloka_warehouse/infrastructure/persistence/runs.py` | Menulis dan membaca replay yang sudah selesai di SQLite. |
| `apps/web/src/services/api/client.ts` dan `apps/web/src/features/simulation/SimulationPanel.tsx` | Menghubungkan formulir, riwayat run, perbandingan, prediksi, dan asisten ke API. |
| `contracts/openapi.json` dan `docs/api/engineering.md` | Kontrak HTTP yang bisa ditinjau dan dipakai sebagai referensi pengujian. |

## Tahap 8 · Forecast dan Agentic AI

Agregat publik mencakup **178 hari tercatat** dan **110 hari tanpa catatan** dalam rentangnya. Backtest menggunakan 36 observasi terakhir dengan pelatihan yang hanya melihat observasi sebelumnya. Rata-rata tujuh observasi memperoleh **MAE 1.068,20** dan **WAPE 75,01%**. Ridge memperoleh **MAE 1.026,40** dan **WAPE 72,07%**. Skor ini menilai hari yang memiliki data. Perkiraan kalender operasional mensyaratkan data harian lengkap dan konfirmasi operator.

Asisten lokal menggunakan tool yang sama dengan Scenario Lab. Mode LLM memproses maksimal empat panggilan tool per permintaan, menerima hanya fungsi yang terdaftar, dan menyertakan bukti dengan ID run dari engine. Pertukaran HTTP tool calling diuji dengan provider tiruan. Gunakan model dan API key sendiri untuk mengaktifkan percakapan live.

| File | Fungsi |
|---|---|
| `data/sample/daily_order_observations.csv` dan entri turunannya di `data/manifest.json` | Agregat unit pesanan dari tanggal `creationDate` yang tercatat, beserta checksum dan asal. |
| `src/skenaloka_warehouse/ml/forecast.py` | Fitur historis, backtest yang bergerak maju, pemilihan pembanding berdasarkan MAE, dan pengecekan kelayakan kalender. |
| `src/skenaloka_warehouse/agent/tools.py` | Aksi lokal, adaptor model opsional, validasi dan batas tool, serta referensi bukti. |
| `.env.example` | Nama variabel backend untuk model dan konfigurasi Compose. |

## Pengujian dan lingkungan jalan

| File | Fungsi |
|---|---|
| `tests/integration/test_engineering_api.py` | Memeriksa HTTP, dua strategi, persistensi, kapasitas, reservasi, run serentak, backtest, dan tool calling tiruan. |
| `apps/web/tests/unit/replay.test.ts` dan `facility.test.ts` | Memeriksa posisi antara simpul, stok, hasil akhir, cakupan objek 3D, dan kesamaan koordinat katalog dengan replay Python. |
| `apps/web/tests/e2e/replay.spec.ts` dan `playwright.config.ts` | Menjalankan dua mode di browser, termasuk pemilihan rak dan penyelesaian 24 unit. |
| `pyproject.toml`, `.github/workflows/ci.yml` | Mendefinisikan dependensi Python dan menjalankan cek backend, hasil ekspor demo, build, dan browser di CI. |
| `compose.yaml`, `infrastructure/docker/`, dan `infrastructure/nginx/default.conf` | Merangkai Nginx, frontend statis, backend, dan volume SQLite untuk jalur lokal. |
| `.gitignore`, `.gitattributes`, dan `.dockerignore` | Memisahkan output lokal dan menjaga checksum CSV sumber saat dibawa melalui Git. |

[Cara menjalankan kedua mode](../README.md) · [Roadmap](roadmap.md) · [Kontrak HTTP](api/engineering.md)
