# Audit 004: panduan PDF sesuai rilis `474595f`, putaran 1

Ditulis Claude: 1 Desember 2026 | Laporan yang diaudit: `laporan/004-rapikan-panduan.md` putaran 1 | Keluaran: PDF 85 halaman, 12,5 MB (tidak disimpan di repo)

## Putusan
LULUS

## Yang dicek sendiri
| Kriteria | Hasil cek Claude | Bukti |
|---|---|---|
| K5 | 10 lembar kontak (85 halaman) dibuka semua, potretnya memakai logo baru; tidak ada teks atau potret terpotong; halaman yang banyak kosong ada di akhir bab; halaman 29, 30, 61, 62, dan 73 dibuka lebih besar | lembar kontak, `pdftoppm` |
| K6 | 85 halaman A4, 13.118.061 byte; nomor dan tautan daftar isi tidak diulang Claude | `pdfinfo`, `ls` |
| K7 | 0 nomor telepon, IP, email, dan nilai rahasia lokal di teks PDF; alamat yang ada hanya alamat aplikasi; nomor di potret member dan rekening adalah data karangan | `pdftotext`, lembar kontak |
| K8 | `temuan: 0` | `cek-tulisan.py` |
| Batas | commit worktree tetap `474595f` tanpa perubahan kode, dan server 3304 mati | `git status`, `lsof` |
| Waste | kode dan nama akun beban waste tidak ada di teks atau potret Laba Rugi; uji simpan Waste Menu ditandai "Jangan dikerjakan dulu, menunggu perbaikan" | `pdftotext`, halaman 73 dan 84 |
| Bagian B | hanya boleh dikerjakan sesudah ada izin dari Andrew, dan ada peringatan tentang opname saldo awal | halaman 83 |

K1 sampai K4 diterima dari bukti di laporan dan tidak diulang Claude. Sebagian langkah K2 hanya dicek di kode, dan daftarnya ada di laporan.

## Masalah aplikasi yang belum diperbaiki
1. Waste Menu dijurnal ke `6-1800` Rugi Pelepasan Aset, karena migrasi `20261127100300` memakai kode yang sudah dipakai `20261121000000`. Claude memastikan produksi juga terdampak. Saat dicek, belum ada jurnal di produksi.
2. Jurnal penerimaan B2B dan perolehan aset tidak membawa rekening, jadi saldo per rekening di Posisi Kas tidak lengkap. Jumlah seluruhnya tetap benar.
3. Tabel laporan yang lebar tidak bisa digeser di 768 dan 1440 px. Akibatnya kolom metode bayar di Rekap Penjualan tertutup. Cara sementaranya ada di panduan.

Claude baru memeriksa masalah 1 langsung. Masalah 2 dan 3 berasal dari bukti pelaksana. Ketiganya menunggu keputusan pemilik.

## Jawaban pertanyaan
1. Tempat menguji Bagian B menunggu keputusan pemilik. Sebelum itu, penguji hanya mengerjakan Bagian A.
2. Panduan dikirim dengan tanda peringatan yang ada. Kalau masalahnya diperbaiki, bagian terkait diperbarui dan diaudit lagi.
