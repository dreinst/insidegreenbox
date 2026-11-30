# Tugas 013: Harga pokok awal dan opname saldo awal

Ditulis Claude: 30 November 2026 | Pelaksana: subagen Claude (keputusan pemilik 27 November 2026), aturan AGENTS.md tetap berlaku | Batas laporan: 450 kata di luar tabel bukti | Batas waktu: 300 menit

## Tujuan
Di hari pindah, opname fisik menghasilkan saldo stok yang bernilai benar dan dijurnal ke Ekuitas Saldo Awal. Sekarang harga pokok semua bahan 0 dan alasan Saldo awal tidak ditawarkan di layar, jadi nilai stok dan HPP menjadi 0 atau masuk akun selisih persediaan. Keputusan pemilik 30 November 2026: harga ESB November boleh dipakai sebagai harga awal. Jumlah stok tetap dari opname fisik, dan daftar harga dicek pemilik sebelum masuk produksi. Keputusan ini mengubah larangan impor harga pokok di tugas 007 hanya untuk tugas ini.

## Dasar kerja
| Hal | Nilai |
|---|---|
| Commit awal | `f3033f5` |
| Cabang tugas | `ag/013-saldo-awal` |
| Worktree tugas | `~/orca/workspaces/insidegreenbox/ag-013` |
| Basis data | `greenbox_agy_013` (dev) dan `greenbox_agy_013_e2e` (uji klik) |
| Port | `3313` |
| Data sumber | folder di `~/ndru/greenbox-aset/esb/ekspor/README.md`, dibaca lewat `ESB_EKSPOR_DIR` (path folder tidak boleh tertulis di kode): `nilai-persediaan-nov.json`, `produk.json`, `resep-bom.json` |
| Acuan wajib dibaca | `sistem/KONTRAK.md` bagian 3, 6, 11 butir 31 sampai 37, 77, 127, 133, 163, 166, 170, bagian 12 dan 14; `src/lib/stok/{opname,mesin,alasan,bawaan,penyesuaian}.ts`, `src/lib/akuntansi/{pemetaan,memorial}.ts`, `src/lib/impor-esb/*.ts` |

## Rancangan (mengikat, perubahan wajib ditulis di KONTRAK dan laporan)
### A. Harga awal (`npm run harga:awal`)
1. `--susun <csv>` hanya membaca basis data dan salinan ESB, lalu menulis CSV ke path di luar repo: kode, produk, jenis, satuan_dasar, harga_akhir_esb, harga_beli_nov, harga_usulan, sumber, catatan. Semua harga per satuan dasar Greenbox. Pencocokan produk dan faktor satuan memakai ulang kode `impor-esb`.
2. Urutan sumber: nilai dibagi qty akhir November bila keduanya positif, lalu pembelian November, hasil produksi November, dan saldo 31 Oktober. Hasil 0 atau minus tidak dipakai. Kalau harga akhir di luar 0,67 sampai 1,5 kali harga beli, usulannya harga beli dan catatannya `CEK: harga akhir dan harga beli jauh`.
3. WIP tanpa harga dihitung dari resep assembly dengan harga usulan bahannya (boleh bertingkat, lingkaran ditolak), sumber `dihitung dari resep`. Kalau ada bahan tanpa harga, WIP itu tetap kosong. Bahan tanpa sumber tetap kosong dengan catatan `ISI MANUAL`. Dilarang menebak.
4. `--baca <csv>` menampilkan rencana tanpa menulis. Penulisan hanya dengan tambahan `--terapkan`. Yang ditulis hanya `product.last_cost`, dalam satu transaksi dengan `catatAudit` aksi `harga.awal`. Produk yang sudah punya baris `stock_ledger` dilewati dan didaftar. Harga minus, kode ganda, kode tak dikenal, satuan dasar yang berbeda, atau angka yang tidak terbaca membatalkan seluruh penulisan. Sel kosong dilewati, jadi tidak menjadi 0. Jalan kedua harus 0 perubahan.

### B. Opname saldo awal
5. Migrasi baru menambah `stock_opname.is_opening boolean not null default false` (`IF NOT EXISTS`). Form opname baru punya pilihan "Opname saldo awal" yang hanya tampil dan diterima server untuk pemegang izin Setujui opname.
6. Opname saldo awal hanya boleh dibuat dan diposting kalau lokasi itu belum punya gerak stok. Gerak dari opname saldo awal yang sudah dibatalkan beserta gerak baliknya tidak dihitung, jadi opname boleh diulang. Pemeriksaan saat posting berada di transaksi yang sama dengan penulisan gerak dan aman terhadap dua posting bersamaan.
7. Semua baris berselisih otomatis memakai alasan sistem `saldo_awal` di server, dan layar tidak meminta alasan. Pilihan alasan di opname biasa dan penyesuaian tidak berubah.
8. Posting ditolak kalau ada baris dengan hitungan lebih dari 0 tetapi harga rata-rata dan `last_cost`-nya 0. Pesannya menyebut jumlah dan paling banyak lima nama produk. Alur persetujuan opname tetap berlaku.
9. Jurnalnya debit Persediaan dan kredit Ekuitas Saldo Awal lewat pemetaan yang sudah ada. Pembatalan membalik stok dan jurnal. Opname biasa tidak berubah sama sekali.

### C. Kas dan bank awal
10. Tidak ada kode baru. Uji lewat klik jurnal memorial yang sudah ada: debit Kas Besar dan Bank Usaha, kredit Ekuitas Saldo Awal. Cek Posisi Kas, Buku Besar, dan Neraca. Modal laci mengikuti butir 77, jadi pastikan uangnya tidak terhitung dua kali. Tulis langkah kliknya di laporan. Kalau jalur ini tidak bisa dipakai, tulis buktinya di laporan dan jangan membuat kode pengganti.

Di luar lingkup: 32 menu tanpa resep, isi add-on, harga jual, aturan member, situs publik, dan impor jumlah stok dari ESB.

## Langkah
1. Siapkan worktree, `.env`, dan basis data seperti tugas 007, termasuk impor master ESB di `greenbox_agy_013` saja.
2. Tulis tes unit lebih dulu dengan fixture karangan, lalu kerjakan A dan B.
3. Jalankan A dengan data asli. Simpan CSV di `~/ndru/greenbox-aset/esb/harga-awal-2026-11.csv` (pengecualian zona kerja khusus berkas ini, izin Claude). Terapkan dua kali di `greenbox_agy_013`.
4. Uji B dan C lewat klik, tambah `tests/e2e/saldo-awal.mjs`, lalu daftarkan di `jalankan.sh`.
5. Tulis butir KONTRAK mulai 180, laporan, status, lalu berhenti.

## Kriteria terima
| No | Kriteria | Cara cek (di `ag-013/sistem`) | Batas lulus |
|---|---|---|---|
| K1 | Lint, tipe, skema | `npm run lint`, `npx tsc --noEmit`, `npx prisma validate` | bersih |
| K2 | Tes unit | `lockf -k /tmp/greenbox-berat.lock npm test` | 0 gagal, paling sedikit 370 ditambah tes baru untuk aturan 2 sampai 9, termasuk dua posting bersamaan |
| K3 | Build | `lockf -k /tmp/greenbox-berat.lock npm run build; echo rc=$?` | rc=0 |
| K4 | Uji klik penuh | `E2E_DB=greenbox_agy_013_e2e E2E_PORT=3313 lockf -k /tmp/greenbox-berat.lock npm run e2e` | 0 gagal |
| K5 | Daftar harga | ringkasan jumlah per sumber, `CEK`, dan `ISI MANUAL`; semua 180 produk ada di CSV | jumlahnya 180, tidak ada harga minus, dan tiap faktor satuan selain 1 disebut |
| K6 | Terapkan dan idempoten | keluaran `--terapkan` dua kali, `select` jumlah `last_cost > 0` | cocok dengan CSV, jalan kedua 0 perubahan |
| K7 | Opname saldo awal | klik: tolak produk tanpa harga, hitung, setujui, posting, batalkan, ulangi; lalu jual menu beresep | `select` jurnal: Persediaan dan Ekuitas Saldo Awal seimbang, akun selisih persediaan 0, HPP penjualan lebih dari 0 |
| K8 | Opname biasa | alur lama lewat klik dan tes | perilaku sama, alasan `saldo_awal` tidak bisa dikirim dari form |
| K9 | Kas awal | klik memorial, Posisi Kas, Buku Besar, Neraca | angkanya cocok dan neraca seimbang |
| K10 | Jurnal utuh | `npm run -s jurnal:bentuk-ulang` | semua cocok |
| K11 | Potret | form dan rincian opname saldo awal di 1440, 768, dan 390 px, dibuka sendiri | tidak terpotong atau tumpang tindih |
| K12 | Riwayat, data, tulisan | `git diff --stat f3033f5..HEAD`, penulis commit, hitungan `co-authored`, `cek-tulisan.py`, `cek-butir-kontrak.py` | migrasi lama utuh, 0 data asli di repo, dreinst, 0, `temuan: 0` |

## Larangan khusus
- DILARANG menulis harga, nama pemasok, atau isi CSV asli di repo, tes, potret, atau laporan. Laporan hanya memuat jumlah dan nama produk.
- DILARANG membuka ESB atau produksi, push, merge, dan deploy.

## Cara melapor
- `laporan/013-harga-saldo-awal.md` dari `laporan/TEMPLAT.md`, putaran 1.
- Status `tugas/STATUS.md` baris 013: `dikerjakan` saat mulai, `menunggu audit` saat selesai.

## Perubahan aturan sesudah putaran 1 (ditulis Claude, 30 November 2026)
Aturan ini menggantikan bagian rancangan yang bertentangan.
- **A2 bahan:** urutan sumber untuk bahan (selain WIP) tetap sama, lalu ditambah satu sumber terakhir: biaya resep ESB, yaitu median `Material BOM Cost Total` dibagi qty dari baris resep bahan itu, diubah ke satuan dasar dengan faktor `impor-esb`. Baris dengan biaya atau qty 0 tidak dipakai. Sumbernya ditulis `biaya resep ESB`.
- **A3 WIP:** WIP yang punya resep assembly dihitung dari resep dulu dengan harga akhir bahannya (`harga_manual` kalau ada, kalau tidak `harga_usulan`), bertingkat. Kalau resepnya tidak bisa dihitung, pakai sumber bahan di A2 dengan catatan `CEK: resep tidak lengkap`. WIP tanpa resep memakai urutan A2. Kalau semuanya kosong, catatannya tetap `ISI MANUAL`.
- **A5 tanda CEK:** CSV mendapat kolom `harga_oktober`, `biaya_resep_esb`, dan `nilai_stok_esb` (harga akhir November, kolom lama `harga_akhir_esb` boleh diganti nama). Harga usulan ditandai `CEK` dengan nama pembandingnya kalau berada di luar 0,67 sampai 1,5 kali harga akhir, harga beli November, harga 31 Oktober, atau biaya resep ESB. Pembanding yang kosong, 0, atau minus dilewati. Satu baris boleh punya beberapa pembanding. Aturan lama yang mengganti harga akhir bahan dengan harga beli tetap berlaku.
- **A6 harga manual:** kolom baru `harga_manual` selalu kosong saat pertama disusun dan menang atas semua sumber, termasuk untuk WIP. `--susun <csv baru> --isi <csv lama>` hanya membawa `harga_manual`, lalu menghitung ulang WIP. `--baca` dan `--terapkan` memakai `harga_manual` kalau terisi, kalau tidak `harga_usulan`. Pemeriksaan angka di rancangan A4 berlaku untuk kedua kolom. Sebelum menulis, WIP dihitung ulang dengan cara yang sama. Kalau harga usulan WIP sudah basi karena harga bahannya berubah, seluruh penulisan dibatalkan dan pesannya meminta `--susun ... --isi ...` dijalankan lagi.
- **B8 harga opname saldo awal:** posting selalu mengirim `product.last_cost` sebagai harga satuan ke mesin stok, dan harga rata-rata sisa opname batal tidak dipakai. Hitungan lebih dari 0 ditolak kalau `last_cost`-nya 0. `harga:awal` boleh mengubah produk yang semua geraknya berasal dari opname saldo awal yang sudah batal beserta gerak baliknya. Produk dengan gerak lain tetap dilewati. Aturan "gerak yang masih berlaku" di opname dan `harga:awal` memakai satu fungsi yang sama. Pemeriksaan gerak dan penulisan harga berada di satu transaksi dan aman terhadap posting yang bersamaan.
- **C rekening di memorial:** baris jurnal memorial punya pilihan rekening yang opsional dan disimpan di `journal_line.bank_account_id` yang sudah ada. Server menolak rekening yang nonaktif atau yang pemetaan akunnya (`bank.<id>` lalu `bank`) tidak sama dengan akun baris itu. Pilihan ini tampil hanya kalau ada rekening aktif. Memorial tanpa rekening tetap berperilaku seperti sekarang. Jurnal balik membawa rekening yang sama, dan baris yang rekeningnya berbeda tidak digabung. Tes: Posisi Kas menggabungkan saldo awal dan transaksi berikutnya dalam satu baris rekening, Rekonsiliasi Bank mengenali baris itu, dan Neraca seimbang.
- **Berkas:** hasil baru disimpan di `~/ndru/greenbox-aset/esb/harga-awal-2026-11-v2.csv` dengan izin 600. Berkas lama dibiarkan.
- **Uji wajar tambahan (K13):** sesudah harga v2 diterapkan ke `greenbox_agy_013`, hitung modal tiap menu aktif yang punya resep. Laporkan jumlah menu dengan modal di bawah 8 persen atau di atas 55 persen dari harga jual, nama menunya, dan sebabnya. Menu decaf tidak boleh lagi bermodal hampir 0. Picollo Classic + Lactose Free memang masih salah karena kesalahan takaran ESB.
