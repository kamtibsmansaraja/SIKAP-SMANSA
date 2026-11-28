<div align="center">
<img src="Aset/logo/LOGO%20SMANSA.webp" alt="Logo SMA Negeri 1 Singaraja" width="120" />

SIKAP SMANSA
 
**Sistem Informasi Ketertiban dan Aturan Pelajar**
 
Aplikasi web (PWA) untuk pencatatan, pemantauan, dan pembinaan pelanggaran siswa di SMA Negeri 1 Singaraja.
 
![Versi](https://img.shields.io/badge/versi-1.2-1e3a5f?style=for-the-badge)
![Rilis](https://img.shields.io/badge/rilis-2026-3b82f6?style=for-the-badge)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8?style=for-the-badge)
![Supabase](https://img.shields.io/badge/backend-Supabase-3ecf8e?style=for-the-badge&logo=supabase&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-f7df1e?style=for-the-badge&logo=javascript&logoColor=black)
 
Dirilis tahun **2026** oleh **KAMTIB SMANSA**
Dikembangkan oleh **Dewa Putu Bagus Hoya Hardyana**
 
</div>

 
## Daftar Isi
 
- [Tentang Aplikasi](#tentang-aplikasi)
- [Fitur Utama](#fitur-utama)
- [Peran Pengguna](#peran-pengguna)
- [Tahapan Pembinaan Berdasarkan Poin](#tahapan-pembinaan-berdasarkan-poin)
- [Teknologi](#teknologi)
- [Struktur Proyek](#struktur-proyek)
- [Struktur Data (Supabase)](#struktur-data-supabase)
- [Instalasi dan Menjalankan](#instalasi-dan-menjalankan)
- [Konfigurasi Supabase](#konfigurasi-supabase)
- [Deployment](#deployment)
- [Memasang sebagai Aplikasi (PWA)](#memasang-sebagai-aplikasi-pwa)
- [Keamanan](#keamanan)
- [Roadmap](#roadmap)
- [Kontribusi](#kontribusi)
- [Kredit](#kredit)
- [Lisensi](#lisensi)
---
 
## Tentang Aplikasi
 
**SIKAP SMANSA** adalah sistem informasi yang digunakan tim **Keamanan dan Ketertiban (KAMTIB) SMANSA** untuk mengelola data ketertiban siswa secara digital. Aplikasi menggantikan pencatatan manual dengan alur kerja yang terpusat: petugas mencatat pelanggaran, poin terakumulasi otomatis, guru wali dan wali kelas memantau pembinaan, dan siswa dapat melihat catatannya sendiri serta menyampaikan laporan.
 
Tujuan utama:
 
- **Pencatatan cepat** pelanggaran dan barang sitaan langsung dari ponsel saat patroli.
- **Transparansi** bagi siswa, guru wali, dan wali kelas melalui portal masing-masing.
- **Pembinaan terarah** dengan tahapan tindak lanjut otomatis berdasarkan akumulasi poin.
- **Laporan siap cetak** dalam format PDF dan Excel untuk arsip dan rapat.
## Fitur Utama
 
### Dashboard
- Grafik pelanggaran bulan ini dan grafik jenis pelanggaran terbanyak (Chart.js).
- **Pemantauan Pembinaan dan Tindak Lanjut** yang mengelompokkan siswa berdasarkan rentang poin.
- Daftar aktivitas terbaru.
### Input dan Riwayat Pelanggaran
- Form input pelanggaran dengan pilihan kelas, siswa, jenis pelanggaran, dan catatan.
- Riwayat pelanggaran dengan pencarian, filter, dan pagination.
- Edit dan hapus data (sesuai hak akses peran).
- **Status penanganan** pada setiap pelanggaran: *Belum di proses*, *Sedang di proses*, *Sudah di proses*.
- Cetak atau unduh riwayat sebagai PDF.
### Pendataan Barang Sitaan
- Input barang sitaan lengkap dengan foto barang.
- Pelacakan status barang: *Disita* dan *Dikembalikan*.
- Surat Pernyataan Pengambilan Barang Sitaan (SP2BS KAMTIB 2026) tersedia sebagai berkas unduhan.
- Daftar barang sitaan dengan pratinjau foto.
### Export Laporan
- Dua jenis laporan: **Catatan Pelanggaran Siswa** dan **Data Barang Sitaan Siswa**.
- Format keluaran **PDF** dan **Excel (.xlsx)** dengan styling.
- Periode fleksibel: bulanan, tahunan, *all-time*, dan **tahun ajaran (Juli-Juni)**.
- Rekap poin dengan urutan terbesar ke terkecil atau sebaliknya.
### Portal Siswa
Setiap siswa memiliki portal pribadi dengan empat tab:
 
| Tab | Fungsi |
|-----|--------|
| **Pelanggaranku** | Melihat riwayat dan total poin pelanggaran sendiri, dengan filter bulan. |
| **Buku Tata Tertib** | Membaca Buku Tata Tertib Siswa 2026 dengan tampilan buku yang bisa dibalik (page-flip). |
| **PBS** | Informasi barang sitaan dan mekanisme pengambilannya. |
| **Laporan Siswa** | Formulir laporan **pelanggaran** atau **perundungan**, lengkap dengan data pelapor, detail kejadian, dan foto bukti (opsional). |
 
### Smansa Bersuara
Kanal laporan dari siswa yang masuk ke tim untuk ditinjau. Laporan ditandai dengan status **Belum**, **Sedang**, atau **Selesai**, dan hasil tinjauannya ditampilkan di halaman *Laporan Siswa*.
 
### Portal Guru Wali
- Melihat pelanggaran anak wali.
- Memantau pembinaan tingkat lanjut untuk siswa binaannya.
### PWA dan Notifikasi
- Dapat dipasang ke layar utama ponsel dan desktop.
- Service Worker dengan cache aset untuk memuat lebih cepat dan tetap dapat dibuka saat jaringan tidak stabil.
- Dukungan notifikasi push (Web Push) pada portal siswa.
## Peran Pengguna
 
Aplikasi mengarahkan pengguna ke halaman yang sesuai setelah login:
 
| Peran | Halaman tujuan |
|-------|----------------|
| Admin / Administrator | Dashboard (akses penuh) |
| Petugas KAMTIB | Dashboard, input, riwayat, barang sitaan, export |
| Pembina Kesiswaan | Dashboard dan pemantauan pembinaan |
| Wali Kelas, Admin Kelas, Guru BK | Dashboard sesuai hak akses |
| Guru Wali | Portal Guru Wali |
| Siswa | Portal Siswa |
 
> Hak akses rinci untuk tiap peran diatur di `js/core/auth.js` dan dibatasi di sisi basis data melalui Row Level Security Supabase.
 
## Tahapan Pembinaan Berdasarkan Poin
 
Dashboard menampilkan tindak lanjut otomatis sesuai akumulasi poin siswa:
 
| Rentang Poin | Tindak Lanjut / Sanksi |
|--------------|------------------------|
| 66 - 135 | Komunikasi dengan orang tua/wali, wali kelas, guru wali, dan guru BK; bimbingan. Catatan wali kelas, guru wali, dan BK. |
| 136 - 184 | Komunikasi dan bimbingan seperti di atas. **Surat perjanjian 1**. |
| 185 - 214 | Komunikasi dan bimbingan seperti di atas. **Surat perjanjian 2 bermaterai**. |
| 215 - 249 | **Pembinaan selama 5 hari** (belajar dari rumah) didampingi orang tua. |
| 250 ke atas | Komunikasi dengan orang tua/wali; tindak lanjut surat SP1, SP2, dan pembinaan di rumah. Siswa **dikembalikan kepada orang tua oleh sekolah**. |
 
> Ketentuan lengkap mengacu pada **Buku Tata Tertib Siswa Tahun 2026** di `Aset/file/`.
 
## Teknologi
 
| Lapisan | Teknologi |
|---------|-----------|
| Frontend | HTML5, CSS3, JavaScript (Vanilla ES6+), tanpa framework |
| Backend / Database | [Supabase](https://supabase.com) (PostgreSQL, Auth, REST API) |
| Grafik | [Chart.js](https://www.chartjs.org) 3.9.1 |
| Notifikasi UI | [SweetAlert2](https://sweetalert2.github.io) 11 |
| Export | [html2pdf.js](https://github.com/eKoopmans/html2pdf.js) 0.10.1, [xlsx-js-style](https://github.com/gitbrent/xlsx-js-style) 1.2.0 |
| Buku Tata Tertib | [pdf.js](https://mozilla.github.io/pdf.js/) 3.11.174, [StPageFlip](https://github.com/Nodlik/StPageFlip) 2.0.7 |
| PWA | Web App Manifest, Service Worker, Web Push |
| Layanan Node (opsional) | Express, Cloudinary, web-push, serverless-http |
 
Seluruh library frontend dimuat melalui CDN, sehingga tidak perlu proses build.
 
## Struktur Proyek
 
```text
SIKAP_SMANSA/
├── index.html                # Halaman pembuka: cek sesi lalu arahkan sesuai peran
├── manifest.json             # Konfigurasi PWA
├── service-worker.js         # Cache dan dukungan offline
├── package.json              # Dependensi Node (layanan opsional)
├── Aset/
│   ├── file/                 # Buku Tata Tertib 2026 dan SP2BS KAMTIB 2026 (PDF)
│   ├── image/                # Latar login dan header laporan
│   └── logo/                 # Logo SMANSA, logo KAMTIB, ikon PWA
├── css/
│   └── style.css             # Seluruh gaya antarmuka
├── js/
│   ├── core/                 # Modul inti
│   │   ├── auth.js               # Autentikasi, sesi, dan hak akses peran
│   │   ├── supabase-config.js    # Inisialisasi klien Supabase
│   │   ├── supabase-data.js      # Lapisan akses data (CRUD, cache lokal)
│   │   ├── smansa-bersuara-review.js  # Tinjauan laporan Smansa Bersuara
│   │   ├── officer-options.js    # Daftar petugas, pembina, wali kelas
│   │   ├── custom-select.js      # Komponen dropdown
│   │   └── ...                   # Utilitas (debug, scroll-reveal, push, dll.)
│   ├── pages/                # Logika tiap halaman
│   │   ├── dashboard.js
│   │   ├── input.js
│   │   ├── riwayat.js
│   │   ├── barang-sitaan.js
│   │   ├── export.js
│   │   ├── student.js
│   │   └── wali.js
│   └── violation-status.js   # Normalisasi status penanganan pelanggaran
└── pages html/
    ├── login.html
    ├── dashboard.html
    ├── input.html
    ├── riwayat.html
    ├── barangsitaan.html
    ├── export.html
    ├── laporan.html
    ├── siswa.html
    └── wali.html
```
 
## Struktur Data (Supabase)
 
Aplikasi membaca dan menulis ke tabel berikut pada proyek Supabase:
 
| Tabel | Isi |
|-------|-----|
| `DATA_SISWA` | Data siswa (nama, kelas, nomor absen) |
| `DATA_PELANGGARAN` | Catatan pelanggaran siswa dan statusnya |
| `DATA_POIN_PELANGGARAN` | Master jenis pelanggaran dan bobot poin |
| `DATA_BARANG_SITAAN` | Data barang sitaan dan statusnya |
| `DATA_WALI_KELAS` | Data wali kelas |
| `DATA_GURU_WALI` | Data guru wali |
| `DATA_GURUBK` | Data guru BK |
| `DATA_PEMBINA` | Data pembina kesiswaan |
| `DATA_PETUGAS` | Data petugas KAMTIB |
| `GUARDIANS` | Data pendamping/wali |
| `USER_OVERRIDES` | Penyesuaian data pengguna |
| `RESPON_SMANSA_BERSUARA` | Laporan masuk dari siswa |
| `REVIEW_SMANSA_BERSUARA` | Hasil tinjauan atas laporan |
 
> Nama kolom dapat disesuaikan dengan skema proyek Anda. Lapisan data di `js/core/supabase-data.js` memetakan beberapa variasi nama tabel dan kolom.
 
## Instalasi dan Menjalankan
 
### Prasyarat
 
- Browser modern (Chrome, Edge, Firefox, Safari).
- Proyek [Supabase](https://supabase.com) dengan tabel di atas.
- Node.js 18+ (hanya jika ingin memakai server statis lokal atau layanan Node opsional).
### Langkah
 
```bash
# 1. Clone repositori
git clone https://github.com/<username>/<nama-repo>.git
cd <nama-repo>
 
# 2. (Opsional) pasang dependensi layanan Node
npm install
 
# 3. Jalankan sebagai situs statis dari folder root
npx serve .
```
 
Buka alamat yang ditampilkan (misalnya `http://localhost:3000`). Alternatif lain: ekstensi **Live Server** di VS Code, atau `python -m http.server 8000`.
 
> **Penting:** sajikan proyek dari **root domain** (`/`). Manifest dan Service Worker memakai path absolut seperti `/service-worker.js` dan `/index.html`, sehingga fitur PWA tidak akan berfungsi bila proyek dibuka dari subfolder.
 
## Konfigurasi Supabase
 
1. Buat proyek di [supabase.com](https://supabase.com) dan buat tabel sesuai bagian [Struktur Data](#struktur-data-supabase).
2. Buat akun pengguna di **Supabase Auth**. Login memakai format email berdomain sekolah (`<username>@smansaraja.sch.id`), dan aplikasi membentuknya otomatis dari username yang diketik.
3. Isi URL dan kunci publik proyek Anda di `js/core/supabase-config.js`:
```js
const FALLBACK_URL = 'https://<project-ref>.supabase.co';
const FALLBACK_ANON_KEY = '<anon-atau-publishable-key>';
```
 
   Konfigurasi juga dapat diberikan lewat variabel global browser (`window.SUPABASE_URL` dan `window.SUPABASE_ANON_KEY`) yang akan diprioritaskan.
 
4. **Aktifkan Row Level Security (RLS)** pada semua tabel dan buat policy per peran. Langkah ini wajib, karena kunci publik tertanam di sisi klien.
> File `.env.local` pada proyek ini hanya berisi nama variabel bergaya Next.js. Karena aplikasi adalah situs statis, nilainya **tidak dibaca otomatis oleh browser**. Gunakan `supabase-config.js` seperti di atas.
 
## Deployment
 
Karena berupa situs statis, aplikasi dapat dihosting di:
 
- **Vercel** atau **Netlify** (disarankan, HTTPS otomatis).
- **GitHub Pages** (gunakan domain kustom atau repo `<username>.github.io` agar berjalan di root path).
- Server web biasa (Nginx/Apache) dengan HTTPS.
HTTPS **wajib** agar Service Worker dan notifikasi push dapat berjalan.
 
Setiap kali berkas yang di-cache berubah, naikkan `CACHE_VERSION` di `service-worker.js` agar pengguna menerima pembaruan.
 
## Memasang sebagai Aplikasi (PWA)
 
- **Android (Chrome):** menu titik tiga, lalu **Tambahkan ke layar utama** atau **Instal aplikasi**.
- **iOS (Safari):** tombol Bagikan, lalu **Tambah ke Layar Utama**.
- **Desktop (Chrome/Edge):** klik ikon instal di bilah alamat.
## Keamanan
 
- Data pelanggaran bersifat sensitif karena menyangkut siswa. Batasi akses dengan **RLS Supabase** dan pastikan setiap peran hanya melihat data yang relevan.
- Kunci *anon/publishable* Supabase memang dirancang publik, tetapi **kunci `service_role` tidak boleh** ditaruh di kode frontend atau di repositori.
- Jangan meng-commit berkas `.env`, `.env.local`, atau kredensial layanan lain. Pastikan semuanya ada di `.gitignore`.
- Jangan membagikan data siswa, foto bukti, atau akun nyata di repositori publik.
## Roadmap
 
- [ ] Mode gelap
- [ ] Notifikasi otomatis ke orang tua/wali
- [ ] Peringatan pelanggaran berulang
- [ ] Pemindaian barcode/kartu siswa
- [ ] Dashboard analitik lanjutan
- [ ] Dukungan multi-bahasa
## Kontribusi
 
Kontribusi, laporan bug, dan saran sangat disambut.
 
1. Fork repositori ini.
2. Buat branch fitur: `git checkout -b fitur/nama-fitur`
3. Commit perubahan: `git commit -m "Menambahkan nama-fitur"`
4. Push ke branch: `git push origin fitur/nama-fitur`
5. Buka Pull Request.
Untuk bug atau permintaan fitur, silakan buka **Issue** dengan langkah reproduksi yang jelas.
 
## Kredit
 
| Peran | Nama |
|-------|------|
| Pengembang | **Dewa Putu Bagus Hoya Hardyana** |
| Penyelenggara | **KAMTIB SMANSA**, SMA Negeri 1 Singaraja |
| Tahun rilis | 2026 |
 
Terima kasih kepada seluruh pembina, guru, dan siswa yang telah berkontribusi dalam pengujian dan masukan.
 
## Lisensi
 
Hak cipta &copy; 2026 **KAMTIB SMANSA**. Dikembangkan oleh Dewa Putu Bagus Hoya Hardyana.
 
Seluruh hak dilindungi. Penggunaan, penyalinan, atau distribusi di luar lingkungan sekolah memerlukan izin dari KAMTIB SMANSA. 
 
---
 
<div align="center">
Dibuat dengan semangat ketertiban untuk **SMA Negeri 1 Singaraja**
 
</div>
 
