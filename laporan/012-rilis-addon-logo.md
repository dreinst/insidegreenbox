# Laporan 012: rilis add-on, logo admin, dan logo situs publik

Dikerjakan Claude, 29 November 2026, atas izin pemilik ("1. rilis. 2. lakukan"). Status: SELESAI, kecuali uji asap dengan login yang dilakukan pemilik.

| Bagian | Hasil | Bukti |
|---|---|---|
| Admin | `8060e18` tayang, container sehat, `/masuk` 200, `MemoryCurrent=242515968` | `AKTIF`, `docker ps`, `curl`, `systemctl show` |
| Cadangan dan migrasi | `greenbox-20261129-1634.dump` dibuat sebelum dua migrasi (`20261129100000_pilihan_tambahan_menu`, `20261129110000_resep_pilihan`) | `cadangan.sh`, `_prisma_migrations` |
| Data | 180 bahan, 190 resep, 150 menu aktif tidak berubah, jurnal cocok | `psql`, `jurnal:bentuk-ulang` |
| Kode situs lama | hasil build `b78b739` sama persis dengan 52 berkas yang tayang (SHA-256) | perbandingan checksum sebelum rilis |
| Situs publik | hanya logo dan favicon yang berubah, disalin tanpa menghapus berkas lama, `index.html` disalin terakhir | `curl` 200 untuk halaman, logo, favicon, JS, dan CSS |
| Cadangan situs | `cadangan-situs/site-20261129.tgz` di folder admin VPS | `ls -la` |
| Potret yang tayang | navbar 1440 dan 390 px memakai stiker, halaman masuk admin memakai logo kotak | `/tmp/gb-live-semua.png`, dibuka Claude |

Keputusan pemilik 29 November: menu lama dan paket set lama tetap aktif, dan isi pilihan add-on menyusul. Dibandingkan salinan ESB 27 November, 137 dari 143 menu ESB ada di produksi dengan harga Dine In dan status yang sama. Enam sisanya adalah tiga paket yang tersimpan sebagai paket set, dan tiga isi pilihan tanpa harga (Classic Beans, Fruity Beans, Fresh Milk).

Data member belum diubah. ESB tidak punya daftar member, hanya promo "Membership GreenBox" Rp 5.000, sedangkan sistem memakai tingkat 5, 10, dan 15 persen. Maksud pemilik perlu dipastikan dulu.
