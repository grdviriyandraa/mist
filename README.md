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

Mode lokal menyimpan ledger simulasi dan ruang privat di SQLite pada direktori `.mist-data/`. Untuk Cloud preview dengan satu proses Node.js, gunakan volume yang dapat ditulis. Untuk Vercel atau beberapa proses, isi `DATABASE_URL` di pengaturan environment server dengan koneksi PostgreSQL ber-TLS ke database khusus demo. Role aplikasi perlu memiliki tabel demo dan izin untuk membuatnya. Bootstrap otomatis mengaktifkan keamanan tingkat baris pada tabel PostgreSQL. Nama variabel tersedia di `.env.example`.

Ruang bersama menggunakan sinkronisasi berkala pada API Node.js. Riwayat chat dan furnitur bertahan lintas reload. Presence diperbarui selama klien terhubung dan memiliki batas waktu. Catat perilaku aktual dua perangkat pada environment yang akan dipakai juri.

Renderer kota dan kamar menggunakan Canvas 2D dengan proyeksi tile isometrik. Keduanya memakai geometri yang sama untuk rendering, rute jalan, pemilihan tile dan footprint furnitur. Kontrol DOM memberi akses keyboard ke lokasi dan furnitur. Gunakan satu renderer selama adegan ini memenuhi target performa perangkat uji.

## Cakupan build

Build mencakup tiga persona, satu kawasan yang bisa dijelajahi, dan templat kos, apartemen, serta ruang kreator. Dialog di stasiun dan pasar mengarah ke perbandingan hunian atau pembayaran simulasi. Estimasi sewa pilihan dapat diterapkan ke draft anggaran. Pratinjau dua tujuan memakai urutan prioritas dan batas kontribusi yang tersedia. Pilihan tahap hidup mengubah konteks quest sambil mempertahankan tujuan.

Alur Raka menghubungkan kota, kamar, anggaran, dana masuk, pembayaran dan setoran. Alur Dimas memisahkan proyeksi penghasilan dan penerimaan proyek yang sudah tercatat. Revisi proyeksi memakai target, rekening dan riwayat yang sama. Together Mode menampilkan agregat tabungan saat kedua peserta menyetujui versi target dan izin berbagi secara terpisah. Jurnal tujuh quest dan indikator kamar mengambil progres terbaru saat halaman aktif.

Penerimaan rilis masih mencakup uji dua perangkat fisik, deploy dengan PostgreSQL dan verifikasi URL publik. Implementasi masih memakai satu area komuter dan kanal kampanye sintetis. Integrasi produk bank dan QRIS menggunakan contoh demo. Pemetaan setiap fitur tersedia di rencana.

## Aset

`public/assets/kota-komuter.webp` adalah ilustrasi asli yang dibuat dengan ImageGen bawaan untuk landing page. Prompt meminta ilustrasi isometrik kawasan komuter Jakarta fiktif dengan kereta biru-putih, ruko beratap terakota, taman, pepohonan tropis dan cahaya pagi dalam gaya editorial arsitektur tanpa merek. Gambar dipadatkan ke WebP. Geometri, karakter dan furnitur interaktif digambar oleh renderer di `src/game/`. Manrope memakai SIL Open Font License melalui Fontsource.

`public/assets/bale-by-btn.png` memakai logo yang disediakan pada brief. Logo tampil di header, footer, dan bank simulasi. Palet antarmuka mengambil aksen merah dan biru dari logo.

[Rencana implementasi dan kriteria penerimaan](docs/CODEX_IMPLEMENTATION_SPEC.md)

[Bukti verifikasi kandidat rilis](docs/RELEASE_HANDOFF.md)
