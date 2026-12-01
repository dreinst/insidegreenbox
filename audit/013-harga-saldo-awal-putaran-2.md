# Audit 013: harga pokok awal dan opname saldo awal, putaran 2

Ditulis Claude: 30 November 2026 | Laporan yang diaudit: `laporan/013-harga-saldo-awal.md` putaran 2 | Commit yang diaudit: `375ff57`

## Putusan
LULUS. Rilis ke produksi dan impor harga menunggu persetujuan pemilik.

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K1, K2 | tipe dan skema bersih, 420 tes lulus, 0 gagal | `tsc`, `prisma validate`, `npm test` |
| K4 | log pelaksana `e2e_rc=0`, 0 baris `GAGAL`, saldo awal 61 lulus (tidak diulang Claude) | `/tmp/ag013-e2e-p2.log` |
| K5 | 180 baris, izin 600, `harga_manual` kosong, dan 34 tanda `CEK` sesuai aturan (SNS Base karena resepnya tidak lengkap) | skrip pembanding Claude |
| K11 | memorial 390 px, Posisi Kas 1440 px, dan rincian opname putaran 1 rapi | potret dibuka Claude |
| K12 | commit dreinst, 0 atribusi, satu migrasi baru | `git log`, `git diff --name-status` |
| K13 | 118 menu beresep, nilai tengah modal sekitar 21 persen, dan menu yang semua bahannya berharga tidak ada di bawah 8 persen; 6 menu di atas 55 persen, termasuk Picollo Classic + Lactose Free | SQL di `greenbox_agy_013` |
| Temuan 3 | harga dari `last_cost`, rata-rata hanya dihapus saat opname saldo awal dibatalkan dan saldonya kembali 0 | diff `opname.ts`, `mesin.ts`, `dokumen.ts` |
| Temuan 5 | rekening aktif dan akunnya dicek saat baris ditambah, diajukan, dan diposting | diff `memorial.ts` |
| Kunci | `harga:awal` memakai `SHARE ROW EXCLUSIVE` dalam satu transaksi skrip, opname memakai `ROW EXCLUSIVE` seperti penulisan biasa | diff |

K3, K7, K9, dan K10 diterima dari bukti di laporan dan tidak diulang Claude.

## Jawaban pertanyaan
1. `--susun --isi` dijalankan terhadap basis data yang akan diisi, jadi untuk produksi dijalankan di sana sesudah rilis. Resep produksi bisa berubah, misalnya Picollo. Salinan ESB hanya dipakai sementara di server milik pemilik dan dihapus sesudahnya. Langkah ini butuh izin pemilik.
2. Peringatan untuk menu dengan bahan tanpa harga tidak ditambahkan. Daftarnya dicek Claude sebelum pindah.
3. Lima roti dan kukis masuk berkas pengecekan pemilik.

## Catatan
Harga asli sempat ditulis ke `/tmp` lalu dihapus. AGENTS 3 melarang salinan data pribadi di sana. Salinan sementara berikutnya dibuat di folder pribadi.
