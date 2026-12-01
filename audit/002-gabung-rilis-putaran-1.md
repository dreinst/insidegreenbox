# Audit 002: gabung dan siapkan rilis, putaran 1

Ditulis Claude: 27 November 2026 | Laporan yang diaudit: `laporan/002-gabung-rilis.md` putaran 1 | Commit yang diaudit: `dfe7dda`

## Putusan
ULANG

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| Riwayat | satu commit merge di atas `863376c`, penulis dreinst, `9b62353` beserta dua induknya masuk | `git log 863376c..HEAD` |
| Penomoran | butir 1 sampai 169 berurutan tanpa ganda; 163 dan 164 milik memorial dan QRIS, 165 sampai 169 milik template; tidak ada rujukan `butir 163` atau `164` tertinggal di kode template | `cek-butir-kontrak.py`, `git grep 'butir 16[34]'` |
| Migrasi | empat `migration.sql` template berubah satu baris komentar | `git diff --stat 863376c HEAD -- sistem/prisma/migrations` |

## Temuan yang wajib diperbaiki
1. `sistem/prisma/migrations/20261127100000_template_posisi_kas/migration.sql`, `20261127100100_template_ambil_laci`, `20261127100200_template_serah_terima`, `20261127100300_template_waste_menu`: baris komentar pertama ikut dinomori ulang. AGENTS.md 8.3 melarang mengubah migrasi yang sudah ada, dan keempat migrasi ini sudah diterapkan di basis data dev, sehingga checksum-nya tidak cocok lagi. Kembalikan keempat berkas persis seperti di `863376c` (`git checkout 863376c -- <path>`), biarkan nomor lama di komentar migrasi (sejarah), lalu ulangi `npx prisma validate`, `lockf -k /tmp/greenbox-berat.lock npm test`, dan `git diff --stat 863376c HEAD -- sistem/prisma/migrations` yang harus kosong. Uji klik penuh tidak perlu diulang karena SQL-nya tidak berubah.

## Catatan untuk putaran berikutnya
- Pesan `jurnal:bentuk-ulang` "Belum dijurnal skrip ini: 2 dokumen menu_waste" tidak menghalangi rilis (jurnal waste dibuat saat posting, kode keluar 0). Dicatat untuk tugas terpisah, bukan bagian 002.
- Tambahkan `## Putaran 2` di akhir laporan yang sama dengan jawaban temuan 1 dan perbarui hash di Catatan rilis.
