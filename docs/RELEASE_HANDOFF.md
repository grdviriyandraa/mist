# Verifikasi rilis demo balé My Lab

Kandidat kode `c9b8583` di `feat/mylab-playable-demo` mencakup alur Raka, Dimas, dan pasangan. Build produksi Next.js dapat dibuka pada `http://127.0.0.1:3000` selama server lokal berjalan. Rilis Vercel menunggu proyek hosting yang terhubung dan koneksi PostgreSQL milik tim.

## Hasil verifikasi

| Pemeriksaan | Bukti pada kandidat lokal |
| --- | --- |
| Kode dan build | ESLint, pemeriksaan TypeScript saat build, 21 uji Vitest, dan build produksi lulus. |
| Browser | Sebelas skenario Chromium lulus pada build produksi. Cakupan meliputi tiga jalur kampanye, alur Raka dan Dimas, dialog kota dengan keyboard dan sentuhan, editor seluler, kartu publik, progres tanpa reload, dan ruang privat pada dua konteks. |
| PostgreSQL | PostgreSQL 18.7 sementara di loopback melayani dua proses Next.js pada `ae3b18d`. Ledger, keanggotaan ruang, chat, dan kartu dapat dibaca lintas proses. Pengiriman transaksi identik secara bersamaan menghasilkan satu entri. Kartu tidak dapat dibuka setelah dicabut. Perubahan berikutnya hanya menyentuh kampanye dan tes. |
| Akses data | Empat tabel PostgreSQL memakai keamanan tingkat baris. Role SQL non-pemilik yang diberi SELECT tidak melihat baris. Uji aplikasi mencakup penolakan identitas di luar ruang, kedaluwarsa undangan, dan pencabutan izin agregat. |
| Pemulihan dan reset | Uji Together Mode menolak versi furnitur lama, menerima pesan setelah koneksi dipulihkan, dan menjaga desain, chat, target, serta dana anggota lain saat Raka mereset sesi pribadi. |

Uji PostgreSQL lokal mencakup protokol koneksi, bootstrap skema, dan penggunaan data lintas proses. Koneksi TLS ke layanan terkelola, URL publik, pemindaian QR lewat kamera, dan smoke test dua perangkat fisik masih perlu diverifikasi pada rilis.

Pada mesin uji, OneDrive menandai file test sebagai reparse point sehingga Playwright melewatkannya saat penemuan. Rangkaian final memakai salinan byte-identik file tes dan konfigurasi di direktori sementara Windows, dengan browser ditujukan ke build produksi dari checkout.

## Cakupan paket dan bukti

Nomor paket mengikuti [inventaris rencana](CODEX_IMPLEMENTATION_SPEC.md#4-inventaris-penerimaan-untuk-20-paket). **Tested** berarti perilaku yang tercatat pada baris sudah dipicu dan diperiksa. **Implemented** berarti aksi tersedia dan masih memerlukan skenario penerimaan khusus.

| Paket | Status | Bukti atau pemeriksaan tersisa |
| --- | --- | --- |
| 1.1 | Tested | Kampanye gaji pertama membawa sumber masuk ke panduan kota dan mempertahankannya setelah reload. Alur kampanye kreator juga lulus. |
| 1.2 | Tested | Pengguna memilih Kelas anggaran alumni, melihat detail, masuk ke kota, dan kembali ke pilihan acara yang sama. |
| 1.3 | Implemented | Endpoint QR mengembalikan PNG. Tautan checkpoint menuntaskan quest komuter pada tes browser. Pemindaian lewat kamera belum diuji. |
| 2.1 | Tested | Pilihan dialog stasiun, kota, dan hunian dapat ditempuh. Kos dan apartemen menampilkan estimasi sewa dan waktu komuter. |
| 2.2 | Tested | Editor menyimpan perubahan lintas reload. Dua sesi browser menerima furnitur yang sama dan menolak perubahan berversi lama. |
| 2.3 | Tested | Checkpoint menyelesaikan quest komuter. Setoran pending, settled, dan reversed memberi status jurnal yang berbeda. |
| 2.4 | Tested | Estimasi hunian diterapkan ke draft lewat tindakan pengguna. Status progres bank, kamar, dan jurnal mengikuti ledger saat halaman terbuka. |
| 3.1 | Implemented | Pencocokan gaya diuji di unit. Alur browser dapat melewati Blend. Peninjauan prioritas gaya oleh pasangan masih perlu uji khusus. |
| 3.2 | Implemented | Playbook persona tersedia di rekap dan terhubung ke plan. Verifikasi CTA masing-masing playbook masih terbuka. |
| 3.3 | Tested | Revisi penghasilan Dimas mempertahankan ID tujuan, rekening, dan transaksi. Plan baru memerlukan konfirmasi. |
| 4.1 | Tested | Undangan HR simulasi membuka onboarding Raka, lalu pengguna dapat langsung membuka alokasi bulanan. |
| 4.2 | Tested | Alur Raka dan Dimas memakai jalur transfer eksternal dan penerimaan proyek terpisah. Jalur uang saku tersedia di pemilih sumber. |
| 4.3 | Tested | Pendanaan pending Dimas tidak menambah saldo. Pengiriman ulang pendanaan Raka menghasilkan satu perubahan. |
| 5.1 | Tested | Anggaran menghitung batas likuiditas. Pratinjau membagi angka rupiah bulat ke dua tujuan sesuai prioritas dan kapasitas. |
| 5.2 | Tested | Alur membayar sewa dan kebutuhan harian lulus. Pengiriman ulang porsi biaya bersama mendebit Rp400.000 satu kali pada akun pemilik. QRIS memakai label simulasi. |
| 5.3 | Tested | Pratinjau mengubah kapasitas sesuai anggaran. Pilihan tabungan ilustratif tersimpan tanpa transaksi baru. |
| 5.4 | Tested | Setoran selesai atau dibalik memperbarui ledger, jurnal dan progres kamar. Dua peserta melihat agregat sesuai izin saat salah satu masih di bank. |
| 6.1 | Tested | Uji unit memeriksa rute berdasarkan persetujuan, pendanaan dan kekurangan likuiditas. |
| 6.2 | Tested | Perubahan tahap tampil di rekap. Uji Dimas memastikan rencana dapat direvisi sambil mempertahankan tujuan. |
| 6.3 | Tested | Tamu dapat membuka kartu playbook yang dipublikasikan. Tautan tidak lagi berfungsi setelah dicabut. |

## Verifikasi pada hosting

1. Sambungkan branch kandidat yang sudah disetujui ke proyek Vercel dengan preset Next.js. Tambahkan `DATABASE_URL` hanya sebagai environment variable server pada preview. Pakai koneksi TLS yang disediakan layanan PostgreSQL khusus demo.
2. Pakai role yang memiliki tabel demo dan dapat membuatnya. Pada akses pertama, bootstrap membuat tabel dan mengaktifkan keamanan tingkat baris. Server memakai role pemilik melalui koneksi privat. Pengunjung berinteraksi melalui API aplikasi.
3. Jalankan `npm run test:e2e` terhadap URL preview melalui `MIST_E2E_URL` dengan database preview khusus demo. Rekam commit dari dashboard deployment, hasil deep link dan reload, serta hasil smoke test Together Mode dengan dua perangkat fisik. Pastikan kedua perangkat menerima edit dan chat, lalu cabut izin progres dari salah satu perangkat dan periksa ringkasan pada perangkat lain.

[Next.js pada Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs) · [Environment variables pada Vercel](https://vercel.com/docs/environment-variables) · [Keamanan tingkat baris PostgreSQL](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
