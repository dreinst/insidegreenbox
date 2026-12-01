# Audit 013: harga pokok awal dan opname saldo awal, putaran 1

Ditulis Claude: 30 November 2026 | Laporan yang diaudit: `laporan/013-harga-saldo-awal.md` putaran 1 | Commit yang diaudit: `aa458cb`

## Putusan
ULANG

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K1, K2 | tipe dan skema bersih, 398 tes lulus, 0 gagal | `tsc`, `prisma validate`, `npm test` |
| K4 | log pelaksana `e2e_rc=0`, 0 baris `GAGAL` (tidak diulang) | `/tmp/ag013-e2e.log` |
| K5 | 180 kode, nama, dan satuan dasar sama dengan produksi; 150 harga dari nilai persediaan cocok saat dihitung ulang; 0 kode ganda | `psql` baca saja, skrip pembanding Claude |
| K7, K8 | pemeriksaan ulang di transaksi posting, kunci lokasi diambil sebelum saldo, alasan dipilih server | diff `opname.ts` dan `mesin.ts` |
| K11 | form 390 px rapi; potret lain belum dibuka Claude | `013-bersih/form-390.png` |
| K12 | 3 commit dreinst, 0 atribusi, hanya satu migrasi baru | `git log`, `git diff --name-status` |
| Uji wajar | modal tiap menu dibandingkan dengan harga jual memakai harga usulan | SQL di `greenbox_agy_013` |

## Temuan yang wajib diperbaiki
1. Harga WIP salah karena urutan sumber di rancangan Claude. Nilai persediaan WIP di ESB tidak bisa diandalkan: 13 dari 38 WIP yang bisa dibandingkan berada di luar 0,67 sampai 1,5 kali biaya resep ESB. Contohnya WIP ESPRESSO DECAF, WIP NASI PUTIH, dan WIP CP SUNSET SOOTHER. Akibatnya modal Espresso Decaf hampir 0. Terapkan aturan A2 dan A3 yang baru.
2. Sumber pembanding kurang. Laporan resep ESB punya `Material BOM Cost Total` per bahan, yang bisa memberi harga Susu dan menandai harga bahan yang jauh. Harga 31 Oktober juga belum dipakai sebagai pembanding: hitungan Claude menemukan 13 harga jauh tanpa tanda `CEK`, sedangkan laporan menyebut 9. Terapkan aturan A5 yang baru dan jelaskan selisih 13 dengan 9.
3. Harga salah tidak bisa diperbaiki sesudah opname saldo awal dibatalkan (pertanyaan 1 di laporan). Hitung ulang adalah alasan opname boleh diulang, jadi harganya juga harus bisa diperbaiki. Terapkan aturan B8 yang baru. Tes wajib: posting dengan harga salah, batalkan, perbaiki lewat `harga:awal`, buat opname baru, lalu posting. Nilai stok, jurnal, dan HPP penjualan sesudahnya harus memakai harga baru. Tes juga bahwa produk dengan gerak lain tetap dilewati.
4. Pemilik harus menghitung WIP sendiri sesudah mengisi harga bahan. Terapkan kolom `harga_manual` dan opsi `--isi` di aturan A6.
5. Memorial tidak menyimpan rekening, jadi saldo awal bank terpisah dari baris rekeningnya di Posisi Kas (pertanyaan 2). Terapkan aturan C yang baru. Produksi sekarang belum punya rekening bank, jadi alurnya juga harus berjalan saat rekening kosong.

## Diterima tanpa perubahan
- Basis data dev meniru produksi tanpa `impor:stok` dan `impor:resep`.
- Kunci `FOR KEY SHARE` di `mesin.ts`.
- Penolakan harga 0 dan pola rancu seperti `1.250`, serta CSV yang sudah ada tidak ditimpa.

## Temuan di luar tugas (ditangani Claude dengan pemilik)
- Resep `PICOLLO CLASSIC + Lactose Free` di ESB memakai 100 LITER, sedangkan resep Picollo Lactose Free lain 100 ML. Angka yang sama ada di produksi. Pelaksana tidak mengubah resep dan tidak menambah koreksi khusus di kode.
- Takaran Lemon Buah (Waffle With Nanban Chicken), Selada (Nanban Chicken With Rice), dan Timun (Nasi Goreng) jauh lebih kecil daripada di resep lain.

## Catatan untuk putaran berikutnya
- Putaran 2 hanya mengerjakan lima temuan ini. Bagian `## Putaran 2` di laporan paling banyak 400 kata di luar tabel bukti.
- Ulangi K1 sampai K4, K7, K9, K10, dan K12, lalu K11 untuk layar yang berubah. Jalankan satu proses berat dan satu penunggu saja. Kalau swap terpakai di atas 90 persen, tunggu sampai turun. Kalau sesudah 20 menit belum turun, tulis TERHENTI.
