# Laporan 007: Pengimpor data master ESB

## Putaran 1

Status: SELESAI | Tanggal: 27 November 2026 | Cabang: `ag/007-impor-esb` | Commit terakhir: `fdf40c3` (sudah di-push: tidak)

Pelaksana: subagen Claude (keputusan pemilik 27 November 2026).

### Yang dikerjakan
- `npm run impor:esb` (`scripts/impor-esb.ts`, `src/lib/impor-esb/`) sesuai aturan 1 sampai 9, 14 tes dengan fixture karangan, KONTRAK 11 butir 165.
- Data asli di `greenbox_agy_007`, kasir di port 3307.

### Hasil kriteria terima
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `npm run lint`: keluar 0 tanpa keluaran galat. `npx tsc --noEmit`: keluar 0, tanpa galat. `lockf -k /tmp/greenbox-berat.lock npm test`: `ℹ tests 333 ℹ suites 120 ℹ pass 333 ℹ fail 0 ℹ cancelled 0` (314 lama ditambah 14 tes baru, sisanya tes lain di commit awal), keluar 0. `lockf -k /tmp/greenbox-berat.lock npm run build`: `✓ Compiled successfully in 10.5s`, `✓ Generating static pages using 9 workers (125/125)`, keluar 0. Tes `tests/impor-esb.test.ts` sendiri: `ℹ tests 14 ℹ pass 14 ℹ fail 0`. |
| K2 | LULUS dengan catatan | Lampiran A (keluaran mode baca baris 1 sampai 110, disalin). `Sumber ESB: 80 satuan, 180 bahan, 190 formula berbaris (656 baris bahan), 143 menu (133 aktif), 5 paket (3 paket makanan dan minuman), 30 pemasok.` Alasan tiap yang dilewati dan gagal ada di lampiran. Formula berbaris 190, bukan 186 seperti di tugas: `resep-bom.json` punya 190 Formula Name berbeda dengan 656 baris data, sama dengan 190 baris `bom-daftar.json` (Menu 147, Assembly 43). |
| K3 | LULUS | Jalan pertama: `satuan: 78 baru`, `produk: 171 baru`, `resep: 141 baru`, `menu: 120 baru, 11 diperbarui`, `paket: 3 baru`, `pemasok: 30 baru`. Jalan kedua di Lampiran B: semua jenis `0 baru, 0 diperbarui`. Rencana mode baca identik dengan rencana jalan pertama (`diff` baris 2 sampai 110 kosong). |
| K4 | LULUS | `docker exec greenbox-pg-dev psql -U greenbox -d greenbox_agy_007`: `produk 199 \| 171` (total, kode `ESB-`), `bom 181 \| 107 \| 34` (total, resep menu ESB, assembly), `menu 160 \| 150` (total, aktif), `menu_set 6`, `pemasok SUP-ESB 30`, `unit 85`. Selisih terhadap K2 adalah data admin lama (28 produk, 40 resep "Resep ...", 40 menu, 3 paket) dan data yang gagal atau dilewati di K2. Audit: 6 baris `impor.esb`, contoh `Impor master ESB resep: 141 baru, 0 diperbarui, 0 dilewati, 49 gagal`. |
| K5 | LULUS | `npm run -s jurnal:bentuk-ulang`: `Semua dokumen sudah punya jurnal. Tidak ada yang dibentuk.` / `Persediaan di buku Rp 3.386.060, nilai stok Rp 3.386.060: cocok.` / `Barang dalam proses di buku Rp 0, di perintah produksi Rp 0.` / `Piutang usaha di buku Rp 0, halaman Piutang Pelanggan Rp 0: cocok.` / `Hutang usaha di buku Rp 0, halaman Hutang Pemasok Rp 0: cocok.` |
| K6 | LULUS | `E2E_DB=greenbox_agy_007_e2e E2E_PORT=3307 E2E_BERKAS="klik.mjs stok.mjs produksi.mjs kasir.mjs" lockf -k /tmp/greenbox-berat.lock npm run e2e`: `Ringkasan kasir: 177 lulus, 0 gagal`, `Ringkasan stok: 141 lulus, 0 gagal`, `Ringkasan produksi: 130 lulus, 0 gagal`, `Ringkasan: 884 lulus, 0 gagal`. Baris `GAGAL` di log: 0. |
| K7 | LULUS | Skrip uji klik sementara `/tmp/ag007-klik/klik-007.mjs` (di luar repo), keluaran `Ringkas: 34 lulus, 0 gagal`. Pajak lewat klik: `{"tax_pct":"10.000","service_pct":"0.000"}`. Jual Cappucino Classic, meja 1, QRIS: `{"no":"GB-2611-0001","subtotal":"32000","tax":"3200","svc":"0","total":"35200","hpp":"0"}`. `stock_ledger`: `[{"name":"Fresh Milk","qty":"-125.000","doc_type":"sale","doc_no":"GB-2611-0001"},{"name":"WIP ESPRESSO CLASSIC 25","qty":"-20.000","doc_type":"sale","doc_no":"GB-2611-0001"}]`, sama dengan resep (WIP 20 ML, Fresh Milk 125 ML). Struk: `Subtotal Rp 32.000 Pajak 10% Rp 3.200 Total Rp 35.200 QRIS Rp 35.200`, kata Pajak muncul sekali. HPP 0 karena `avg_cost` sengaja 0 (aturan 2). |
| K8 | LULUS | 8 potret halaman di `ag-007/sistem/tests/potret/007/`: `produk-1440.png`, `produk-390.png`, `resep-1440.png`, `resep-390.png`, `menu-1440.png`, `menu-390.png`, `paket-1440.png`, `paket-390.png`, semua `lebih 0px` (tanpa luapan horizontal). Lihat bagian potret. |
| K9 | LULUS | `git diff --stat aab4324..HEAD`: 16 berkas, `2240 insertions(+)`, semuanya di lingkup tugas. `git log -p aab4324..HEAD \| grep "^+" \| grep -i -c -F -f <daftar 30 nama pemasok>`: `0`. `git grep -i -F -f <daftar> HEAD -- <berkas yang berubah>`: `1`, berasal dari KONTRAK baris 152 commit lama `22870e9` (potongan kata, bukan tulisan tugas ini); dengan `-w` hasilnya `0`. Daftar dibaca lewat proses substitusi dan berkas sementara yang dihapus. Fixture hanya berisi data karangan. |
| K10 | LULUS | `git log --format='%an <%ae> %s' aab4324..HEAD`: `dreinst <asteinec@gmail.com> Pengimpor master ESB: ...`. `grep -ci co-authored`: `0`. `cek-tulisan.py` atas berkas yang berubah: `temuan: 0 \| TULISAN LOLOS`. Laporan: `temuan: 0 \| TULISAN LOLOS` (dijalankan sesudah laporan ditulis). |

### Potret yang dibuka
Di `ag-007/sistem/tests/potret/007/`; potret 390 px panjang kubuka bagian atasnya (`/tmp/ag007-klik/atas-*.png`).
- `produk-1440/390`: produk berkode `ESB-...`, rapi.
- `resep-1440/390`: BOM Assembly "200 GR WIP ACAR KUBIS", kotak "Menu tanpa resep: 34" utuh.
- `menu-1440/390`: kategori panjang terbungkus tanpa terpotong.
- `paket-1440/390`: 6 paket, harga benar.
- `struk-1440`, `kasir-keranjang-1440`, `profil-usaha-1440`, `kartu-fresh-milk-1440/390`, `kartu-wip-espresso-classic-25-1440/390`: gerak -125 ML dan -20 ML bernomor GB-2611-0001.

### Penolakan penjaga
- Tidak ada. Pelanggaranku: `grep -o` atas `.env` sempat mencetak alamat DB lokal beserta sandinya di percakapan (AGENTS 5.5), tidak disalin ke berkas.

### Tidak dikerjakan atau gagal
- 49 dari 190 formula gagal sesuai aturan (pertanyaan 5).

### Belum dicek
- Impor ke salinan produksi (dilarang di tugas).
- Swap di atas 80 persen sepanjang kerja, tekanan memori normal (39 sampai 69 persen bebas); aku tetap jalan karena brief menyebutnya.

### Pertanyaan untuk Claude
1. Pilihan susu Iced White Fruity dan Magic Fruity (paket ESB 11, 13) tidak diimpor. Jadi menu tambahan?
2. TAKEAWAY beda di 117 menu: 97 menu +Rp 1.000, 20 menu +Rp 1.500 (contoh Beef Sandwich).
3. Metode bayar tanpa padanan: Compliment and Waste Menu, EDC BCA (nonaktif), QRIS ESB (ESO), QRIS ESB (POS), TRANSFER.
4. 23 menu admin lama tidak ada di ESB (Lampiran C), dan 3 paket lama berdampingan dengan 3 paket ESB berisi sama. Dinonaktifkan?
5. Formula gagal: 38 karena Es Batu, Whipping Cream, Kentang, Gula Pasir sudah ada dari admin lama bersatuan `gram`/`mililiter`, sedangkan ESB `GR`/`ML` (aturan 1 tidak menyamakannya, jadi tidak kutebak); 10 karena 4 produk tanpa tabel satuan di ekspor (Choco Chips Cookies, Kental Manis, SNS Base, WIP CRUMBLE PARFEIT); 1 karena keduanya. Akibatnya 31 menu ESB tanpa resep ESB (contoh Beef Sandwich). Usul: padanan GR=gram, ML=mililiter, KG=kilogram, salin ulang detail 4 produk, lalu `--terapkan` lagi.
6. Tafsiranku: menu "Menu Paket GBOX" menjadi paket set saja; 3 menu tanpa harga (Classic Beans, Fresh Milk, Fruity Beans) gagal; 11 menu lama yang cocok kini memakai resep ESB.
7. K2 menyebut 186 formula, datanya 190.

### Lampiran A: keluaran mode baca (baris 1 sampai 110)
```
Mode: baca (tidak menulis apa pun)
Sumber ESB: 80 satuan, 180 bahan, 190 formula berbaris (656 baris bahan), 143 menu (133 aktif), 5 paket (3 paket makanan dan minuman), 30 pemasok.

Rencana per jenis data:
Satuan: 78 baru, 2 dilewati
  Dilewati (dipakai ulang):
    - LITER: sudah ada sebagai liter
    - Pcs: sudah ada sebagai pcs
Kategori produk: 6 baru, 0 dilewati
Produk: 171 baru, 0 diperbarui, 5 dilewati, 4 gagal (1 konversi satuan nonaktif di ESB tidak dibawa)
  Dilewati:
    - Es Batu: nama sudah dipakai produk BHN-ES
    - Gula Pasir: nama sudah dipakai produk BHN-GULA
    - Kentang: nama sudah dipakai produk BHN-KENTANG
    - Telur: nama sudah dipakai produk BHN-TELUR
    - Whipping Cream: nama sudah dipakai produk BHN-WHIP
  Gagal:
    - Choco Chips Cookies: tabel satuan kosong di ekspor (halaman detail produk tidak tersalin)
    - Kental Manis: tabel satuan kosong di ekspor (halaman detail produk tidak tersalin)
    - SNS Base: tabel satuan kosong di ekspor (halaman detail produk tidak tersalin)
    - WIP CRUMBLE PARFEIT: tabel satuan kosong di ekspor (halaman detail produk tidak tersalin)
Resep (BOM): 141 baru, 0 diperbarui, 0 dilewati, 49 gagal (baru: 107 menu, 34 assembly)
  Gagal:
    - WIP NANBAN/TARTAR SAUCE: bahan bermasalah: Kental Manis (tabel satuannya kosong di ekspor)
    - WIP MIX BERRIES SORBET: bahan bermasalah: SNS Base (tabel satuannya kosong di ekspor); Gula Pasir (produk BHN-GULA di sistem bersatuan dasar gram, di ESB GR)
    - WIP COFFEE SODA BASE: bahan bermasalah: SNS Base (tabel satuannya kosong di ekspor)
    - WIP CLOUD FOAM: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - WIP OOLONG MILK TEA BASE: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - WIP SESAME MAYO: bahan bermasalah: Kental Manis (tabel satuannya kosong di ekspor)
    - CLASSIC RTD: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED 70% CHOCOLATE: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - NAPKIN: bahan bermasalah: SNS Base (tabel satuannya kosong di ekspor)
    - ICED WHITE FRUITY: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - DECAF RTD: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - COFFEE PARFAIT: bahan bermasalah: WIP CRUMBLE PARFEIT (tabel satuannya kosong di ekspor)
    - DIRTY LATTE FRUITY: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - FRUITY RTD: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED MATCHA: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - RED BOX: bahan bermasalah: SNS Base (tabel satuannya kosong di ekspor)
    - BEEF SANDWICH: bahan bermasalah: Kentang (produk BHN-KENTANG di sistem bersatuan dasar gram, di ESB GR)
    - MONT BLANC: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED PECAN PRALINE MATCHA: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED BLACK FRUITY: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - PANNACOTTA: bahan bermasalah: WIP CRUMBLE PARFEIT (tabel satuannya kosong di ekspor)
    - ICED BLACK CLASSIC: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED BLACK DECAF: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - DIRTY LATTE CLASSIC: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - DIRTY LATTE DECAF: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED WHITE CLASSIC: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE DECAF: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED 70% CHOCOLATE + Distilled Milk: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED 70% CHOCOLATE + Cashew: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED 70% CHOCOLATE + Lactose Free: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED Matcha + Distilled Milk: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED Matcha + Cashew: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED Matcha + Lactose Free: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED PECAN PRALINE MATCHA + Distilled Milk: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED PECAN PRALINE MATCHA + Cashew: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED PECAN PRALINE MATCHA + Lactose Free: bahan bermasalah: Whipping Cream (produk BHN-WHIP di sistem bersatuan dasar mililiter, di ESB ML)
    - ICED WHITE CLASSIC + Distilled Milk: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE CLASSIC + Cashew: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE CLASSIC + Lactose Free: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE FRUITY + Distilled Milk: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE FRUITY + Cashew: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE FRUITY + Lactose Free: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE DECAF + Distilled Milk: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE DECAF + Cashew: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - ICED WHITE DECAF + Lactose Free: bahan bermasalah: Es Batu (produk BHN-ES di sistem bersatuan dasar gram, di ESB GR)
    - SNS Base: produk hasil SNS Base tidak bisa dipakai: tabel satuannya kosong di ekspor
    - Choco Chips Cookies: bahan bermasalah: Choco Chips Cookies (tabel satuannya kosong di ekspor)
    - WIP CRUMBLE PARFEIT: produk hasil WIP CRUMBLE PARFEIT tidak bisa dipakai: tabel satuannya kosong di ekspor
    - WIP Fries: bahan bermasalah: Kentang (produk BHN-KENTANG di sistem bersatuan dasar gram, di ESB GR)
Kategori menu: 9 baru, 4 dilewati (baru: COGS MAKANAN, Pastry And Cookies, ESPRESSO BASED - CLASSIC COFFEE, ADDITIONAL ITEM, REFRESHMENTS, NON COFFEE - MILK BASED, SORBET, Air Putih, COLD PRESSED JUICE)
Menu: 120 baru, 11 diperbarui, 9 dilewati, 3 gagal (baru: 110 aktif, 10 nonaktif, 76 dengan resep)
  Diperbarui:
    - Coffee Cloud: harga tetap Rp 38.000, resep Resep Coffee Cloud menjadi COFFE CLOUD
    - Cold Brew Sorbet: harga tetap Rp 34.000, resep Resep Cold Brew Sorbet menjadi COLD BREW SORBET
    - Cold Brewed Coffee: harga tetap Rp 32.000, resep Resep Cold Brewed Coffee menjadi COLD BREWED COFFE
    - Iced Pour Over Coffee: harga tetap Rp 35.000, resep Resep Iced Pour Over Coffee menjadi ICED POUR OVER COFFE
    - Iced Shaken Honey Lemon Tea: harga tetap Rp 28.000, resep Resep Iced Shaken Honey Lemon Tea menjadi ICED SHAKEN HONEY LEMON TEA
    - Iced Shaken Mixed Berries Tea: harga tetap Rp 28.000, resep Resep Iced Shaken Mixed Berries Tea menjadi ICED SHAKEN MIXED BERRIES TEA
    - Nanban Chicken With Rice: harga tetap Rp 38.500, resep Resep Nanban Chicken With Rice menjadi NANBAN CHICKEN WITH RICE
    - Oolong Cloud: harga tetap Rp 38.000, resep Resep Oolong Cloud menjadi OOLONG CLOUD
    - Pour Over Coffee: harga tetap Rp 32.000, resep Resep Pour Over Coffee menjadi POUR OVER COFFE
    - Sunrise Booster: harga tetap Rp 38.000, resep Resep Sunrise Booster menjadi SUNRISE BOOSTER
    - Sweet Waffle: harga tetap Rp 20.000, resep Resep Sweet Waffle menjadi SWEET WAFFLE
  Dilewati:
    - Beef Sando + Iced Shaken Mixed Berries Tea: menu paket, diimpor sebagai paket set
    - Mont Blanc: sudah sama dengan menu Mont Blanc, resep MONT BLANC gagal diimpor
    - Napkin: sudah sama dengan menu Napkin, resep NAPKIN gagal diimpor
    - Nasgor + Iced Honey Lemon Tea: menu paket, diimpor sebagai paket set
    - Red Box: sudah sama dengan menu Red Box, resep RED BOX gagal diimpor
    - RTD Classic: sudah sama dengan menu RTD Classic, resep CLASSIC RTD gagal diimpor
    - RTD Decaf: sudah sama dengan menu RTD Decaf, resep DECAF RTD gagal diimpor
    - RTD Fruity: sudah sama dengan menu RTD Fruity, resep FRUITY RTD gagal diimpor
    - Salad + Iced Black Classic: menu paket, diimpor sebagai paket set
  Gagal:
    - Classic Beans: tanpa harga DINE IN di ESB (harga menu wajib lebih dari 0)
    - Fresh Milk: tanpa harga DINE IN di ESB (harga menu wajib lebih dari 0)
    - Fruity Beans: tanpa harga DINE IN di ESB (harga menu wajib lebih dari 0)
Paket set: 3 baru, 0 diperbarui, 2 dilewati, 0 gagal
  Baru:
    - Beef Sando + Iced Shaken Mixed Berries Tea: Beef Sandwich dan Iced Shaken Mixed Berries Tea, harga paket Rp 60.000, harga normal Rp 81.000
    - Nasgor + Iced Honey Lemon Tea: Nasi Goreng dan Iced Shaken Honey Lemon Tea, harga paket Rp 40.000, harga normal Rp 63.000
    - Salad + Iced Black Classic: Salad With Pansiered Chicken dan Iced Black Classic, harga paket Rp 50.000, harga normal Rp 65.000
  Dilewati:
    - paket ESB 13: 4 pilihan isi (Fresh Milk, Distilled Milk Blend, Cashew Milk, Lactose Free Milk), bukan paket satu makanan dan satu minuman
    - paket ESB 11: 4 pilihan isi (Fresh Milk, Distilled Milk Blend, Cashew Milk, Lactose Free Milk), bukan paket satu makanan dan satu minuman
Pemasok: 30 baru, 0 diperbarui, 0 dilewati, 0 gagal (kode SUP-ESB-001 sampai SUP-ESB-030)
Tidak diimpor: bagan akun, metode bayar, promo, pengguna, stok, nilai persediaan, transaksi, harga pokok.
```

Baris 111 sampai 234 berisi catatan (Lampiran C) dan 117 harga TAKEAWAY (pertanyaan 2).

### Lampiran B: jalan kedua `--terapkan`
```
$ ESB_EKSPOR_DIR=<folder ekspor> npm run -s impor:esb -- --terapkan   (jalan kedua, ringkasan per jenis dan hasil)
Mode: tulis (--terapkan)
Satuan: 0 baru, 80 dilewati
Kategori produk: 0 baru, 6 dilewati
Produk: 0 baru, 0 diperbarui, 176 dilewati, 4 gagal
Resep (BOM): 0 baru, 0 diperbarui, 141 dilewati, 49 gagal (baru: 0 menu, 0 assembly)
Kategori menu: 0 baru, 13 dilewati
Menu: 0 baru, 0 diperbarui, 140 dilewati, 3 gagal (baru: 0 aktif, 0 nonaktif, 0 dengan resep)
Paket set: 0 baru, 0 diperbarui, 5 dilewati, 0 gagal
Pemasok: 0 baru, 0 diperbarui, 30 dilewati, 0 gagal
Diterapkan (satu transaksi per jenis):
  satuan: 0 baru, 0 diperbarui
  produk: 0 baru, 0 diperbarui
  resep: 0 baru, 0 diperbarui
  menu: 0 baru, 0 diperbarui
  paket: 0 baru, 0 diperbarui
  pemasok: 0 baru, 0 diperbarui
```

### Lampiran C: catatan dari keluaran mode baca (baris 112 sampai 117)
```
Catatan untuk keputusan:
  Menu admin lama yang tidak ada di ESB (23, tidak diubah): Espresso, Long Black, Iced Black, Latte, Cappuccino, Piccolo, Magic White 6oz, Iced White, Dirty Latte, WOC (White On Crack), Sunset Soother, 70% Chocolate, Matcha Latte, Pecan Praline Matcha, Easy-Nasgor, Sesame-Pasta, Salad With Pan-seared Chicken, Beef-Sando, Pad Kra Pao, Real Potato Fries, Enoki Fries, Soft-Panna, Coffee Parfait
  Resep menu ESB yang tidak dipakai menu mana pun (29, tetap diimpor tanpa menu): ADD. DECAF COFFE, ADD. TIER 2 BEANS, ADD. TIER 1 BEANS, CITRUS, ADD. DISTILLED MILK BLEND, ADD. LACTOSE FREE MILK, ADD. CASHEW MILK, MIX BERRIES SORBET, SQUEAKY ORANGE, MAGIC CLASSIC + Distilled Milk, MAGIC FRUITY + Distilled Milk, MAGIC DECAF + Distilled Milk, MAGIC CLASSIC + Cashew, MAGIC FRUITY + Cashew, MAGIC DECAF + Cashew, MAGIC CLASSIC + Lactose Free, MAGIC FRUITY + Lactose Free, MAGIC DECAF + Lactose Free, ICED WHITE CLASSIC + Distilled Milk, ICED WHITE CLASSIC + Cashew, ICED WHITE CLASSIC + Lactose Free, ICED WHITE FRUITY + Distilled Milk, ICED WHITE FRUITY + Cashew, ICED WHITE FRUITY + Lactose Free, ICED WHITE DECAF + Distilled Milk, ICED WHITE DECAF + Cashew, ICED WHITE DECAF + Lactose Free, Pour over coffee HOT, Iced Pour Over Coffee
  Metode bayar ESB tanpa padanan (5): Compliment and Waste Menu, EDC BCA (nonaktif di ESB), QRIS ESB (ESO), QRIS ESB (POS), TRANSFER
  Paket pilihan susu yang tidak diimpor (2): paket ESB 13: Fresh Milk, Distilled Milk Blend, Cashew Milk, Lactose Free Milk; paket ESB 11: Fresh Milk, Distilled Milk Blend, Cashew Milk, Lactose Free Milk
  Menu dengan harga TAKEAWAY atau ESB ORDER berbeda dari DINE IN (117, hanya DINE IN yang diimpor):
```

## Putaran 2

Status: SELESAI | Tanggal: 29 November 2026 | Cabang: `ag/007-impor-esb` | Commit terakhir: `82490a1` (sudah di-push: tidak)

### Jawaban per temuan audit putaran 1
1. Padanan `GR` = `gram`, `ML` = `mililiter`, `KG` = `kilogram`, `LITER` = `liter`, `PCS` = `pcs` (`PADANAN_SATUAN`, `kanonSatuan`, `petaSatuan` di `rencana.ts`, dipakai juga di `terapkan.ts`). Satuan dicari menurut nama persis dulu, lalu padanan. Satuan dasar bahan lama dipertahankan: resep ESB kini memakai `BHN-ES` (gram) di 15 formula, `BHN-WHIP` (mililiter) di 21, `BHN-KENTANG` (gram) di 2, `BHN-GULA` (gram) di 1. KONTRAK butir 165 diperbarui. Dua tes baru (16 tes di berkas ini).
2. `produk.json` dicek sebelum mulai: 180 produk, 0 tabel satuan kosong. Keempat produk masuk (`Produk: 4 baru`).
3. 190 formula: 141 dari putaran 1 dan 49 baru, 0 gagal. Tidak ada formula yang masih gagal.

### Sebelum dan sesudah
| Hal | Putaran 1 | Putaran 2 |
|---|---|---|
| Produk ESB (kode `ESB-`) | 171, 4 gagal | 175, 0 gagal (5 lainnya bahan lama yang dipakai ulang) |
| Formula sebagai BOM | 141, 49 gagal | 190, 0 gagal |
| Menu ESB tanpa resep ESB | 31 | 0 dari yang punya resep di ESB; 19 menu memang tanpa resep di ESB |
| Harga menu | tidak berubah | tidak berubah (`menu_price_history` 0 baris) |

### Hasil kriteria terima yang diulang
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `npm run lint; echo rc=$?`: `lint rc=0`. `npx tsc --noEmit; echo rc=$?`: `tsc rc=0`, tanpa galat. `lockf -k /tmp/greenbox-berat.lock npm test; echo rc=$?`: `ℹ tests 335 ℹ suites 121 ℹ pass 335 ℹ fail 0 ℹ cancelled 0`, `npm test rc=0`. `lockf -k /tmp/greenbox-berat.lock npm run build; echo rc=$?`: `✓ Compiled successfully in 6.9s`, `✓ Generating static pages using 9 workers (125/125)`, `build rc=0`. |
| K2 | LULUS | Mode baca: `Satuan: 0 baru, 80 dilewati` / `Produk: 4 baru, 0 diperbarui, 176 dilewati, 0 gagal` / `Resep (BOM): 49 baru, 0 diperbarui, 141 dilewati, 0 gagal (baru: 40 menu, 9 assembly)` / `Menu: 0 baru, 31 diperbarui, 109 dilewati, 3 gagal` / `Paket set: 0 baru, 0 diperbarui, 5 dilewati, 0 gagal` / `Pemasok: 0 baru, 0 diperbarui, 30 dilewati, 0 gagal`. 31 menu diperbarui hanya resepnya, contoh `Beef Sandwich: harga tetap Rp 53.000, resep (tanpa resep) menjadi BEEF SANDWICH`, `Red Box: harga tetap Rp 38.000, resep Resep Red Box menjadi RED BOX`. 3 menu gagal tetap Classic Beans, Fresh Milk, Fruity Beans (tanpa harga DINE IN, diterima audit). |
| K3 | LULUS | `--terapkan`: `produk: 4 baru`, `resep: 49 baru`, `menu: 0 baru, 31 diperbarui`, jenis lain `0 baru, 0 diperbarui`. `--terapkan` kedua: semua jenis `0 baru, 0 diperbarui`; `Resep (BOM): 0 baru, 0 diperbarui, 190 dilewati, 0 gagal`. Rencana mode baca sama dengan rencana jalan pertama (`diff` kosong). |
| K4 | LULUS | `docker exec greenbox-pg-dev psql -U greenbox -d greenbox_agy_007`: `produk \| 203 \| 175`, `bom \| 230 \| 190 \| 43` (total, formula ESB, assembly), `menu \| 160 \| 150`, `menu_set \| 6`, `pemasok SUP-ESB \| 30`, `unit \| 85`. Audit baru: `Impor master ESB produk: 4 baru, 0 diperbarui, 176 dilewati, 0 gagal`, `Impor master ESB resep: 49 baru, 0 diperbarui, 141 dilewati, 0 gagal`, `Impor master ESB menu: 0 baru, 31 diperbarui, 109 dilewati, 3 gagal`. |
| K5 | LULUS | `npm run -s jurnal:bentuk-ulang`: `Semua dokumen sudah punya jurnal. Tidak ada yang dibentuk.` / `Persediaan di buku Rp 3.386.060, nilai stok Rp 3.386.060: cocok.` / `Piutang usaha ... cocok.` / `Hutang usaha ... cocok.`, rc=0. |
| K6 | LULUS | `E2E_DB=greenbox_agy_007_e2e E2E_PORT=3307 E2E_BERKAS="stok.mjs produksi.mjs" lockf -k /tmp/greenbox-berat.lock npm run e2e; echo rc=$?`: `Ringkasan stok: 141 lulus, 0 gagal`, `Ringkasan produksi: 130 lulus, 0 gagal`, `e2e rc=0`. |
| K7 | LULUS | Skrip sementara `/tmp/ag007-klik/klik-007b.mjs`, `Ringkas: 12 lulus, 0 gagal`. Menu Iced White Classic (resep `ICED WHITE CLASSIC` gagal di putaran 1, masuk di putaran 2). Resep: `[{"name":"Es batu","qty":"100.000"},{"name":"Fresh Milk","qty":"125.000"},{"name":"WIP ESPRESSO CLASSIC 25","qty":"40.000"}]`. Jual lewat klik, meja 2, QRIS: `{"no":"GB-2611-0002","subtotal":"35000","tax":"3500","svc":"0","total":"38500"}`. `stock_ledger`: `[{"name":"Es batu","qty":"-100.000","satuan":"gram"},{"name":"Fresh Milk","qty":"-125.000","satuan":"ML"},{"name":"WIP ESPRESSO CLASSIC 25","qty":"-40.000","satuan":"ML"}]`. Struk: `Subtotal Rp 35.000 Pajak 10% Rp 3.500 Total Rp 38.500 QRIS Rp 38.500`, kata Pajak sekali. K5 diulang sesudahnya: `Persediaan di buku Rp 3.385.760, nilai stok Rp 3.385.760: cocok.`, rc=0. |
| K9 | LULUS | `git diff --stat aab4324..HEAD`: `16 files changed, 2291 insertions(+)`. `git log -p aab4324..HEAD \| grep '^+' \| grep -i -c -F -f <daftar 30 nama pemasok>`: `0`. `git grep -i -w -F -f <daftar> HEAD -- <berkas yang berubah>`: `0`. Fixture tetap karangan. |
| K10 | LULUS | `git log --format='%an <%ae> %s' aab4324..HEAD`: dua commit `dreinst <asteinec@gmail.com>` (`82490a1 Padanan satuan ...`, `fdf40c3 Pengimpor master ESB ...`). `grep -ci co-authored`: `0`. `cek-tulisan.py` atas berkas yang berubah dan laporan: `temuan: 0 \| TULISAN LOLOS`. |

### Potret yang dibuka
- `ag-007/sistem/tests/potret/007/p2-struk-1440.png`: struk GB-2611-0002, satu baris Pajak 10% Rp 3.500, total Rp 38.500.
- `p2-kartu-es-batu-1440.png` dan `p2-kartu-es-batu-390.png`: Es batu (BHN-ES) keluar -100 g oleh GB-2611-0002, saldo 21.900 g, tanpa terpotong atau tumpang tindih.
- `p2-kasir-keranjang-1440.png`: tidak kubuka (sama dengan putaran 1, totalnya dicek lewat teks tombol `Bayar Rp 38.500`).

### Penolakan penjaga
- Tidak ada. Container `greenbox-pg-dev` kudapati mati (Exited 255 sejak sekitar 16 jam, kemungkinan Docker dimulai ulang) sehingga tes pertama gagal `ECONNREFUSED 127.0.0.1:55441`. Aku menyalakannya dengan `docker start greenbox-pg-dev` (tidak menghentikan atau menghapus apa pun); data `greenbox_agy_007` utuh (171 produk ESB sebelum putaran 2). Tes diulang dan lulus.

### Harapan uji yang diubah (AGENTS 7.5)
- Fixture tes kini punya bahan lama `Susu Tiruan` bersatuan `mililiter`, sehingga harapan berubah: satuan baru tidak lagi memuat `GR` dan `ML` (menjadi "sudah ada sebagai gram" dan "sudah ada sebagai mililiter"), produk baru 4 (bukan 5), satuan dasar Biji Kopi Tiruan dan BOM WIP SIRUP `gram` (bukan `GR`). Alasannya perubahan aturan 1, bukan kode yang disesuaikan ke tes.

### Belum dicek
- Impor ke salinan produksi (dilarang). Di basis data baru, `GR` dan `ML` tidak akan dibuat; di `greenbox_agy_007` keduanya tetap ada dari putaran 1 dan tetap dipakai 171 produk lama.
