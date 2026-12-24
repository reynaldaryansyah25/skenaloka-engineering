# Baseline SimPy wave 33871

Satu picker berangkat dari `CC-08` dengan troli kosong, mengambil 24 unit sesuai urutan picking list, lalu kembali ke `CC-08` dan menyerahkan seluruh unit. Engine memakai snapshot CSV tahap 2 dan graf koridor tahap 3. SimPy memajukan waktu simulasi saat proses menunggu perpindahan atau pengambilan. [Dokumentasi waktu simulasi SimPy](https://simpy.readthedocs.io/en/stable/topical_guides/environments.html)

## Input dan asumsi

- Dataset berada di `data/sample/wave_33871/`. Stok skenario dimulai dari 18 unit untuk setiap pasangan SKU–lokasi yang dilayani.
- Skenario memakai satu picker, kapasitas troli 24 unit, kecepatan 10 satuan koordinat sumber per detik, dan durasi picking 2 detik per unit. Penyerahan di staging dicatat saat picker tiba. Run bersifat deterministik, dengan durasi yang sama untuk input dan konfigurasi yang sama. [Konfigurasi baseline](../../scenarios/warehouse/baseline.json)
- Kecepatan dan durasi picking adalah **asumsi simulasi**. Jarak dilaporkan dalam satuan koordinat sumber sampai transformasi fisik terkalibrasi. [Audit koordinat dan skala](../architecture/layout-coordinates.md)

## Event dan pergerakan stok

Trace berisi 20 event yang berurutan menurut `sequence` dan `sim_time_s`. Setiap event memuat `run_id`, identitas picker, jenis event, dan payload. `MOVE_STARTED` dan `MOVE_COMPLETED` menyimpan daftar simpul, jarak, dan durasi. `PICK_STARTED` dan `PICK_COMPLETED` mencatat pengambilan per kelompok SKU–lokasi yang berurutan. Baris picking sumber yang identik tetap dihitung dalam kuantitas. [Kontrak JSON Schema](../../contracts/v1/event.schema.json)

| Waktu simulasi | Event | Hasil |
|---:|---|---|
| 0,0 s | `WAVE_ASSIGNED` | Picker menerima wave di `CC-08`. |
| 70,1 s | `PICK_COMPLETED` | `M-07-13`, 7 unit. Troli 7 unit, stok tersisa 11. |
| 81,1 s | `PICK_COMPLETED` | `M-06-13`, 3 unit. Troli 10 unit, stok tersisa 15. |
| 98,7 s | `PICK_COMPLETED` | `M-06-12`, 8 unit. Troli 18 unit, stok tersisa 10. |
| 112,3 s | `PICK_COMPLETED` | `M-06-11`, 6 unit. Troli 24 unit, stok tersisa 12. |
| 176,6 s | `WAVE_COMPLETED` | Picker kembali ke `CC-08`, menyerahkan 24 unit, dan mengosongkan troli. |

Saldo stok rak bergerak dari **72 menjadi 48 unit**. Selisih 24 unit sama dengan total yang diserahkan di staging.

## KPI baseline

| KPI | Hasil | Cara hitung |
|---|---:|---|
| Unit diserahkan | 24 dari 24 | `7 + 3 + 8 + 6`, diterima di staging. |
| Backlog | 0 unit | `24 − 24`. |
| Lokasi dikunjungi | 4 | Jumlah lokasi unik pada `PICK_COMPLETED`. |
| Jarak tempuh | 1.286 satuan sumber | `561 + 50 + 16 + 16 + 643`. |
| Waktu jalan | 128,6 s | `1.286 / 10`. |
| Waktu picking | 48,0 s | `24 × 2`. |
| Makespan | 176,6 s | `128,6 + 48,0`. |
| Throughput simulasi | 489,24 unit/jam | `24 × 3.600 / 176,6`. |
| Utilisasi picker | 100% | Waktu jalan dan picking dibagi makespan. Model ini berjalan tanpa antrean. |

## Cara menjalankan dan memeriksa

Dari root repo dengan Python 3.11 atau lebih baru, siapkan paket proyek di lingkungan Python yang dipakai. Runner menulis run baru di `artifacts/runs/<run_id>/` pada setiap eksekusi.

```powershell
python -m pip install -e .
$runDir = python -B -m skenaloka_warehouse.experiments.runner scenarios/warehouse/baseline.json data/sample/wave_33871
$summary = Get-Content -LiteralPath "$runDir/summary.json" -Raw | ConvertFrom-Json
$events = Get-Content -LiteralPath "$runDir/events.jsonl" | ForEach-Object { ConvertFrom-Json -InputObject $_ }
$picked = ($events | Where-Object event_type -eq 'PICK_COMPLETED' |
    ForEach-Object { $_.payload.quantity } | Measure-Object -Sum).Sum
$finish = $events[-1]

if ($picked -ne 24 -or $finish.event_type -ne 'WAVE_COMPLETED' -or
    $finish.payload.delivered_units -ne 24 -or $finish.payload.staging_node_id -ne 'CC-08') {
    throw 'Hasil wave 33871 tidak sesuai.'
}

$summary.kpis
```

Run contoh sudah tersedia. `events.jsonl` menyimpan jejak yang bisa ditelusuri baris demi baris. `summary.json` menyimpan parameter, KPI, serta stok awal dan akhir. [Jejak event](../../artifacts/runs/c1a8e7cf59ae41c6a24c1efab658ddde/events.jsonl) · [Ringkasan KPI](../../artifacts/runs/c1a8e7cf59ae41c6a24c1efab658ddde/summary.json)

Jalankan pemeriksaan otomatis untuk kontrak event, waktu, konservasi stok, pengulangan skenario, dan kegagalan saat kapasitas troli kurang.

```powershell
python -B -m unittest discover -s tests/integration -v
```
