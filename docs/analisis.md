# Model dan analisis

[Beranda](../README.md) · [Operasi gudang](operasi-gudang.md) · [Referensi API](api.md)

## Memilih metode

| Pertanyaan | Metode | Cara membaca hasil |
|---|---|---|
| Berapa lama satu wave akan selesai? | Estimasi durasi picking untuk profil yang didukung. | Gunakan sebagai perkiraan awal. Verifikasi dengan simulasi pada profil yang sama. |
| Apakah rute atau kapasitas lain lebih baik? | Eksperimen beberapa konfigurasi dengan SimPy. | Periksa unit selesai, durasi, antrean, dan kebutuhan tenaga kerja secara bersamaan. |
| Mengapa pesanan belum terkirim? | Rekonsiliasi pesanan lintas wave dan penelusuran peristiwa. | Bedakan kekurangan di luar shift, stok, akses, antrean, dan waktu muat. |
| Seberapa stabil hasilnya? | Pengulangan dengan variasi parameter dan nilai awal generator acak yang dicatat. | Bandingkan median, persentil ke-90, dan konfigurasi terburuk yang diuji. |
| Berapa permintaan esok hari? | Evaluasi kronologis volume harian dengan pemeriksaan kalender. | Perkiraan berikutnya tersedia setelah kalender dan kelengkapan observasi memenuhi syarat. |

## Rute, kapasitas, dan stok

[NetworkX](../src/skenaloka_warehouse/navigation/facility.py) menghitung jalur antar titik akses. [Strategi picking](../src/skenaloka_warehouse/optimization/shift.py) memilih urutan tujuan di sepanjang perjalanan. `source_order` mengikuti urutan sumber, `farthest_first` mendahulukan lokasi jauh, `nearest` mendahulukan lokasi terdekat, dan `two_opt` mencoba memperpendek rute dengan membalik urutan sebagian kunjungan. Hasil heuristik bergantung pada graf dan urutan awal.

[Perbandingan kebijakan](../src/skenaloka_warehouse/optimization/policies.py) mencakup penempatan barang, rilis wave, staging, gangguan, dan transfer. Kandidat dinilai melalui simulasi. Rute yang lebih pendek masih dapat menambah waktu tunggu jika beberapa picker tiba di lorong yang sama secara bersamaan.

| Kebijakan stok | Perlakuan ketika stok di lokasi asal tidak cukup |
|---|---|
| `strict` | Menghentikan skenario dan melaporkan kekurangan pada lokasi yang dapat dilayani. |
| `backlog` | Melayani stok yang tersedia dan mencatat sisanya sebagai pekerjaan tertunda. |
| `provision` | Menambahkan stok asumsi pada lokasi asal untuk memenuhi kekurangan. |
| `alternate` | Mencari lokasi terjangkau dengan referensi dan ukuran sama. Sisa kebutuhan yang belum terpenuhi tetap tercatat. |
| `replenish` | Menggunakan alternatif yang tersedia terlebih dahulu, kemudian memodelkan tambahan stok untuk kekurangan yang memenuhi syarat. |

Lokasi tertutup dan kebutuhan alat angkat diperiksa terpisah dari stok. [Alokasi](../src/skenaloka_warehouse/data/shift.py) mempertimbangkan jarak pergi-pulang ke lokasi alternatif dan jumlah unit yang masih dibutuhkan. Tambahan stok dalam eksperimen tidak memperbarui persediaan fisik.

[Studi tenaga kerja](../src/skenaloka_warehouse/optimization/staffing.py) membandingkan jumlah pekerja dan biaya menurut parameter yang dimasukkan. [Uji risiko](../src/skenaloka_warehouse/optimization/risk.py) memvariasikan kecepatan berjalan, waktu picking, dan waktu pengemasan jika pengiriman aktif. Sebaran hasil mencerminkan rentang parameter yang dipilih pengguna.

## Estimasi durasi picking

[Model Ridge](../data/models/picking-v1.json) memperkirakan waktu penyelesaian yang akan dihasilkan simulator. Label pelatihan berasal dari SimPy. Galat pada tabel di bawah ini mengukur kedekatan prediksi dengan simulator. Akurasi terhadap waktu aktual pekerja perlu diukur menggunakan catatan WMS terpisah.

**Profil pelatihan** mencakup satu wave katalog bertanggal dengan 24 unit, satu picker, kapasitas troli 24 unit, urutan sumber, dan perjalanan sampai staging. Stok yang kurang pada profil pelatihan diasumsikan tersedia. Pengiriman, pekerjaan gabungan beberapa wave, dan CSV pilot berada di luar cakupan. [Pemeriksaan profil](../src/skenaloka_warehouse/ml/picking.py) mengembalikan alasan jika estimasi tidak berlaku. Pengguna tetap dapat menjalankan simulasi.

[Fitur sebelum keberangkatan](../src/skenaloka_warehouse/ml/picking_dataset.py) mencakup jumlah lokasi, blok, tugas, tugas di atas level dua, rentang koordinat X dan Y, level tertinggi, serta jarak Manhattan menurut urutan sumber. Jarak Manhattan adalah fitur perkiraan. Simulator menggunakan graf koridor untuk menghitung perjalanan.

### Evaluasi model

Data dipisahkan secara kronologis berdasarkan waktu pembuatan pesanan. Pesanan yang sudah masuk ke bagian sebelumnya dikeluarkan dari bagian berikutnya. Sebanyak 3.211 wave Januari–Juli 2023 dipakai untuk pelatihan, 672 wave Agustus untuk validasi, dan 893 wave September–Oktober untuk pengujian.

| Model | MAE validasi | MAE uji | WAPE uji |
|---|---:|---:|---:|
| Jarak dan jumlah pemberhentian | 20,027 detik | 21,007 detik | 5,42% |
| **Ridge** | **17,726 detik** | 18,442 detik | 4,76% |
| LightGBM | 17,883 detik | 18,275 detik | 4,72% |

MAE adalah rata-rata selisih absolut antara prediksi dan durasi simulasi. WAPE membagi jumlah selisih absolut dengan total durasi acuan. Ridge dipilih berdasarkan MAE validasi terendah. Hasil uji LightGBM sedikit lebih rendah dan dilaporkan terpisah agar data uji tetap berfungsi sebagai pemeriksaan akhir.

[Kalibrasi rentang](../src/skenaloka_warehouse/ml/intervals.py) menggunakan 210 contoh dan mengevaluasi 683 contoh berikutnya. Kelompok dibentuk menurut jumlah pemberhentian. Rentang tersebut menggambarkan variasi galat pada sampel sejenis. Untuk memeriksa satu prediksi, bandingkan dengan hasil simulasi wave yang sama.

## Permintaan harian

[Evaluasi volume harian](../src/skenaloka_warehouse/ml/forecast.py) memerlukan sedikitnya 30 tanggal unik yang berurutan secara kronologis dan jumlah unit nonnegatif. Sistem memilih model pada periode validasi dan menilai galat pada periode sesudahnya.

[Data harian bawaan](../data/sample/daily_order_observations.csv) memiliki 110 hari tanpa catatan di antara pengamatan pertama dan terakhir. Hari kosong dapat berarti libur, tidak ada pesanan, atau data belum masuk. Pengelola data perlu mengonfirmasi kalender dan melengkapi deret tanggal. Pengaturan `SKENALOKA_CALENDAR_VERIFIED=1` saja tidak mengatasi tanggal yang masih hilang.

## Diagnosis dan asisten

[Diagnosis lokal](../src/skenaloka_warehouse/agent/diagnosis.py) memeriksa kebutuhan pesanan, wave terkait, kekurangan SKU, serah terima, dan pengiriman. Contohnya, untuk pesanan #89518, periksa terlebih dahulu jumlah di luar shift sebelum menilai kapasitas pengemasan. [Studi pesanan](../src/skenaloka_warehouse/agent/order_study.py) menguji dampak penambahan wave dan ketersediaan stok.

Asisten opsional dapat menggunakan Gemini atau penyedia yang kompatibel dengan konfigurasi server. Ketika pengguna mengirim pertanyaan ke model, teks pertanyaan dan hasil alat yang diperlukan dapat diteruskan ke penyedia, termasuk angka operasi dan identitas terkait. Hindari memasukkan data pelanggan atau informasi rahasia ke dalam pertanyaan.

[Alat percakapan](../src/skenaloka_warehouse/agent/tools.py) membaca bukti dan hasil simulasi. Tindakan yang menyimpan eksperimen menggunakan jalur persetujuan tersendiri. Periksa angka pada rekaman dan laporan sumber sebelum mengambil keputusan. Estimasi picking, diagnosis lokal, serta simulasi dapat berjalan tanpa kunci API.
