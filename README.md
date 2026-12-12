# balé My Lab

Demo kompetisi untuk menjelajahi lingkungan komuter fiktif, merancang kamar, dan mencoba alur pendanaan, pembayaran serta tabungan. Semua nilai, penerimaan, transaksi dan peserta demo bersifat sintetis.

## Menjalankan demo

Gunakan Node.js 22.13 atau versi lebih baru.

```sh
npm ci
npm run dev
```

Buka `http://localhost:3000`. Pilih **Mulai perjalanan** untuk mencoba jalur Raka. Untuk Together Mode, buka **Ruang saya**, buat ruang privat, lalu buka tautan undangan dari profil browser lain. Pada dua perangkat fisik yang berada di jaringan yang sama, gunakan alamat host yang dapat diakses keduanya dan buka halaman dari alamat tersebut sebelum menghasilkan tautan undangan.

## Memeriksa perubahan

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Gunakan `MIST_E2E_BROWSER=chrome` untuk mengarahkan Playwright ke Chrome terpasang. `MIST_E2E_URL` dapat diarahkan ke server lokal yang sudah berjalan.

## Penyimpanan dan hosting

Mode lokal menyimpan ledger simulasi dan ruang privat di SQLite pada direktori `.mist-data/`. Untuk Cloud preview dengan satu proses Node.js, jalankan dari checkout ini dan gunakan volume yang dapat ditulis. Untuk Vercel atau beberapa proses, sediakan `DATABASE_URL` PostgreSQL yang diberi TLS. Skema demo dibuat saat koneksi pertama dan memerlukan izin membuat tabel di database khusus demo. Isi nilai tersebut di pengaturan environment hosting. Salin nama variabel dari `.env.example`.

Ruang bersama menggunakan sinkronisasi berkala pada API Node.js. Riwayat chat dan furnitur bertahan lintas reload. Presence diperbarui selama klien terhubung dan memiliki batas waktu. Catat perilaku aktual dua perangkat pada environment yang akan dipakai juri.

Renderer kota dan kamar menggunakan Canvas 2D dengan proyeksi tile isometrik. Keduanya memakai geometri yang sama untuk rendering, rute jalan, pemilihan tile dan footprint furnitur. Kontrol DOM memberi akses keyboard ke lokasi dan furnitur. Gunakan satu renderer selama adegan ini memenuhi target performa perangkat uji.

## Cakupan build awal

Build ini mencakup tiga persona, satu kawasan yang bisa dijelajahi, satu editor kamar, satu alur lengkap ledger Raka, serta ruang privat dua peserta. Pemilihan hunian menyimpan konteks skenario yang ditampilkan di bank. Anggaran bank memakai angka fixture yang dapat diedit pengguna. Pilihan tahap hidup mengubah konteks quest sambil mempertahankan tujuan.

Penerimaan D–G pada rencana tetap mencakup pemeriksaan dua perangkat fisik, deploy dengan PostgreSQL, dan verifikasi URL publik. Cakupan lanjutan mencakup aturan quest yang lengkap, persetujuan versi target bersama, lebih banyak templat kamar, adapter produk/QRIS, dan perjalanan juri penuh untuk pasangan serta kreator.

## Aset

`public/assets/kota-komuter.webp` adalah ilustrasi asli yang dibuat dengan ImageGen bawaan untuk landing page. Prompt meminta ilustrasi isometrik kawasan komuter Jakarta fiktif dengan kereta biru-putih, ruko beratap terakota, taman, pepohonan tropis dan cahaya pagi dalam gaya editorial arsitektur tanpa merek. Gambar dipadatkan ke WebP. Geometri, karakter dan furnitur interaktif digambar oleh renderer di `src/game/`. Manrope memakai SIL Open Font License melalui Fontsource.

[Rencana implementasi dan kriteria penerimaan](docs/CODEX_IMPLEMENTATION_SPEC.md)
