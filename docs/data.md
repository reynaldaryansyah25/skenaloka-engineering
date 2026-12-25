# Data dan validasi

[Beranda](../README.md) · [Operasi gudang](operasi-gudang.md) · [Referensi API](api.md)

## Cakupan katalog

Sumber utama adalah [Order Picking Dataset from a Warehouse of a Footwear Manufacturing Company](https://doi.org/10.17632/pf2w725pw3.1), Rodrigo Furlan de Assis, Mendeley Data, versi 1, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Katalog memuat 32.634 pesanan, 9.784 wave, dan 2.292 lokasi pada 18 blok A–R dengan empat level.

[Manifest](../data/manifest.json) mencatat asal dan checksum berkas. [Laporan audit katalog](../data/catalog/footwear-v1.audit.json) mencatat hasil rekonsiliasi. Pemeriksaan dilakukan per wave, sebelum beberapa wave digabung ke dalam satu shift.

| Status | Wave | Arti operasional |
|---|---:|---|
| `ready` | 75 | SKU dan jumlah sesuai. Stok awal di lokasi yang diminta mencukupi untuk wave tersebut. |
| `scenario` | 5.587 | SKU dan jumlah sesuai. Setidaknya satu lokasi kekurangan stok pada snapshot. Tentukan cara menangani kekurangan. |
| `blocked` | 4.122 | Ada kendala integritas data, misalnya lokasi tidak dikenal, tugas kosong, atau selisih jumlah per SKU. Periksa alasannya sebelum simulasi. |

Angka **5.662 wave lolos rekonsiliasi** di Overview merupakan gabungan `ready` dan `scenario`. Dua wave yang masing-masing memenuhi stok saat diuji sendiri masih dapat berebut stok yang sama ketika dijalankan bersama.

## Hubungan antarberkas

| CSV sumber | Baris data | Pemakaian |
|---|---:|---|
| `Product.csv` | 208 | Referensi produk yang dikenal. |
| `Customer_Order.csv` | 122.370 | Nomor pesanan, wave, referensi, ukuran, jumlah, dan waktu pembuatan. |
| `Picking_Wave.csv` | 215.192 | Jumlah yang harus diambil dari setiap lokasi untuk SKU tertentu. |
| `Storage_Location.csv` | 2.292 | Identitas lokasi, koordinat, dan level rak. |
| `Support_Points_Navigation.csv` | 44 | Titik acuan untuk membentuk graf koridor. |
| `Random_Storage.csv` | 2.292 | Stok awal skenario berdasarkan lokasi, referensi, dan ukuran. |

Kunci rekonsiliasi permintaan dan tugas adalah **wave + referensi produk + ukuran**. Kunci stok menambahkan lokasi pada identitas SKU. Nomor pesanan dipertahankan agar kebutuhan lintas wave dapat ditelusuri.

- Bersihkan spasi di ujung ID lokasi. Baca ukuran sebagai nilai desimal. Ukuran `9` dan `9.0` merujuk pada nilai yang sama.
- Terapkan pemetaan ukuran setengah hanya untuk kode pesanan yang dikenali. Misalnya, `105` pada sampel sesuai dengan `10.5` dalam tugas. Membagi semua kode tiga digit dengan sepuluh akan merusak kode lain.
- Jumlahkan kuantitas setiap baris tugas. Baris yang identik dapat mewakili unit fisik yang berbeda.
- Jika beberapa pesanan memakai SKU yang sama dalam satu wave, alokasi mengikuti urutan sumber. Hubungan unit individual dengan pesanan merupakan hasil rekonstruksi.

Sebanyak 4.023 pesanan tersebar di beberapa wave. Pada 6.031 wave terdapat lebih dari satu pesanan. Laporan juga mencatat 23.609 baris dengan lokasi yang tidak ditemukan. Angka ini menghitung baris, sedangkan status `blocked` menghitung wave.

## Memeriksa wave 33871

[Sampel CSV](../data/sample/wave_33871/) memuat bagian pesanan #92489 dengan referensi `WRRW1W`. Keempat lokasi berada di blok M, level 1. Jumlah 24 unit hanya mencakup bagian pesanan yang ditugaskan ke wave ini.

| Lokasi | Ukuran di pesanan | Ukuran di tugas | Unit |
|---|---:|---:|---:|
| M-07-13 | 9 | 9.0 | 7 |
| M-06-13 | 105 | 10.5 | 3 |
| M-06-12 | 10 | 10.0 | 8 |
| M-06-11 | 95 | 9.5 | 6 |
| **Total** | | | **24** |

Dari direktori utama, jalankan [loader](../src/skenaloka_warehouse/data/loader.py) untuk memeriksa relasi dan jumlah.

```sh
python -m skenaloka_warehouse.data.loader data/sample/wave_33871 --wave 33871
```

Sebagai pemeriksaan terpisah, PowerShell dapat menjumlahkan kedua CSV langsung.

```powershell
$dir = 'data/sample/wave_33871'
$orders = Import-Csv "$dir/Customer_Order.csv" -Delimiter ';'
$picks = Import-Csv "$dir/Picking_Wave.csv" -Delimiter ';'
$ordered = ($orders | Measure-Object -Property 'quantity (units)' -Sum).Sum
$picked = ($picks | Measure-Object -Property 'quantityToPick (units)' -Sum).Sum
if ($ordered -ne 24 -or $picked -ne 24) { throw 'Jumlah unit tidak sesuai' }
[pscustomobject]@{ Wave = '33871'; Pesanan = $ordered; Picking = $picked }
```

Pada [rekaman satu wave](../apps/web/public/demo/wave-33871/baseline.json), picker berangkat dari CC-08 melalui titik koridor sampai CC-13, melayani empat lokasi, lalu kembali. Jarak 1.286 satuan sumber pada kecepatan 10 satuan per detik memerlukan 128,6 detik. Pengambilan 24 unit pada 2 detik per unit memerlukan 48 detik. Totalnya **176,6 detik**. Model shift memiliki komponen waktu tambahan, termasuk pembongkaran troli dan antrean.

## Waktu, stok, dan validasi lapangan

`creationDate` menunjukkan waktu pembuatan pesanan. Data ini tidak mencatat kapan picker mulai berjalan, memindai barang, atau menyerahkan muatan. Tanggal wave mengikuti waktu pembuatan paling awal dari pesanan terkait. Stok awal merupakan snapshot skenario. Tanpa catatan mutasi, stok harian aktual tidak dapat direkonstruksi.

Gunakan dua jenis masukan yang berbeda untuk pengujian lapangan.

| Masukan | Isi dan batas |
|---|---|
| [Contoh tugas pilot](../data/sample/pilot.csv) | CSV dengan pemisah koma dan kolom `wave,location,reference,size,quantity,on_hand`. Maksimum 500 baris. `quantity` menyatakan jumlah unit yang harus diambil dan `on_hand` menyatakan stok awal pada kombinasi lokasi dan SKU. |
| [Contoh peristiwa WMS sintetis](../data/sample/wms-synthetic.csv) | Catatan `start`, `pick`, dan `handoff` dengan ID unik, penanda waktu beserta zona waktu, serta kelompok `calibration` atau `validation`. Maksimum 1.000 peristiwa. |

[Rekonsiliasi pilot](../src/skenaloka_warehouse/application/pilot.py) membandingkan pekerjaan berulang dalam satu blok sampai staging. Batasnya delapan wave dan 240 unit, tanpa pengiriman. Cocokkan rincian lokasi, wave, SKU, dan jumlah sebelum membandingkan waktu. Gunakan periode kalibrasi yang mendahului periode validasi. Contoh WMS di repositori bersifat sintetis sehingga tidak membuktikan ketepatan model di lapangan.

## Transformasi dan atribusi

Skenaloka menyeleksi enam CSV untuk sampel, menormalisasi ukuran dan lokasi, mengagregasi tugas, serta membentuk [katalog terkompresi](../data/catalog/footwear-v1.json.gz). Untuk visualisasi, koordinat diputar dan diskalakan. Satuan koordinat tetap dipakai dalam perhitungan sampai konversi ke meter terverifikasi.

Tekstur lantai menggunakan [Hangar Concrete Floor](https://polyhaven.com/a/hangar_concrete_floor) karya Dimitrios Savva, Poly Haven, CC0. Karakter pekerja berasal dari [skrip Blender](../assets/warehouse/source/picker.py) dan dimuat dari [picker.glb](../apps/web/public/picker.glb). Lisensi dataset dan aset pihak ketiga berlaku pada materi masing-masing. Lisensi kode proyek belum ditetapkan.
