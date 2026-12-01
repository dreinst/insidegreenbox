# Tugas 010: Pilihan tambahan (add-on) pada menu

Ditulis Claude: 29 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 450 kata di luar tabel bukti | Batas waktu: 300 menit

## Tujuan
Kasir bisa menjual satu menu dengan pilihan tambahan yang mengubah harga dan bahan yang terpotong, misalnya Iced White dengan susu Cashew (+5.000) atau Distilled (+10.000). Keputusan pemilik 29 November 2026: buat fitur add-on (di ESB ini berupa paket "Iced White Fruity" dan "Magic Fruity" berisi pilihan susu). Mekanismenya umum, isinya diatur Owner lewat layar admin.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `43b1303` (yang tayang di produksi) |
| Cabang tugas | `ag/010-addon-menu` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-010` |
| Basis data | `greenbox_agy_010` (dev) dan `greenbox_agy_010_e2e` (uji klik) |
| Port | `3310` |
| Acuan wajib dibaca | `sistem/KONTRAK.md` bagian 3, 6, 11 butir 24 sampai 28 (potongan member, paket set, potong stok paket), 141 (total layar), 155 (pembulatan), 160 (promo), bagian 12 dan 14; `sistem/src/lib/hitung-kasir.ts`, `sistem/src/lib/penjualan.ts`, `sistem/src/app/(admin)/kasir/layar.tsx`, halaman Menu dan Harga |

## Rancangan (mengikat, perubahan wajib ditulis di KONTRAK dan laporan)
1. Skema baru (migrasi baru, `IF NOT EXISTS` bila bisa): `menu_option_group` (menu, nama, wajib ya atau tidak, paling banyak dipilih 1 sampai 5, urutan, aktif) dan `menu_option` (grup, nama, tambahan harga rupiah bulat 0 sampai 1.000.000, resep opsional ke `bom` berjenis menu, bawaan ya atau tidak, urutan, aktif). Penjualan: `sale_line_option` (baris penjualan, pilihan, salinan nama dan tambahan harga saat dijual).
2. Harga baris = (harga menu + jumlah tambahan harga pilihan) x qty. Potongan member, promo, service, pajak, dan pembulatan tunai dihitung dari harga baris itu dengan aturan yang sudah ada. `totalLayar` (butir 141) ikut memasukkan pilihan.
3. Stok dan HPP: saat penjualan dan void, bahan yang dipotong = resep menu + resep tiap pilihan yang punya resep, dikali qty, lewat jalur potong stok yang sudah ada. Penggantian susu ditangani lewat isi data: resep menu dasar tanpa susu, pilihan bawaan "Fresh Milk" (tambahan 0) membawa resep susunya. Tidak ada logika "ganti bahan".
4. Kasir: menu yang punya grup aktif membuka dialog pilihan saat diketuk. Grup wajib harus dipilih sebelum masuk keranjang, pilihan bawaan sudah tercentang. Baris keranjang menampilkan nama pilihan dan harga satuan sesudah tambahan. Menu sama dengan pilihan berbeda menjadi baris berbeda. Paket set tidak memakai pilihan di tugas ini.
5. Admin: di Menu dan Harga, tiap menu punya bagian "Pilihan" untuk menambah, mengubah, dan menonaktifkan grup serta pilihan (izin `menu.menu` Ubah). Master tidak dihapus, hanya dinonaktifkan (KONTRAK butir 10). Aksi server mengikuti AGENTS 8.5 dengan peristiwa audit baru `menu.pilihan`.
6. Tampil di struk, rincian transaksi, dan Rekap Penjualan Menu: nama pilihan di bawah nama menu, pendapatan tambahan ikut menu induknya.
7. Di luar lingkup: pilihan pada paket set, waste menu dengan pilihan, impor pilihan dari ESB, laporan per pilihan.

## Langkah
1. Siapkan worktree, `.env`, basis data, `npm ci`, `migrate deploy`, `db:setup`, dan data uji karangan.
2. Skema dan migrasi, lalu logika hitung (`hitung-kasir.ts`) dengan tes unit lebih dulu.
3. Penjualan, void, potong stok, jurnal HPP, tes unit.
4. Layar admin Pilihan, layar kasir dan dialognya, struk dan rincian.
5. Uji klik baru `tests/e2e/pilihan.mjs` (1440 dan 390 px) dan daftarkan di `jalankan.sh`.
6. KONTRAK bagian 11 blok baru "Pilihan tambahan menu" mulai butir 171, cek dengan `alat/cek-butir-kontrak.py`.
7. Laporan, status, berhenti.

## Kriteria terima
| No | Kriteria | Cara cek (di `ag-010/sistem`) | Batas lulus |
|---|---|---|---|
| K1 | Lint, tipe, validasi skema | `npm run lint`, `npx tsc --noEmit`, `npx prisma validate` | bersih |
| K2 | Tes unit | `lockf -k /tmp/greenbox-berat.lock npm test` | 0 gagal, paling sedikit 356 ditambah tes baru (hitung harga dengan pilihan, member dan promo, potong stok menu plus pilihan, void mengembalikan stok pilihan, pilihan wajib ditolak bila kosong di server) |
| K3 | Build | `lockf -k /tmp/greenbox-berat.lock npm run build; echo rc=$?` | rc=0 |
| K4 | Uji klik penuh | `E2E_DB=greenbox_agy_010_e2e E2E_PORT=3310 lockf -k /tmp/greenbox-berat.lock npm run e2e` | 0 gagal |
| K5 | Alur nyata lewat klik | Owner membuat grup "Susu" (wajib, bawaan Fresh Milk 0, Cashew +5.000 dengan resep) pada satu menu; kasir menjual menu itu dengan Cashew qty 2 bayar tunai; lalu void | potret dialog, keranjang, struk; `select` `sale_line_option`, `stock_ledger` (bahan Cashew terpotong dan kembali saat void), jurnal HPP seimbang |
| K6 | Potret | dialog pilihan, keranjang, bagian Pilihan di admin, struk, di 1440 dan 390 px, dibuka sendiri | tidak terpotong, tidak tumpang tindih |
| K7 | Migrasi aman | `git diff --stat 43b1303 HEAD -- sistem/prisma/migrations` | hanya folder migrasi baru, migrasi lama tidak berubah |
| K8 | Riwayat dan tulisan | `git log --format='%an <%ae> %s' 43b1303..HEAD`, `git log --format=%B 43b1303..HEAD \| grep -ci co-authored`, `cek-tulisan.py` | dreinst, 0, `temuan: 0` |

## Larangan khusus
- DILARANG mengubah aturan potongan member, promo, pembulatan, MDR, atau selisih kas selain memasukkan tambahan harga ke harga baris.
- DILARANG push, merge, atau deploy.

## Cara melapor
- `laporan/010-addon-menu.md` dari `laporan/TEMPLAT.md`, putaran 1.
- Status `tugas/STATUS.md` baris 010: `dikerjakan` saat mulai, `menunggu audit` saat selesai.
