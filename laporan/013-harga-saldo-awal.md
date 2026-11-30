# Laporan 013: Harga pokok awal dan opname saldo awal

Satu berkas per tugas. Tiap putaran ditambahkan di akhir dengan judul `## Putaran N`. Putaran lama tidak diubah.

## Putaran 1

Status: SELESAI | Tanggal: 30 November 2026 | Cabang: `ag/013-saldo-awal` | Commit terakhir: `aa458cb` (sudah di-push: tidak)

### Yang dikerjakan
- A: `npm run harga:awal` (`--susun`, `--baca`, `--terapkan`), tanpa mencetak harga. CSV asli berizin 600.
- B: migrasi `20261130140907_opname_saldo_awal`. Opname mengunci lokasi `FOR UPDATE`, dan `mesin.ts` mengambil `FOR KEY SHARE` lokasi sebelum saldo. Tanpa kunci pertama 3 tes gagal, tanpa kunci kedua muncul `40P01`.
- C: tanpa kode, langkah klik di K9.
- Penyimpangan: `greenbox_agy_013` dibuat ulang seperti produksi, tanpa `impor:stok` dan `impor:resep`. Cara tugas 007 menghasilkan 5 kode `BHN-` yang akan ditolak di produksi.
- Tambahan: harga 0 dan pola rancu (`1.250`) ditolak, CSV yang sudah ada tidak ditimpa.

### Hasil kriteria terima
Semua pada `aa458cb`, kecuali yang disebut lain.

| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `lint rc=0`; `tsc rc=0 galat di luar .next: 0`; `The schema at prisma/schema.prisma is valid 🚀` |
| K2 | LULUS | `ℹ tests 398` `ℹ pass 398` `ℹ fail 0` `ℹ cancelled 0`, `test rc=0` (370 lama, 28 baru: 16 di `harga-awal.test.ts`, 12 di `opname-saldo-awal.test.ts`) |
| K3 | LULUS | `build rc=0`, `✓ Generating static pages using 9 workers (130/130)` |
| K4 | LULUS | `e2e_rc=0`, baris `GAGAL`: 0. kasir 177, master 164, laporan 160, stok 141, produksi 130, pembelian 167, akuntansi 140, kas 62, b2b 143, `86 lulus, 0 gagal` (pilihan), `Ringkasan saldo awal: 47 lulus, 0 gagal`, `Ringkasan: 912 lulus, 0 gagal`. Log `/tmp/ag013-e2e.log` |
| K5 | LULUS | Pada kode `bfaef94`, `harga-awal.ts` tidak berubah sesudahnya: `180 produk ditulis`; `harga akhir November: 129`, `pembelian November: 11`, `hasil produksi November: 5`, `saldo 31 Oktober: 5`, `dihitung dari resep: 6`; `CEK: 5`; `ISI MANUAL: 24`; `Faktor satuan selain 1: 0`. Jumlah 156 + 24 = 180. Skrip Python terpisah: `beda dengan hitungan mandiri: 0`, `minus atau 0: 0` |
| K6 | LULUS | Pada `bfaef94`. Jalan 1: `Harga berubah: 156`, `Sel kosong, tidak diubah: 24`, `Diterapkan: 156 perubahan.` Jalan 2: `Harga berubah: 0`, `Harga sudah sama: 156`, `Diterapkan: 0 perubahan.` `select`: `last_cost>0\|156\|avg_cost>0\|0\|ledger\|0`. Audit `harga.awal`: 1 baris |
| K7 | LULUS | Basis data bersih, langsung di Outlet, sebelum commit `aa458cb` dengan kode yang sama: `44 lulus, 0 gagal` (`/tmp/ag013-bersih-lulus.log`). Tolak: `1 produk yang dihitung belum punya harga pokok: Teh Karangan ...`. Posting `{"1-1500":56316,"3-1100":-56316}`, batal `{"1-1500":-56316,"3-1100":56316}`, ulang `{"1-1500":51291,"3-1100":-51291}`, bersih `{"persediaan":51291,"ekuitas":-51291,"selisih":0}`, jual `{"no":"GB-2611-0001","hpp":1005}`. Rangkaian penuh (lokasi baru, dipindah ke Outlet): `select` `OP-2611-0003\|Batal` debit = kredit 56316 maju dan balik, `OP-2611-0004\|Diposting` 1-1500 debit 51291, 3-1100 kredit 51291; jual `{"no":"GB-2611-0022","hpp":1005}` |
| K8 | LULUS | `stok.mjs` 141 lulus. `saldo-awal.mjs`: kolom alasan tanpa Saldo awal, `saldo_awal` kiriman paksa ditolak (`tidak berlaku untuk opname`), alasan tetap wajib, selisih masuk akun selisih persediaan. Penyesuaian menolak `saldo_awal` (tes unit) |
| K9 | LULUS dengan catatan | Langkah: Akuntansi, Jurnal Umum, Buat jurnal memorial, isi Keterangan, Buat draf; Tambah baris untuk Kas Besar (debit, hanya uang di luar laci), Bank Usaha (debit), dan Ekuitas Saldo Awal (kredit); Ajukan untuk disetujui; Setujui dan posting. Kas Laci tidak didebit. Bersih: `kasSesudah {"1-1310":5000000,"1-1200":2000000,"1-1100":20000}`; Posisi Kas Rp 7.020.000; ketiga Buku Besar memuat nomor memorial; `Seimbang: aset Rp 7.070.280 sama dengan kewajiban dan ekuitas.` Shift bermodal Rp 200.000: 0 jurnal baru, saldo kas tetap. Kas Laci Rp 20.000 itu hasil jual tunai, jadi modal tidak terhitung dua kali. Rangkaian penuh: `{"code":"1-1310","rek":1,"n":223446},{"code":"1-1310","rek":2,"n":9307500},{"code":"1-1310","rek":null,"n":5000000}` (pertanyaan 2) |
| K10 | LULUS | Basis data uji klik: `Persediaan di buku Rp 7.729.720, nilai stok Rp 7.729.720: cocok.`, piutang dan hutang `cocok`, `rc=0`. Jalan pertama menulis `selisih_kas: 2 jurnal dibentuk` (shift 2 dan 4 disisipkan `kasir.mjs:310` lewat SQL). Jalan kedua tidak membentuk jurnal. Kedua jalan menulis `Belum dijurnal skrip ini: 2 dokumen menu_waste punya gerak stok.` Dev: `Semua dokumen sudah punya jurnal.`, semua cocok |
| K11 | LULUS | Potret di bawah, tiga lebar `tanpa luapan` |
| K12 | LULUS | `24 files changed, 1563 insertions(+), 64 deletions(-)`; migrasi hanya `A ...opname_saldo_awal/migration.sql`; 3 commit `dreinst <asteinec@gmail.com>`; `co-authored: 0`; `butir 1 sampai 184 berurutan, tanpa ganda`; `temuan: 0`. Pencocokan dengan data asli: pemasok `0 dari 30`, harga berpecahan `0`, path folder ekspor `0`. Yang cocok hanya kata umum Gula dan Garam, 1 harga bulat, dan 2 angka kelipatan 1.000. Semuanya dari data karanganku yang kebetulan sama |

### Potret yang dibuka
- `ag-013/sistem/tests/potret/013-bersih/`: `form`, `rincian-draf`, `rincian-ditolak`, `rincian-diposting` (1440, 768, 390), `daftar-390`, `posisi-kas-1440`, `neraca-1440`. Semuanya rapi; bilah di tengah `rincian-ditolak` efek potret penuh.
- `tests/potret/013/`: `form-ditolak-768`, `form-ditolak-390`, `posisi-kas-1440`.
- Potret pertama memperlihatkan kotak centang raksasa karena `master.css` tidak dimuat. Sudah diperbaiki.

### Penolakan penjaga
- Penjaga agy tidak berjalan. Hook lain menolak `kill -0` (kupakai `ps` sesuai sarannya) dan Read utuh `mesin.ts` (kupakai offset dan limit).
- Pemicu basis data uji menolak `TRUNCATE stock_ledger`. Hanya tesku yang kuubah.
- Pelanggaranku atas 14.3: beberapa penunggu sempat bersamaan karena otomatis pindah ke latar.

### Tidak dikerjakan atau gagal
- Uji klik bersih pertama gagal login Admin karena skrip sementaraku belum memuat `seed:contoh`. Kini lulus. Harapan uji lama tetap.

### Belum dicek
- Produksi, termasuk lama posting di VPS. Di Mac: 180 baris 376 ms, 500 baris 885 ms, batasnya 5 detik.
- CSV yang disimpan ulang Excel atau Numbers. Angkanya bisa berubah, jadi impor kolom harga sebagai teks.
- Rekonsiliasi Bank sesudah memorial, dan potret yang tidak disebut.
- Swap sempat 7,4 dari 8,2 GB (batas skill 80 persen). Aku tetap jalan sesuai brief.
- Proses milikku mati. Chrome headless yang tersisa milik sesi `uas-sia-worktrees`.

### Pertanyaan untuk Claude
1. Harga salah tidak bisa diperbaiki sesudah opname saldo awal dibatalkan: `harga:awal` melewati produk bergerak, dan mesin memakai rata-rata lama. Perlu pengecualian? Sampai diputuskan, harga harus benar sebelum posting.
2. Memorial tidak menyimpan rekening, jadi di Posisi Kas saldo awal `Bank Usaha` terpisah dari baris rekening. Jumlahnya benar. Perlu pilihan rekening?
3. Pemilik perlu mengisi dan mengecek harga di tabel bawah. WIP tidak dihitung ulang saat `--baca`, jadi harganya juga diisi manual.
4. Pembandingmu 151, 29, dan 7. Sebelum resep, hasilku 150, 30, dan 5, karena qty dan nilai akhir Susu, Bawang Putih, dan Parmesan sama-sama minus (aturan 2).

| Daftar | Produk |
|---|---|
| `ISI MANUAL` (24) | Bawang merah, Buah Jeruk Peras, Caramel Sauce, Chili Flakes, Choco Chips Cookies, Cup Paper 8oz, Gula Nipah, Kopi Nescafe Classic, Lid Paper 8oz, Paprika Powder, Parsley, Peach Syrup, Ritz Cheese, Spice Liquid, Susu, Tier 1 Single Origin, Tier 2 Single Origin, Tutu Sweet & Sour, V60 Paper Filter, WIP CHILI OIL, WIP CHOCO GANACHE, WIP COFFEE CREAM, WIP CRUMBLE PARFEIT, WIP Malt Soda |
| `CEK` (5) | Bawang Putih Goreng, Chili Powder, Kemangi, Kubis Ungu, Sedotan Steril |
| Di luar aturan (9): tanpa pembelian November, harga akhir di luar 0,67 sampai 1,5 kali harga 31 Oktober, di CSV tidak bertanda | Cookies Brown Butter Chocochip, WIP BAWANG PUTIH CHOP, WIP CARROT PINEAPPLE, WIP CP ORANGE, WIP CP SUNSET SOOTHER, WIP NASI PUTIH, WIP PAD KRA PAO, WIP PASTA SPAGHETTI, WIP TEA BASE |

## Putaran 2

Status: SELESAI | Tanggal: 30 November 2026 | Cabang: `ag/013-saldo-awal` | Commit terakhir: `375ff57` (sudah di-push: tidak)

### Jawaban temuan audit putaran 1
1. WIP dihitung dari resep dulu. Resepnya dari basis data supaya `--baca` tidak butuh salinan ESB, dan 43 resepnya sama dengan ESB.
2. `biaya resep ESB` menjadi sumber terakhir dan pembanding. Angka 9 melewatkan produk yang punya pembelian November: Cuka Makan, Gelatin, Kecap Asin, Xanthan Gum. Totalnya memang 13.
3. Posting memakai `last_cost`, dan `produkBergerak` dipakai bersama. `stock_ledger` dikunci sebelum harga dibaca atau ditulis; tanpa salah satu kuncinya 2 tes gagal.
4. `harga_manual`, `--isi`, dan penolakan WIP basi diuji lewat skrip utuh dengan data karangan.
5. Rekening memorial diperiksa saat baris ditambah, diajukan, dan diposting.

### Masalah rancangan yang kutemukan
- B8 belum cukup: produk yang tidak dihitung ulang masih memakai rata-rata salah di HPP (dibuktikan tes). Pembatalan opname saldo awal kini menghapusnya (`lupakanRata`), dokumen lain tetap.
- Batas K13 meloloskan Coffe Parfait, Red Box, dan Panacotta, padahal modalnya kurang karena ada bahan tanpa harga.
- SNS Base dan WIP CP ORANGE masih memakai nilai stok ESB. Isi Tutu Sweet & Sour dan Buah Jeruk Peras dulu.
- Delapan usulan tanpa pembanding tidak bisa bertanda `CEK` (tabel).
- Baris bank tanpa rekening dibaca rekonsiliasi semua rekening di akun itu. Buat rekening sebelum saldo awal bank.

### Hasil kriteria terima
K1, K2, K12: `375ff57`. K3, K4, K10: `e9178ac` (sesudahnya hanya tes). K5, K6, K13: `970ec34` (kode harga tidak berubah sesudahnya).

| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `lint rc=0`; `tsc rc=0`; `The schema at prisma/schema.prisma is valid 🚀` |
| K2 | LULUS | `ℹ tests 420` `ℹ pass 420` `ℹ fail 0` `ℹ cancelled 0`, `test rc=0`. Tes tugas ini 50: harga 24, opname 19, rekening memorial 7 |
| K3 | LULUS | `build rc=0`, `✓ Generating static pages using 9 workers (130/130)` |
| K4 | LULUS | `e2e_rc=0`, `GAGAL: 0`; kasir 177, master 164, laporan 160, stok 141, produksi 130, pembelian 167, akuntansi 140, kas 62, b2b 143, aset 128, lalu 22, 48, 72, 94, 70, 86; `Ringkasan saldo awal: 61 lulus, 0 gagal`; `Ringkasan: 912 lulus, 0 gagal`. Log `/tmp/ag013-e2e-p2.log` |
| K5 | LULUS | `180 produk ditulis`, CSV v2 berizin `-rw-------`. `harga akhir November: 103`, `pembelian November: 11`, `saldo 31 Oktober: 5`, `biaya resep ESB: 1`, `dihitung dari resep: 38` (hasil produksi 0); `CEK: 34`; `ISI MANUAL: 22`. Jumlah 158 + 22 = 180. Faktor: `Kentang: 1 KG = 1000 gram`, `Lactose Free Milk: 1 LITER = 1000 mililiter`. Skrip Python terpisah dari berkas ESB: `resep assembly ESB 43 basis data 43 berbeda []`, `beda dengan hitungan mandiri: 0`, `angka <= 0: 0`. Hash CSV lama sama sebelum dan sesudahnya; menulis ke v2 lagi ditolak (`rc=1`), begitu juga `--isi` dari CSV lama |
| Rincian `CEK` | | 34 produk: 16 WIP dari resep, 2 karena resep tidak lengkap. Pembanding yang jauh (bisa lebih dari satu): harga akhir 19, beli 0, 31 Oktober 21, biaya resep 11 |
| K6 | LULUS | Jalan 1: `Harga berubah: 35 (2 diisi pertama kali, 33 diganti)`, `Harga sudah sama: 123`. Jalan 2: `Diterapkan: 0 perubahan.` `select`: `last_cost>0\|158\|avg_cost>0\|0\|ledger\|0`; `last_cost berbeda dari CSV: 0` |
| K7 | LULUS | Bersih, langsung di Outlet, skrip dan kode sama dengan `e9178ac`: `58 lulus, 0 gagal` (`/tmp/ag013-bersih-p2.log`). Harga kopi sengaja salah (502,5): `{"1-1500":508566,"3-1100":-508566}`. Saat masih berlaku, 3 produk dilewati. Sesudah batal, `avg_cost` 0 dan `harga_manual` 50,25 diterapkan. Opname baru `{"1-1500":51291,"3-1100":-51291}`, saldo selisih persediaan 0, jual `hpp 1005` (20 x 50,25). Sesudah jual, kopi dilewati lagi. Rangkaian penuh: `select` `OP-2611-0003\|Batal` 508566 maju dan balik, `OP-2611-0004\|Diposting` 1-1500 debit 51291 dan 3-1100 kredit 51291, jual `hpp 1005` |
| K9 | LULUS | Tanpa rekening sama sekali (bersih): `memorial: pilihan rekening tidak tampil`, Kas Besar +2.000.000, Bank Usaha +5.000.000, `Seimbang: aset Rp 7.070.280 ...`. Dengan rekening: akun salah ditolak di bawah kolomnya. Posisi Kas satu baris: masuk 3.000.000, keluar 650.000, akhir 2.350.000. Rekonsiliasi: `cash_transaction` dan `memorial` cocok dengan mutasi. `Seimbang: aset Rp 9.420.280 ...`. Di rangkaian penuh, pilihan rekening tampil dan boleh kosong |
| K10 | LULUS | Uji klik: `Persediaan di buku Rp 7.729.720, nilai stok Rp 7.729.720: cocok.`, piutang dan hutang `cocok`, `rc=0`. Seperti putaran 1, jalan pertama membentuk 2 jurnal `selisih_kas` dari SQL `kasir.mjs`, dan jalan kedua tidak membentuk jurnal. Keduanya juga menulis `Belum dijurnal skrip ini: 2 dokumen menu_waste`. Dev: `Semua dokumen sudah punya jurnal.`, persediaan cocok |
| K11 | LULUS | Potret di bawah; semua potret tiga lebar `tanpa luapan` |
| K12 | LULUS | `30 files changed, 2432 insertions(+), 78 deletions(-)`; hanya satu migrasi baru; 7 commit `dreinst <asteinec@gmail.com>`; `co-authored: 0`; `butir 1 sampai 184 berurutan, tanpa ganda`; `temuan: 0`. Pencocokan data asli: pemasok 0 dari 30, path folder ekspor 0, harga bulat 3, nama umum Gula dan Garam, harga berpecahan 1 dari 329. Yang satu ini harga tes karangan sejak `bfaef94`, sebelum biaya resep dibaca, dan kebetulan sama |
| K13 | LULUS dengan catatan | Modal memakai `last_cost` v2. 118 menu aktif beresep: 2 di bawah 8 persen, 6 di atas 55 persen, 5 punya bahan tanpa harga. 20 menu decaf 11,9 sampai 35,2 persen, Espresso Decaf 22,3 persen. Rincian di tabel K13 |

| Menu K13 | Modal | Sebab |
|---|---|---|
| Choco Chips Cookies | 0,0% | produknya sendiri tanpa harga |
| Napkin | 4,8% | WIP Malt Soda dan Peach Syrup tanpa harga |
| Cookies Triple Choco, Choco Chedar Soft Sourdough, Spicy Smoke Beef Bread | 58,3%; 60,0%; 72,0% | satu produk yang dijual per porsi; harganya dari stok akhir ESB, tanpa pembelian November dan tanpa `CEK`. Belum diketahui apakah harganya benar |
| Cookies Redvelvet | 81,2% | sama seperti di atas |
| Cookies Brown Butter Chocochip | 90,9% | sama, tetapi bertanda `CEK` (31 Oktober dan biaya resep) |
| Picollo Classic + Lactose Free | 9.211,4% | takaran 100 LITER di resep ESB, tidak diubah |
| Di rentang wajar, tetapi ada bahan tanpa harga | Coffe Parfait 8,4%, Panacotta 22,1%, Red Box 22,8% | WIP COFFEE CREAM dan WIP CRUMBLE PARFEIT; Caramel Sauce dan WIP CRUMBLE PARFEIT; WIP Malt Soda |

| Daftar untuk pemilik | Produk |
|---|---|
| Isi `harga_manual` (19) | Bawang merah, Buah Jeruk Peras, Caramel Sauce, Chili Flakes, Choco Chips Cookies, Cup Paper 8oz, Gula Nipah, Kopi Nescafe Classic, Lid Paper 8oz, Paprika Powder, Parsley, Peach Syrup, Ritz Cheese, Spice Liquid, Tier 1 Single Origin, Tier 2 Single Origin, Tutu Sweet & Sour, V60 Paper Filter, WIP Malt Soda |
| Terhitung sendiri sesudah bahannya diisi (3) | WIP CHILI OIL (Paprika Powder, Chili Flakes), WIP COFFEE CREAM (Kopi Nescafe Classic), WIP CRUMBLE PARFEIT (Ritz Cheese) |
| Cek, tanda `CEK` (34) | Bawang Putih Goreng, Chili Powder, Chocolate Compound, Cookies Brown Butter Chocochip, Cuka Makan, Gelatin, Gula Sorghum, Kecap Asin, Kemangi, Kubis Ungu, Minyak Wijen, Parmesan, Roti Tawar, Sedotan Steril, SNS Base, Tomat, WIP ACAR KUBIS, WIP BAWANG PUTIH CHOP, WIP CARROT PINEAPPLE, WIP CITRUS HONEY, WIP COFFEE SODA BASE, WIP COLD BREW BASE, WIP CP ORANGE, WIP CP SUNSET SOOTHER, WIP ESPRESSO DECAF, WIP MIX BERRIES SORBET, WIP NASI PUTIH, WIP OOLONG MILK TEA BASE, WIP PAD KRA PAO, WIP PASTA SPAGHETTI, WIP SOYU GLAZED, WIP TEA BASE, WIP WAFFLE, Xanthan Gum |
| Cek, tanpa pembanding (8) | Susu, WIP ACAR TIMUN, WIP CHOCO GANACHE, WIP CITRUS OLEO, WIP CP LEMON LIME, WIP MIX SALAD, WIP NASI BLUEBAND, WIP NASI GORENG |

### Potret yang dibuka
- `ag-013/sistem/tests/potret/013-bersih-p2/`: `memorial-rekening-galat` dan `memorial-rekening-draf` (1440, 768, 390), `posisi-kas-rekening` (1440, 390), `memorial-kas-768`. Rapi; bilah di tengah efek potret penuh.

### Penolakan penjaga
- Tidak ada. Pelanggaranku: skrip K13 menulis harga asli ke `/tmp/ag013-modal.txt`, lalu menghapusnya di perintah yang sama. Harganya tidak tercetak. Satu penunggu dan satu perintah tes pindah ke latar karena batas waktu, tanpa proses ganda.

### Belum dicek
- Produksi, CSV yang disimpan ulang Excel atau Numbers, `--isi` dengan isian pemilik, dan potret lain (layar opname tidak berubah).
- Swap tercatat 80 sampai 88 persen, di bawah batas.

### Pertanyaan untuk Claude
1. Kalau resep produksi berbeda dari dev, di mana `--susun ... --isi` dijalankan? `--baca` produksi bisa menolak CSV dev, sedangkan `--susun` butuh basis data itu dan salinan ESB.
2. Perlukah peringatan untuk menu dengan bahan tanpa harga?
3. Bisakah pemilik memastikan harga lima roti dan kukis di atas 55 persen?

## Rilis (ditulis Claude, 30 November 2026)
Izin pemilik: "rilis semua". Versi `613f416` tayang di admin produksi.

| Langkah | Hasil |
|---|---|
| Kode | 591 berkas di server, sama dengan `git archive`, 0 berkas `.env` |
| Build | image app dan alat selesai, `BUILD_RC=0` |
| Cadangan | `greenbox-20261130-1544.dump`, dibuat sebelum migrasi |
| Migrasi | `20261130140907_opname_saldo_awal` selesai, `is_opening` bernilai bawaan `false` |
| Jurnal | `jurnal:bentuk-ulang` cocok semua |
| Aplikasi | container sehat, `/masuk` 200, `MemoryCurrent=233701376`, 0 baris berisi "error" atau "galat" di log sesudah menyala |
| Data | 180 bahan, 190 resep, 150 menu aktif, 6 paket, 30 pemasok, 5 akun, semuanya sama seperti sebelum rilis; `last_cost > 0` ada 0 |

Dengan izin pemilik, resep `PICOLLO CLASSIC + Lactose Free` (RM-2611-0138) dikoreksi dari 100.000 ml menjadi 100 ml Lactose Free Milk. Koreksinya memakai `simpanBahan`, jadi versi resep naik ke 2 dan tercatat di jejak audit. Skripnya diuji dulu di `greenbox_agy_013`, dan jalan kedua ditolak. Hanya satu resep yang berubah. Salinan ESB 27 November masih berisi takaran lama, jadi `impor:esb --terapkan` tidak boleh dijalankan lagi sebelum takaran di ESB diperbaiki dan hasil mode bacanya dicek.

Harga belum diimpor karena 19 isian harga dan 38 baris pengecekan di berkas pemilik masih kosong. Layar yang butuh login belum dicek di produksi.

## Impor harga (ditulis Claude, 30 November 2026)
Keputusan pemilik untuk harga yang kosong: "buatkan saja intinya nanti kan bisa disetting ulang". Claude mengisi 20 baris `harga_manual`: 19 perkiraan dari harga pasaran, bahan sejenis di ESB, atau taksiran, dan satu kukis yang memakai angka 31 Oktober dan biaya resep ESB. Daftarnya disusun ulang dengan `--susun --isi`, sehingga tujuh WIP ikut berubah dan tidak ada lagi harga yang kosong.

Di `greenbox_agy_013`, jalan kedua menghasilkan 0 perubahan. Semua bahan untuk 118 menu beresep punya harga. Nilai tengah modalnya 21,4 persen, tidak ada yang di bawah 8 persen, dan lima roti atau kukis ada di atas 55 persen.

Di produksi, cadangan `greenbox-20261130-1648.dump` dibuat lebih dulu. Daftar harga dialirkan lewat stdin ke container sekali pakai. Mode baca dan penulisan sama-sama mencatat 180 perubahan, dan jalan kedua 0. Jumlah `last_cost` sama persis dengan CSV, dan ada satu catatan `harga.awal` di jejak audit. Stok dan jurnal tetap 0. Cadangan bersih sesudah impor adalah `greenbox-20261130-1649.dump`.
