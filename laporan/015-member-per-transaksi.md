# Laporan 015: Potongan member rupiah per transaksi

## Putaran 1

Status: SELESAI | Tanggal: 30 November 2026 | Cabang: `ag/015-member-transaksi` | Commit terakhir: `4c07266` (sudah di-push: tidak)

### Yang dikerjakan
- Rancangan 1 sampai 9, KONTRAK butir 185 sampai 191. Rumusnya satu, `nilaiPotonganMember`.
- `member_disc` penjualan lama = `disc - promo_disc`. Nilainya pasti: sejak `d3acbe0` `disc` hanya dari persen member, dan sejak `dd81ba7` dari member atau promo, tidak keduanya. Struk dan jurnal tetap memakai rumus itu supaya aman saat rollback.
- `impor:menu` lama bisa membuat House Key dan Master Key aktif lagi. Kini hanya mengisi tabel tingkat kosong.
- Struk tidak menyebut nominal bila potongan sama dengan subtotal reguler, karena nilai tingkat tidak disimpan. Di kasir, "potongan 0%" menjadi "tanpa potongan", juga untuk tingkat persen. Laporan tidak menampilkan jenis potongan, jadi tidak kuubah.
- Harapan `kasir.test.ts` yang berubah karena bentuk data: lima cek `potonganMember` membaca `.persen`, satu cek `cariMember` ditambah `nominal` dan `minBelanja`. Angkanya sama.

### Hasil kriteria terima
K2, K3, K4, K10: `3561c6e` (`4c07266` hanya menghapus dua potret dari skrip uji klik). K9: `3561c6e`.

| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `lint rc=0`; `tsc rc=0 galat di luar .next: 0`; `The schema at prisma/schema.prisma is valid 🚀`. Di `4c07266` lint dan tsc tetap bersih |
| K2 | LULUS | `ℹ tests 456` `ℹ pass 456` `ℹ fail 0` `ℹ cancelled 0`, `test rc=0` (420 lama, 36 baru) |
| K3 | LULUS | Sistem `rc=0`, `✓ Generating static pages using 9 workers (130/130)`. Situs `vite rc=0`, `✓ built in 398ms`, dibangun sebelum commit dengan `src/` yang sama. Build sistem ini melewati batas swap, lihat Penolakan penjaga |
| K4 | LULUS | `e2e_rc=0`, `GAGAL: 0`; kasir 177, master 164, laporan 160, stok 141, produksi 130, pembelian 167, akuntansi 140, kas 62, b2b 143, aset 128, lalu 22, 48, 72, 94, 70, 86, `Ringkasan saldo awal: 61 lulus, 0 gagal`, `Ringkasan member per transaksi: 99 lulus, 0 gagal`, `Ringkasan: 912 lulus, 0 gagal`. Log `/tmp/gb-015/e2e-penuh.log`. Skrip `4c07266` dijalankan ulang tanpa membuat ulang basis data: `99 lulus, 0 gagal` (`e2e-ulang.log`) |
| K5 | LULUS | 17 baris tabel manual ditambah tes promo, potongan mati, service, PB1, dan pembulatan di `tests/member-transaksi.test.ts`. Tesnya ditulis dulu dan gagal di kode lama. Contoh PB1 10 persen: 28.000 menjadi 25.300 (tunai 25.500); 28.000 x 3 menjadi 86.900 (tunai 87.000); 999 tanpa potongan; 1.000 dan 1.001 bertotal 0 |
| K6 | LULUS | `select`: `GB-2611-0023\|Void\|72000\|5000\|5000\|0.000\|7035\|77385\|115` (sub, disc, member_disc, member_pct, pajak, total, pembulatan). Jurnal `JU-2611-0084`: 1-1100 debit 77500, 4-3000 debit 5000, 4-1000 kredit 72000, 4-2000 kredit 3350, 2-1300 kredit 7035, 4-9200 kredit 115 (82500 = 82500). `JU-2611-0085` kebalikannya. Laporan per menu: 1.944 + 3.056 = 5.000. `member_disc berbeda dari disc-promo_disc: 0 dari 24 penjualan` |
| K7 | LULUS | Modul `613f416` lawan modul baru, tingkat persen: `keranjang 200000, promo menang 60141, member menang 120339, beda 0` (`banding.ts`). Percobaan pertama (member menang 424) kuganti karena generator acaknya buruk. Migrasi atas 7 penjualan dari kode lama: `member_disc` benar, kolom lain dan tingkat tetap (`jual-lama.mts`) |
| K8 | LULUS | Klik di 1440 dan 390: kosong, minus, pecahan, dan terlalu besar ditolak di kolomnya, isian terjaga. Persen dikirim paksa: `Potongan persen harus kosong untuk jenis Rupiah per transaksi.` Total palsu: `total sekarang Rp 77.385, di layar Rp 67.385`, tanpa penjualan baru. CHECK basis data menolak persen ganda dan nilai minus |
| K9 | LULUS | Tanpa member: baca `Rencana: 4 perubahan.`, audit 0; `Diterapkan: 4 perubahan.`, audit 4; jalan kedua `Diterapkan: 0 perubahan.` Isi akhir: tiga Key nonaktif, `Membership Greenbox\|0\|0.000\|5000\|1000\|t`. Sesudahnya `impor:menu` `tingkat: 0 baru, 3 sudah ada`, `tingkat tidak berubah sesudah impor:menu dan db:setup`. Dengan 5 member: baca dan `--terapkan` `rc=1`, tingkat tetap, audit 0. Tingkat aktif lain, perbaikan tingkat, dan batal di tengah diuji di tes unit. Keluaran `/tmp/gb-015/k9.txt` |
| K10 | LULUS | Uji klik: `Persediaan di buku Rp 7.729.720, nilai stok Rp 7.729.720: cocok.`, piutang dan hutang `cocok`, `rc=0`. Seperti tugas 013, jalan pertama menulis `selisih_kas: 2 jurnal dibentuk` (SQL `kasir.mjs`), jalan kedua tidak membentuk jurnal. Keduanya menulis `Belum dijurnal skrip ini: 2 dokumen menu_waste punya gerak stok.` Dev: `Semua dokumen sudah punya jurnal.` |
| K11 | LULUS | Potret di bawah. Potret tiga lebar dan situs tanpa luapan, tidak ada "0%" di tingkat rupiah |
| K12 | LULUS | `28 files changed, 1140 insertions(+), 135 deletions(-)`; hanya `A ...member_rupiah_per_transaksi/migration.sql`; `src/App.tsx \| 1 +`; 5 commit `dreinst <asteinec@gmail.com>`; `co-authored: 0`; `butir 1 sampai 191 berurutan, tanpa ganda`; `temuan: 0` |

### Potret yang dibuka
- `ag-015/sistem/tests/potret/015/`: `struk`, `rincian`, `kasir`, `tingkat-daftar`, `tingkat-rincian`, `tingkat-galat`, `member-daftar`, `member-rincian` (1440, 768, 390), `rincian-void` (1440, 390), `tingkat-ganda-1440`, `laporan-menu-1440`, `kasir-total-palsu-1440` (bilah di tengah efek potret penuh).
- `/tmp/gb-015/potret/situs-member-{1440,768,390}.png`: tiga fakta, rapi.
- Cacat yang kuperbaiki: daftar tingkat dan member meluap di 768 px, kolom Potongan di daftar member enam baris, dan "-Rp 5.000" di struk terbelah.

### Penolakan penjaga
Penjaga agy tidak berjalan. Pelanggaranku:
- Build final mulai saat swap 90,56 persen karena pengecekku membuang desimal. Sesudah pengecek diperbaiki, uji klik penuh menunggu sampai 89,95 persen. Saat uji, swap naik ke 94 persen. Swap tidak kucek sebelum tiap proses berat.
- Panduan Next.js (0.5) dan sebagian KONTRAK acuan baru kubaca sesudah kode selesai, bagian 12 dan 14 hanya lewat pencarian kata. Tidak kutemukan pertentangan.
- Dua penunggu pindah ke latar, lalu kuhentikan sebelum membuat yang baru.

### Tidak dikerjakan atau gagal
- Tidak ada.

### Belum dicek
- Produksi, cetak kertas, dan peramban selain Chromium.
- Sebagian potret kubuka dari jalan sebelumnya, tidak dari jalan terakhir. Kodenya tetap.

### Pertanyaan untuk Claude
1. Menu reguler Rp 1.000 sampai Rp 5.000 gratis untuk member, sedangkan Rp 999 dibayar Rp 1.099 (PB1 10 persen, tanpa service). Subtotal Rp 5.200 bertotal Rp 220 dan tidak bisa dibayar tunai. Ini sesuai rancangan. Pemilik setuju?
2. Judul "Tingkat Greenbox Key" perlu diganti sesudah `member:esb`?

## Rilis (ditulis Claude, 30 November 2026)
Izin pemilik: "rilis semua dan lakukan untuk potongan per transaksi".

| Langkah | Hasil |
|---|---|
| Admin | `474595f` tayang, 596 berkas sama dengan `git archive`, `BUILD_RC=0`, container sehat, `/masuk` 200, `MemoryCurrent=238669824`, 0 baris berisi "error" atau "galat" |
| Cadangan | `greenbox-20261130-1640.dump`, dibuat sebelum migrasi |
| Migrasi dan jurnal | `20261130200000_member_rupiah_per_transaksi` selesai, `jurnal:bentuk-ulang` cocok semua |
| Tingkat member | rencana `member:esb` 4 perubahan, diterapkan 4, jalan kedua 0; empat baris jejak audit |
| Hasil di basis data | Membership Greenbox aktif (0 kunjungan, Rp 5.000, minimum Rp 1.000, 0 persen); Guest Key, House Key, dan Master Key nonaktif dengan nilai lama |
| Data lain | 180 bahan, 190 resep, 150 menu aktif, 6 paket, 0 penjualan, 0 member, Picollo tetap 100 ml |
| Situs publik | hanya `index.html` dan dua berkas JS yang berubah (SHA-256), cadangan `site-20261130b.tgz` |
| Cek situs tayang | 1440 dan 390 px: "Potongan berlaku per transaksi" tampil, tidak ada formulir, luapan 0, tanpa galat konsol atau respons 400 ke atas |

Layar kasir dan halaman tingkat di produksi belum dicek karena butuh login pemilik. Menu aktif termurah adalah Cashew Milk, Decaf Coffee, dan Lactose Free Milk, masing-masing Rp 5.000. Kalau member hanya membeli satu dari ketiganya, totalnya Rp 0. Contoh ini disampaikan ke pemilik.
