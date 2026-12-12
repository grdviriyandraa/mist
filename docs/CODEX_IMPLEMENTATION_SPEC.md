# Rencana implementasi balé My Lab untuk GPT 6.2 Sol

**MIST × BTN · Revisi 3 · 13 Desember 2026 · Status produk: direncanakan**

Tujuan demo kompetisi ini adalah memperlihatkan hubungan antara sebuah keputusan hidup dan hasil finansialnya. Juri dapat berjalan dari stasiun ke hunian, menata kamar, menyetujui rencana, lalu melihat progres kamar berubah setelah setoran tabungan simulasi berhasil. Pasangan dapat mengerjakan desain yang sama dari dua perangkat dengan akun dan persetujuan finansial masing-masing.

**Perubahan dari handoff v2.** Repo tujuan sudah tersedia di `grdviriyandraa/mist`, cabang `main`. Astra menangani perencanaan. GPT 6.2 Sol akan memimpin implementasi setelah pemilik memulai tahap itu. Dokumen ini menetapkan tugas, dependensi, batas kepemilikan dan bukti yang perlu dihasilkan. Seluruh paket fitur masih berstatus **planned**. Dua lampiran tim menjadi sumber perencanaan dan disimpan di luar repo publik.

## 1. Perjalanan yang harus bisa dimainkan

| Perjalanan | Urutan tindakan juri | Hasil yang harus terlihat |
| --- | --- | --- |
| Raka, pekerja baru | Kampanye gaji pertama → stasiun → bandingkan kos dan waktu komuter → tata kamar → pilih Independent Living Quest → pilih atau lewati Blend → setujui rencana → danai akun sebagian → bayar kebutuhan → tabung → kembali ke kamar | ID skenario dan tujuan tetap sama. Kuitansi simulasi, sisa dana dan progres kamar sesuai. Rekap menawarkan langkah berikutnya dan kartu berbagi yang aman. |
| Raka dan Naya, pasangan bekerja | Buat undangan → terima dari perangkat kedua → berjalan, emote dan mengobrol → bersama-sama memindah furnitur → setujui target → masing-masing mengonfirmasi kontribusi → cabut izin berbagi progres | Kedua layar menampilkan desain tersimpan yang sama. Ringkasan bersama mengikuti persetujuan. Saat izin progres dicabut, ringkasan hilang dan dana individual tetap dapat diakses pemiliknya. |
| Dimas, kreator lepas | Masuk dari kampanye Co-Creator → desain ruang kerja → pilih playbook → catat penerimaan proyek simulasi → tinjau ulang kontribusi ketika pendapatan berubah | Estimasi proyek tampil sebagai proyeksi. Dana dapat dialokasikan setelah penerimaan dikonfirmasi. Dimas dapat menurunkan kontribusi dan melanjutkan tujuan yang sama. |

Mode Independent, Together dan House Chaser memakai satu dunia dan satu editor. Pengguna yang sudah memenuhi prasyarat dapat langsung membuka aksi S5 dari quest S2. Pengguna baru diarahkan ke langkah S3/S4 yang masih diperlukan. Setiap layar keuangan memakai data sintetis dan label **Simulasi demo kompetisi**. Bahasa Indonesia dan Inggris tersedia di seluruh alur.

## 2. Pembagian kerja Sol dan sub-agent

Sol memegang integrasi. Pada setiap tahap, delegasikan paling banyak **tiga tugas independen sekaligus** agar satu slot tersedia untuk lead pada sesi dengan empat slot. Sesuaikan dengan kapasitas runtime. Bila delegasi tidak tersedia, jalankan kartu tugas yang sama berurutan. Nama di bawah adalah peran yang dapat ditugaskan ulang antar tahap.

| Peran | Masukan dan area tulis yang diusulkan | Hasil yang diserahkan ke lead |
| --- | --- | --- |
| **Sol Lead** | Kedua perjalanan utama, inventaris §4 dan kontrak §5. Memiliki routing, kontrak bersama, integrasi, urutan migrasi, konfigurasi, lockfile dan keputusan rilis. | Peta rute dan kontrak berversi, integrasi lintas modul, keputusan arsitektur singkat, status per paket berikut bukti. |
| **Desain produk dan aset** | Storyboard §1, arah visual §6. Memiliki token desain, katalog sumber dan `public/assets/` termasuk atlas avatar serta varian furnitur. | Tiga tampilan acuan, aset dengan pivot dan footprint, hak penggunaan, serta spesifikasi layar sentuh dan keyboard untuk UI dan Game. |
| **Game dan interaksi** | Kontrak objek, atlas dan token. Memiliki `src/game/` untuk tilemap, avatar, animasi, pathfinding, NPC, editor dan adaptor adegan. | Perjalanan stasiun–hunian, editor dapat disimpan dan dimuat ulang, rekaman input nyata serta kasus penolakan posisi. |
| **Frontend dan aksesibilitas** | Storyboard, kontrak dan token. Memiliki `src/components/` serta tampilan fitur yang ditugaskan lead. | Shell kota dan bank, formulir, navigasi, fokus, status muat/gagal/kosong, padanan DOM untuk canvas. Uji tugas kritis dengan sentuhan dan keyboard. |
| **Logika finansial** | Vektor §5 dan kebijakan persetujuan. Memiliki `src/features/finance/` dan tes unitnya. Mengusulkan perubahan skema kepada lead. | Perhitungan deterministik, ledger simulasi, kuitansi, proyeksi tujuan, bukti transaksi ganda dan pembalikan. |
| **Kolaborasi dan privasi** | Kontrak ruang, objek dan consent. Memiliki `src/features/collaboration/`, kebijakan akses ruang dan tes dua klien. | Undangan, presence, chat privat, sinkronisasi editor, pemulihan koneksi dan pencabutan akses. Mengirim usulan migrasi dengan identitas pemilik tabel. |
| **Konten dan siklus hidup** | Sumber bisnis S1–S6. Memiliki katalog kampanye, quest, playbook, skenario, kamus ID/EN serta aturan pemilihan aksi berikutnya. | Konten Raka/Naya/Dimas yang bisa dijalankan, tautan masuk dan berbagi, pemeriksaan kesetaraan kedua bahasa. |
| **QA independen dan rilis** | Build terintegrasi dan matriks §7. Memiliki tes lintas fitur, bukti visual dan laporan. Lead menangani perbaikan lintas modul dan keputusan publikasi. | Log uji yang dijalankan, perangkat/viewport, temuan yang dapat diulang, commit yang diuji dan status demo untuk juri. |

**Format tugas dari lead:** tujuan pengguna, ID paket, kontrak masukan, path yang boleh diubah, dependensi siap, serta satu uji penerimaan. Setiap agent mengembalikan path berubah, cara mengulang uji, hasil aktual, asumsi dan hambatan. Jika dua tugas memerlukan file yang sama, lead menetapkan satu penulis. Perubahan kontrak diterbitkan lead sebelum kedua konsumen melanjutkan. Saat menggabungkan hasil, lead menjalankan kembali uji lintas batas modul.

**Skills saat implementasi.** Desain memerlukan panduan perspektif dan lisensi aset. Game memerlukan panduan input isometrik. Finance memakai vektor uji §5. Kolaborasi memakai skenario dua klien dan pencabutan izin. QA memakai matriks §7. Sol dapat mengemas panduan yang benar-benar dipakai ulang sebagai project skill. Kandidat eksternal untuk ditinjau adalah Anthropic Frontend Design serta React Best Practices dan Web Design Guidelines dari Vercel. Periksa instruksi, skrip, lisensi dan revisi sebelum pemasangan. Catat commit dan file yang digunakan. Role card di atas cukup untuk memulai. Bila memakai definisi agent proyek, verifikasi dukungan runtime dan formatnya di sesi Sol. [Panduan sub-agent Codex](https://developers.openai.com/codex/subagents) · [Panduan skills Codex](https://developers.openai.com/codex/skills)

## 3. Urutan implementasi dan syarat melanjutkan

| Tahap | Dependensi dan penugasan | Syarat selesai |
| --- | --- | --- |
| A · Fondasi visual | Sol memeriksa checkout, branch, instruksi repo dan kemampuan runtime. Desain menyusun kota, kamar dan bank. Frontend menyiapkan shell. Sol membakukan kontrak awal serta data Raka. | Build awal berjalan. Tiga tampilan acuan dapat dibuka di browser pada 390 dan 1440 px. Adaptor adegan serta kontrak objek dan finansial disepakati. |
| B · Satu lingkungan yang bisa dimainkan | Setelah A. Game mengerjakan stasiun, rintangan, NPC dan satu kamar. Desain memasok atlas. Frontend membuat inspector DOM dan navigasi kembali. | Avatar mengitari rintangan, membuka dialog, masuk kamar, meletakkan dan memutar benda. Setelah reload, posisi benda benar. Satu emote tampil lalu kembali ke idle. |
| C · Satu siklus uang sampai ke kamar | Setelah B. Finance menangani perhitungan dan transaksi. Frontend menangani konfirmasi dan kuitansi. Game menghubungkan indikator kamar ke proyeksi tujuan. | Perjalanan Raka selesai dengan angka §5. Dana pending tidak menaikkan progres. Dua pengiriman permintaan yang sama menghasilkan satu efek. Pembalikan menurunkan progres tanpa menghapus desain. |
| D · Together Mode | Memakai kontrak ruang B dan tujuan C. Kolaborasi membuat ruang privat dan penyimpanan bersama. Game memasang adaptor remote. Finance menghubungkan ringkasan sesuai consent. | Dua identitas independen saling melihat gerak, chat dan edit. Konflik, reconnect, pencabutan izin dan anggota ketiga diuji. Pisahkan hasil dua browser dari hasil dua perangkat fisik. |
| E · Cakupan 20 paket | Setelah alur inti C dan D stabil. Konten mengisi kanal, playbook dan lifecycle. Frontend menyelesaikan rute serta ID/EN. Game melengkapi avatar, fungsi editor dan templat. | Seluruh baris §4 punya aksi yang dapat dijalankan. Raka, pasangan dan Dimas dapat menyelesaikan perjalanan dari titik masuk masing-masing. |
| F · Uji dan demo | QA memeriksa kandidat rilis. Pemilik modul memperbaiki temuan. Sol menguji ulang build produksi. | Bukti §7 terikat pada commit. Bug yang memindahkan uang tanpa persetujuan, membocorkan data ruang atau menghilangkan perubahan terkonfirmasi menghalangi rilis. |
| G · Publikasi demo | Setelah F dan akses hosting/database tersedia pada tahap implementasi. Sol menyiapkan konfigurasi Vercel, migrasi, seed dan petunjuk reset. | URL diverifikasi langsung melalui sesi baru, deep link dan reload. Catat versi, keterbatasan serta hasil uji. Bila layanan belum tersedia, catat build lokal dan tahap Cloud/hosting yang tertunda. |

Pekerjaan pertama Sol adalah A, lalu B. Sebelum memperbanyak distrik atau layar, uji satu jalur berjalan, satu aksi furnitur dan dampaknya pada navigasi seluler. Bila waktu terbatas, kurangi jumlah distrik dan variasi aset terlebih dahulu. Pertahankan manipulasi furnitur, kolaborasi dua pengguna dan perhitungan uang.

## 4. Inventaris penerimaan untuk 20 paket

Tahap menunjukkan kapan cakupan penuh dibuktikan. Paket S2–S5 diperkenalkan lebih awal di B/C bila diperlukan untuk perjalanan inti. S1 dan S2 berada di **Discover**, S3 dan S4 di **Convert**, S5 dan S6 di **Grow**.

| ID | Paket bisnis | Perilaku yang akan diuji | Tahap |
| --- | --- | --- | --- |
| 1.1 | Contextual Campaign Network | Kampanye gaji pertama membuka skenario yang sesuai dan mempertahankan sumber masuk. | E |
| 1.2 | Community & Campus Penetration | Pilih acara kampus atau komunitas, lihat detail, lalu masuk ke skenario acara. | E |
| 1.3 | Connected Physical Activation | Pindai QR demo atau pilih checkpoint yang sama. Keduanya membuka quest yang benar. | E |
| 2.1 | Life & Location Explorer | Berjalan ke POI, bandingkan biaya kos dan komuter, simpan skenario. | B |
| 2.2 | Build My Future | Tata kamar, simpan, lalu sunting bersama pasangan. Kedua klien menampilkan versi yang dikonfirmasi. | D |
| 2.3 | Life Quest-to-Action | Quest eksplorasi selesai saat skenario tersimpan. Quest tabungan menunggu setoran yang memenuhi syarat. | C |
| 2.4 | Scenario & Progress Sync | Buka plan dari skenario yang sama. Saat terhubung, progres kamar mengikuti setoran sah tanpa refresh manual. | C |
| 3.1 | Life Profile & Financial Blend | Pilih gaya, cocokkan atau lewati. Pengguna dapat mengganti hasil. Pasangan dapat meninjau prioritas bersama. | D |
| 3.2 | Creator & Senior Playbooks | Buka panduan berlabel ilustratif, ikuti CTA yang mengisi konteks plan. | E |
| 3.3 | Adaptive Plan Builder | Ubah kebutuhan dan buffer, simpan versi, minta persetujuan ulang ketika jumlah berubah. | C |
| 4.1 | Employer & First Salary Program | Tautan undangan HR demo membuka jalur gaji pertama. | E |
| 4.2 | Flexible Income Pathways | Sumber penghasilan tetap, eksternal, uang saku dan proyek mengarahkan pengguna ke cara pendanaan yang sesuai. | E |
| 4.3 | Progressive Goal Funding | Pilih nominal parsial, tinjau dan konfirmasi. Dana tersedia mengikuti penerimaan yang settled. | C |
| 5.1 | Adaptive Financial Allocation | Hitung kapasitas untuk satu periode. Tampilkan kekurangan likuiditas dan batasi alokasi ke beberapa tujuan. | C |
| 5.2 | Connected Living & Payments | Bayar tagihan, coba QRIS simulasi atau porsi split expense. Satu konfirmasi mencatat satu debit pemilik. | E |
| 5.3 | Goal Savings & Rehearsal | Simulasikan tambahan biaya hidup, tinjau likuiditas dan kontribusi. Bedakan proyeksi dari saldo tersimpan. | C |
| 5.4 | Verified Progress & Ecosystem Sync | Satu peristiwa settled atau reversed memperbarui kuitansi, tujuan, quest dan indikator kamar. | C |
| 6.1 | Adaptive Progress & Next Quest | Saat buffer kurang, prioritaskan tinjauan likuiditas. Saat memadai, tampilkan tindakan berikut yang relevan. | E |
| 6.2 | Lifecycle & Community Continuity | Ubah tahap hidup dan lanjutkan dari tujuan lama dengan versi plan baru. | E |
| 6.3 | Customer Advocacy & Micro Campaigns | Pilih pratinjau publik, buat tautan, uji sebagai tamu lalu cabut. Kartu hanya memuat kolom yang disetujui. | E |

## 5. Kontrak yang menjaga modul tetap konsisten

**Stack usulan.** Next.js App Router dan TypeScript untuk dua shell, Phaser untuk dunia 2.5D dan editor, serta Supabase Postgres/Auth/Realtime untuk persistensi dan sesi privat. Formulir uang dan kontrol aksesibel berada di DOM. Muat Phaser saat masuk ke dunia dan bersihkan listener saat keluar. Gunakan Vitest untuk aturan serta Playwright untuk perjalanan browser. Pilih versi yang kompatibel saat A dan simpan lockfile. Uji Phaser pada satu adegan sebelum mempertimbangkan SVG/Konva sebagai pengganti jika interaksi atau kinerja gagal. Adaptor lokal memungkinkan pekerjaan B/C berjalan sambil menunggu layanan daring. Bukti D membutuhkan dua klien yang terhubung ke layanan yang sama.

| Operasi | Kontrak minimum | Invarian |
| --- | --- | --- |
| Skenario → plan | `scenarioId, goalId, planVersion, ownerId` | S2 mengirim estimasi dan target. S3 menyimpan persetujuan atas versi tertentu. S4 mengonfirmasi dana masuk. S5 memverifikasi eksekusi. |
| Edit ruang | `roomId, objectId, assetId, tile, rotation, scale, materialId, operationId, expectedVersion` | Server memvalidasi anggota, dimensi dan footprint, lalu mengembalikan revisi kanonis. Edit dua objek berbeda boleh bergabung. Konflik satu objek meminta muat ulang versi baru. Undo adalah operasi berversi. |
| Anggota dan percakapan | `roomId, memberId, role, inviteExpiry, clientMessageId` | Undangan sekali pakai. Presence, posisi dan emote sementara. Pesan teks dan objek tersimpan. Saat bergabung kembali, verifikasi anggota dan ambil data terakhir. Pisahkan izin edit ruang dari consent ringkasan tujuan. |
| Simulasi uang | `ownerId, accountId, goalId?, amountIdr, idempotencyKey, eventId, status` | S5 menghitung ulang dana sebelum konfirmasi. Debit/kredit dan perubahan status bersifat atomik. Permintaan berulang tidak menggandakan efek. Pembalikan mengacu ke transaksi asal. Kuitansi dapat ditelusuri ke peristiwa server. |
| Progres dan berbagi | `goalId, targetIdr, netSettledIdr, consentVersion` | Hanya peristiwa yang sah memengaruhi saldo bersih. S2 menggambar progres, S6 memilih aksi dan S1 mendistribusikan kartu. Server menyaring kolom publik dan memeriksa izin saat tautan dibuka. |

**Kapasitas tabungan simulasi.** Untuk satu periode dan angka rupiah bulat, `S = max(0, min(G, B − O − E − L))`. B adalah dana likuid terkonfirmasi, O kewajiban yang masih terbuka, E kebutuhan tersisa di luar O, L buffer dan G kontribusi yang diinginkan. Kekurangan likuiditas adalah `max(0, O + E + L − B)`. Saat pembayaran settled, kurangi saldo dan tandai kewajibannya lunas dalam transaksi yang sama.

| Uji Finance | Input atau tindakan | Hasil yang diharapkan |
| --- | --- | --- |
| Kapasitas bulanan | B Rp6.000.000, O+E Rp4.200.000, L Rp600.000, G Rp1.500.000 | S Rp1.200.000. Dengan G nol, S nol. |
| Target dan kekurangan | B Rp5.500.000, O+E Rp3.800.000, L Rp500.000, G Rp700.000. Ulangi dengan B Rp3.000.000 dan O+E Rp2.900.000. | Kasus pertama S Rp700.000. Kasus kedua S nol dan kekurangan Rp400.000. |
| Rekonsiliasi Raka | **Keputusan fixture:** saldo awal Rp600.000 merupakan buffer. Dana masuk Rp2.000.000. Bayar sewa Rp1.200.000 dan kebutuhan Rp300.000, lalu tabung Rp500.000. | Saldo akun setelah setiap langkah Rp2.600.000 → Rp1.400.000 → Rp1.100.000 → Rp600.000. Saldo tujuan naik Rp500.000. Gaji proyeksi Rp6.000.000 tidak masuk saldo akun. |
| Blend dan rehearsal | Kemiripan = 100 dikurangi rata-rata selisih absolut empat dimensi. Profil [80,60,50,30] dan gaya [90,45,40,45]. Biaya hidup Rp3,8 juta → Rp4,5 juta. | Skor mentah 87,5, tampilan 88 dengan pembulatan half-up. Selisih biaya Rp700.000 per bulan. Jika kapasitas hanya Rp400.000, kontribusi latihan maksimal Rp400.000 dan tetap perlu persetujuan. |
| Target bersama | Kapasitas Raka Rp1.000.000 dan Naya Rp700.000 per bulan dengan persetujuan terpisah. Target Rp30 juta selama 18 bulan. | Proyeksi Rp30,6 juta. Saldo aktual mengikuti setoran bersih. Pengguna yang mencabut consent tetap memiliki dana sendiri. |
| Progres dan koreksi | Target Rp10 juta, saldo tujuan Rp4,5 juta. Setoran Rp500.000 pending → settled → retry → reversed. | Progres 45% → 50% → 50% → 45%. Riwayat koreksi tersedia. Desain kamar tetap dapat dibuka dan diedit di semua tahap. |

S3 menggunakan rumus yang sama untuk pratinjau. Server S5 menjadi sumber hasil transaksi. Saat beberapa tujuan bersaing, total kontribusi dibatasi kapasitas dan mengikuti prioritas pilihan pengguna. Tampilkan katalog produk sintetis atau tandai syarat yang memerlukan verifikasi. Seluruh biaya, dana masuk dan aksi pembayaran menggunakan simulasi.

## 6. Arah visual dan rute

Tiga tampilan acuan adalah stasiun komuter dengan ruko dan jalur pejalan kaki, kamar berperabot dengan avatar untuk menunjukkan skala, dan layar bank yang memperlihatkan nominal serta dampak aksi berikutnya. Gunakan perspektif tile 2:1, cahaya kiri atas, serta pivot di kaki avatar. Titik awal palet adalah biru tua `#12346C` untuk judul, biru `#1767B8` untuk aksi, hijau taman `#83AD87` dan warna hunian `#D8AB87`. Palet bersifat ilustratif. Setiap aset memiliki sumber/provenans, lisensi, atribusi, ukuran, pivot dan orientasi.

| Area | Rute target | Keputusan interaksi |
| --- | --- | --- |
| Masuk dan demo | `/`, `/discover/[campaign]`, `/demo` | Pilih persona, guided atau jelajah bebas, ganti ID/EN, lanjutkan atau reset sesi sendiri. |
| Kota dan kamar | `/lab/explore`, `/lab/build/[id]`, `/lab/quests`, `/lab/invite/[token]` | Tap/klik ke tile, pan/zoom, panah keyboard saat adegan fokus. Empat avatar atau kombinasi berbeda, empat arah, idle/walk dan emote. Dialog NPC bercabang. Chat privat menerima input tanpa menggerakkan avatar. |
| Editor | Katalog dan inspector pada rute kamar | Drag/drop dengan bayangan pratinjau, snap, pindah, rotasi 90°, resize terbatas, swatch, duplikasi, hapus, undo/redo. Tolak tumpang tindih dan pintu terhalang. Berikan pemilih objek dan sel lewat DOM. Tampilkan sedang menyimpan, tersimpan atau konflik. |
| Bank simulasi | `/app/onboarding`, `/app/blend`, `/app/plan/[id]`, `/app/fund`, `/app/workspace`, `/app/payments/[id]`, `/app/goals/[id]` | Bedakan estimasi, dana tersedia dan buffer. Beri kesempatan meninjau nominal lalu konfirmasi. Tampilkan status tertunda/gagal/berhasil/dibalik beserta kuitansi terkait. |
| Kelanjutan dan izin | `/app/continuity`, `/app/privacy` | Tinjau perubahan tahap hidup, progres dan tindakan berikut. Izin menampilkan progres pasangan dapat dicabut terpisah dari keanggotaan ruang. |

## 7. Bukti selesai dan serah terima

| Pemeriksaan | Bukti yang disimpan Sol |
| --- | --- |
| Fungsi dan tampilan | Screenshot kota, kamar dan bank pada 390, 768, 1280 dan 1440 px. Rekam perjalanan avatar dan furnitur. Uji kontrol sentuh, keyboard, reduced motion, bahasa, fokus setelah modal dan reload. Catat frame time/FPS, perangkat serta ukuran aset. Target awal 30 FPS pada perangkat uji sederhana. |
| Keuangan dan integrasi | Jalankan vektor §5, dana belum cukup, pending/gagal, dua konfirmasi serentak, pembalikan dan pemulihan setelah reload. Cocokkan kuitansi, histori, saldo, quest dan kamar. |
| Ruang dan privasi | Dua konteks browser beridentitas terpisah serta smoke test dua perangkat jika tersedia. Uji undangan kedaluwarsa, akses bukan anggota, dua edit berbenturan, reconnect, pencabutan saat kanal aktif, serta reset sesi A saat sesi B masih berjalan. |
| Cakupan dan demo juri | Rekam aksi → hasil untuk setiap ID §4. Jalankan alur terpandu Raka 2–3 menit, eksplorasi pasangan 5–8 menit dan jalur kreator. Siapkan demonstrasi cadangan berlabel bila koneksi terputus. |
| Build dan rilis | Jalankan lint, pemeriksaan tipe, unit, E2E dan build produksi dari checkout bersih. Catat perintah, hasil, commit, URL yang dibuka dan keterbatasan perangkat/layanan. Bedakan bukti demo dari KPI pilot. |

Lead memperbarui status setiap paket dari **planned** ke **implemented**, lalu **tested** setelah uji perilakunya lulus. Gunakan **blocked** untuk dependensi yang benar-benar menghalangi pengujian. Setiap perubahan status menyebut commit dan bukti. Screenshot memvalidasi tampilan. Log, aksi browser dan hasil perhitungan memvalidasi perilaku.

### Prompt pembuka untuk sesi implementasi Sol

> Jalankan tahap implementasi balé My Lab di repo grdviriyandraa/mist memakai GPT 6.2 Sol sebagai lead. Baca docs/CODEX_IMPLEMENTATION_SPEC.md dan periksa branch serta isi checkout. Mulai A lalu B. Delegasikan pekerjaan independen sesuai §2 dengan satu penulis untuk setiap file dan kontrak bersama di tangan lead. Tunjukkan satu perjalanan kota–kamar yang bisa dimainkan sebelum memperluas halaman. Lanjutkan C–G menurut dependensi dan bukti yang ditentukan. Gunakan data sintetis, simpan hasil uji aktual, dan laporkan hambatan akses secara spesifik. Publikasi demo mengikuti akses dan otorisasi hosting yang tersedia pada sesi implementasi.

**Dasar perencanaan.** Inventaris dan kepemilikan mengikuti bagian 2–5 *MIST Bale My Lab Master Solution Reference*. Detail UI, editor, model finansial, rute dan kriteria pengujian mengikuti *MIST MyLab UIUX First Codex Handoff v2*, bagian 2–13. Fixture saldo awal Raka, pembagian penulis dan urutan integrasi adalah keputusan perencanaan revisi ini.
