# Kontrak Engineering API v1

## Versi produk 2.0

URL tetap memakai `/api/v1`. Semua POST memerlukan `application/json`. Respons API memakai `Cache-Control: no-store`. Layanan lokal memakai satu basis data per instalasi. Jangan memaparkannya ke internet tanpa kontrol akses yang sesuai.

| Rute | Perilaku tambahan |
|---|---|
| `POST /api/v1/shifts` | Mendukung `active_wave_limit`, `second_staging`, `stagger_s`, `packing_stop_s`, `packing_resume_after_s`, `transfer_mode` dan `agv_s`. Lihat [panduan 2.0](../releases/v2.0.md) untuk satuan dan contoh. |
| `POST /api/v1/shifts/compare/{policy}` | Menggunakan masukan shift yang sama. Pilih `storage`, `release`, `staging`, `schedule`, `disruption` atau `transfer`. Kedua hasil disimpan bersama dan bisa dibuka dari `trials[].run_id`. |
| `GET /api/v1/shifts/{run_id}` | `summary.report.operations` memuat pemenuhan, produktivitas, utilisasi, waktu antre dan kendala. Hasil lama dapat memiliki nilai null. |
| `POST /api/v1/assistant` | Kirim `action` bernilai `investigate_shift` untuk membaca temuan atau `test_recommendation` untuk menjalankan skenario, beserta `run_id` hasil Engineering. Skenario turunan memuat `report.parent_id` dan `report.variant`. |
| `GET /api/v1/forecast` | `blockers` menjelaskan syarat yang belum dipenuhi. `first_test_date`, `last_observation` dan `typical_error_units` memberi konteks evaluasi. |

## Skenario satu wave

Public Demo membaca paket JSON statis yang dibuat dari engine Python. Full Engineering Mode memakai rute `/api/v1` pada origin yang sama dan mengembalikan bentuk paket replay yang sama.

| Metode dan rute | Perilaku |
|---|---|
| `GET /api/v1/status` | `200` dengan dataset aktif, mode asisten, dan status kalender forecasting. |
| `POST /api/v1/runs` | Menerima `strategy`, `picker_count`, `cart_capacity_units`, `walking_speed_source_units_per_s`, dan `pick_time_s_per_unit`. Mengembalikan `201` setelah run selesai dan direkam. |
| `GET /api/v1/runs` | `200` dengan ringkasan run terakhir dari SQLite. |
| `GET /api/v1/runs/{run_id}` | `200` dengan layout, ringkasan, dan event run. ID yang tidak ditemukan menghasilkan `404`. |
| `GET /api/v1/compare?baseline_id=...&alternative_id=...` | `200` dengan kedua ringkasan, selisih KPI, dan perubahan kondisi eksperimen. |
| `GET /api/v1/forecast` | `200` dengan status kelayakan dan skor backtest jika tersedia. Prediksi kalender hanya diterbitkan jika data kalender dikonfirmasi. |
| `POST /api/v1/assistant` | Menjalankan tindakan terbatas `inspect`, `compare`, `experiment`, atau pertanyaan `chat` jika model dikonfigurasi. Jawaban memuat referensi run yang dipakai. |

Wave aktif adalah `33871`. Strategi yang tersedia adalah urutan sumber dan sapuan mulai dari lokasi terjauh. Validasi bentuk dan batas input memakai `422`. Run yang tidak dapat diselesaikan karena kapasitas atau stok menghasilkan `409` dan tidak direkam. Untuk sampel kecil, pembuatan run bersifat sinkron. `201` menandai hasil yang sudah siap dibaca.

FastAPI menghasilkan OpenAPI dari DTO Pydantic. Pengujian integrasi memeriksa rute, bentuk replay, dan hasil yang dibaca kembali dari SQLite. Public Demo dapat disajikan sebagai build statis, sementara Engineering Mode menggunakan backend lokal. [OpenAPI v1](../../contracts/openapi.json) · [Skema paket replay](../../contracts/v1/replay.schema.json)

Jalankan `python -m unittest discover -s tests/integration -v` untuk memeriksa kontrak melalui HTTP ASGI, atau buka `/docs` pada API yang sedang berjalan untuk mencoba permintaan langsung. Kasus browser juga menjalankan API melalui proxy Vite dan memeriksa hasil simulasi.
## Ekstensi shift v1.0.0-rc.1

Lihat [panduan shift](../releases/v1.0-rc.1.md) dan [OpenAPI](../../contracts/openapi.json). API satu wave tetap tersedia untuk regresi. Kontrak hasil shift berada di [shift.schema.json](../../contracts/v1/shift.schema.json).

## Pelacakan pesanan dan riwayat v1.4

| Permintaan | Hasil |
|---|---|
| `GET /api/v1/catalog?q=%2392489&status=all` | Pencarian pesanan `#92489` menampilkan empat wave. Sertakan `status=all` untuk memeriksa juga wave yang ditahan. |
| `GET /api/v1/catalog/33871` | Daftar tugas dan rincian pesanan. Sebanyak 24 dari 84 unit pesanan tersebut ada di wave ini. |
| `POST /api/v1/shifts` | Kirim `{"waves":["33785"],"picker_count":1,"stock_policy":"alternate","outbound_enabled":true}` untuk memproses pesanan 92053. Jejak berada di `summary.report.flow`. |
| `GET /api/v1/library/{kind}` | Gunakan `runs` atau `shifts` untuk `kind`. Parameter `archived`, `q`, dan `offset` memilih isi riwayat. Respons memuat hingga 20 `items` dan penanda `more`. |
| `POST /api/v1/library/{kind}` | Kirim `ids` berisi 1–100 ID beserta perubahan `label`, `notes`, `favorite` atau `archived`. Nilai `archived=true` memindahkan ke Sampah dan `false` memulihkan. Jika salah satu ID hilang, seluruh perubahan dibatalkan dengan respons 404. |

Perintah `python -m skenaloka_warehouse.experiments.publish_demo` juga memperbarui OpenAPI menggunakan SQLite sementara. Jalankan `python -m pytest tests/integration/test_library.py` untuk memeriksa kontrak, konsistensi transaksi dan migrasi riwayat.
