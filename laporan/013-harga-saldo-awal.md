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
