# Audit dataset order picking dan sampel wave 33871

Sampel ini menyiapkan satu skenario awal untuk Skenaloka Warehouse. Pesanan `92489`, yang tercatat pada `25/01/2023 07:36`, menghasilkan **24 unit untuk wave `33871`**. Seluruh tugas berada di sisi kanan blok M, level 1.

## Sumber dan pemilihan sampel

Dataset *Order Picking Dataset from a Warehouse of a Footwear Manufacturing Company* diterbitkan oleh Rodrigo Furlan de Assis di Mendeley Data, versi 1, dengan lisensi CC BY 4.0. SHA-256 dari 21 berkas sumber diperiksa terhadap manifest Mendeley sebelum subset dibuat. [Dataset sumber](https://doi.org/10.17632/pf2w725pw3.1) · [Lisensi](https://creativecommons.org/licenses/by/4.0/)

Pemilihan baris mempertahankan header, delimiter, nilai asli, urutan, dan akhir baris. Ukuran seperti `105`, spasi pada ID lokasi, dan baris picking yang berulang tetap terlihat di CSV. [Manifest dataset](../../data/manifest.json) mencatat jumlah baris dan SHA-256 untuk setiap CSV sampel beserta pasangan berkas sumbernya.

| File di `data/sample/wave_33871/` | Baris data | Fungsi dan cakupan |
|---|---:|---|
| `Product.csv` | 1 | Referensi `WRRW1W` yang dipakai oleh empat SKU ukuran. |
| `Customer_Order.csv` | 4 | Seluruh baris permintaan untuk wave `33871`, termasuk kuantitas dan `creationDate`. |
| `Picking_Wave.csv` | 24 | Seluruh baris tugas wave `33871`. Setiap baris meminta satu unit di lokasi tertentu. |
| `Storage_Location.csv` | 30 | Semua slot dengan ID berawalan `M-`, `z = 1`, dan koordinat sumber `x > 403`. Empat slot dipakai oleh wave. |
| `Support_Points_Navigation.csv` | 7 | Titik `CC-08` hingga `CC-13`, ditambah `RC-13`, sebagai referensi akses koridor MVP. |
| `Random_Storage.csv` | 4 | Konfigurasi stok pada empat lokasi yang dipakai wave. Stok untuk 26 slot lainnya berada di luar cakupan sampel. |

## Pencocokan SKU dan kuantitas

Kunci rekonsiliasi adalah **`waveNumber + referensi produk + ukuran`**. Pada saat audit, `95` dan `105` di pesanan dibaca sebagai `9.5` dan `10.5` sehingga kuantitas per SKU cocok dengan picking list. Lokasi pengambilan diperoleh dari picking list. `9` dan `9.0` mewakili ukuran yang sama. Aturan ini dicatat untuk loader berikutnya. Kode ukuran seperti `215` pada dataset lengkap dipertahankan karena muncul dengan kode yang setara di kedua sumber.

| Lokasi | Ukuran pesanan mentah | Ukuran picking | Unit pesanan | Unit picking | Unit stok skenario |
|---|---:|---:|---:|---:|---:|
| `M-07-13` | `9` | `9.0` | 7 | 7 | 18 |
| `M-06-13` | `105` | `10.5` | 3 | 3 | 18 |
| `M-06-12` | `10` | `10.0` | 8 | 8 | 18 |
| `M-06-11` | `95` | `9.5` | 6 | 6 | 18 |
| **Total wave** | | | **24** | **24** | |

Contohnya, ukuran mentah `105` meminta tiga unit. Di picking list, SKU yang sama muncul sebagai tiga baris ukuran `10.5` di `M-06-13`. Menjumlahkan `quantityToPick (units)` pada tiga baris itu menghasilkan tiga unit. Menghapus baris berulang akan mengurangi jumlah tugas yang tercatat.

Stok awal berasal dari skenario *random storage*. Setiap sel `col_1`–`col_18` yang terisi berisi `referensi;ukuran` dan dihitung sebagai satu unit skenario. Keempat lokasi memiliki jumlah yang cukup untuk wave ini. [Artikel pendamping, bagian 3.2](https://pmc.ncbi.nlm.nih.gov/articles/PMC12269467/pdf/#page=5)

## Cara memeriksa 24 unit dari file

Jalankan dari root `skenaloka-engineering` di PowerShell. Kedua file transaksi menggunakan delimiter `;`.

```powershell
$sample = 'data/sample/wave_33871'
$orders = Import-Csv -LiteralPath "$sample/Customer_Order.csv" -Delimiter ';'
$picks = Import-Csv -LiteralPath "$sample/Picking_Wave.csv" -Delimiter ';'

$orderUnits = ($orders | ForEach-Object { [int]$_.'quantity (units)' } | Measure-Object -Sum).Sum
$pickUnits = ($picks | ForEach-Object { [int]$_.'quantityToPick (units)' } | Measure-Object -Sum).Sum

if ($orderUnits -ne 24 -or $pickUnits -ne 24) {
    throw "Total wave 33871 tidak sesuai. Pesanan $orderUnits, picking $pickUnits."
}

[pscustomobject]@{ Wave = '33871'; UnitPesanan = $orderUnits; UnitPicking = $pickUnits }
```

Hasil yang diharapkan adalah `UnitPesanan = 24` dan `UnitPicking = 24`. Rincian lokasi dapat diperiksa dengan mengelompokkan `$picks` berdasarkan `locations` setelah spasi di akhir ID dibersihkan.

## Cara memeriksa snapshot Python

Jalankan dari root repositori dengan Python 3.11 atau lebih baru. Perintah ini memanggil `load_snapshot` melalui modul loader. Model memakai `Decimal` untuk ukuran SKU, menyimpan koordinat sumber dan timestamp sebagaimana ditafsirkan dari CSV, serta menyimpan tugas berulang dalam urutan sumber. Total pada snapshot dihitung dari kuantitas pesanan dan picking.

```powershell
Push-Location src
try {
    python -B -m skenaloka_warehouse.data.loader ../data/sample/wave_33871 --wave 33871
    python -B -m unittest discover -s ../tests/unit -v
} finally {
    Pop-Location
}
```

Baris hasil loader adalah `Wave 33871: 24 unit pesanan, 24 unit picking`. Pengujian memeriksa penyusunan ulang snapshot, kecocokan empat SKU dan empat lokasi, serta penolakan data bermasalah seperti lokasi tidak dikenal, stok kurang, dan kuantitas per SKU yang berbeda.

## Temuan dataset lengkap yang memengaruhi tahap berikutnya

- **SKU dan wave.** Ada 16 baris pesanan tanpa ukuran, 33 dengan kuantitas nol, dan 77 wave pesanan tanpa baris picking. Sampel `33871` memiliki pasangan untuk setiap SKU dan kuantitasnya cocok penuh.
- **Lokasi dan skala.** Ada 23.609 baris picking dari 22 kode yang belum punya pasangan di master lokasi. Seluruh lokasi wave `33871` memiliki pasangan. Titik navigasi di sampel adalah kandidat simpul untuk graf. Skala fisik koordinat perlu dikonfirmasi dari CAD sebelum jarak dilaporkan dalam meter.
- **Timestamp.** `creationDate` adalah waktu pembuatan pesanan. Riwayat 5 Januari–19 Oktober 2023 berisi 178 hari dengan data dari 288 hari kalender. Zona waktu serta alasan hari kosong belum diketahui. Picking list tidak memuat waktu rilis, mulai, atau selesai, sehingga durasi operasi belum dapat dikalibrasi dari data ini.
