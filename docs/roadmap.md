# Roadmap Skenaloka Engineering Systems

Untuk menilai kapasitas, menguji kebijakan dan menyelidiki kendala, buka [fase 5–8 versi 2.0](releases/v2.0.md).

Untuk mengikuti pesanan dari rak hingga truk, gunakan [fase 1–4 versi 1.4](releases/v1.4.md). Di sana tersedia panduan demo, peta file dan hasil uji. Tahap awal di bawah menjelaskan asal simulasi picking.

Lanjutkan ke [tahap 9–18 dan kriteria rilis](releases/v1.0-rc.1.md) setelah mempelajari baseline berikut.

Kita mulai dari satu pertanyaan yang bisa dijawab dengan data sumber. **Bisakah satu picker menyelesaikan wave `33871` di sisi kanan blok M level 1, dan bisakah hasilnya kita telusuri dari baris pesanan sampai replay 3D?**

Dokumen ini menjelaskan urutan belajar dan pembangunan. [Peta implementasi](implementation.md) mencatat cara kerja dan lokasi file hasil implementasi. [Flowchart end-to-end](architecture/skenaloka-end-to-end.png) memperlihatkan hubungan antartahap.

## Cara mengikuti proyek

Pada setiap tahap, kita baca satu contoh input, ikuti perubahan datanya, lalu periksa satu hasil yang bisa dijelaskan. Wave `33871` menjadi benang merahnya. Satu referensi produk muncul dengan empat ukuran, sehingga membentuk empat SKU. Empat lokasi memerlukan masing-masing **7, 3, 8, dan 6 unit**, dengan total **24 unit**.

**Data sumber → snapshot gudang → graf koridor → eksperimen Python → event dan KPI → replay di browser.**

## 1. Siapkan sampel wave `33871`

Pelajari bagaimana pesanan, SKU, picking list, dan lokasi terkait. Ambil subset dari paket Mendeley v1 dan pertahankan format kolom sumber agar hasilnya mudah dibandingkan dengan audit.

| Folder dan file | Fungsi |
|---|---|
| `data/manifest.json` | Mencatat versi sumber, DOI, checksum, dan kriteria pemilihan sampel. |
| `data/sample/wave_33871/` | Menampung subset `Product.csv`, `Customer_Order.csv`, `Picking_Wave.csv`, `Storage_Location.csv`, `Support_Points_Navigation.csv`, dan `Random_Storage.csv`. Masing-masing menyediakan master referensi, permintaan, tugas, koordinat rak, titik koridor, dan konfigurasi stok awal. |
| `docs/dataset/source-audit.md` | Menjelaskan pencocokan wave–SKU, normalisasi ukuran seperti `105` menjadi `10.5`, pengecualian lokasi, dan batasan timestamp. |

**Tahap ini selesai ketika** empat SKU dan empat lokasi untuk wave `33871` dapat ditelusuri ke sumber. Jumlah permintaan dan tugas picking masing-masing 24 unit. Stok awal memiliki label asal dari konfigurasi *random storage*.

## 2. Ubah CSV menjadi snapshot Python

Pelajari perbedaan file sumber dengan objek yang dipakai engine. Loader membentuk satu snapshot berisi layout, stok, dan tugas yang tervalidasi. Snapshot yang sama dapat dipakai untuk membandingkan eksperimen.

| Folder dan file | Fungsi |
|---|---|
| `pyproject.toml` | Menetapkan paket Python, dependensi tahap ini, dan konfigurasi pengujian. |
| `src/skenaloka_warehouse/data/loader.py` | Membaca CSV, menormalkan field, dan memeriksa relasi sebelum menghasilkan snapshot. |
| `src/skenaloka_warehouse/domain/models.py` | Mendefinisikan entitas inti seperti SKU, lokasi, stok, tugas, dan wave. |
| `tests/unit/test_dataset.py` | Memeriksa hasil 24 unit serta penanganan ukuran kosong dan lokasi yang tidak dikenal. |

**Tahap ini selesai ketika** sampel menghasilkan snapshot yang konsisten dan pesan untuk data bermasalah dapat ditelusuri ke sumber.

## 3. Petakan jalur dari staging ke lokasi picking

Pelajari bagaimana koordinat rak diterjemahkan menjadi jalur yang bisa dilalui. Petakan `CC-08` sebagai titik berangkat yang diusulkan, koridor tengah menuju `CC-13`, dan titik akses rak di koridor `CC-13`–`RC-13`.

| Folder dan file | Fungsi |
|---|---|
| `src/skenaloka_warehouse/navigation/graph.py` | Membentuk simpul dan segmen koridor, lalu menghubungkan lokasi rak dengan titik akses. |
| `tests/unit/test_navigation.py` | Memeriksa akses dari staging ke seluruh lokasi wave dan kembali melalui koridor. |
| `docs/architecture/layout-coordinates.md` | Mencatat sistem koordinat, titik asal, dan hasil pemeriksaan skala terhadap referensi CAD. |

**Tahap ini selesai ketika** keempat lokasi terhubung ke staging melalui koridor. Skala CAD dikonfirmasi sebelum jarak dilaporkan dalam meter.

## 4. Jalankan baseline di Python

Pelajari bagaimana satu picker bergerak, mengambil barang, mengurangi stok, dan kembali ke staging. SimPy menghasilkan event dalam waktu simulasi. Durasi yang belum terukur dicatat sebagai asumsi skenario.

| Folder dan file | Fungsi |
|---|---|
| `src/skenaloka_warehouse/simulation/engine.py` | Menjalankan tugas picking dengan aturan stok, kapasitas, dan waktu. |
| `src/skenaloka_warehouse/experiments/runner.py` | Menjalankan skenario dari snapshot dan konfigurasi, lalu menghasilkan ID run, trace, serta ringkasan KPI. |
| `scenarios/warehouse/baseline.json` | Menentukan wave, jumlah picker, urutan kunjungan, dan asumsi durasi baseline. |
| `src/skenaloka_warehouse/contracts/events.py` dan `contracts/v1/event.schema.json` | Model Pydantic mendefinisikan event. JSON Schema hasil ekspor menyatakan bentuk event yang dibaca web. Kontrak layout dan hasil run mengikuti pola yang sama. |
| `tests/integration/test_baseline_wave.py` | Memeriksa penyelesaian 24 unit, konsistensi stok, dan hasil saat run diulang dengan input yang sama. |

**Tahap ini selesai ketika** satu picker menyelesaikan wave dan kembali ke staging dengan event serta ringkasan run yang sesuai dengan pemeriksaan kuantitas secara manual.

## 5. Putar hasil di gudang 3D

Pelajari bagaimana browser mengubah snapshot dan event menjadi objek, posisi, dan animasi. Mulai dengan rak, koridor, staging, dan picker yang sederhana agar pemetaan bisa diperiksa sebelum aset visual diperinci.

| Folder dan file | Fungsi |
|---|---|
| `apps/web/package.json` | Menentukan cara menjalankan web serta dependensi React, Vite, dan Web 3D. |
| `apps/web/src/engine/scene/WarehouseScene.tsx` | Menampilkan layout 3D dan mengaitkan objek yang dapat dipilih dengan ID data. |
| `apps/web/src/engine/playback/replay.ts` | Memutar event dan menginterpolasi gerakan sesuai waktu simulasi. |
| `apps/web/public/demo/wave-33871/` | Menyajikan snapshot, trace, dan KPI pilihan untuk Public Demo Mode. |
| `apps/web/tests/e2e/replay.spec.ts` | Memeriksa pemuatan demo, kontrol playback, dan state akhir di browser. |

**Tahap ini selesai ketika** pengguna dapat memilih rak, mengikuti picker, dan memeriksa bahwa state akhir serta KPI sesuai dengan hasil Python.

## 6. Bandingkan baseline dan rilis Public Demo

Tambahkan `src/skenaloka_warehouse/optimization/routing/strategies.py` untuk menyusun urutan alternatif dan `src/skenaloka_warehouse/analytics/metrics/summary.py` untuk merangkum hasil tiap run. Tambahkan `scenarios/warehouse/route-optimization.json` sebagai konfigurasi pembanding. Pengguna dapat melihat dua replay dengan permintaan, stok awal, serta parameter waktu yang sama. Catat jarak dan waktu yang dihasilkan kedua strategi, termasuk jika hasilnya setara. Sebelum rilis, ukur performa replay terhadap target 30 FPS pada 1080p di GTX 1650.

## 7. Hubungkan Full Engineering Mode

Gunakan `src/skenaloka_warehouse/api/main.py` untuk merangkai aplikasi FastAPI dan `src/skenaloka_warehouse/api/v1/simulations.py` untuk menerima skenario serta menyediakan status dan hasil. Letakkan persistensi SQLite di `src/skenaloka_warehouse/infrastructure/persistence/` dan koneksi dari browser di `apps/web/src/services/api/`. Pada tahap ini, Scenario Lab bisa mengirim konfigurasi baru, sementara pemutar web membaca hasil dengan kontrak yang sama seperti demo. Tambahkan dukungan beberapa picker setelah aturan reservasi stok dan kapasitas teruji.

## 8. Tambahkan forecasting dan Agentic AI sesuai bukti

Gunakan `src/skenaloka_warehouse/ml/forecast.py` untuk eksperimen forecasting beban harian setelah kalender operasi dan hari kosong diperjelas. Bandingkan model dengan baseline statistik pada periode uji kronologis. Daftarkan fungsi membaca state, menjalankan eksperimen, dan membandingkan hasil di `src/skenaloka_warehouse/agent/tools.py`. Agent memanggil fungsi Python yang sama seperti alur manual, dan rekomendasinya dapat ditelusuri ke `run_id`.

## UI 01–09 · Rilis antarmuka v1.0

[Implementasi dan cara verifikasi](releases/v1.0.md) mencakup navigasi, Ringkasan, Data & wave, Eksperimen, tautan grafik ke 3D, studi kasus, asisten, responsivitas, dan pengujian. Demo dibuka pada gudang 3D. Engineering dibuka pada Ringkasan.

## Format penjelasan setiap update

Setiap update development akan menyebutkan tujuan perubahan dan mengaitkannya dengan tahap di atas. Untuk tiap file yang diubah, gunakan format berikut.

| Path lengkap dari root repositori | Fungsi file | Perubahan dan hubungan dengan alur |
|---|---|---|
| `data/manifest.json` | Mencatat asal dataset. | Contoh tahap 1. Menambahkan versi, checksum, dan kriteria subset yang akan dibaca loader pada tahap 2. |

Setelah daftar file, jelaskan **cara verifikasi**, **hasil yang diamati**, dan **bagian yang masih memakai asumsi**. Saat pembahasan teknis perlu dipelajari, ikuti satu data konkret dari file input hingga hasilnya.
