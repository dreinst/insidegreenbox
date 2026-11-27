# Audit 007: pengimpor data master ESB, putaran 1

Ditulis Claude: 27 November 2026 | Laporan yang diaudit: `laporan/007-impor-esb.md` putaran 1 | Commit yang diaudit: `fdf40c3`

## Putusan
ULANG

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| Riwayat | satu commit di atas `aab4324`, penulis dreinst, 16 berkas baru atau berubah, tidak ada migrasi | `git log`, `git diff --name-only aab4324..HEAD` |
| K9 | 0 nama pemasok asli di baris yang ditambahkan, fixture berisi data karangan | `git diff aab4324..HEAD \| grep '^+' \| grep -ci -F -f <nama pemasok>` = 0 |
| Penyebab resep gagal | 4 produk (id ESB 94, 144, 150, 169) memang kosong di `produk.json` karena halaman detailnya gagal termuat saat penyalinan Claude, bukan salah pengimpor | `produk.json` |

## Temuan yang wajib diperbaiki
1. 38 formula gagal karena satuan bernama beda tetapi sama artinya (produk admin lama `gram` dan `mililiter`, ESB `GR` dan `ML`). Aturan pemetaan 1 di tugas sudah ditambah (lihat "Perubahan aturan sesudah putaran 1" di `tugas/007-migrasi-esb.md`). Terapkan padanannya, lalu jalankan mode baca dan `--terapkan` lagi di basis data yang sama: formula yang tadinya gagal harus masuk, yang sudah masuk tidak berubah.
2. 10 formula gagal karena 4 produk tanpa tabel satuan. `produk.json` sudah atau akan dilengkapi Claude. Jalankan ulang sesudah berkas itu berisi satuan untuk keempatnya (cek dulu: tidak ada baris `satuan` kosong). Kalau masih kosong saat kamu mulai, tulis TERHENTI dan berhenti.
3. Target K2 diubah menjadi 190 formula. Formula yang masih gagal sesudah temuan 1 dan 2 wajib disebut satu per satu dengan alasannya.

## Diterima tanpa perubahan
- Tiga menu kategori Menu Paket GBOX menjadi paket set saja.
- Tiga menu tanpa harga DINE IN (Classic Beans, Fresh Milk, Fruity Beans) tidak dibuat dan didaftar di laporan.
- Sebelas menu lama yang cocok memakai resep ESB, karena ESB yang dipakai sejak September 2026.

## Catatan untuk putaran berikutnya
- Laporan putaran 1 sekitar 3.100 kata termasuk lampiran keluaran. Bagian `## Putaran 2` cukup ringkas: jawaban per temuan, angka sebelum dan sesudah, dan keluaran yang berubah saja.
- AGENTS.md 5.5: alamat basis data lokal beserta sandinya sempat tercetak di percakapan. Jangan mencetak isi `DATABASE_URL`; pakai `psql` lewat `docker exec greenbox-pg-dev psql -U greenbox -d <nama>`.
