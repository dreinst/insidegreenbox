# Tugas 011: Logo stiker di navbar situs dan logo kotak hijau resmi

Ditulis Claude: 29 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 300 kata di luar tabel bukti | Batas waktu: 120 menit

## Tujuan
Permintaan pemilik 29 November 2026: logo Greenbox di navbar situs memakai logo stiker, dan setiap tanda kotak hijau memakai logo kotak hijau resmi yang sudah diberikan pemilik, bukan kotak buatan CSS berhuruf G.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `43b1303` |
| Cabang tugas | `ag/011-logo` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-011` |
| Basis data | `greenbox_agy_011` dan `greenbox_agy_011_e2e` |
| Port | `3311` untuk admin, `5311` untuk situs Vite (`npx vite --port 5311` dari akar worktree, tanpa paket baru) |
| Sumber logo stiker | `~/Downloads/GB/GB - Merch/Sticker/Terpilih/PNG/GB_Stiker oke 04_Wordmark Green Box gelap_8,6x5,0cm.png` (latar hijau tua) dan `GB_Stiker oke 03_Wordmark Green Box terang_8,6x5,0cm.png` (latar putih) |
| Sumber logo kotak | `~/Downloads/GB/gb-merch-kerja/logo/Logo Greenbox kotak hijau.svg` (wordmark putih di kotak #08B606), cadangan PNG `~/Downloads/GB/Brand Identity/GB - Visual Identity/Brandmarks/GB_Brandmarks-03.png` |

## Batas lingkup
Boleh disentuh (pengecualian AGENTS 1.1 atas permintaan pemilik, hanya untuk logo):
- Situs publik: `src/App.tsx` bagian `.logo` di header dan footer, `src/style.css` aturan `.logo`, `public/favicon.svg`, `public/favicon-32.png`, `public/apple-touch-icon.png`, aset logo baru di `public/img/`.
- Admin: `sistem/src/components/logo.tsx`, aturan `.logo*` di `sistem/src/app/globals.css`, `sistem/src/app/icon.svg`, aset logo baru di `sistem/public/` bila perlu, dan uji klik yang memeriksa logo.

Tidak boleh disentuh: bagian lain situs publik, teks "Greenbox Management Page" di kaki sidebar (KONTRAK butir 162), logo di struk, warna tema.

## Langkah
1. Siapkan aset web dari sumber di atas: stiker dipangkas rapat (tepi stiker dan bayangannya tetap ada), disimpan WebP dan PNG cadangan setinggi 2x tinggi tampil; logo kotak disimpan sebagai SVG bersih (tanpa metadata Illustrator, `viewBox` rapat) dan dipakai juga untuk favicon (PNG 32 dan 180 dibuat dari SVG itu).
2. Situs publik: header dan footer menampilkan logo stiker sebagai `<img>` dengan `alt="Greenbox"`, tinggi sekitar 44 px di desktop dan 34 px di HP (footer boleh lebih besar), tetap tautan ke `#/`. Pilih versi gelap atau terang yang kontrasnya cukup dengan latar masing-masing (header bening, header `.solid`, footer), dan tulis pilihannya di laporan. Kotak hijau CSS (`.logo i`) dihapus.
3. Admin: `Logo` menampilkan logo kotak hijau resmi menggantikan kotak berhuruf G, ukuran sama dengan kotak lama (34 px, kecil 28 px), teks "Greenbox" di sebelahnya tetap. `icon.svg` diganti logo kotak.
4. Potret dan cek, laporan, status.

## Kriteria terima
| No | Kriteria | Cara cek | Batas lulus |
|---|---|---|---|
| K1 | Admin bersih | `npm run lint`, `npx tsc --noEmit`, `lockf -k /tmp/greenbox-berat.lock npm test`, `lockf -k /tmp/greenbox-berat.lock npm run build; echo rc=$?` di `ag-011/sistem` | bersih, 0 gagal, rc=0 |
| K2 | Situs publik terbangun | `npx vite build` di akar `ag-011` (keluaran ke folder sementara, bukan `dist` yang dilacak git bila ada) | keluar 0 |
| K3 | Uji klik admin | `E2E_DB=greenbox_agy_011_e2e E2E_PORT=3311 E2E_BERKAS="klik.mjs lipat.mjs kasir.mjs" lockf -k /tmp/greenbox-berat.lock npm run e2e` | 0 gagal; harapan uji logo yang diubah disebut di laporan |
| K4 | Potret situs | header atas (bening), header sesudah gulir (`.solid`), menu HP terbuka, footer, di 1440 dan 390 px, dibuka sendiri | logo tajam, tidak terpotong, tidak menabrak menu atau tombol Reservasi |
| K5 | Potret admin | sidebar dan header atas HP, halaman masuk, di 1440 dan 390 px, plus favicon di tab (potret 1440 dengan tab terlihat atau cek berkas ikon) | logo kotak resmi tampil, tidak gepeng |
| K6 | Ukuran aset | `ls -l` aset baru | tiap berkas logo di bawah 60 KB |
| K7 | Riwayat dan tulisan | `git log --format='%an <%ae> %s' 43b1303..HEAD`, `git log --format=%B 43b1303..HEAD \| grep -ci co-authored`, `cek-tulisan.py` | dreinst, 0, `temuan: 0` |

## Larangan khusus
- DILARANG menggambar ulang, mengetik ulang, atau membuat logo dengan AI. Hanya berkas resmi di atas yang dipakai.
- DILARANG push, merge, atau deploy situs maupun admin.

## Cara melapor
- `laporan/011-logo-stiker-kotak.md` dari `laporan/TEMPLAT.md`, putaran 1.
- Status `tugas/STATUS.md` baris 011: `dikerjakan` saat mulai, `menunggu audit` saat selesai.
