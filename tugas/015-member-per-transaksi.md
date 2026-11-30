# Tugas 015: Potongan member rupiah per transaksi

Ditulis Claude: 30 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 400 kata di luar tabel bukti | Batas waktu: 240 menit

## Tujuan
Keputusan pemilik 30 November 2026: potongan member mengikuti promo ESB "Membership GreenBox", yaitu Rp 5.000 **per transaksi**. Kasir saat ini hanya mendukung potongan persen per tingkat (5, 10, dan 15 persen). Situs publik belum menyebut bahwa potongannya per transaksi.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `613f416` (yang tayang di produksi) |
| Cabang tugas | `ag/015-member-transaksi` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-015` |
| Basis data | `greenbox_agy_015` (dev) dan `greenbox_agy_015_e2e` (uji klik) |
| Port | `3315` untuk admin, `5315` untuk situs Vite |
| Acuan wajib dibaca | `sistem/KONTRAK.md` butir tentang potongan member, paket set, total layar (141), pembulatan (155), promo (160), pilihan menu (171 sampai 179), bagian 12 dan 14; `src/lib/{hitung-kasir,penjualan,member,impor-menu}.ts`, `src/app/(admin)/kasir/layar.tsx`, `src/app/(admin)/member/`; dan semua pemakaian `memberPct`, `member_pct`, serta `discountPct` |

## Rancangan (mengikat, perubahan wajib ditulis di KONTRAK dan laporan)
1. Migrasi baru (`IF NOT EXISTS` bila bisa) menambah kolom di `member_tier`: `discount_amount bigint not null default 0` (rupiah per transaksi) dan `min_subtotal bigint not null default 0`. Keduanya tidak boleh minus, dan satu tingkat tidak boleh punya persen dan rupiah sekaligus (CHECK di basis data dan validasi di server). `sale` mendapat `member_disc bigint not null default 0`, yaitu salinan nilai potongan member yang dipakai, untuk potongan persen maupun rupiah. Penjualan lama diisi dari data yang ada hanya kalau nilainya bisa dipastikan. Jelaskan rumusnya. Kalau tidak bisa dipastikan, tulis TERHENTI.
2. Nilai potongan rupiah dihitung **sekali per transaksi**, berapa pun jumlah menu dan qty-nya. Nilainya = `min(discount_amount, subtotal menu reguler)`. Nilainya 0 kalau subtotal semua baris sebelum potongan di bawah `min_subtotal`. Paket set tetap tidak menjadi dasar potongan member, sama seperti potongan persen. Tambahan harga dari pilihan menu ikut dihitung. Batas minimum ini juga berlaku untuk tingkat persen. Nilai bawaannya 0, jadi hasil tingkat lama tidak berubah.
3. Aturan lain tetap: promo dan potongan member tidak digabung, yang nilainya lebih besar dipakai, dan potongan member dipakai kalau nilainya sama. Service, PB1, dan pembulatan tunai dihitung sesudah potongan. Server selalu menghitung ulang dan tidak mempercayai nilai dari layar. Pemeriksaan total layar (141) tetap berlaku. Potongan tetap mati kalau `discount_on` member mati, atau kalau tingkat atau membernya nonaktif (ikuti aturan yang sudah ada).
4. Satu fungsi di `hitung-kasir.ts` menghitung nilai potongan member dan dipakai layar serta server. Jangan membuat rumus kedua.
5. Admin: form tingkat punya pilihan jenis potongan (Persen atau Rupiah per transaksi), nilai, dan belanja minimum. Daftar tingkat, halaman member, layar kasir, rincian transaksi, struk, dan laporan menampilkan "Rp 5.000 per transaksi" atau "5%" sesuai jenisnya. Struk tingkat rupiah tidak boleh menampilkan "0%". Jejak audit memuat nilai lama dan baru.
6. Void, retur, jurnal potongan penjualan, rekap, dan laporan laba rugi tetap seimbang. Kalau ada laporan yang membagi potongan ke tiap menu, pakai cara pembagian yang sudah ada dan pastikan jumlahnya sama persis dengan `sale.disc` sampai rupiah terakhir. Kalau belum ada, jangan menambahkan pembagian baru.
7. `npm run impor:menu` yang dijalankan ulang tidak boleh menghidupkan, menambah, atau mengubah tingkat di basis data yang sudah punya tingkat. `db:setup` juga tidak boleh. Data tingkat di produksi diubah Claude sesudah rilis, jadi migrasi tidak boleh mengubah data tingkat.
8. Skrip baru `npm run member:esb` menyiapkan tingkat sesuai ESB:
   - Tanpa argumen, skrip hanya menampilkan rencana. Penulisan hanya dengan `--terapkan`.
   - Tingkat "Membership Greenbox" dibuat dengan `min_visits` 0, Rp 5.000 per transaksi, dan belanja minimum Rp 1.000. Guest Key, House Key, dan Master Key dinonaktifkan tanpa dihapus.
   - Seluruhnya dalam satu transaksi dengan jejak audit, lewat fungsi `member.ts` yang sudah ada bila bisa. Jalan kedua menghasilkan 0 perubahan.
   - Kalau sudah ada member, atau ada tingkat aktif selain tiga nama itu dan tingkat baru, skrip berhenti tanpa menulis.
9. Situs publik: hanya di `MemberSection` pada `src/App.tsx`, tambahkan satu fakta "Potongan berlaku per transaksi". Isi lainnya tetap. Pengecualian AGENTS 1.1 hanya untuk perubahan ini. `src/style.css` hanya boleh diubah kalau tampilannya rusak.

Di luar lingkup: masa berlaku promo member, pendaftaran member lewat situs, harga menu, resep, dan demo admin lama di `src/Admin.tsx`.

## Langkah
1. Siapkan worktree, `.env`, basis data, `npm ci`, migrasi, `db:setup`, dan data uji karangan.
2. Tulis tes unit perhitungan lebih dulu, lalu kerjakan skema, server, layar, laporan, dan skrip.
3. Tambah uji klik di `tests/e2e/member-transaksi.mjs` dan daftarkan di `jalankan.sh`.
4. Ubah situs, potret, perbarui KONTRAK mulai butir 185 (butir lama yang bertentangan diberi rujukan ke butir baru), laporan, status, lalu berhenti.

## Kriteria terima
| No | Kriteria | Cara cek | Batas lulus |
|---|---|---|---|
| K1 | Lint, tipe, skema | `npm run lint`, `npx tsc --noEmit`, `npx prisma validate` di `sistem` | bersih |
| K2 | Tes unit | `lockf -k /tmp/greenbox-berat.lock npm test` | 0 gagal, paling sedikit 420 ditambah tes baru |
| K3 | Build | `lockf -k /tmp/greenbox-berat.lock npm run build; echo rc=$?` dan `npx vite build --outDir /tmp/gb-015-dist --emptyOutDir` di akar | keduanya rc=0 |
| K4 | Uji klik penuh | `E2E_DB=greenbox_agy_015_e2e E2E_PORT=3315 lockf -k /tmp/greenbox-berat.lock npm run e2e` | 0 gagal |
| K5 | Tabel hitung | tes dengan angka yang dihitung manual: 1 menu; 2 menu berbeda; 1 menu qty 3; subtotal reguler di bawah 5.000; subtotal 999, 1.000, dan 1.001; paket saja; paket ditambah reguler; menu dengan pilihan; promo lebih kecil, sama, dan lebih besar; potongan member mati; PB1 10 persen dan pembulatan tunai | semua cocok, dan potongannya tidak pernah lebih dari Rp 5.000 per transaksi |
| K6 | Alur nyata | klik: member tingkat rupiah membeli 2 menu (satu di antaranya qty 2) tunai, buka struk dan rincian, lalu void | potret; `select` menunjukkan `disc`, `member_disc`, `member_pct`, pajak, dan total yang benar; jurnal seimbang sebelum dan sesudah void |
| K7 | Tingkat persen lama | tes lama ditambah perbandingan hasil sebelum dan sesudah | tidak berubah |
| K8 | Manipulasi dan validasi | kirim total layar yang salah, tingkat persen dan rupiah sekaligus, nilai minus, pecahan, dan angka terlalu besar | ditolak dengan pesan yang menyebut kolomnya |
| K9 | Skrip | `member:esb` mode baca, `--terapkan` dua kali, basis data bermember, `impor:menu` dan `db:setup` sesudahnya | hasilnya sesuai aturan 7 dan 8 |
| K10 | Jurnal utuh | `npm run -s jurnal:bentuk-ulang` | semua cocok |
| K11 | Potret | form dan daftar tingkat, kasir, struk, rincian transaksi, dan bagian member situs di 1440, 768, dan 390 px, dibuka sendiri | rapi, dan tidak ada "0%" di tingkat rupiah |
| K12 | Riwayat dan tulisan | `git diff --stat 613f416..HEAD`, penulis commit, hitungan `co-authored`, `cek-tulisan.py`, `cek-butir-kontrak.py` | migrasi lama utuh, dreinst, 0, `temuan: 0` |

## Larangan khusus
- DILARANG membuka ESB, salinan ekspor ESB, dan produksi. DILARANG push, merge, dan deploy.
- DILARANG mengubah aturan promo, pajak, service, pembulatan, MDR, dan pencatatan kunjungan.

## Cara melapor
- `laporan/015-member-per-transaksi.md` dari `laporan/TEMPLAT.md`, putaran 1.
- Status `tugas/STATUS.md` baris 015: `dikerjakan` saat mulai, `menunggu audit` saat selesai.
