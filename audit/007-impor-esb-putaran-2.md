# Audit 007: pengimpor data master ESB, putaran 2

Ditulis Claude: 29 November 2026 | Laporan yang diaudit: `laporan/007-impor-esb.md` putaran 2 | Commit yang diaudit: `82490a1`

## Putusan
LULUS

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K1 | lint keluar 0, tsc 0 galat, tes unit 335 lulus dan 0 gagal | dijalankan ulang di `ag-007/sistem` |
| K2, K3 | mode baca dengan data asli: 180 bahan, 190 resep, 30 pemasok semua "dilewati" (sudah ada), 0 baru, 0 diperbarui, 0 gagal; menu 3 gagal adalah tiga menu tanpa harga DINE IN yang sudah diterima di putaran 1 | `ESB_EKSPOR_DIR=... npm run -s impor:esb` |
| K4 | `bom` 230, menu bertautan resep 141, `menu_set` 6, pemasok `SUP-ESB-` 30 | `psql` di `greenbox_agy_007` |
| K7 | penjualan uji terakhir: pajak 3.500 dari 35.000, stok Es batu -100, Fresh Milk -125, WIP Espresso -40 | `sale` dan `stock_ledger` |
| K9 | 0 nama pemasok asli di baris yang ditambahkan | `git diff aab4324..HEAD` |
| K10 | dua commit dreinst, `temuan: 0`, KONTRAK butir 1 sampai 165 berurutan | `cek-tulisan.py`, `cek-butir-kontrak.py` |

## Temuan yang wajib diperbaiki
Tidak ada.

## Catatan
- Saat digabung ke `dreinst/greenbox-tahap2`, butir 165 milik tugas ini dinomori ulang menjadi 170 karena 165 sampai 169 sudah dipakai rilis `86599ee`.
- Impor ke produksi dikerjakan Claude sesudah izin pemilik, dan butuh keputusan soal data contoh di produksi serta hari opname untuk saldo awal.
- Container `greenbox-pg-dev` sempat mati (Mac dinyalakan ulang) dan dinyalakan lagi oleh pelaksana dengan `docker start`. Tidak melanggar AGENTS 8.2.
