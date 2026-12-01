# Serah terima admin Greenbox

Diperbarui 27 November 2026. Ringkasan dari `~/ndru/greenbox-aset/esb/SERAH-TERIMA-tahap2-6.md` bagian "Rekap 26 November 2026". Pekerjaan berikutnya dijalankan Antigravity lewat `tugas/`, diaudit Claude.

## Cara kerja mulai sekarang

1. Claude menulis tugas bernomor di `tugas/<nnn>-<judul>.md` (dari `tugas/TEMPLAT.md`) dan barisnya di `tugas/STATUS.md`.
2. Pemilik membuka Antigravity di worktree kendali ini dan memintanya mengerjakan tugas berikutnya. Antigravity mengambil tugas sesuai `AGENTS.md` 2.2, bekerja di worktree `~/orca/workspaces/insidegreenbox/ag-<nnn>` pada cabang `ag/<nnn>-<judul>`, menulis `laporan/<nnn>-<judul>.md`, mengubah status ke `menunggu audit`, lalu berhenti.
3. Claude mengaudit sendiri (menjalankan ulang uji, membuka potret, membaca log penjaga `.agents/penjaga/log.jsonl`) dan menulis `audit/<nnn>-<judul>-putaran-<N>.md` dengan putusan LULUS atau ULANG beserta temuan bernomor. Claude mengubah status menjadi `LULUS` atau `ULANG putaran <N+1>`.
4. ULANG dikerjakan Antigravity di cabang yang sama sampai LULUS. Tugas berikutnya baru boleh diambil sesudah itu.
5. Merge ke `dreinst/greenbox-tahap2` dan deploy dikerjakan Claude sesudah LULUS dan izin pemilik. Berkas `tugas/`, `laporan/`, dan `audit/` di-commit Claude di cabang kendali.
6. Kalau suatu langkah butuh menulis di VPS atau memakai WAHA, pemilik membuat izin di terminalnya sendiri: `alat/izin-greenbox.sh vps gugai 30 12 "alasan"`. Cabut dengan `alat/izin-greenbox.sh cabut`.

Repo ini publik. Alamat VPS, pola port WAHA, nomor WhatsApp keluarga pemilik, dan nama container klien lain disimpan di `.agents/penjaga/lokal.json` yang di-gitignore. Berkas itu hanya ada di Mac ini; kalau repo di-clone ulang, buat lagi dengan susunan yang sama, karena tanpa berkas itu penjaga menolak semua ssh dan ujinya berhenti.

Aturan, penjaga, dan skill diubah hanya oleh Claude. Sesudah mengubah: `python3 .agents/penjaga/uji_penjaga.py` (semua sesuai harapan), `python3 alat/cek-tulisan.py AGENTS.md SERAH-TERIMA.md tugas laporan audit`, `wc -c AGENTS.md` (di bawah 24.000 byte), lalu commit.

## Sudah selesai

- Rancangan pengganti ESB (`~/ndru/greenbox-aset/esb/RANCANGAN-greenbox.md`) dan sistem "Greenbox Management Page" di `sistem/` dengan semua modul: kasir dan shift, menu, promo otomatis, member, persediaan, resep, produksi, pembelian, penjualan B2B, setoran POS, kas dan bank, rekonsiliasi, akuntansi, aset, anggaran, laporan, Perlu Disetujui, lima peran (Owner, Superadmin, Admin, Kasir, Finance).
- Audit menyeluruh 24 November (29 temuan, `~/ndru/greenbox-aset/esb/audit/`) sudah diperbaiki, plus keputusan pemilik sesudahnya (pembulatan tunai Rp 500, Aturan Persetujuan, semua PO lewat Owner, selisih kas beralasan tanpa persetujuan, MDR per transaksi).
- Produksi `https://admin.insidegreenbox.com` menjalankan `474595f` sejak 30 November (potongan member rupiah per transaksi, lihat bagian Rilis di `laporan/015-member-per-transaksi.md`). Rilis sebelumnya `613f416`, 30 November (harga awal, opname saldo awal, dan rekening memorial, lihat `laporan/013-harga-saldo-awal.md`), dan `8060e18`, 29 November (pilihan tambahan menu dan logo resmi, lihat `laporan/012-rilis-addon-logo.md`). Basis data dikosongkan dari data contoh dan diisi data master asli ESB (180 bahan, 190 resep, 150 menu aktif, 6 paket set, 30 pemasok) plus menu admin lama. Lima akun dipulihkan dengan sandi lama. Stok, kas, dan jurnal nol sampai opname hari pindah. PB1 10 persen. Lihat `laporan/003-rilis-produksi.md` dan CATATAN di VPS. Menu dan paket lama tetap aktif atas keputusan pemilik, isi pilihan add-on menyusul. Situs publik sudah memakai logo stiker.
- Situs publik sejak 30 November menampilkan promo member dari ESB (Rp 5.000) sebagai pengganti tingkat Greenbox Key (tugas 014). Keputusan pemilik 30 November: potongannya per transaksi. Kasir dan situs sudah mengikutinya sejak 30 November (tugas 015). Tiga tingkat Greenbox Key sudah nonaktif, dan yang aktif hanya Membership Greenbox.
- Tugas 013 (harga pokok awal, opname saldo awal, dan rekening di memorial) LULUS putaran 2 dan tayang sejak 30 November. Harga pokok 180 bahan diimpor ke produksi pada 30 November, termasuk 19 perkiraan yang nanti bisa diganti pemilik. Usulan jadwal pindah ada di folder pribadi `greenbox-aset/esb/JADWAL-PINDAH.md`.
- Panduan 85 halaman untuk `474595f` (tugas 004 LULUS) dikirim ke grup GB Design pada 1 Desember untuk diuji dan ditinjau. Penguji baru mengerjakan Bagian A. Bagian B menunggu keputusan pemilik tentang tempat uji.
- Masalah aplikasi yang menunggu keputusan pemilik (rincian di `audit/004-rapikan-panduan-putaran-1.md`): akun Waste Menu salah (`6-1800`, produksi juga terdampak), rekening tidak terbawa di jurnal penerimaan B2B dan perolehan aset, dan tabel laporan lebar tidak bisa digeser di laptop.
- Panduan PDF 62 halaman `~/ndru/greenbox-aset/panduan/Panduan-Greenbox-Management-Page.pdf` (sesuai `ef6946a`).
- `9b62353` (keterangan baris jurnal memorial dan jumlah QRIS di kasir, KONTRAK butir 163 dan 164) sudah di-push di cabang ini, belum dirilis.
- Analisis 10 template kerja staf: `~/ndru/greenbox-aset/template-gb/ANALISIS-template.md`. Berkas asli di `template-gb/asli/` berisi data keuangan asli, hanya dibaca.

## Sedang dijeda

- Tahap 1 template sudah LULUS (tugas 001 dan 002) dan tayang di `86599ee`.
- Penomoran: cabang template memakai KONTRAK butir 163 sampai 167, padahal `9b62353` sudah memakai 163 dan 164. Tugas 002 menomori ulang butir template menjadi 165 sampai 169.

## Langkah lanjutan (urutan tugas)

| No | Tugas | Status awal |
|---|---|---|
| 001 | Selesaikan uji dan rapikan tahap 1 template dari `8e7004c` | LULUS |
| 002 | Gabung dengan `9b62353`, nomori ulang butir, siapkan catatan rilis | LULUS |
| 003 | Rilis ke produksi (Claude dengan izin pemilik) | tayang 29 November, uji asap login owner menunggu pemilik |
| 004 | Rapikan panduan PDF sesudah rilis | menunggu (syarat 003, rincian ditambah Claude) |
| 005 | Tahap 2 template | menunggu keputusan |
| 006 | Impor mutasi Mandiri | menunggu keputusan |
| 007 | Pengimpor data master ESB | LULUS, diterapkan di produksi 29 November |
| 008 | Ganti lima sandi awal produksi (pemilik sendiri) | menunggu keputusan |
| 009 | Merge PR #2 ke `admin-member-kasir` | menunggu keputusan |

## Keputusan yang menunggu pemilik

1. Jam rilis gabungan 002 ke produksi (tugas 003).
2. Jawaban 14 pertanyaan di ANALISIS bagian 4, dan apakah pertanyaan itu dikirim lewat WhatsApp dan ke siapa (tugas 005).
3. Contoh ekspor mutasi Kopra Mandiri. Keputusan 24 November: jangan minta lagi ke admin Greenbox dulu (tugas 006).
4. Impor master ESB ke produksi sesudah tugas 007 LULUS: izin membersihkan data contoh di produksi, hari opname fisik dan hitung kas untuk saldo awal, dan jadwal uji paralel. Keputusan 27 November: yang dipindah hanya data master, saldo awal dari opname, PB1 10 persen sudah dipasang di produksi.
5. Waktu mengganti lima sandi awal (tugas 008).
6. Persetujuan merge PR #2 (tugas 009).
7. Konfirmasi asumsi MDR QRIS 0,3 persen dari seluruh nominal di atas Rp 500.000 (RANCANGAN 11.1 butir 7).
8. Figma rancangan belum diperbarui karena sambungan Figma perlu login ulang (`~/ndru/greenbox-aset/esb/diagram/render-rancangan.figma.js` siap). Belum dijadikan tugas.

## Berkas penting

- Aturan agen: `AGENTS.md`, `.agents/` (penjaga, skill, MCP context7).
- Kendali tugas: `tugas/`, `laporan/`, `audit/`.
- Kontrak teknis: `sistem/KONTRAK.md`. Rancangan bisnis: `~/ndru/greenbox-aset/esb/RANCANGAN-greenbox.md`.
- Produksi: `/root/greenbox-admin/CATATAN.md` di VPS gugai (alamat di `.agents/penjaga/lokal.json`, tidak di-commit).
- Lokal: container `greenbox-pg-dev` (`127.0.0.1:55441`), basis data pemilik `greenbox`, server dev pemilik port 3241.
