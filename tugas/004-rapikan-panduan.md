# Tugas 004: Perbarui panduan PDF sesuai rilis `474595f`

Ditulis Claude: 27 November 2026, diganti seluruhnya 30 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 400 kata di luar tabel bukti | Batas waktu: 300 menit

## Tujuan
Permintaan pemilik 30 November 2026: perbarui panduan yang ada, lalu kirim ke grup kerja untuk diuji dan ditinjau. Panduan lama dibuat dari `ef6946a` (26 November), jadi fitur sesudahnya belum ada dan potretnya masih memakai logo lama. Pengiriman dikerjakan Claude sesudah tugas ini LULUS.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `474595f` (yang tayang di produksi) |
| Cabang tugas | `ag/004-rapikan-panduan` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-004`, hanya untuk menjalankan aplikasi, tanpa perubahan kode dan tanpa commit |
| Basis data | `greenbox_agy_004`, dari seed, data contoh, dan data karangan |
| Port | `3304` |
| Sumber lama (hanya dibaca) | `~/ndru/greenbox-aset/panduan/sumber/` dan `~/ndru/greenbox-aset/panduan/Panduan-Greenbox-Management-Page.pdf` (62 halaman) |
| Keluaran | `~/ndru/greenbox-aset/panduan/v3/` (pengecualian zona kerja khusus folder ini): salinan sumber di `v3/sumber/` dan `v3/Panduan-Greenbox-Management-Page.pdf` |
| Acuan wajib dibaca | `sistem/KONTRAK.md` bagian 4 (peran dan izin) dan butir 160 sampai 191, `git log ef6946a..474595f -- sistem`, sumber panduan lama, `laporan/013-*.md`, `laporan/015-*.md` |

## Isi panduan
1. Pertahankan susunan per peran (Pengantar, Kasir, Admin, Finance, Owner, Lampiran), gaya cetak, dan isi lama yang masih benar. Cocokkan **setiap langkah lama** dengan aplikasi `474595f`. Yang berubah diperbaiki, yang sudah tidak ada dihapus.
2. Tambahkan fitur sesudah `ef6946a` di bagian peran yang memakainya:
   - Kasir: memilih pilihan tambahan menu, potongan member Rp 5.000 per transaksi beserta syaratnya (paket tidak mendapat potongan; promo dan potongan member tidak digabung), ambil dan kembalikan uang laci, serah terima shift dengan PIN, dan jumlah pembayaran nontunai yang mengikuti total terbaru. Waste menu masuk ke peran yang punya izinnya.
   - Admin: mengatur grup dan isi pilihan, resep pilihan, dan Waste Menu, sesuai izin bawaan tiap peran.
   - Finance: Rekap Penjualan per metode bayar, Posisi Kas dan Bank, serta keterangan dan rekening di baris jurnal memorial.
   - Owner: mengatur tingkat member (persen atau rupiah per transaksi), dan bagian **Hari pindah** yang berurutan: tambah rekening bank; opname saldo awal (hitung, ajukan, setujui, posting, dan apa yang harus dilakukan kalau harga salah); saldo awal kas dan bank lewat jurnal memorial; lalu cek Posisi Kas dan Neraca. Jelaskan bahwa uang modal laci tidak dihitung dua kali, rekening harus dibuat sebelum saldo awal bank, dan opname saldo awal hanya bisa di lokasi tanpa gerak stok.
3. Lampiran baru **Lembar uji** (2 sampai 4 halaman) untuk dicetak atau diisi di PDF: tabel per peran berisi nomor, yang dicoba, hasil yang diharapkan, kotak Sesuai dan Tidak, dan kolom catatan.
   - Bagian A, "Cek tanpa menyimpan": membuka halaman, mencari data, mengisi form tanpa menekan simpan, membaca laporan, dan mengecek tampilan di HP.
   - Bagian B, "Uji dengan menyimpan": buka shift, jual (tunai, nontunai, member, pilihan tambahan, paket), void, kas laci, waste, opname, tutup shift, dan laporan. Di awal bagian ini tulis dengan jelas: **kerjakan hanya sesudah ada izin dari Andrew**, pakai data karangan, dan jangan memakai data pelanggan asli. Opname saldo awal dan saldo awal kas ditandai "hanya dikerjakan Owner di hari pindah" dan tidak masuk daftar uji.
   - Di akhir, jelaskan cara melaporkan temuan: peran, halaman, langkah, hasil yang muncul, hasil yang diharapkan, perangkat, dan potret layar. Ingatkan supaya sandi, PIN, dan data pelanggan tidak ikut terpotret.
4. Sampul atau halaman pengantar memuat versi `474595f` dan tanggal pembaruan 30 November 2026. Alamat aplikasi boleh ditulis. Sandi, PIN, nomor pribadi, alamat server, harga modal asli, nama pemasok, dan nama orang tidak boleh ditulis, kecuali nama Andrew di bagian izin.
5. **Semua** potret diambil ulang dari build produksi lokal `474595f` dengan logo baru dan data karangan. Potret lama tidak dipakai lagi. Skrip potret lama boleh disalin dan diperbaiki di `v3/sumber/`. Potret HP hanya dipakai untuk layar yang memang dipakai di HP.
6. Alat `harga:awal`, `impor:*`, dan `member:esb` tidak dibahas karena hanya dijalankan dari server.

## Kriteria terima
| No | Kriteria | Cara cek | Batas lulus |
|---|---|---|---|
| K1 | Potret baru | `next build` lalu `next start` di port 3304 (build dengan `lockf`), `git rev-parse --short HEAD`, dan daftar waktu berkas potret | `474595f`; semua potret di PDF diambil di tugas ini |
| K2 | Langkah sesuai aplikasi | tabel di `v3/sumber/pencocokan.md`: tiap bagian panduan, rute atau kode yang dicek, hasil, dan perubahannya | semua bagian tercakup, 0 langkah yang tidak ada di aplikasi |
| K3 | Cakupan fitur baru | tabel butir KONTRAK 163 sampai 191 ke halaman PDF, atau alasan tidak dibahas | semua butir tercakup |
| K4 | Nama dan teks layar | nama menu, tombol, dan pesan dibandingkan dengan teks di aplikasi, termasuk izin bawaan tiap peran | 0 beda |
| K5 | Lembar kontak | semua halaman dirender jadi gambar dan **semua** lembar kontak dibuka sendiri; halaman yang padat dibuka satu per satu | tidak ada halaman yang lebih dari setengahnya kosong (kecuali sampul dan akhir bab), tidak ada teks atau potret terpotong, penanda cocok dengan keterangan |
| K6 | Daftar isi dan ukuran | nomor halaman dan tautan daftar isi diperiksa otomatis | 0 salah, A4, berkas di bawah 16 MB |
| K7 | Data pribadi | ekstrak teks PDF dan cari sandi, PIN, pola nomor telepon, IP, dan email; potret diperiksa saat K5 | hanya data karangan, kecuali nama Andrew di Lembar uji dan alamat aplikasi |
| K8 | Tulisan | `cek-tulisan.py` atas HTML sumber, `pencocokan.md`, dan laporan | `temuan: 0` |

## Larangan khusus
- DILARANG mengubah kode aplikasi, PDF lama, dan `panduan/sumber/` lama.
- DILARANG membuka ESB, salinan ekspor ESB, daftar harga, dan produksi. DILARANG mengirim berkas atau pesan.
- DILARANG menaruh panduan, potret, atau sumbernya di repo.
- Kalau aplikasi ternyata salah, jangan diperbaiki dan jangan ditutupi di panduan. Tulis di laporan.

## Cara melapor
- `laporan/004-rapikan-panduan.md` dari `laporan/TEMPLAT.md`, putaran 1.
- Status `tugas/STATUS.md` baris 004: `dikerjakan` saat mulai, `menunggu audit` saat selesai.
