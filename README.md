# Skenaloka Engineering

**Warehouse Digital Twin** adalah aplikasi simulasi gudang untuk menilai rute pengambilan barang, kebutuhan tenaga kerja, dan kesiapan pengiriman. Pengguna dapat menelusuri satu pesanan sampai ke dermaga muat atau membandingkan beberapa skenario kerja dengan permintaan yang sama.

![Overview menampilkan perjalanan empat unit pesanan 92053 dari tiga lokasi rak ke Dock 02](docs/assets/overview.jpg)

## Contoh keputusan operasional

**Apakah menambah satu picker mempercepat penyelesaian shift?** Pada tiga wave berisi 72 unit, perubahan urutan kunjungan rak memangkas durasi simulasi dari 743,2 menjadi 501,0 detik. Penambahan picker keempat tidak mempercepat pekerjaan karena hanya tiga picker yang menerima tugas.

| Skenario | Picker | Jarak gabungan¹ | Durasi | Unit di staging |
|---|---:|---:|---:|---:|
| [Urutan sumber](apps/web/public/demo/source.json) | 3 | 11.544 | 743,2 detik | 72 |
| [Rute terdekat dan 2-opt](apps/web/public/demo/shift.json) | 3 | 9.026 | 501,0 detik | 72 |
| [Rute yang sama dengan empat picker](apps/web/public/demo/four.json) | 4 | 9.026 | 501,0 detik | 72 |

¹ Jarak mengikuti satuan koordinat dataset. Ketiga skenario berakhir di staging. Selisih durasi 32,6% berlaku untuk konfigurasi ini. Pengukuran lapangan diperlukan untuk memperkirakan dampaknya di gudang nyata.

## Menjalankan aplikasi

Dari direktori utama repositori, jalankan Docker Compose.

```sh
docker compose up -d --build --wait
```

Buka [Skenaloka di localhost](http://127.0.0.1:8080/). Di **Overview**, pilih **Ikuti pesanan #92053** untuk melihat pengambilan empat unit dari tiga lokasi, serah terima di CC-08, pengemasan, dan pemuatan ke truk. Kunci API bersifat opsional.

- **Demo Mode** memutar rekaman simulasi bawaan. Paket statis dapat disajikan melalui HTTP tanpa Python atau basis data.
- **Engineering** menjalankan simulasi baru melalui API lokal, membandingkan skenario, dan menyimpan hasil di SQLite. Mode ini ditujukan untuk satu pengguna di mesin lokal.

Panduan [instalasi, pengujian, dan pemeliharaan](docs/pengoperasian.md) mencakup cara menjalankan aplikasi tanpa Docker dan menyiapkan paket demo statis.

## Ruang kerja

| Menu | Kegunaan |
|---|---|
| [Overview](http://127.0.0.1:8080/#ringkasan) | Membaca hasil simulasi, cakupan data, dan status pesanan. |
| [3D Warehouse](http://127.0.0.1:8080/#gudang) | Mengikuti picker, meninjau antrean, dan memeriksa lokasi rak pada waktu tertentu. |
| [Guided Tour](http://127.0.0.1:8080/#galeri) | Menelusuri perjalanan pesanan melalui rangkaian sudut kamera. |
| [Scenario Analysis](http://127.0.0.1:8080/#eksperimen) | Membandingkan alternatif rute, kapasitas, dan penanganan kekurangan stok. |
| [Simulation](http://127.0.0.1:8080/#simulasi/shift) | Mengatur wave, sumber daya, kebijakan stok, dan proses pengiriman. |
| [Data Catalog](http://127.0.0.1:8080/#data) | Memeriksa kelayakan wave, hubungan pesanan dengan SKU, dan data uji. |

## Dokumentasi

| Panduan | Isi |
|---|---|
| [Operasi gudang](docs/operasi-gudang.md) | Alur pesanan, contoh eksperimen, definisi KPI, dan penelusuran selisih. |
| [Arsitektur sistem](docs/arsitektur.md) | Aliran data, tanggung jawab modul Python dan web, kontrak, serta penyimpanan. |
| [Data dan validasi](docs/data.md) | Sumber data, rekonsiliasi SKU, sampel 24 unit, batas waktu historis, dan CSV pilot. |
| [Model dan analisis](docs/analisis.md) | Optimasi, evaluasi prediksi, analisis pesanan, dan asisten opsional. |
| [Referensi API](docs/api.md) | Operasi HTTP, contoh permintaan, validasi, dan pengelolaan riwayat. |
| [Pengoperasian](docs/pengoperasian.md) | Konfigurasi, build, pengujian, pencadangan, dan pemecahan masalah. |

## Sumber dan cakupan

Katalog berasal dari [Order Picking Dataset from a Warehouse of a Footwear Manufacturing Company](https://doi.org/10.17632/pf2w725pw3.1) karya Rodrigo Furlan de Assis, Mendeley Data v1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Skenaloka menyeleksi, menormalisasi, dan mengagregasi data tersebut. [Catatan sumber dan atribusi](docs/data.md) mencantumkan transformasi dan aset visual.

Data historis mencakup pesanan dan tugas picking. Waktu gerak, antrean, pengemasan, serta pemuatan berasal dari model simulasi. Tampilan 3D memutar hasil perhitungan tersebut. Aplikasi tidak terhubung langsung ke perangkat gudang atau sistem pengiriman.
