# HeMa Wedding Live Moments (PWA)

Aplikasi Web Progresif (PWA) untuk **Berbagi Momen & Doa Restu Pernikahan** secara realtime. Didesain dengan tema **Clean White & Midnight Navy** yang elegan.

---

## Fitur Utama

1. **Live Moments Feed (Galeri Bersama)**:
   - **Tab Fotografer Resmi (Official)**: Foto kualitas tinggi dari fotografer.
   - **Tab Momen Tamu**: Foto selfie & video pendek (maks. 30 detik) langsung dari kamera web, kamera HP, atau galeri.
   - Tombol Like / reaksi suka.
   - Fullscreen Lightbox viewer dengan navigasi geser (swipe) di HP & dukungan video Google Drive responsif.
2. **Doa & Ucapan (Teks & Voice Note)**:
   - Ucapan doa teks dengan pemilih emoji cepat.
   - **Perekam Voice Note (Suara)** bawaan (Web Audio API) dengan timer & pemutar audio langsung di aplikasi.
3. **Offline-First & Auto-Sync Engine (Sinyal Buruk)**:
   - Jika sinyal internet terputus, ucapan, voice note, dan foto/video **tetap tersimpan aman di HP (IndexedDB)**.
   - Begitu sinyal internet kembali pulih, seluruh antrean otomatis disinkronkan ke Google Sheets & Google Drive.
4. **Mode Layar Proyektor TV (`#live`)**:
   - Slideshow foto otomatis, live running ticker ucapan & doa, penghitung jumlah momen & doa, serta QR Code untuk scan langsung dari panggung.
5. **Panel Admin & Fotografer (`#admin` / ketuk logo 5x, `#photographer`)**:
   - Dilindungi PIN keamanan (Default PIN Admin: `1234`, PIN Fotografer: `8888`).
   - Pengaturan nama pengantin, tanggal, waktu, lokasi, tautan bagikan pendek, dan QR Code cetak PDF/PNG.
   - Integrasi & uji koneksi Google Apps Script Web App (`/exec`).
   - Batch upload foto untuk fotografer.
   - Ekspor data ucapan & doa ke CSV (Excel / Google Sheets).
   - Reset cache data uji coba lokal.

---

## Cara Menghubungkan ke Google Sheets & Google Drive

File [`google-apps-script.js`](./google-apps-script.js) otomatis membuat:
- **3 Sheet database:** `Galeri_Media`, `Ucapan_Doa`, `Pengaturan_Acara`
- **Folder Google Drive:** `HeMa Wedding Live - Master Media` beserta subfolder `01_Foto_Fotografer`, `02_Momen_Tamu`, dan `03_Voice_Notes_Audio`

Langkah setup:
1. Buat Spreadsheet baru di Google Drive Anda.
2. Klik menu **Ekstensi > Apps Script**.
3. Copy-paste seluruh isi file `google-apps-script.js` ke `Code.gs`, lalu simpan (`Ctrl+S`).
4. Reload Spreadsheet → klik menu **💍 HeMa Wedding > ⚙️ Setup Database & Folder Drive Otomatis**.
5. Di editor Apps Script, klik **Terapkan (Deploy) > Penerapan Baru (New Deployment)** → pilih jenis **Aplikasi Web (Web App)** *(bukan Library/Pustaka)*.
   - Jalankan sebagai: **Saya**
   - Yang memiliki akses: **Siapa saja**
6. Salin URL Web App yang berakhiran `/exec`.
7. Buka menu **Admin** di aplikasi (ketuk logo 5x atau `#admin`) → tab **Integrasi Google** → tempel URL `/exec` → simpan & uji koneksi.

---

## Cara Deploy ke Vercel

1. Push proyek ini ke repository GitHub Anda.
2. Buka dashboard [Vercel](https://vercel.com) → **Add New > Project** → Import repository GitHub tersebut.
3. Konfigurasi otomatis terbaca dari `vercel.json` (Vite → `npm run build` → `dist`).
4. Klik **Deploy** (tidak memerlukan Environment Variables).
