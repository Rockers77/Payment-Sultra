# iBox Intelligence — Payment Report Dashboard (Sulawesi Tenggara)

Modern Minimalist Business Intelligence Dashboard untuk monitoring performa transaksi payment wilayah **Sulawesi Tenggara** (**Kendari**, **Kolaka**, **Buton**) yang terintegrasi dengan Google Sheets **Payment Sultra**.

## Struktur File

- `index.html` — Versi **Standalone HTML** (self-contained, dapat langsung dibuka di browser tanpa server, data tertanam s/d 25 Des 2026).
- `apps-script/Code.gs` — Backend **Google Apps Script** untuk membaca tab `Data` di Google Sheets secara live, melakukan agregasi bulanan & harian (`dailyStore`, `dailyFin`), *equivalent-day slicing* (MoM & YoY), *exclude* `VOUCHER`, `RJ`, & `#N/A`, serta *chunked caching*.
- `apps-script/Index.html` — Frontend **Google Apps Script Web App** yang terhubung ke `Code.gs` melalui `google.script.run`.

## 5 Halaman Utama

1. **Dashboard** — 6 KPI utama (MTD, Estimate, Total Transaction, Average Payment, Best Performing Payment, Top Payment Share), Monthly Payment Overview, Payment Performance, Daily Payment Trend, Transaction Trend & Insights, serta Peta Geografis **Sulawesi Tenggara** interaktif.
2. **Summary Financing** — Khusus partner Financing (`KREDIVO`, `INDODANA`, `HOME CREDIT`, `AKULAKU`, `KREDIT PLUS`, `SHOPEE PAY`, `SAMSUNG FINANCE`, dll.) dengan **Daily Financing Trend** di bagian atas, Peta Sulawesi Tenggara interaktif, tabel perbandingan, tren bulanan, donut kontribusi, serta **Financing Dominance & Executive Highlights** (3 Tahun, 1 Tahun, 3 Bulan terakhir) di bagian bawah.
3. **City (Sultra)** — Monitoring performa per kota (**Kendari**, **Kolaka**, **Buton**), peta Sulawesi Tenggara interaktif, tabel performa, Daily City Trend, Monthly Trend, dan City Ranking.
4. **Channel** — Performa berdasarkan channel retail (`IBOX`, `ERAFONE`, `ERAFONE & MORE`, `NASA`, `MI STORE`, `HUAWEI`), Daily Channel Trend, perbandingan bar/donut, dan analisis pergeseran share.
5. **Store** — Monitoring performa seluruh 13 toko dengan toggle **`Semua Payment` | `By Financing`**, dropdown partner Financing, Daily Store Trend (dengan dropdown pemilih toko), Monthly Trend, dan panel **Detail Store** (termasuk *Share Financing Toko* dan breakdown per partner).

## Cara Deploy ke Google Apps Script

1. Buka Google Sheets **Payment Sultra** → **Extensions → Apps Script**.
2. Paste isi `apps-script/Code.gs` ke file `Code.gs`.
3. Buat file HTML bernama **`Index`** (`Index.html`) dan paste isi `apps-script/Index.html`.
4. Simpan (`Ctrl+S`), lalu klik **Deploy → New deployment → Web app** (`Execute as: Me`).
