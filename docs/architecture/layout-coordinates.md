# Pemetaan koridor picking blok M

Wave `33871` memakai empat slot di sisi kanan blok M, level 1. Graf menggunakan `CC-08` sebagai titik staging MVP berdasarkan penanda I/O pada layout level 1. Jalur mengikuti koridor tengah hingga `CC-13`, lalu masuk ke koridor picking `CC-13`–`RC-13`. [Layout dan dataset sumber](https://data.mendeley.com/datasets/pf2w725pw3/1)

## Cara membentuk graf

1. Ambil tujuh simpul dari snapshot. Sambungkan `CC-08 → CC-09 → CC-10 → CC-11 → CC-12 → CC-13` di `x = 403`. Ruas-ruas ini berjumlah **480 satuan koordinat sumber**.
2. Dari `CC-13 = (403, 1111)` sampai `RC-13 = (686, 1111)`, tempatkan titik akses di tengah koridor pada `y = 1111`. Setiap titik mengambil nilai `x` dari slot rak yang dilayaninya. Slot dengan nilai `x` yang sama bisa berbagi titik akses.
3. Sambungkan titik akses menurut urutan `x`, dengan bobot berupa panjang tiap ruas pada koordinat sumber. NetworkX menghitung rute terpendek berbobot dengan Dijkstra. Graf dua arah juga dapat dipakai untuk rute kembali atau perjalanan antarlokasi. [Dokumentasi rute berbobot NetworkX](https://networkx.org/documentation/stable/reference/algorithms/shortest_paths.html)

```text
CC-08 → CC-09 → CC-10 → CC-11 → CC-12 → CC-13
                                          ↳ access@484 → access@534 → access@550 → access@566 → RC-13
```

Pusat slot rak tetap tersimpan sebagai posisi objek di snapshot. Gerakan picker berhenti di titik akses koridor. Jarak menggapai atau mengambil barang dari titik itu berada di luar model navigasi.

## Rute yang terverifikasi

| Lokasi picking | Pusat slot `(x, y)` | Titik akses `(x, y)` | Dari staging | Pergi–pulang |
|---|---:|---:|---:|---:|
| `M-07-13` | `(484, 1080)` | `(484, 1111)` | 561 | 1.122 |
| `M-06-13` | `(534, 1138)` | `(534, 1111)` | 611 | 1.222 |
| `M-06-12` | `(550, 1138)` | `(550, 1111)` | 627 | 1.254 |
| `M-06-11` | `(566, 1138)` | `(566, 1111)` | 643 | 1.286 |

Tabel menampilkan perjalanan terpisah dari staging ke tiap lokasi. Sebagai contoh, menuju `M-07-13` berarti **480** di koridor tengah ditambah **81** dari `CC-13` ke `access@484`, sehingga totalnya **561**. Jika keempat titik dikunjungi berurutan dari `access@484` hingga `access@566` lalu kembali, rutenya menempuh **1.286 satuan sumber**. Wave tetap berisi **24 unit** walaupun graf hanya memiliki empat titik akses picking.

## Sistem koordinat dan hasil pemeriksaan CAD

- `x` dan `y` memakai koordinat denah seperti tercantum di CSV. `z` merupakan indeks level dalam model domain. Staging menjadi referensi awal rute, sementara koordinat titik tetap mengikuti layout sumber.
- `Full layout.dwg` memiliki metadata `INSUNITS = 1`, yaitu inci untuk unit penyisipan pada gambar. Pembaca DWG melaporkan status `64` saat membuka file. Pemeriksaan memakai header dan titik sisip label dari 30 slot sampel yang berhasil dibaca. [Referensi variabel CAD dari Autodesk](https://damassets.autodesk.net/content/dam/autodesk/www/developer-network/platform-technologies/autocad-dxf-archive/acad_dxf_2006.pdf#page=27)
- Contoh sumbu X, pasangan `M-06-11` dan `M-06-12` berjarak `16` satuan di CSV dan sekitar `47,16` inci antartitik label di DWG. Contoh sumbu Y, pasangan `M-01-11` dan `M-02-11` berjarak `58` satuan di CSV dan sekitar `91,32` inci antartitik label di DWG. Pemeriksaan ini memakai titik sisip teks sebagai referensi. Label simpul koridor seperti `CC-08` dan `CC-13` belum ditemukan pada entitas teks yang diperiksa di DWG.

Perbandingan tersebut belum mendukung faktor konversi tunggal dari CSV ke meter. Bobot sisi disimpan sebagai `distance_source_units`. Kalibrasi jarak fisik memerlukan titik kontrol koridor yang dapat diidentifikasi pada kedua sumber.

## Cara memeriksa rute

Dari root repo, gunakan Python 3.11 atau lebih baru. Jalankan baris instalasi untuk menyiapkan paket dan NetworkX pada lingkungan Python yang digunakan.

```powershell
python -m pip install -e .
python -B -m skenaloka_warehouse.navigation.graph data/sample/wave_33871 --wave 33871
python -B -m unittest discover -s tests/unit -v
```

Perintah kedua menampilkan simpul yang dilewati serta jarak pergi dan pergi–pulang untuk setiap lokasi. Pengujian memeriksa jalur pergi dan kembali, posisi titik akses, perjalanan antarlokasi, dan penolakan jalur yang berada di luar zona MVP.
