# Laporan 004: Perbarui panduan PDF sesuai rilis `474595f`

## Putaran 1

Status: SELESAI | Tanggal: 1 Desember 2026 | Cabang: `ag/004-rapikan-panduan` | Commit terakhir: `474595f` (tanpa commit baru, sudah di-push: tidak)

### Yang dikerjakan
- `v3/Panduan-Greenbox-Management-Page.pdf`: 85 halaman, 68 topik, 120 gambar, 12,5 MB, SHA-1 `8e9e7c5cf8ec`. Lembar uji di halaman 82 sampai 85.
- `bangun-ulang.sh` membangun basis data dari nol, menjalankan t01 sampai t19, dan menyimpan cadangan. Percobaan pertama gagal karena Mac tidur, berikutnya kuhentikan karena swap 95 persen. Rangkaian lengkap selesai pukul 13.37, lalu potret t09 dan t18 diambil ulang dari cadangannya.
- Opname dan memorial contoh bertanggal 30 November, supaya rekonsiliasi pertama mulai 1 Desember (KONTRAK 108).
- Langkah lama yang salah diperbaiki: kas dari mutasi oleh Finance, tabel laporan yang katanya bisa digeser, dan pengisian ulang QRIS. Izin Admin, Kasir, dan Finance ikut diperbaiki.
- Teks tanda Waste Menu hanya ada di `TANDA_WASTE` dalam `rakit.py`.

### Masalah aplikasi (kode tidak diubah)
| No | Masalah | Bukti |
|---|---|---|
| 1 | Waste masuk ke akun yang salah | `20261127100300_template_waste_menu` memakai `6-1800` milik Rugi Pelepasan Aset, dan konfliknya dilewati. Di basis data baru: `beban_waste = 6-1800 Rugi Pelepasan Aset`, `JU-2612-0029` debit Rp 18.200 |
| 2 | Penerimaan B2B dan perolehan aset tidak membawa rekening yang dipilih | `dokumen-b2b.ts:57`, `aset.ts:182`. Di Posisi Kas, Rp 690.000 dan Rp 24.000.000 masuk baris Bank Usaha, terpisah dari rekening. Totalnya benar. Disebut di 4.7 |
| 3 | Tabel laporan lebar tidak bisa digeser | `.kartu.tanpa-isi` (`globals.css:121`) menimpa `.lap-gulir`. Roda mouse di 1440 dan 768 px serta panah keyboard di 1440 px: `scrollLeft` tetap 0. Di Rekap Penjualan 1440 px, 1.127 px tertutup, termasuk metode bayar. 4.9 memakai CSV, HP, atau tampilan 50 persen. Bukti di `v3/sumber/bukti/` |
| 4 | Risiko uji Bagian B, perilaku sesuai KONTRAK 182 | Gerak stok dari penjualan menu beresep tetap dihitung sesudah void (`gerak-berlaku.ts`). Kalau diuji di produksi sebelum hari pindah, opname saldo awal di lokasi itu tertutup. Peringatan di halaman 83 |

### Hasil kriteria terima
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `474595f`; build keluar lengkap (`✓ Generating static pages using 9 workers (130/130)`), `BUILD_ID` 00.23.12, `next start` port 3304. `K1 120 gambar, potret pertama 01 Dec 13.31.34, terakhir 01 Dec 13.48.52`. Waktu tiap potret: `v3/sumber/potret/daftar-potret.tsv` |
| K2 | LULUS dengan catatan | `pencocokan.md`: `68 topik, 29 butir`, 0 langkah tanpa padanan di aplikasi. t01 sampai t19 `rc=0`. Satu galat layar adalah penolakan harga Susu oat yang sengaja diuji. Sebagian langkah dicek di kode, formulir, atau uji tugas lain, lihat Belum dicek |
| K3 | LULUS | Skrip memastikan butir 163 sampai 191 lengkap. Butir 170, 177, 180, 181, 184, 189, dan 191 tidak dibahas sebagai fitur, dengan alasan |
| K4 | LULUS | `diperiksa 293 teks (128 tombol, 127 isian, 38 kutipan), tidak ditemukan 6`. Enam itu: dua contoh isian, dua teks Lembar uji, dan dua pesan yang disusun kode (`Menunggu pemegang izin ${...}`, `Pilih ${g.nama} untuk ${namaMenu}.`). Pencarian tidak membedakan huruf besar dan kecil. 172 teks tebal dicek sebelum revisi akhir. Izin dicocokkan dengan `role_permission` hasil seed dan `SIDEBAR_GRUP` |
| K5 | LULUS | Semua 10 lembar dari render sebelum koreksi terakhir dibuka. Di lembar 6, penanda langkah 4 terbelah di halaman 50 dan 51. Sesudah diperbaiki, hash gambar 83 halaman lain sama, dan halaman 50 serta 51 dibuka lagi. Pemeriksa penanda menemukan `terbelah 1 [(51, '4')]` di versi cacat dan `penanda diperiksa 303, terbelah 0 []` di versi akhir. Halaman 4, 28, 45, 49, 55, 57, 61, 64, 73, 75, 83, dan 84 dibuka pada 100 dpi. Halaman yang lebih dari setengahnya kosong hanya 24 dan 85 (akhir bab). Lembar: `v3/sumber/kontak/kontak-01.jpg` sampai `kontak-10.jpg` |
| K6 | LULUS | `K6 nomor halaman diperiksa 74, salah 0 []`; `K6 tautan daftar isi 74 menuju 74 judul, tautan di isi 44, salah 0 []`; `{(595, 842)} pt, berkas 13118061 byte (12.5 MB)` |
| K7 | LULUS | `sandi, PIN, dan kunci di teks: 0 dari 12 nilai diperiksa`; telepon, IP, email, nama lama, akun waste, dan server: `tidak ada`. Andrew hanya di halaman 83. Nomor member dan rekening di potret karangan. Berkas teks v3 selain berkas rahasia: `berkas yang memuat rahasia: 0` |
| K8 | LULUS | `cek-tulisan.py` atas HTML, `pencocokan.md`, catatan, skrip Python, dan laporan ini: `temuan: 0` |

Sumber dan PDF lama: `sumber dan PDF lama tidak berubah` (SHA-1); 0 potret lama yang berubah.

### Potret yang dibuka
- Semua lembar kontak dan halaman di baris K5, serta gabungan potret mentah untuk memeriksa potongannya.

### Penolakan penjaga
Penjaga agy tidak berjalan. Pelanggaranku:
- Klik awal (00.25 sampai 00.37) tanpa `lockf` dan tanpa cek swap sebelum tiap skrip. Potretnya tidak dipakai. Sebagian uji dan lembar kontak sesudah itu juga tanpa cek swap.
- Swap naik sampai 95 persen. Saat kuhentikan sesudah t17, t18 sudah mulai dan kemudian diulang.

### Tidak dikerjakan atau gagal
- Tidak ada.

### Belum dicek
- Produksi, Safari, tablet sungguhan, dan cetak kertas. Tampilan 50 persen ditiru dengan layar 2.880 px.
- Tidak diklik di tugas ini: simpan pindah stok, perintah produksi, retur, pembelian langsung, pindah dana, pelepasan aset, anggaran, tutup periode, member, dan tingkat; tombol nonaktif; atur ulang sandi; penolakan serah terima; batas Rp 1.000.
- Rekonsiliasi di tanggal saldo awal hanya dicek di KONTRAK 108.
- Empat Chrome uji sempat terlihat di akhir, lalu hilang. Pemiliknya tidak kuketahui.

### Pertanyaan untuk Claude
1. Bagian B dikerjakan di salinan uji atau sesudah hari pindah? Menurutku jangan di produksi sebelum hari pindah.
2. Apakah masalah 1 sampai 3 diperbaiki sebelum panduan dikirim? Kalau ya, ubah `TANDA_WASTE`, 3.18, 4.7, 4.9, dan Lembar uji, lalu render dan cek ulang.

## Pengiriman (ditulis Claude, 1 Desember 2026)
Permintaan pemilik: "update panduan yang ada dan kirimkan ke GB-Design untuk ditesting dan direview". Panduan lama diarsipkan di folder pribadi `panduan/arsip/`, lalu kedua PDF lama diganti dengan versi 85 halaman (SHA-256 diawali `d9d522203a4c`). PDF dikirim sekali ke grup WhatsApp GB Design (6 anggota) dari nomor pemilik, dengan keterangan bahwa penguji hanya mengerjakan Bagian A dan menunggu kabar untuk Bagian B. Sandi dan PIN tidak dikirim. Salinan sementara di server sudah dihapus.
