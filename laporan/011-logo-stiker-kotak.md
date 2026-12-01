# Laporan 011: Logo stiker di navbar situs dan logo kotak hijau resmi

## Putaran 1

Status: SELESAI | Tanggal: 29 November 2026 | Cabang: `ag/011-logo` | Commit terakhir: `2c87b70` (sudah di-push: tidak)

### Yang dikerjakan
- Aset stiker dari dua PNG resmi (gelap dan terang), dipangkas rapat hanya pada piksel transparan (tepi stiker utuh), tinggi 112 px (2x tinggi tampil footer 56 px), WebP lossless plus PNG cadangan: `public/img/logo-stiker-gelap.*` dan `logo-stiker-terang.*`.
- Situs publik (`src/App.tsx`, `src/style.css`): header memakai `<picture>` WebP dengan PNG cadangan, `alt="Greenbox"`, tinggi 44 px (HP 34 px), tetap tautan `#/`. Footer 56 px (HP 44 px). Kotak CSS `.logo i` dan aturan font `.logo` dihapus.
- Pilihan versi: header (bening dan `.solid`, keduanya latar terang) memakai stiker gelap karena kontrasnya tinggi terhadap latar terang. Footer (latar `--ink` gelap) memakai stiker terang.
- Admin: `Logo` memakai `sistem/src/components/logo-kotak.svg` lewat impor statis (34 px, kecil 28 px, tinggi otomatis sehingga tidak gepeng), teks "Greenbox" tetap. Berkas diletakkan di `src/components`, bukan `sistem/public`, karena Dockerfile admin hanya menyalin `.next/standalone` dan `.next/static` sehingga folder `public` tidak akan ikut ke produksi. Dockerfile tidak diubah.
- Logo kotak SVG bersih: tanpa metadata Illustrator dan ukuran pt, `viewBox` rapat ke kotak hijau, lima path resmi tidak digambar ulang (koordinat dibulatkan ke 2 desimal), huruf tetap putih lewat satu persegi putih di belakang path. Dipakai juga sebagai `sistem/src/app/icon.svg` dan `public/favicon.svg` (viewBox dibuat persegi dengan ruang transparan), `public/favicon-32.png` dan `public/apple-touch-icon.png` (180 px, latar putih) dirender dari SVG itu.

### Hasil kriteria terima
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `npm run lint` tanpa keluaran galat. `npx tsc --noEmit` tanpa galat di luar `.next/` (dijalankan sesudah build membuat `next-env.d.ts`). `npm test`: `tests 356, pass 356, fail 0`. `npm run build`: `rc=0` |
| K2 | LULUS | `npx vite build --outDir /tmp/g011/dist-situs`: `built in 400ms`, `rc=0` |
| K3 | LULUS | `E2E_BERKAS="klik.mjs lipat.mjs kasir.mjs"`: `Ringkasan kasir: 177 lulus, 0 gagal`, `Ringkasan: 94 lulus, 0 gagal` (lipat), `Ringkasan: 912 lulus, 0 gagal` (klik). Tidak ada baris GAGAL, tidak ada `npm ERR`. Tidak ada harapan uji yang diubah (satu-satunya cek logo, `lipat.mjs` baris 168, tetap lulus) |
| K4 | LULUS | potret di bawah, semuanya dibuka |
| K5 | LULUS | potret di bawah. Gambar logo admin 34 x 31,86 px dari berkas asli 160 x 150 (rasio terjaga). `GET /icon.svg` 200 `image/svg+xml` |
| K6 | LULUS | `ls -l`: stiker gelap 9559 (PNG) dan 5372 (WebP) byte, terang 10748 dan 6020, logo-kotak.svg 3115, favicon.svg 3120, favicon-32.png 1135, apple-touch-icon.png 4137. Semua di bawah 60 KB |
| K7 | LULUS | `git log --format='%an <%ae> %s' 43b1303..HEAD`: `dreinst <asteinec@gmail.com> Logo stiker di header dan footer situs, logo kotak hijau resmi di admin dan semua favicon`. `grep -ci co-authored`: `0`. `cek-tulisan.py` atas berkas teks yang berubah: `temuan: 0 | TULISAN LOLOS` |

### Potret yang dibuka
Semua di `/tmp/g011/potret/` (dipotret 2x).
- `situs-1440-atas.png`: header bening, stiker gelap 44 px tajam, jarak ke menu dan tombol Reservasi lega.
- `situs-1440-solid.png`: header sesudah gulir, logo sama, tidak terpotong.
- `situs-1440-footer.png`: footer gelap dengan stiker terang 56 px, tajam.
- `situs-390-atas.png`, `situs-390-solid.png`: logo 34 px di kiri, tombol menu di kanan, tidak bertabrakan.
- `situs-390-menu.png`: menu HP terbuka, logo tidak menabrak menu.
- `situs-390-footer.png`: stiker terang 44 px di footer.
- `admin-1440-sidebar.png`: kotak hijau resmi 34 px dengan teks "Greenbox".
- `admin-1440-masuk.png`, `admin-390-masuk.png`: halaman masuk, logo tidak gepeng.
- `admin-390-atas.png`: logo kecil 28 px di header atas HP. `admin-390-laci.png`: laci menu HP dengan logo 34 px.
- `fav-sheet.png`: favicon 32 px (diperbesar) dan apple-touch 180 px.

### Penolakan penjaga
- Tidak ada.

### Tidak dikerjakan atau gagal
- `favicon.ico` tidak ada di repo dan tidak diminta, jadi tidak dibuat (matcher `proxy.ts` mengecualikan `favicon.ico`).

### Belum dicek
- Favicon di tab peramban sungguhan tidak dipotret (peramban tanpa kepala tidak menampilkan tab). Yang dicek: berkas ikon, `GET /icon.svg`, dan `fav-sheet.png`.
- Rendering ulang di Safari atau peramban lain tidak diuji (hanya Chromium Playwright).

### Pertanyaan untuk Claude
- `apple-touch-icon.png` memakai latar putih dengan kotak di tengah (rasio kotak 1,07, bukan persegi). Kalau pemilik ingin kotak hijau penuh sampai tepi, perlu keputusan apakah boleh meregangkan atau memotong logo.
- `public/img/` ikut disalin Dockerfile admin ke image produksi (`COPY public/img`), jadi empat berkas stiker baru ikut masuk image admin. Ukurannya kecil, tetapi dicatat.
