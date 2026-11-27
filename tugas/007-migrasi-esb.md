# Tugas 007: Pengimpor data master ESB

Ditulis Claude: 27 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 450 kata di luar tabel bukti | Batas waktu: 240 menit

## Tujuan
Skrip `npm run impor:esb` yang memindah data master ESB (satuan, bahan, resep, menu, paket, pemasok) dari salinan JSON di Mac ke basis data Greenbox. Hasilnya diuji di basis data lokal saja. Saldo stok dan saldo kas TIDAK diimpor: keputusan pemilik 27 November 2026, saldo awal diambil dari opname fisik dan hitung kas di hari pindah, karena saldo buku ESB negatif dan tidak lengkap.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `aab4324` |
| Cabang tugas | `ag/007-impor-esb` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-007` |
| Basis data | `greenbox_agy_007` (dev) dan `greenbox_agy_007_e2e` (uji klik) |
| Port | `3307` |
| Data sumber | folder yang ditulis di `~/ndru/greenbox-aset/esb/ekspor/README.md`, dibaca lewat variabel `ESB_EKSPOR_DIR` (path folder tidak boleh tertulis di kode, penjaga menolak) |
| Acuan wajib dibaca | `sistem/KONTRAK.md` bagian 3, 6, 11 butir 8 sampai 12, 27, 72 dan tahap 4A, 4B (produk, satuan, resep), `sistem/src/lib/impor-menu.ts`, `sistem/src/lib/produksi/impor.ts`, `sistem/src/lib/beli/impor.ts`, `~/ndru/greenbox-aset/esb/ESB-putaran2.md` |

## Batas lingkup
Boleh disentuh:
- Berkas baru `sistem/src/lib/impor-esb/*.ts`, `sistem/scripts/impor-esb.ts`, skrip `impor:esb` di `sistem/package.json`.
- Tes baru `sistem/tests/impor-esb.test.ts` dan contoh data tiruan `sistem/tests/fixtures/esb/*.json` (bentuk sama dengan berkas ekspor, isi dikarang sendiri).
- `sistem/KONTRAK.md` bagian 11: blok baru "Impor master ESB" dengan nomor lanjutan (cek dengan `alat/cek-butir-kontrak.py`).

Tidak boleh disentuh:
- Skema dan migrasi. Kalau impor butuh kolom baru, TERHENTI dan tanyakan.
- Data asli di kode, tes, seed, fixture, laporan, atau potret. Laporan hanya boleh menulis jumlah dan contoh nama menu atau bahan, tidak boleh nama pemasok, kontak, alamat, atau rekening.
- Basis data selain `greenbox_agy_007*`. Produksi sama sekali tidak.

## Aturan pemetaan (mengikat)
1. Satuan: tiap nama satuan dari `satuan.json` dan tabel satuan produk menjadi `unit` (cocok tanpa peduli huruf besar dan spasi, yang sudah ada dipakai ulang).
2. Bahan: tiap baris `produk.json` menjadi `product`. Kategori RAW MATERIAL menjadi jenis bahan, WIP menjadi jenis setengah jadi (pakai nilai `kind` yang sudah dipakai KONTRAK). Subkategori (Buah, DRY, FROZEEN, SAYUR, WET, WIP) menjadi `product_category`, ejaan apa adanya. Satuan dasar = baris berflag Base Unit. Satuan lain menjadi `product_unit` dengan faktor ke satuan dasar. Produk nonaktif di ESB diimpor nonaktif. `avg_cost` dan `last_cost` dibiarkan 0.
3. Resep: baris `resep-bom.json` dikelompokkan per Formula Name. Tipe Menu menjadi BOM menu, tipe Assembly menjadi BOM produksi untuk produk WIP bernama sama dengan Finished Product Name, hasil dari Finished Unit (contoh `batch @500GR` berarti 500 GR satuan dasar, ambil faktornya dari tabel satuan produk). Qty bahan diubah ke satuan dasar bahan. Formula yang bahannya tidak ditemukan dilewati dan dilaporkan, tidak ditebak.
4. Menu: `menu-api.json`. Cocokkan ke `menu_item` yang sudah ada menurut nama tanpa peduli huruf besar, spasi, dan tanda baca. Yang cocok: harga diganti harga DINE IN ESB lewat jalur riwayat harga yang sudah ada, nama dan kategori lama tidak diubah. Yang tidak cocok: dibuat baru dengan kategori dari Category Detail ESB (buat `menu_category` baru bila belum ada), status mengikuti ESB. Menu lama yang tidak ada di ESB tidak diubah, cukup didaftar di laporan. Resep menu ditautkan lewat `bomHead.bomName`. Harga TAKEAWAY dan ESB ORDER tidak diimpor, menu yang harganya berbeda didaftar di laporan.
5. Paket: dari `paket.json`, hanya paket berisi satu makanan dan satu minuman (3 paket) yang menjadi `menu_set`, harga paket dari harga DINE IN menu paket di `menu-api.json`. Iced White Fruity dan Magic Fruity adalah pilihan susu, tidak diimpor, ditulis di bagian pertanyaan laporan.
6. Pemasok: `pemasok.json` menjadi `supplier` dengan kode `SUP-ESB-<nomor urut 3 angka>`. Nama yang sudah ada (tanpa peduli huruf besar) dilewati.
7. Tidak diimpor sama sekali: bagan akun, metode bayar, promo, pengguna, stok, nilai persediaan, transaksi. Metode bayar ESB yang belum ada padanannya (EDC BCA, TRANSFER, QRIS ESB, Compliment and Waste Menu) cukup didaftar di laporan.
8. Mode baca (bawaan): mencetak rencana per jenis data (baru, diperbarui, dilewati, gagal beserta alasannya) tanpa menulis. Mode tulis hanya dengan `--terapkan`. Semua tulisan dalam satu `db.$transaction` per jenis data, dengan `catatAudit` aksi `impor.esb` berisi jumlah per jenis. Jalan kedua dengan `--terapkan` harus menghasilkan 0 baru dan 0 diperbarui.
9. Lembar opname: `--lembar-opname <berkas.csv>` menulis CSV (produk, satuan dasar, qty ESB dari `posisi-stok.json` sebagai pembanding) ke path di `/tmp`. Tidak menulis stok.

## Langkah
1. Buat worktree dan basis data sesuai AGENTS.md 3.2 dan 3.3, `npx prisma migrate deploy`, lalu `npm run db:setup`, `npm run impor:menu`, `npm run impor:stok`, `npm run impor:resep` supaya keadaannya mirip produksi (menu admin lama sudah ada).
2. Tulis pengimpor dan tes unit dengan fixture tiruan: pemetaan satuan dan faktor, resep Assembly dengan satuan batch, pencocokan nama menu, paket, idempoten.
3. Jalankan mode baca dengan data asli, simpan keluarannya, lalu `--terapkan`, lalu `--terapkan` sekali lagi.
4. Buka halaman Produk dan Satuan, Resep dan BOM, Menu dan Harga, Paket set di server uji port 3307, potret 1440 dan 390 px, buka potretnya.
5. Jual satu menu hasil impor yang punya resep lewat layar kasir di server uji (klik sungguhan), cek stok bahannya berkurang di Kartu Stok dan pajak 10 persen tidak dobel (pajak lokasi uji diatur 10 persen lewat Profil Usaha dengan klik).
6. Tulis butir KONTRAK, laporan, ubah status.

## Kriteria terima
| No | Kriteria | Cara cek (di `ag-007/sistem`) | Batas lulus |
|---|---|---|---|
| K1 | Lint, tipe, tes unit, build | `npm run lint`, `npx tsc --noEmit`, `lockf -k /tmp/greenbox-berat.lock npm test`, `lockf -k /tmp/greenbox-berat.lock npm run build` | semua bersih, tes lulus paling sedikit 314 ditambah tes baru, 0 gagal |
| K2 | Mode baca dengan data asli | keluaran `ESB_EKSPOR_DIR=<folder> npm run -s impor:esb` disalin di laporan | menyebut 180 bahan, 186 formula berbaris, 143 menu, 3 paket, 30 pemasok, dan alasan tiap yang dilewati |
| K3 | Terapkan lalu idempoten | keluaran `--terapkan` dua kali | jalan kedua 0 baru dan 0 diperbarui |
| K4 | Jumlah di basis data | `psql` select count produk, BOM, menu aktif, `menu_set`, pemasok berawalan `SUP-ESB-` | cocok dengan K2 |
| K5 | Jurnal tetap utuh | `npm run -s jurnal:bentuk-ulang` | semua cocok |
| K6 | Uji klik sebagian | `E2E_DB=greenbox_agy_007_e2e E2E_PORT=3307 E2E_BERKAS="klik.mjs stok.mjs produksi.mjs kasir.mjs" lockf -k /tmp/greenbox-berat.lock npm run e2e` | 0 gagal |
| K7 | Jual menu hasil impor | potret struk dan Kartu Stok bahannya, plus `select` baris `stock_ledger` penjualan itu | stok berkurang sesuai resep, pajak 10 persen sekali |
| K8 | Potret halaman | 1440 dan 390 px untuk 4 halaman di langkah 4, path ditulis | tidak terpotong, tidak tumpang tindih |
| K9 | Tanpa data asli di repo | `git diff --stat aab4324..HEAD` dan `git grep -i -f <daftar 30 nama pemasok dari pemasok.json> aab4324..HEAD` dijalankan tanpa menyalin daftarnya ke berkas | 0 temuan, fixture hanya berisi data karangan |
| K10 | Riwayat dan tulisan | `git log --format='%an <%ae> %s' aab4324..HEAD`, `git log --format=%B aab4324..HEAD | grep -ci co-authored`, `cek-tulisan.py` atas berkas yang berubah dan laporan | semua `dreinst <asteinec@gmail.com>`, 0 atribusi, `temuan: 0` |

## Larangan khusus
- DILARANG membuka ESB atau situs ESB dalam bentuk apa pun. Data hanya dari folder ekspor.
- DILARANG menulis stok, saldo, jurnal, atau harga pokok dari data ESB.
- DILARANG push, merge, atau menjalankan impor di produksi. Impor produksi dikerjakan Claude sesudah LULUS dan izin pemilik.

## Cara melapor
- `laporan/007-impor-esb.md` dari `laporan/TEMPLAT.md`, putaran 1. Pertanyaan wajib berisi: pilihan susu (Iced White Fruity, Magic Fruity), menu dengan harga TAKEAWAY berbeda, metode bayar ESB tanpa padanan, menu lama yang tidak ada di ESB, dan formula yang dilewati.
- Status `tugas/STATUS.md` baris 007: `dikerjakan` saat mulai, `menunggu audit` saat selesai.

## Perubahan aturan sesudah putaran 1 (ditulis Claude, 27 November 2026)
- Aturan 1 ditambah: satuan berikut dianggap sama, tanpa peduli huruf besar: `GR` = `gram`, `ML` = `mililiter`, `KG` = `kilogram`, `LITER` = `liter`, `PCS` = `pcs`. Bila bahan yang sudah ada di sistem memakai salah satu padanan sebagai satuan dasar, satuan dasar lama dipertahankan dan faktor konversi ESB dihitung ke satuan itu (contoh: `KG` ke `gram` faktor 1.000). Padanan lain tidak boleh ditebak.
- K2: target formula menjadi 190 (186 di versi pertama salah hitung).
- Tafsiran putaran 1 untuk paket, menu tanpa harga DINE IN, dan resep ESB pada menu lama diterima (lihat `audit/007-impor-esb-putaran-1.md`).
