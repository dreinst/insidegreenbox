# Tugas 014: Bagian member situs publik sesuai ESB

Ditulis Claude: 30 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 300 kata di luar tabel bukti | Batas waktu: 90 menit

## Tujuan
Permintaan pemilik 30 November 2026: "untuk member di website public munculkan sesuai esb dulu dan untuk menu sesuaikan harga november". Situs masih menampilkan skema usulan Greenbox Key (5, 10, 15 persen). Formulir daftarnya hanya menyimpan ke browser pengunjung, jadi pendaftaran tidak pernah sampai ke kasir.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `f3033f5` |
| Cabang tugas | `ag/014-member-situs` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-014` |
| Basis data | tidak ada |
| Port | `5314` (`npx vite --port 5314`) |

## Isi ESB (salinan 27 November 2026), satu-satunya fakta yang boleh ditulis
Nama promo "Membership GreenBox", potongan Rp 5.000, minimum belanja Rp 1.000, berlaku 21 September 2026 sampai 21 September 2030. ESB tidak punya tingkat, hitungan kunjungan, atau daftar member. Belum pasti apakah potongannya per item atau per transaksi, jadi situs tidak boleh menyebut salah satunya.

## Rancangan (mengikat)
1. Boleh disentuh: `MemberSection` beserta impor dan fungsi bantunya di `src/App.tsx`, dan aturan CSS bagian member di `src/style.css`. Pengecualian AGENTS 1.1 berlaku hanya untuk berkas ini.
2. Judul bagian menjadi "Membership Greenbox", tautan navbar `#/member` tetap. Tampilkan satu kartu utama "Rp 5.000" dengan keterangan potongan member, minimum belanja, dan masa berlaku. Gaya visual mengikuti situs yang sekarang, dan komponen serta kelas yang ada dipakai ulang.
3. Hapus tampilan tingkat, persen, kunjungan, formulir Daftar, dan formulir Cek kunci. Gantinya satu ajakan: "Tanya cara daftar dan ketentuan lengkapnya ke kasir atau lewat WhatsApp", dengan tombol ke tautan WhatsApp dari `st.info.wa`. Jangan mengarang cara daftar, manfaat lain, atau aturan penggabungan promo.
4. Semua isi bagian ini ditulis tetap di komponen, tidak dibaca dari `localStorage`, supaya pengunjung lama juga melihat isi yang baru.
5. Harga menu tidak diubah. Claude sudah membandingkan harga dasar situs dan tiga paket dengan harga Dine In ESB, dan semuanya sama. Piccolo dan Soft-Panna tidak punya padanan di ESB, jadi keduanya dibiarkan. `src/data.ts`, `src/store.ts`, `src/Admin.tsx`, dan `src/admin/` tidak disentuh.

## Kriteria terima
| No | Kriteria | Cara cek | Batas lulus |
|---|---|---|---|
| K1 | Tipe dan build | `npx tsc --noEmit`, `lockf -k /tmp/greenbox-berat.lock npx vite build --outDir /tmp/gb-014-dist --emptyOutDir; echo rc=$?` | bersih, rc=0 |
| K2 | Berkas | `git diff --stat f3033f5..HEAD` | hanya `src/App.tsx` dan `src/style.css` |
| K3 | Isi halaman | Playwright di 1440 dan 390 px: teks bagian `#member` | ada Rp 5.000 dan 21 September 2030; tidak ada Guest Key, House Key, Master Key, persen, formulir, "per item", atau "per transaksi" |
| K4 | Pengunjung lama | isi `gb-store-v2` dengan simpanan karangan berisi tingkat dan member lama, muat ulang | isi bagian member sama dengan K3 |
| K5 | Navigasi | klik Member di navbar desktop dan menu HP; baca `href` tombol WhatsApp tanpa membukanya | menggulir ke bagian member, `href` sama dengan `info.wa` |
| K6 | Potret | bagian member di 1440, 768, dan 390 px, dibuka sendiri | tidak terpotong, tidak tumpang tindih, tidak ada ruang kosong janggal, tanpa galat konsol |
| K7 | Riwayat dan tulisan | penulis commit, hitungan `co-authored`, `cek-tulisan.py` | dreinst, 0, `temuan: 0` |

## Larangan khusus
- DILARANG membuka ESB, mengirim pesan WhatsApp, push, merge, dan deploy.

## Cara melapor
- `laporan/014-member-situs.md` dari `laporan/TEMPLAT.md`, putaran 1.
- Status `tugas/STATUS.md` baris 014: `dikerjakan` saat mulai, `menunggu audit` saat selesai.
