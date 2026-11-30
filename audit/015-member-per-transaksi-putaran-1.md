# Audit 015: potongan member rupiah per transaksi, putaran 1

Ditulis Claude: 30 November 2026 | Laporan yang diaudit: `laporan/015-member-per-transaksi.md` putaran 1 | Commit yang diaudit: `4c07266`

## Putusan
LULUS

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K1, K2 | lint, tipe, dan skema bersih; 456 tes lulus, 0 gagal | `lint`, `tsc`, `prisma validate`, `npm test` |
| K4 | log pelaksana `e2e_rc=0`, 0 baris `GAGAL`, member per transaksi 99 lulus (tidak diulang Claude) | `/tmp/gb-015/e2e-penuh.log` |
| K5 | 13 kasus yang dihitung manual cocok (PB1 10 persen, paket, qty, tambahan harga, batas minimum, promo lebih kecil, sama, dan lebih besar, tingkat 10 persen); 100.000 keranjang acak: potongan terbesar Rp 5.000 dan 0 masalah | skrip Claude |
| K7 | tes lama hanya menyesuaikan bentuk data, angka yang diharapkan tetap | diff `kasir.test.ts` |
| K9 | skrip mengunci tabel lalu membaca ulang rencana sebelum menulis, dan berhenti kalau sudah ada member atau tingkat aktif lain; `impor:menu` melewati basis data yang sudah punya tingkat | diff `member-esb.ts`, `impor-menu.ts` |
| K11 | kasir 1440 px, struk, form dan daftar tingkat 390 px, dan situs 390 px rapi, tanpa "0%" di tingkat rupiah | potret dibuka Claude |
| K12 | 5 commit dreinst, 0 atribusi, satu migrasi baru, butir 1 sampai 191 berurutan, `temuan: 0` | `git log`, pemeriksa |
| Migrasi | data tingkat tetap; `member_disc` penjualan lama = `disc - promo_disc`, sama dengan jurnal potongan; produksi punya 0 penjualan | `migration.sql` |

K3, K6, K8, dan K10 diterima dari bukti di laporan dan tidak diulang Claude. Build admin dan situs diperiksa lagi saat rilis.

## Jawaban pertanyaan
1. Batas Rp 1.000 dan potongan paling besar Rp 5.000 mengikuti ESB. Kasus total Rp 0 atau total yang tidak bisa dibayar tunai hanya muncul pada belanja sangat kecil. Contohnya disampaikan ke pemilik, dan rumusnya tidak diubah.
2. Judul "Tingkat Greenbox Key" belum diganti karena di luar lingkup. Pemilik diberi tahu.

## Catatan
Tiga pelanggaran proses di laporan (build saat swap 90,56 persen, acuan dibaca terlambat, dan dua penunggu) tidak mengubah hasil. Tugas berikutnya tetap wajib membaca acuan sebelum menulis kode.
