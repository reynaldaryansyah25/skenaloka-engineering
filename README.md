# Skenaloka Engineering Systems

**v2.0.0 · Analitik industri, eksperimen operasional dan investigasi shift.** [Panduan fase 5–8](docs/releases/v2.0.md) · [Panduan fase 1–4, skenario, asumsi dan fungsi file](docs/releases/v1.4.md) ·  [Panduan UI 01–09, fungsi file, dan verifikasi](docs/releases/v1.0.md) · [Hasil eksperimen dan batas validasi](docs/releases/v1.0-rc.1.md)

Intelligent Warehouse Digital Twin untuk eksperimen order picking. Python menjalankan aturan, rute, simulasi, dan penghitungan KPI. Browser menampilkan layout gudang dan memutar event Python. Sampel pertama adalah wave `33871`, dengan 24 unit di empat lokasi pada blok M kanan, level 1.

Untuk tur singkat, buka [Eksperimen](http://127.0.0.1:8080/#eksperimen) lalu **Galeri demo 3D**. Pilih **Transfer AGV**, buka **Ringkasan**, lalu pilih **Tinjau Transfer di gudang**. Untuk menjalankan percobaan sendiri, gunakan **Simulasi shift → Kebijakan & gangguan**.

## Menjalankan sistem

Siapkan Python 3.11+ dan Node.js 24. Dari root repositori, jalankan backend di terminal pertama.

```powershell
python -m pip install -e .
python -m uvicorn --factory skenaloka_warehouse.api.main:create_app --host 127.0.0.1 --port 8810
```

Di terminal kedua, jalankan frontend dan buka `http://127.0.0.1:5173`.

```powershell
cd apps/web
npm ci
npm run dev -- --host 127.0.0.1
```

**Public Demo** membuka gudang 3D. Halaman Ringkasan, Eksperimen, dan Data & wave memakai dua replay satu wave, enam pembanding shift, dan galeri berisi sembilan studi kasus dari Python. **Engineering** membuka Ringkasan dan menyediakan simulasi, katalog, riwayat SQLite, evaluasi ML, dan asisten melalui `/api/v1`. Buat versi lengkap dengan `npm run build`. Untuk publikasi mandiri, jalankan `npm run build:demo` di `apps/web` dan sajikan isi `apps/web/dist-demo/` melalui HTTP. Versi publik ini menyembunyikan kontrol yang bergantung pada API.

Alternatif lokal dengan Docker Compose dan Nginx, dari root repo.

```powershell
docker compose up --build -d
```

Buka `http://127.0.0.1:8080`. SQLite disimpan pada volume `engineering-runs`. Backend lokal juga menyajikan dokumentasi interaktif di `http://127.0.0.1:8810/docs` bila dijalankan langsung.

## Menjelajahi gudang 3D

1. Gudang terbuka di **00:00**. Pilih **Demo terpandu** untuk mengikuti pesanan 92053 sampai pengiriman. Di panel pesanan, bandingkan **Stok awal** dan **Rak alternatif**. Pilih **Skenario wave → Baseline** untuk memeriksa wave 33871.
2. Klik penunjuk waktu berjalan untuk kembali ke **00:00** di `CC-08`. Pilih putar, atur kecepatan, atau geser waktu. Di akhir replay, panel menunjukkan **24/24 unit diserahkan**.
3. Pilih **Stok** untuk memeriksa saldo per lokasi atau **Aktivitas** untuk melompat ke suatu event. Pencarian menerima kode lokasi, SKU, dan nama picker. Pada ponsel, buka panel informasi dari menu kanan atas.
4. Gunakan menu kamera di kiri bawah untuk melihat denah, mengorbit, mengikuti picker, atau memeriksa rak. Pilih **Mode Demo** lalu **Engineering** untuk menjalankan skenario melalui API lokal.

Denah memuat 2.292 lokasi di empat level. Baseline `33871` melayani empat lokasi. Pilih **Demo 3 wave** atau **Skenario wave → Shift multi-zona** untuk demo 72 unit. Pilih **Simulasi shift** di ikon kalender pada bilah alat untuk membuka katalog dan menjalankan eksperimen. [Peta file visualisasi dan sumber aset](docs/implementation.md#tahap-5--replay-gudang-3d)

## Eksperimen dan AI

Scenario Lab mendukung satu hingga lima picker, kapasitas troli, kecepatan jalan, durasi per unit, dan strategi rute. Rute alternatif mengunjungi sisi terjauh lebih dulu. Untuk geometri wave `33871`, alternatif itu mengubah urutan pengambilan, dengan jarak dan durasi yang tetap setara untuk satu picker.

Forecast menampilkan backtest kronologis untuk rata-rata tujuh observasi dan Ridge. Docker juga menjalankan LightGBM. Untuk mengaktifkannya secara lokal, pasang `python -m pip install -e '.[forecast]'` dan setel `SKENALOKA_BOOST=1`. Kalender histori publik belum terverifikasi. Untuk data harian yang lengkap dan telah dikonfirmasi, setel `SKENALOKA_FORECAST_DATA` ke CSV dengan kolom `date,units` dan `SKENALOKA_CALENDAR_VERIFIED=1` pada backend yang dijalankan langsung.

Asisten lokal dapat membaca kondisi, membuat run, dan membandingkan run. Untuk mode chat LLM, konfigurasikan `SKENALOKA_LLM_API_KEY` dan `SKENALOKA_LLM_MODEL` pada backend. `SKENALOKA_LLM_BASE_URL` opsional untuk provider yang kompatibel dengan Chat Completions. Docker Compose membaca variabel tersebut dari lingkungan atau `.env` lokal. Jawaban model membawa bukti tool dan ID run yang dikembalikan engine. [Dokumentasi function calling](https://developers.openai.com/api/docs/guides/function-calling)

## Verifikasi dan alur belajar

```powershell
python -m pip install -e '.[test]'
python -m pytest
python -m skenaloka_warehouse.experiments.publish_demo
cd apps/web
npm test
npm run build
npm run build:demo
npx playwright install chromium
npm run test:e2e
```

Aktifkan `SKENALOKA_TEST_ENGINEERING=1` pada backend uji dengan SQLite terpisah. Tes Engineering menyimpan eksperimen dan menguji pemulihan. [Roadmap](docs/roadmap.md) · [Peta implementasi dan fungsi file](docs/implementation.md) · [Kontrak API](docs/api/engineering.md) · [Sumber dataset](docs/dataset/source-audit.md)
