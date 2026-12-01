# Laporan 014: Bagian member situs publik sesuai ESB

## Putaran 1

Status: SELESAI | Tanggal: 30 November 2026 | Cabang: `ag/014-member-situs` | Commit terakhir: `c54633f` (sudah di-push: tidak)

### Yang dikerjakan
- `src/App.tsx`: `MemberSection` ditulis ulang dan menerima satu properti, `wa` (dari `info.wa`). Judul "Membership Greenbox", satu kartu hijau "Potongan member" dengan label harga `Rp 5.000`, minimum belanja Rp 1.000, dan masa berlaku 21 September 2026 sampai 21 September 2030. Kartu gelap di sebelahnya berisi kalimat ajakan dari tugas dan tombol WhatsApp. Semua isi ditulis tetap, tidak dari `localStorage`. Tidak menyebut "per item" atau "per transaksi".
- Dibuang di `App.tsx`: tampilan tingkat, formulir Daftar, formulir Cek kunci, `TONES`, `digitsOf`, `validWa`, tipe `Msg`, serta impor `FormEvent`, `discountOf`, `findMember`, `getStore`, `nextTier`, `tierOf`, `update`, `waDigits`, `MemberRec`, `Store`. Impor yang masih dipakai bagian lain (`fmt`, `imgSrc`, `Key`, `Search`, `Arrow`) dibiarkan.
- `src/style.css`: dibuang `.keys`, `.tier.t0`, `.tier.t2`, `.mrule`, `.fld`, `.mmsg`, `.mout`, `.mres`, `.mstats`, `.mbar`, `.mnote`, `.mnext`, `@keyframes grow`, dan padanan HP-nya. Setiap kelas dicek dulu, tidak ada pemakai lain di `src/` (termasuk `admin.css` dan `src/admin/`). Kelas yang dipakai ulang: `.member`, `.card`, `.tier`, `.key`, `.chip`, `.mcard`, `.mcheck`, `.btn-green`. Baru: `.mgrid` (diubah jadi dua kolom setara), `.mfacts`.
- Penyesuaian tampak dari potret: label "PROMO MEMBER" tidak lagi terbelah di 390 px, judul dan subjudul di 768 px ditumpuk, kartu gelap isinya di tengah.
- `src/store.ts`, `src/Admin.tsx`, `src/admin/`, `src/data.ts` tidak disentuh. Harga menu tidak diubah.

### Hasil kriteria terima
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `npx tsc --noEmit`: `tsc rc=0`, tanpa keluaran. `lockf -k /tmp/greenbox-berat.lock npx vite build --outDir /tmp/gb-014-dist --emptyOutDir`: `✓ built in 498ms`, `rc=0` |
| K2 | LULUS | `git diff --stat f3033f5..HEAD`: `src/App.tsx \| 115`, `src/style.css \| 75`, `2 files changed, 43 insertions(+), 147 deletions(-)` |
| K3 | LULUS | `/tmp/gb-014/uji.mjs` di 1440, 768, 390 px: teks `#member` memuat "Rp 5.000", "21 September 2030", "Membership Greenbox", kalimat ajakan. Tidak memuat Guest Key, House Key, Master Key, Greenbox Key, "%", "persen", "kunjungan", "Daftar", "Cek kunci", "per item", "per transaksi", dan tidak ada `form` atau `input`. Teks per lebar di `/tmp/gb-014/teks-<lebar>.txt` |
| K4 | LULUS | `gb-store-v2` diisi simpanan karangan (tingkat "Kunci Perak" dan "Kunci Emas", aturan lama, member "Budi Lama"), terbaca `simpanan lama terpasang: Kunci Perak,Kunci Emas`, muat ulang. Di 1440 dan 390 px teks `#member` identik dengan data bawaan, tanpa teks karangan, `href` WhatsApp tetap |
| K5 | LULUS | Klik Member di navbar desktop dan menu HP: `#member` berhenti di 84 px (desktop) dan 70 px (HP) dari atas layar, sama dengan `scroll-margin-top` situs (`[id]` 84 px, HP 70 px). Gulirnya halus dan baru selesai sekitar 2,5 detik, jadi uji menunggu 3 detik. `href` tombol: `https://wa.me/6281937866638`, sama dengan `href` tombol Reservasi header (keduanya dari `info.wa`). Tombol tidak dibuka |
| K6 | LULUS | Potret dibuka (daftar di bawah). Uji ukur: tanpa luapan horizontal dan dua kartu tidak tumpang tindih di tiga lebar. `galat konsol: tidak ada`. `RINGKAS lulus=79 gagal=0` |
| K7 | LULUS | `git log --format='%h %an <%ae>' f3033f5..HEAD`: `c54633f dreinst <asteinec@gmail.com>`. `co-authored: 0`. `cek-tulisan.py src/App.tsx src/style.css`: `temuan: 0 \| TULISAN LOLOS` (laporan ini dicek terpisah sebelum status diubah) |

### Potret yang dibuka
Semua di `/tmp/gb-014/potret/`.
- `member-1440.png`, `member-768.png`, `member-390.png`: bagian member utuh. Dua kartu sejajar di 1440, bertumpuk di 768 dan 390, tidak terpotong, tidak tumpang tindih.
- `member-*-layar.png`: layar penuh saat bagian member terlihat. Tidak dibuka satu per satu, hanya `lama-1440.png` yang mewakili tampilan dengan header.
- `lama-1440.png`, `lama-390.png`: tampilan sesudah simpanan karangan dipasang, isinya sama dengan data bawaan.
- `nav-390-menu.png`: menu HP terbuka dengan item Member. `nav-1440.png`, `nav-390.png`: hasil sesudah klik Member.

### Penolakan penjaga
- Tidak ada.

### Tidak dikerjakan atau gagal
- Tidak ada.

### Belum dicek
- `member-*-layar.png`, `nav-1440.png`, dan `nav-390.png` tidak dibuka satu per satu (isinya sama dengan potret yang dibuka dan hasil ukur posisi).
- Hanya Chromium Playwright. Safari dan peramban lain tidak diuji.
- Isi `info.wa` produksi tidak dibaca (situs produksi dilarang). Yang dicek hanya sama dengan tombol Reservasi dan data bawaan.

### Pertanyaan untuk Claude
- Tulisan "Potongan member Rp 5.000" belum menyebut potongannya per item atau per transaksi, sesuai tugas. Pemilik perlu memastikan ke ESB sebelum kalimat itu dibuat lebih spesifik.
- Subjudul "Promo potongan untuk member Greenbox." dan judul kartu "Potongan member", "Tanya langsung" adalah kata-kata saya sendiri, bukan dari ESB. Ganti kalau pemilik ingin lain.

## Rilis (ditulis Claude, 30 November 2026)
Permintaan pemilik: "untuk member di website public munculkan sesuai esb dulu dan untuk menu sesuaikan harga november". Situs publik dibangun dari `c54633f`, lalu disalin tanpa menghapus berkas lama dan `index.html` disalin terakhir. Dibanding versi yang tayang sebelumnya, yang berubah hanya `index.html` dan bundle JS serta CSS. Gambar dan faviconnya sama persis (SHA-256). Cadangannya `cadangan-situs/site-20261130.tgz` di folder admin VPS.

Situs yang tayang dibuka lewat Playwright di 1440 dan 390 px. Isi member sesuai K3, tidak ada formulir, luapan 0, dan tidak ada galat konsol atau respons 400 ke atas. Tombol WhatsApp memakai nomor di `src/data.ts`, dan logo footer termuat di kedua ukuran.

Harga menu tidak diubah. Semua harga dasar yang punya padanan dan harga ketiga paket sama dengan harga Dine In ESB di salinan 27 November. Piccolo dan Soft-Panna tidak punya padanan.
