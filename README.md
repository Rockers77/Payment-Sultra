# iBox Intelligence — Payment Report Dashboard (Sulawesi Tenggara)

Modern Minimalist Business Intelligence Dashboard untuk monitoring performa transaksi payment wilayah **Sulawesi Tenggara** (**Kendari**, **Kolaka**, **Buton**) yang terintegrasi secara **live & auto-refresh berkala** dengan Google Sheets **Payment Sultra**.

## Struktur File

- `index.html` — Versi **Web / GitHub Pages (Hybrid Live API + Snapshot Fallback)**. Langsung tampil cepat menggunakan snapshot tertanam, lalu otomatis menarik data live terbaru dari Google Sheets via Apps Script JSON API (`?api=1`) dan mendukung **Auto-Refresh berkala** (5 / 10 / 30 menit) serta tombol **Refresh Data**.
- `apps-script/Code.gs` — Backend **Google Apps Script** yang melayani:
  - Web App langsung (`doGet` tanpa parameter)
  - **JSON API endpoint** (`?api=1` dan `?api=1&refresh=1`) untuk *live fetch* dari GitHub Pages / website eksternal
  - Agregasi bulanan & harian (`dailyStore`, `dailyFin` per store), *equivalent-day slicing* (MoM & YoY), *exclude* `VOUCHER`, `RJ`, & `#N/A`, serta *chunked caching*.
- `apps-script/Index.html` — Frontend Web App jika dibuka langsung melalui URL Google Apps Script.

## 5 Halaman Utama

1. **Dashboard** — 6 KPI utama (MTD, Estimate, Total Transaction, Average Payment, Best Performing Payment, Top Payment Share), Monthly Payment Overview, Payment Performance, Daily Payment Trend, Transaction Trend & Insights, serta Peta Geografis **Sulawesi Tenggara** interaktif.
2. **Summary Financing** — Khusus partner Financing (`KREDIVO`, `INDODANA`, `HOME CREDIT`, `AKULAKU`, `KREDIT PLUS`, `SHOPEE PAY`, `SAMSUNG FINANCE`, dll.) dengan **Daily Financing Trend** di bagian atas, Peta Sulawesi Tenggara interaktif, tabel perbandingan, tren bulanan, donut kontribusi, serta **Financing Dominance & Executive Highlights** (3 Tahun, 1 Tahun, 3 Bulan terakhir) di bagian bawah.
3. **City (Sultra)** — Monitoring performa per kota (**Kendari**, **Kolaka**, **Buton**), peta Sulawesi Tenggara interaktif, tabel performa, Daily City Trend, Monthly Trend, dan City Ranking.
4. **Channel** — Performa berdasarkan channel retail (`IBOX`, `ERAFONE`, `ERAFONE & MORE`, `NASA`, `MI STORE`, `HUAWEI`), Daily Channel Trend, perbandingan bar/donut, dan analisis pergeseran share.
5. **Store** — Monitoring performa seluruh 13 toko dengan toggle **`Semua Payment` | `By Financing`**, dropdown partner Financing, Daily Store Trend (dengan dropdown pemilih toko), Monthly Trend, dan panel **Detail Store** (termasuk *Share Financing Toko* dan breakdown per partner).

## Cara Mengaktifkan Live Sync & Auto-Refresh Berkala di GitHub Pages

1. **Deploy `Code.gs` sebagai Web App di Google Sheets:**
   - Buka Google Sheets **Payment Sultra** → **Extensions → Apps Script**.
   - Paste isi `apps-script/Code.gs` ke `Code.gs` (dan `apps-script/Index.html` ke `Index.html`).
   - Klik **Deploy → New deployment** (atau *Manage deployments → Edit → New version*) → pilih **Web app**, **Execute as: `Me`**, **Who has access: `Anyone`**.
   - Salin **Web App URL** (`https://script.google.com/macros/s/.../exec`).
2. **Hubungkan ke `index.html` (pilih salah satu cara):**
   - **Cara A (Untuk seluruh tim via GitHub Pages):** Buka `index.html`, cari baris `const DEFAULT_API_URL = '';`, lalu isi dengan Web App URL Anda dan commit ke GitHub. Semua orang yang membuka URL GitHub Pages akan otomatis mendapatkan data live + auto-refresh tiap 10 menit.
   - **Cara B (Langsung dari UI Dashboard):** Klik tombol **Sync API** di pojok kanan atas dashboard, tempel Web App URL, pilih interval auto-refresh (`5 / 10 / 30 Menit`), lalu klik **Simpan & Sync Sekarang**.
