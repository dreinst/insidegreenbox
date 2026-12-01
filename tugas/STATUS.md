# Papan status tugas

Diisi Claude. Antigravity hanya boleh mengubah kolom Status sesuai AGENTS.md bagian 2 (penjaga menolak perubahan lain).

Nilai Status: `menunggu`, `menunggu keputusan`, `dikerjakan`, `menunggu audit`, `ULANG putaran N`, `LULUS`.
Pelaksana sementara (keputusan pemilik 27 November 2026, kuota Antigravity habis): subagen Claude untuk tugas yang Pelaksana-nya ditulis begitu, dengan aturan AGENTS.md yang sama. Antigravity mengambil tugas `menunggu` atau `ULANG putaran N` dengan nomor terkecil yang semua Syarat-nya sudah `LULUS` dan Pelaksana-nya Antigravity.

| No | Judul | Status | Syarat | Pelaksana | Tugas | Laporan | Audit terakhir |
|---|---|---|---|---|---|---|---|
| 001 | Selesaikan tahap 1 template dari WIP 8e7004c | LULUS | tidak ada | Subagen Claude | tugas/001-template-tahap1.md | laporan/001-template-tahap1.md | audit/001-template-tahap1-putaran-1.md |
| 002 | Gabung tahap 1 template dengan 9b62353 dan siapkan rilis | LULUS | 001 | Subagen Claude | tugas/002-gabung-rilis.md | laporan/002-gabung-rilis.md | audit/002-gabung-rilis-putaran-2.md |
| 003 | Rilis gabungan 002 ke produksi | LULUS, K6 menunggu pemilik | 002 | Claude dengan izin pemilik | tugas/003-rilis-produksi.md | laporan/003-rilis-produksi.md | belum |
| 004 | Perbarui panduan PDF sesuai rilis 474595f | LULUS | 015 | Subagen Claude | tugas/004-rapikan-panduan.md | laporan/004-rapikan-panduan.md | audit/004-rapikan-panduan-putaran-1.md |
| 005 | Tahap 2 template (dompet kas, jatah belanja, Bar dan Kitchen, kategori pengeluaran) | menunggu keputusan | 14 jawaban pemilik | Antigravity | tugas/005-template-tahap2.md | laporan/005-template-tahap2.md | belum |
| 006 | Impor mutasi Mandiri | menunggu keputusan | contoh ekspor Kopra | Antigravity | tugas/006-impor-mandiri.md | laporan/006-impor-mandiri.md | belum |
| 007 | Pengimpor data master ESB (satuan, bahan, resep, menu, paket, pemasok) | LULUS | tidak ada | Subagen Claude | tugas/007-migrasi-esb.md | laporan/007-impor-esb.md | audit/007-impor-esb-putaran-2.md |
| 008 | Ganti lima sandi awal produksi | menunggu keputusan | pemilik | Pemilik | tugas/008-ganti-sandi.md | tidak ada | belum |
| 009 | Merge PR #2 ke admin-member-kasir | menunggu keputusan | 003 dan pemilik | Pemilik atau Claude | tugas/009-merge-pr2.md | tidak ada | belum |
| 010 | Pilihan tambahan (add-on) pada menu | LULUS | tidak ada | Subagen Claude | tugas/010-addon-menu.md | laporan/010-addon-menu.md | audit/010-addon-menu-putaran-2.md |
| 011 | Logo stiker di navbar situs dan logo kotak hijau resmi | LULUS | tidak ada | Subagen Claude | tugas/011-logo-stiker-kotak.md | laporan/011-logo-stiker-kotak.md | audit/011-logo-stiker-kotak-putaran-1.md |
| 012 | Rilis add-on, logo admin, dan logo situs publik | LULUS, uji asap menunggu pemilik | 010 dan 011 | Claude dengan izin pemilik | tidak ada (izin pemilik 29 November) | laporan/012-rilis-addon-logo.md | tidak ada |
| 013 | Harga pokok awal dan opname saldo awal | LULUS, tayang 30 November, harga diimpor 30 November | 007 | Subagen Claude | tugas/013-harga-saldo-awal.md | laporan/013-harga-saldo-awal.md | audit/013-harga-saldo-awal-putaran-2.md |
| 014 | Bagian member situs publik sesuai ESB | LULUS | 011 | Subagen Claude | tugas/014-member-situs.md | laporan/014-member-situs.md | audit/014-member-situs-putaran-1.md |
| 015 | Potongan member rupiah per transaksi | LULUS | 013 dan 014 | Subagen Claude | tugas/015-member-per-transaksi.md | laporan/015-member-per-transaksi.md | audit/015-member-per-transaksi-putaran-1.md |
