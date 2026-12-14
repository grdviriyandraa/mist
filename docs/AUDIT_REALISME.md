# Audit realisme ruang kreator dan alur anggaran

Audit dimulai dari templat Studio Kreator. Layar diperiksa pada lebar 1440 dan 390 piksel, dengan perhatian pada pembacaan ruang, penempatan furnitur, penyimpanan bersama, dan asumsi biaya.

| Temuan | Perbaikan |
| --- | --- |
| Ruang lama terlihat seperti papan ubin. Cahaya, dinding, dan beberapa perabot memberi sedikit petunjuk kedalaman. | Material lantai, dinding, bukaan jendela, pencahayaan dan detail meja kerja membedakan bidang dan memperjelas skala. Templat tetap bisa ditata memakai petak dan kontrol keyboard. |
| Saat furnitur besar diseret dari tepinya, titik asal berpindah ke petak di bawah kursor. Bagian atas objek tinggi juga dapat terproyeksi ke luar petak objek. | Editor mempertahankan petak yang dipegang dalam tapak furnitur. Pratinjau dan hasil penempatan memakai pergeseran yang sama. |
| Edit bersama bisa tercatat dalam riwayat sebelum server mengonfirmasi penyimpanan. Riwayat juga bisa terbawa ke ruang lain. | Perubahan dan undo mengikuti respons kanonis, riwayat terkait ruang aktif, dan versi objek diperiksa sebelum undo atau redo. Saat koneksi terputus, panel menahan edit hingga ruang terhubung kembali. |
| Total furnitur terlihat di editor, tetapi pengguna perlu membawa angka itu sendiri ke rencana. | Tombol rencana membawa total furnitur sesuai layout terkini sebagai estimasi sekali beli. Jika ada skenario hunian, bank memisahkan sewa, kebutuhan bulanan lain dan total bulan pertama. |
| Saldo dan buffer rencana bisa dibaca sebagai angka yang sama dengan dana untuk transaksi. | Ringkasan menunjukkan saldo tercatat, buffer rencana, dan saldo setelah buffer. Kuitansi menunjukkan sumber dana dan waktu penyelesaian atau koreksi ketika tersedia. |

Semua harga, pendapatan dan transaksi menggunakan data contoh. Angka furnitur hanya tampil di estimasi. Setelah pengguna memilih **Gunakan estimasi hunian**, biaya bulanan disalin ke draf rencana. Pembayaran simulasi tetap mengikuti tagihan yang tercatat.

Dalam contoh Apartemen Nusa dengan furnitur bawaan Studio Kreator, biaya bulanan Rp5.250.000 dan pembelian furnitur Rp2.990.000 menghasilkan estimasi Rp8.240.000 untuk bulan pertama.

## Alur Studio Kreator ke bank

- **Atur rencana tabungan** membuka **Rencana** dengan estimasi furnitur dan nama tata letak asal. Tab menyimpan persona, estimasi dan tujuan kembali untuk perjalanan itu, termasuk setelah reload. **Kembali ke kamar** dan **Ruang saya** dari alur bank membuka templat pribadi atau ruang Together asal.
- Saat ruang Together asal sudah ditutup atau aksesnya dicabut, aplikasi menampilkan pesan bahwa akses berakhir. Penyimpanan ruang aktif pada tab lain tetap tersedia.
- Katalog, pemilihan dan pratinjau memakai gambar furnitur yang sama. Saat dipegang, benda bergerak mengikuti pointer dan masuk ke petak terdekat ketika dilepas. Tekan **R** untuk memutar benda yang sedang dipegang atau gunakan **Putar sebelum meletakkan** dari katalog. Garis merah mengikuti siluet jika petak terhalang. Penempatan tidak sah tidak masuk riwayat undo.
- Pemandangan jendela Studio memakai potongan ilustrasi kota yang sama dengan halaman awal. Pantulan kaca, tekstur plester dan bantalan sofa membantu menyatukan tampilan ruang dengan ilustrasi itu.
- Saat dialog bank dibatalkan dengan Escape, fokus kembali ke tombol pembuka. Setelah persetujuan berpindah ke pendanaan, fokus mengikuti judul layar berikutnya.

## Verifikasi lokal

- Build produksi, pemeriksaan tipe, ESLint dan 21 pengujian Vitest lulus.
- 19 pengujian Playwright lulus di Chrome pada build produksi. Kasus editor mencakup titik pegang furnitur, rotasi saat sofa dipegang, penolakan posisi terhalang, penyimpanan setelah muat ulang, dan gambar drag katalog dengan alfa 0. Transisi dari kota ke kamar diuji dengan animasi aktif dan preferensi gerak terbatas.
- Ruang bersama juga diuji saat server menolak penyimpanan, anggota lain mengubah objek sebelum undo, atau tab lain membuka ruang yang berbeda.
- Perjalanan Studio Kreator, bank dan ruang asal diuji saat persona tab lain berbeda, saat kedua tab memakai desain berbeda, dan setelah reload. Dalam skenario Raka, setoran tertunda menjaga progres di 0%. Setelah berhasil, Studio Kreator menampilkan 5% saat dibuka kembali.
- Studio Kreator diperiksa pada lebar 1440 dan 390 piksel di Chrome, termasuk seret dengan mouse dan sentuhan emulasi. Hosting publik dan perangkat fisik belum diuji untuk versi ini.
