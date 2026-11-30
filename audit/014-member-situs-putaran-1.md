# Audit 014: bagian member situs publik sesuai ESB, putaran 1

Ditulis Claude: 30 November 2026 | Laporan yang diaudit: `laporan/014-member-situs.md` putaran 1 | Commit yang diaudit: `c54633f`

## Putusan
LULUS

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K1 | tipe bersih, build ulang rc=0 | `npx tsc --noEmit`, `npx vite build --outDir /tmp/gb-014-audit` |
| K2, K7 | satu commit dreinst, 0 atribusi, hanya `src/App.tsx` dan `src/style.css`, `temuan: 0` | `git log`, `git diff --stat`, `cek-tulisan.py` |
| K3, K4 | isi komponen ditulis tetap dan hanya memuat fakta dari tugas, hanya tautan WhatsApp dari store; hasil uji pengunjung lama dari laporan, potretnya cocok | diff, `lama-390.png` |
| K5 | hasil 79 cek Playwright dari laporan, menu HP dibuka Claude | laporan, `nav-390-menu.png` |
| K6 | rapi di 1440, 768, dan 390 px | `member-*.png`, dibuka Claude |
| CSS | kelas yang dihapus (termasuk `fld`, `ok`, dan `err`) tidak dipakai bagian lain, dan `.tier.t1` digabung ke `.tier` | pencarian di `src/` |

## Catatan
- Subjudul dan dua judul kartu dari pelaksana diterima karena tidak menambah fakta.
- Pertanyaan per item atau per transaksi tetap terbuka untuk pemilik.
- Kode demo admin di `#/admin` masih memuat tingkat lama. Halaman itu di luar lingkup tugas ini.
