# Laporan 003: rilis gabungan 002 ke produksi

Dikerjakan Claude, 29 November 2026, atas izin pemilik ("lakukan 2 hal itu"). Status: SELESAI, kecuali K6 yang dicek pemilik.

| No | Hasil | Bukti |
|---|---|---|
| Gabung | `ag/002-gabung-rilis` digabung ke `dreinst/greenbox-tahap2` sebagai `86599ee`, isi `sistem` sama dengan `0f23686` (diff 0 baris), lalu di-push | `git diff 0f23686 86599ee -- sistem src public` |
| K1 | cadangan `greenbox-20261129-0348.dump` (400.976 byte) dibuat sebelum `db:setup` | keluaran `./cadangan.sh` |
| K2 | `AKTIF` berisi `86599ee`, container `greenbox-admin:86599ee` healthy | `cat AKTIF`, `docker ps` |
| K3 | "Semua dokumen sudah punya jurnal", persediaan, piutang, dan hutang cocok | keluaran `jurnal:bentuk-ulang` |
| K4 | `/masuk` 200, `/kasir` 307 ke halaman masuk | `curl` |
| K5 | `MemoryCurrent=228777984` (sekitar 218 MiB) | `systemctl show greenbox.slice` |
| K6 | belum: Claude tidak boleh mengetik sandi produksi, jadi uji asap dengan login owner dilakukan pemilik | |
| K7 | riwayat rilis ditambah (termasuk PB1 27 November), salinan lama `/tmp/CATATAN.bak-20261129` | `CATATAN.md` baris 6 sampai 11 |

Migrasi yang masuk: `20261127100000_template_posisi_kas`, `20261127100100_template_ambil_laci`, `20261127100200_template_serah_terima`, `20261127100300_template_waste_menu`. Image mundur `greenbox-admin:ef6946a` tetap ada. Mundur penuh: pulihkan dump di atas lalu `./jalankan-app.sh ef6946a`.
