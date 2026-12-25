# Arsitektur sistem

[Beranda](../README.md) · [Operasi gudang](operasi-gudang.md) · [Referensi API](api.md)

Skenaloka memisahkan perhitungan operasi dari penyajian hasil. Python menentukan pekerjaan yang dapat dilayani, urutan peristiwa, perubahan stok, dan KPI. Aplikasi web menggunakan waktu simulasi untuk menampilkan keadaan gudang pada detik yang dipilih pengguna.

Backend berbentuk **monolit modular**. Satu proses API memanggil modul aplikasi, navigasi, simulasi, optimasi, dan analitik melalui fungsi Python. Modul-modul tersebut menggunakan model data yang sama. Tidak ada antrean pesan atau layanan terpisah untuk setiap modul.

## Jalur data

```mermaid
flowchart TD
    A["CSV sumber dan sampel"] --> B["Validasi dan katalog"]
    B --> C["Skenario dan reservasi stok"]
    P["CSV pilot"] --> C
    C --> D["Graf rute dan pembagian perjalanan"]
    D --> E["SimPy · picker dan sumber daya"]
    E --> F["Serah terima dan konsolidasi"]
    F --> G["Proses pengiriman jika aktif"]
    G --> H["Peristiwa, stok akhir, KPI"]
    F --> H
    H --> I["Paket demo statis"]
    H --> J[("Riwayat SQLite")]
    J <--> K["FastAPI"]
    K --> C
    K <--> L["Aplikasi web"]
    I --> L
    L --> M["Denah, gudang 3D, dan laporan"]
```

Jalur ekspor menjalankan skenario bawaan secara terpisah dari riwayat pribadi. Jalur interaktif menerima parameter melalui API. Keduanya menghasilkan rekaman yang dapat diputar dengan mekanisme yang sama.

## Batas tanggung jawab

Modul Python berada di [src/skenaloka_warehouse](../src/skenaloka_warehouse/).

| Modul | Tanggung jawab | Keluaran utama |
|---|---|---|
| [domain](../src/skenaloka_warehouse/domain/models.py) dan [data](../src/skenaloka_warehouse/data/) | Membaca CSV, menormalkan ukuran, mencocokkan SKU, memeriksa lokasi, dan mencadangkan stok. | Snapshot, katalog, daftar pekerjaan, alasan kekurangan. |
| [navigation](../src/skenaloka_warehouse/navigation/) | Membentuk graf berbobot dari titik akses dan koridor. Menerapkan penutupan serta arah lorong. | Jalur yang dapat dilalui dan jarak dalam satuan sumber. |
| [optimization](../src/skenaloka_warehouse/optimization/) | Menyusun urutan kunjungan, pembagian tugas, penempatan stok, serta alternatif tenaga kerja. | Kandidat skenario untuk diuji dengan simulator. |
| [simulation](../src/skenaloka_warehouse/simulation/) | Menjalankan waktu virtual, antrean, pengambilan, konsolidasi, dan pemuatan. | Peristiwa bertanda waktu dan status pesanan. |
| [analytics](../src/skenaloka_warehouse/analytics/) | Menghitung kinerja per shift, pekerja, dan sumber daya. | Durasi, produktivitas, waktu tunggu, dan tingkat pemenuhan. |
| [ml](../src/skenaloka_warehouse/ml/) dan [agent](../src/skenaloka_warehouse/agent/) | Memperkirakan durasi, memeriksa penyebab pesanan tertahan, dan mengevaluasi alternatif. | Estimasi, bukti per pesanan, dan perbandingan skenario. |
| [application](../src/skenaloka_warehouse/application/) dan [api](../src/skenaloka_warehouse/api/) | Memeriksa permintaan, menjalankan kasus penggunaan, dan mengembalikan respons HTTP. | Hasil terstruktur sesuai kontrak Pydantic. |
| [infrastructure/persistence](../src/skenaloka_warehouse/infrastructure/persistence/) | Menyimpan simulasi pribadi, membuka kembali hasil, dan mengelola sampah. | Riwayat lokal di SQLite. |
| [experiments](../src/skenaloka_warehouse/experiments/) | Menyusun contoh bawaan, data analisis, dan kontrak dari skenario yang bisa diulang. | Berkas yang disertakan dalam paket demo. |

## Dari permintaan ke rekaman

1. **Validasi.** API memeriksa tipe dan batas parameter. Pemeriksaan awal menghubungkan wave, lokasi, stok, dan akses lorong. Operasi pratinjau tidak membuat riwayat baru.
2. **Alokasi.** Mesin mencadangkan stok menurut urutan rilis. Kapasitas troli menentukan pembagian perjalanan. Strategi rute mengatur urutan kunjungan, sedangkan graf menentukan ruas yang dilalui antar titik.
3. **Simulasi.** Proses SimPy menunggu giliran ketika lorong, alat angkat, atau area serah terima penuh. Waktu tunggu menjadi bagian dari jejak simulasi. Jika pengiriman aktif, pesanan yang lengkap dapat melanjutkan proses setelah serah terima.
4. **Rekonsiliasi.** Mesin menghitung jumlah unit yang diminta, diambil, diserahkan, dan tersisa. Pemeriksaan hasil ada di [verification.py](../src/skenaloka_warehouse/simulation/verification.py). Ringkasan shift memuat rincian pesanan dan pemakaian sumber daya.
5. **Pemutaran.** Browser membaca rekaman berdasarkan waktu virtual. Menjeda, memundurkan, atau mempercepat pemutaran tidak mengubah hasil simulasi atau isi basis data.

## Aplikasi web

[apps/web/src](../apps/web/src/) memuat aplikasi React dan TypeScript yang dibangun dengan Vite. Navigasi memakai fragmen URL. [Navigation.tsx](../apps/web/src/app/Navigation.tsx) memetakan nama menu ke rute sehingga tautan lama tetap dapat digunakan.

| Bagian | Peran |
|---|---|
| [app](../apps/web/src/app/) | Menyimpan pilihan halaman, mode, skenario aktif, dan fokus pemeriksaan. |
| [services/demo](../apps/web/src/services/demo/) dan [services/api](../apps/web/src/services/api/) | Membaca berkas statis atau mengakses API lokal. |
| [engine/playback](../apps/web/src/engine/playback/) | Menentukan posisi picker, muatan, perjalanan pesanan, dan bagian rekaman yang aktif. |
| [engine/scene](../apps/web/src/engine/scene/) | Menampilkan rak, pekerja, rute, kamera, dan label dengan Three.js dan React Three Fiber. |
| [features](../apps/web/src/features/) | Menyajikan ringkasan, formulir simulasi, analisis, dan pemeriksaan pesanan. |

Posisi rak pada layar merupakan transformasi koordinat sumber. Animasi di antara dua peristiwa mengikuti selang waktu rekaman. Jarak operasi dihitung pada graf Python. Perubahan skala visual, sudut kamera, atau kualitas grafis tidak mengubah panjang rute. Denah 2D tersedia ketika WebGL tidak dapat digunakan.

## Kontrak dan penyimpanan

[OpenAPI](../contracts/openapi.json) menjelaskan permintaan dan respons HTTP. Skema [peristiwa](../contracts/v1/event.schema.json), [replay satu wave](../contracts/v1/replay.schema.json), dan [replay shift](../contracts/v1/shift.schema.json) mendefinisikan data yang dipakai lintas aplikasi. Perhatikan nilai `schema_version` pada rekaman. Versi skema dapat berbeda antarjenis rekaman.

- `summary` menyimpan parameter, KPI, serta stok awal dan akhir. Pada shift, `summary.report` juga mencatat alokasi, sumber daya, dan alur pesanan.
- `layout` memberikan konteks spasial untuk menempatkan lokasi dan lintasan.
- `events` mencatat perubahan keadaan menurut `sim_time_s`. Beberapa peristiwa dapat memiliki waktu yang sama.

Berkas di [public/demo](../apps/web/public/demo/) ikut dalam build frontend. Hasil pribadi tersimpan di basis data Engineering. Menghapus riwayat melalui aplikasi tidak mengubah katalog, berkas demo, atau parameter model.

## Topologi lokal

Pada instalasi [Docker Compose](../compose.yaml), Nginx melayani aplikasi web di `127.0.0.1:8080` dan meneruskan permintaan API ke layanan `engineering` pada port internal 8810. SQLite berada di volume `engineering-runs`. Mode statis hanya membutuhkan server HTTP yang melayani isi `dist-demo`.

Layanan lokal tidak memisahkan riwayat berdasarkan akun. Untuk penggunaan bersama, batas akses dan kepemilikan data perlu dirancang sebelum API dibuka ke jaringan lain. Lihat [pengoperasian](pengoperasian.md) untuk konfigurasi dan pencadangan.
