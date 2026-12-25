# Operasi gudang

[Beranda](../README.md) · [Data dan validasi](data.md) · [Model dan analisis](analisis.md)

Satu **pesanan** mencatat permintaan pelanggan. Satu **wave** mengelompokkan tugas pengambilan barang. Sebuah pesanan dapat tersebar di beberapa wave, dan satu wave dapat memuat beberapa pesanan. **Shift** menetapkan wave yang dijalankan bersama, jadwal rilis, pekerja, serta kapasitas fasilitas.

Perbedaan ini menentukan cara membaca hasil. Semua tugas dalam shift bisa selesai sementara satu pesanan masih menunggu barang dari wave lain.

## Mengikuti pesanan sampai ke truk

Buka [Overview](http://127.0.0.1:8080/#ringkasan), pilih **Pesanan #92053**, lalu **Ikuti pesanan #92053**. [Rekaman pesanan](../apps/web/public/demo/order.json) mencakup wave 33785, empat unit, tiga lokasi, dan satu picker.

| Titik pemeriksaan | Yang terjadi |
|---|---|
| Rak | Picker berangkat dari staging, mengikuti koridor, lalu memindahkan barang ke troli. Jumlah unit yang diambil dapat berbeda di setiap lokasi. |
| Staging CC-08 | Picker menyerahkan muatan. Barang yang sudah diserahkan dihitung dalam hasil picking. |
| Konsolidasi | Sistem mencocokkan barang dengan kebutuhan pesanan di seluruh wave terkait. Pesanan yang belum lengkap tetap tertahan. |
| Pemeriksaan dan pengemasan | Pesanan lengkap melalui pemeriksaan dan menunggu stasiun pengemasan yang tersedia. |
| Dock 02 | Petugas memuat barang ke truk. Status dikirim menandai selesainya proses muat dalam simulasi. Perjalanan truk ke pelanggan berada di luar cakupan. |

Gunakan **Guided Tour** untuk demonstrasi singkat. Di **3D Warehouse**, jeda pemutaran pada saat serah terima, lalu geser waktu ke proses berikutnya. Periksa status pesanan dan muatan pada waktu yang sama. Kecepatan pemutaran hanya mengatur berapa cepat rekaman ditampilkan.

## Menyelidiki pesanan tertahan

Pada skenario [Transfer AGV](http://127.0.0.1:8080/#ringkasan/automated), semua **48 unit** dari wave 33171 dan 33172 sudah tiba di staging. Sebanyak **36 unit** dari lima pesanan dapat dikirim. Sisa 12 unit terkait dengan pesanan **#89518**, yang membutuhkan 132 unit.

Buka [Scenario Analysis untuk pesanan](http://127.0.0.1:8080/#eksperimen/pesanan) dan periksa dampak perubahan cakupan kerja.

| Skenario | Unit #89518 yang terkumpul | Pesanan terkirim dalam shift | Penyebab selisih |
|---|---:|---:|---|
| [Dua wave](../apps/web/public/demo/automated.json) | 12 dari 132 | 5 dari 6 | Sebanyak 120 unit berada pada wave 33173–33177. |
| [Seluruh wave terkait](../apps/web/public/demo/wave-lengkap.json) | 119 dari 132 | 5 dari 6 | Stok pada skenario belum memenuhi 13 unit. |
| [Dengan tambahan stok](../apps/web/public/demo/pesanan-lengkap.json) | 132 dari 132 | 6 dari 6 | Model mengasumsikan 13 unit tambahan tersedia. |

Pada kasus ini, penambahan kapasitas pengemasan tidak menyelesaikan kekurangan barang. Pemeriksaan pertama adalah cakupan wave, kemudian ketersediaan SKU pada lokasi yang dapat dijangkau. Konfirmasi stok fisik diperlukan sebelum menjalankan perubahan di gudang.

## Membandingkan rute dan tenaga kerja

Gunakan **Engineering** untuk menjalankan parameter sendiri. Di **Demo Mode**, buka rekaman [urutan sumber](http://127.0.0.1:8080/#ringkasan/source) dan [rute 2-opt](http://127.0.0.1:8080/#ringkasan/shift) untuk meninjau hasil yang sudah tersedia.

1. Buka [Simulation](http://127.0.0.1:8080/#simulasi/shift). Pilih wave 33871, 33168, dan 33169 secara berurutan. Atur tiga picker, kapasitas troli 24 unit, jeda rilis nol, dan kapasitas satu picker per lorong. Gunakan pembagian tugas `batch`, stok `strict`, satu staging, dan nonaktifkan pengiriman.
2. Jalankan urutan sumber. Catat jumlah unit yang diserahkan, durasi, jarak, dan waktu antre. Periksa bahwa ketiga wave mencakup 72 unit.
3. Pertahankan parameter lain, lalu jalankan strategi `two_opt`. Durasi berubah dari 743,2 menjadi 501,0 detik. Jarak gabungan turun dari 11.544 menjadi 9.026 satuan sumber.
4. Ulangi strategi kedua dengan empat picker. Pada [laporan pekerja](../apps/web/public/demo/four.json), pembagian unit adalah 24, 24, 24, dan 0. Durasi tetap 501,0 detik karena tiga perjalanan sudah tertangani.

Bandingkan dua skenario pada jumlah permintaan, stok awal, batas shift, dan titik akhir yang setara. Jika unit yang dilayani berkurang, penurunan durasi saja tidak cukup untuk menyatakan perbaikan.

## Membaca denah dan antrean

- Rak A–R membentuk katalog lokasi. Rute hanya menghubungkan lokasi yang memperoleh tugas dalam perjalanan aktif. Blok yang tidak dilalui tetap terlihat sebagai konteks denah.
- CC-08 adalah staging utama. Pada simulasi shift, CC-13 dapat diaktifkan sebagai staging kedua. Pemilihan staging adaptif mengikuti konfigurasi skenario.
- Peta kunjungan menunjukkan seberapa sering suatu ruas dipakai. Peta waktu tunggu menunjukkan akumulasi antrean. Ruas paling ramai belum tentu menyebabkan antrean terlama.
- Untuk memeriksa hambatan, buka rincian sumber daya, pilih kejadian antre, lalu periksa picker dan lokasi pada waktu tersebut. Uji perubahan kapasitas dengan permintaan yang sama.

## Definisi KPI

| Indikator | Definisi |
|---|---|
| Unit diminta | Jumlah unit untuk wave dalam skenario. Kebutuhan lengkap sebuah pesanan dapat melampaui jumlah yang diikutkan. |
| Unit diambil | Barang yang dipindahkan dari rak ke troli. |
| Unit diserahkan | Barang yang diterima di staging. Nilai ini menjadi pembilang tingkat pemenuhan unit. |
| Tingkat pemenuhan unit | Unit diserahkan dibagi unit diminta. Nilai 100% masih memungkinkan pesanan tertahan. |
| Pesanan lengkap | Pesanan yang bisa diverifikasi dan jumlah unitnya di staging sama dengan kebutuhan seluruh pesanan. |
| Tingkat pengiriman | Pesanan terkirim dibagi jumlah pesanan dalam laporan. Hanya berlaku jika pengiriman aktif. |
| Durasi total | Waktu virtual sampai pekerjaan terakhir selesai. Jika pengiriman aktif, proses setelah staging ikut dihitung. |
| Produktivitas picking | Unit diserahkan × 3.600 dibagi durasi total dalam detik. Cakupan proses memengaruhi penyebut. |
| Utilisasi picker | Rata-rata rasio waktu sibuk tiap picker terhadap durasi total, termasuk picker yang tidak menerima tugas. |
| Antrean kumulatif | Jumlah durasi menunggu pada sumber daya. Beberapa pekerja dapat menunggu bersamaan sehingga jumlah ini bisa melampaui durasi shift. |

Periksa juga hasil pada batas waktu shift. Pekerjaan yang selesai setelah batas tersebut masuk ke hasil akhir, tetapi belum tersedia pada saat batas waktu tercapai. Definisi perhitungan ada pada [simulasi shift](../src/skenaloka_warehouse/simulation/shift.py) dan [metrik operasi](../src/skenaloka_warehouse/analytics/operations.py).
