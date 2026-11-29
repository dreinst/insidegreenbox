# Laporan 010: Pilihan tambahan (add-on) pada menu

Satu berkas per tugas. Tiap putaran ditambahkan di akhir dengan judul `## Putaran N`. Putaran lama tidak diubah.

## Putaran 1

Status: SELESAI | Tanggal: 29 November 2026 | Cabang: `ag/010-addon-menu` | Commit terakhir: `48feef7` (sudah di-push: tidak)

### Yang dikerjakan
- Migrasi `20261129100000_pilihan_tambahan_menu`: tabel `menu_option_group`, `menu_option`, `sale_line_option` dengan `IF NOT EXISTS` dan CHECK (batas 1 sampai 5, tambahan 0 sampai 1.000.000).
- `hitung-kasir.ts`: `hargaDenganPilihan`, `pilihanBawaan`, `periksaPilihan` untuk kasir dan server. `sale_line.price` berisi harga sesudah tambahan, aturan potongan, pajak, dan pembulatan tetap.
- `penjualan.ts` dan `pemakaianJual`: resep pilihan ikut dipotong; void lewat `balikDokumen` yang sudah ada.
- Admin: bagian "Pilihan" di `/menu/[id]` dan halaman `/menu/[id]/pilihan/[grup]` (`src/lib/pilihan.ts`, audit `menu.pilihan`).
- Dialog pilihan di kasir; struk, rincian, dan Rekap Penjualan Menu menyebut pilihan.
- Tes `tests/pilihan.test.ts` (12), uji klik `tests/e2e/pilihan.mjs` (didaftarkan sebelum `klik.mjs`), KONTRAK butir 171 sampai 177 dan tabel 3.4.

### Hasil kriteria terima
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `npm run lint`: tanpa keluaran galat. `npx tsc --noEmit`: `baris galat di luar .next: 0`. `npx prisma validate`: `The schema at prisma/schema.prisma is valid 🚀` |
| K2 | LULUS | `lockf -k /tmp/greenbox-berat.lock npm test` pada `f6097bf` (commit sesudahnya hanya mengubah satu halaman dan uji klik): `ℹ tests 368` `ℹ pass 368` `ℹ fail 0` `ℹ cancelled 0` |
| K3 | LULUS | `lockf -k /tmp/greenbox-berat.lock npm run build` pada `48feef7`: `build_rc=0` |
| K4 | LULUS | `E2E_DB=greenbox_agy_010_e2e E2E_PORT=3310 lockf -k ... npm run e2e` pada `48feef7`: `e2e_rc=0`; kasir 177, master 164, laporan 160, stok 141, produksi 130, pembelian 167, akuntansi 140, kas 62, b2b 143, aset 128, lalu `22`, `48`, `72`, `Ringkasan: 94`, `70`, `77 lulus, 0 gagal` (pilihan.mjs), `Ringkasan: 912 lulus, 0 gagal` |
| K5 | LULUS | Lewat klik di pilihan.mjs (1440 dan 390). `select` di `greenbox_agy_010_e2e`: `{"no":"GB-2611-0020","status":"Void","sub":"86000","hpp":"9692","qty":2,"price":"43000","pilihan":"Cashew","price_add":"5000"}`; stock_ledger: `Susu segar -300.000 / -5400`, `Biji kopi -10.000 / -4292`, balik `Susu segar 300.000 / 5400`, `Biji kopi 10.000 / 4292` (resep `PIL-C-F02XP` = Susu segar 150); jurnal `JU-2611-0074` debit 109192 kredit 109192 HPP 9692, jurnal balik `JU-2611-0075` debit 109192 kredit 109192 HPP -9692 |
| K6 | LULUS | Potret di `ag-010/sistem/tests/potret/010/` (daftar di bawah), semua dibuka |
| K7 | LULUS | `git diff --name-status 43b1303 HEAD -- sistem/prisma/migrations`: `A sistem/prisma/migrations/20261129100000_pilihan_tambahan_menu/migration.sql` (1 berkas, 60 baris tambah) |
| K8 | LULUS | Kelima commit `dreinst <asteinec@gmail.com>`; `grep -ci co-authored`: `0`; `cek-tulisan.py` atas laporan dan berkas yang berubah: `temuan: 0` |

### Potret yang dibuka
- `kasir-dialog-1440/390/768`: dialog di tengah, Fresh Milk bawaan atau Cashew tercentang, tombol "Tambah Rp 43.000", tidak terpotong.
- `kasir-keranjang-1440`, `kasir-keranjang-layar-390`: "Cashew · Rp 43.000 per porsi", qty 2, Rp 86.000, total bayar Rp 99.500.
- `admin-menu-pilihan-1440/390/768`, `admin-grup-1440/390/768`, `admin-pilihan-galat-1440`: tabel dan formulir rapi; galat tambahan harga di bawah kolom, nama tetap terisi.
- `struk-1440`, `transaksi-390`, `rekap-menu-390`: "+ Cashew (Rp 5.000)" di bawah nama menu; rekap "Pilihan: Cashew 2".
- Cacat yang kutemukan dari potret dan sudah diperbaiki: di 390 px keterangan pilihan dan lencana pindah ke kolom label; di 768 px tabel pilihan melebar keluar kartu.

### Penolakan penjaga
- Tidak ada. Penjaga tidak memotong subagen, jadi larangan kujaga sendiri.

### Tidak dikerjakan atau gagal
- Tidak ada. Modul Resep tidak kuubah (lihat pertanyaan 1).

### Belum dicek
- Ambang swap di skill uji klik (80 persen) terlampaui sejak awal: 85 persen, lalu 95 persen. Aku menunggu 20 menit (turun ke 90 persen, RAM bebas 60 persen), lalu menjalankan proses berat satu per satu di bawah `lockf`. macOS menambah swap ke 10.240 MB dan tidak ada proses yang mati. Ini pertentangan dengan AGENTS 14.2.

### Pertanyaan untuk Claude
1. Resep menu di layar Resep wajib terikat ke satu menu, jadi resep pilihan harus berupa bom berjenis menu tanpa menu (bentuk hasil impor ESB) atau resep menu lain. Perlukah layar Resep diberi opsi "resep pilihan tanpa menu"? Data uji memakai bom karangan lewat SQL.
2. Baris hadiah promo dan menu di dalam paket set tidak membawa pilihan. Bila resep dasar Iced White tanpa susu, hadiah atau paket berisi Iced White tidak memotong susu. Perlukah pilihan bawaan otomatis dipakai di sana?
3. Rekap Penjualan Menu kutulis "Pilihan: Cashew 2" (nama dan qty porsi). Apakah qty itu termasuk "laporan per pilihan" yang di luar lingkup?
