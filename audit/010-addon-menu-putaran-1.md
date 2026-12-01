# Audit 010: pilihan tambahan menu, putaran 1

Ditulis Claude: 29 November 2026 | Laporan yang diaudit: `laporan/010-addon-menu.md` putaran 1 | Commit yang diaudit: `48feef7`

## Putusan
ULANG

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K5, K6 | dialog pilihan wajib dengan bawaan, harga baris 2 x (38.000 + 5.000) = 86.000, service dan pajak dihitung dari harga baris, pembulatan tunai, struk menampilkan pilihan, semua rapi di 390 px | `ag-010/sistem/tests/potret/010/kasir-dialog-390.png`, `kasir-keranjang-layar-390.png`, `struk-390.png` |
| K7 | satu folder migrasi baru, migrasi lama tidak berubah | `git diff --stat 43b1303..HEAD -- sistem/prisma/migrations` |

## Temuan yang wajib diperbaiki
1. Resep pilihan tidak bisa dibuat Owner lewat layar (laporan pertanyaan 1). Fitur ini tidak bisa dipakai tanpa SQL. Tambahkan jenis resep untuk pilihan di halaman Resep dan BOM: resep yang tidak terikat ke menu, berisi bahan dan qty seperti resep menu, dan hanya resep jenis ini (ditambah resep menu yang sudah boleh) yang muncul di pilihan resep saat mengubah pilihan. Nilai `bom.kind` baru wajib ditulis di KONTRAK bagian 11 (lanjutkan nomor dari 177) dan divalidasi zod. Uji klik K5 diulang tanpa SQL: Owner membuat resep pilihan Cashew lewat layar, memasangnya ke pilihan, kasir menjual, stok Cashew terpotong, void mengembalikan.
2. Paket set dan hadiah promo tidak membawa pilihan (laporan pertanyaan 2). Bila resep dasar menu tanpa susu, paket dan hadiah tidak memotong susu, sehingga stok dan HPP salah. Untuk baris paket set dan hadiah promo, potong stok dan hitung HPP memakai pilihan bawaan dari setiap grup wajib menu itu, tanpa mengubah harga. Tes unit untuk paket dan hadiah, dan tulis aturannya di KONTRAK.

## Diterima tanpa perubahan
- Rekap Penjualan Menu menulis "Pilihan: Cashew 2". Itu rincian menu induk, bukan laporan per pilihan.

## Catatan untuk putaran berikutnya
- Swap Mac 85 sampai 95 persen. Tetap satu proses berat per waktu dengan `lockf`, dan berhenti rapi bila ada proses yang mati karena memori.
- Ulangi K1 sampai K4 dan K8. Tambahkan `## Putaran 2` ringkas di akhir laporan yang sama.
