# Laporan 002: Gabung tahap 1 template dengan 9b62353 dan siapkan rilis

## Putaran 1

Status: SELESAI | Tanggal: 27 November 2026 | Cabang: `ag/002-gabung-rilis` | Commit terakhir: `dfe7dda` (sudah di-push: tidak)

### Yang dikerjakan
- Worktree `ag-002` dari `863376c`, `.env` disalin dari worktree kendali dengan nama basis data diganti (`greenbox_agy_002`, `greenbox_agy_002_uji`), kedua basis data dibuat, `npm ci`, `migrate deploy`.
- `git merge --no-ff --no-commit 9b62353`: tanpa konflik (otomatis bersih), lalu satu commit gabungan `dfe7dda`.
- Butir template 163 sampai 167 dinomori ulang 165 sampai 169 di `sistem/KONTRAK.md` (judul butir, rujukan di denah, katalog izin, bagian 11) dan 45 berkas kode, tes, skema, dan migrasi yang merujuk `butir N`. Butir 163 dan 164 milik `9b62353` tidak disentuh, begitu juga rujukan `butir 164` di `tests/e2e/panduan.mjs:271` (jumlah QRIS).
- Tidak ada perubahan isi fitur.

### Hasil kriteria terima
| No | Hasil | Bukti |
|---|---|---|
| K1 | LULUS | `git merge-base --is-ancestor 9b62353 HEAD && git merge-base --is-ancestor 863376c HEAD && echo ya` mencetak `ya` |
| K2 | LULUS | `cek-butir-kontrak.py KONTRAK.md`: `butir 1 sampai 169 berurutan, tanpa ganda` |
| K3 | LULUS (menunggu dicek Claude) | `git grep -n -E 'butir 16[3-9]'`: 68 baris. Hanya `tests/e2e/panduan.mjs:271` yang memakai 164 (isi QRIS, benar). Semua rujukan 163 dan 164 di cabang template sudah jadi 165 dan 166, dan seterusnya |
| K4 | LULUS | `npx prisma validate`: `The schema ... is valid`; `npx tsc --noEmit`: rc=0, log kosong |
| K5 | LULUS | `npm run lint`: rc=0 |
| K6 | LULUS | `lockf -k /tmp/greenbox-berat.lock npm test`: `ℹ tests 340`, `ℹ pass 340`, `ℹ fail 0`, `rc=0` (335 ditambah 5 dari `9b62353`) |
| K7 | LULUS | `lockf -k ... npm run build`: `rc=0` |
| K8 | LULUS | `E2E_DB=greenbox_agy_002_e2e E2E_PORT=3302 lockf -k ... npm run e2e`: `rc=0`, 2630 baris `LULUS`, 0 `GAGAL`. Ringkasan: kasir 177, master 164, laporan 160, stok 141, produksi 130, pembelian 167, akuntansi 140, kas 62, b2b 143, aset 128, 94, dan `klik.mjs` 912 |
| K9 | LULUS | Potret dibuka, lihat bawah |
| K10 | LULUS | `git log --format='%an <%ae>' 863376c..HEAD \| sort -u`: hanya `dreinst <asteinec@gmail.com>`; `Co-Authored-By`: 0; `cek-tulisan.py` atas 56 berkas yang berubah: `temuan: 0 \| TULISAN LOLOS` |
| K11 | LULUS | Bagian "Catatan rilis" di bawah |

### Potret yang dibuka
Di `ag-002/sistem/tests/potret/` (di-gitignore):
- `pp-390-kasir-qris-otomatis.png`: Kopi Susu Greenbox x2, Total Rp 64.680, baris QRIS terisi Rp 64.680 (ikut total sesudah pesanan ditambah), Kembalian Rp 0.
- `pp-390-kasir-qris-kurang.png`: jumlah QRIS diketik Rp 10.000, muncul "Pembayaran kurang Rp 54.680." merah di bawah baris metode.
- `ag002-390-memorial-dua-baris.png` (potret tambahan lewat skrip sekali pakai di `tests/hasil/`, di-gitignore): JM-2611-0001, dua baris. Keterangan baris "Kas masuk dari pemilik" dan "Tambahan modal pemilik" ada di barisnya masing-masing, keterangan kepala "Setoran modal pemilik ke kas besar" terpisah, tanpa luapan. Versi 1440 px (`ag002-1440-...`) juga dipotret, luapan 0.
- Potret penuh menampilkan bilah lengket di tengah halaman. Itu efek cara potret, bukan cacat.

### Penolakan penjaga
- Tidak ada (penjaga tidak aktif untuk subagen, aturan ditahan sendiri).

### Tidak dikerjakan atau gagal
- Tidak ada.

### Belum dicek
- Rilis ke produksi dan rollback (bukan lingkup, hanya membaca VPS).
- Berjalannya kode `ef6946a` di skema baru (untuk rollback tanpa pulih dump): tidak diuji.

### Pertanyaan untuk Claude
- Komentar baris pertama di empat `migration.sql` template ikut dinomori ulang (`butir 166` sampai `169`), sesuai langkah 3. Checksum berkas berubah. Belum ada di produksi, tetapi basis data dev yang sudah menerapkannya (misalnya `greenbox` pemilik atau `greenbox_agy_001`) akan melaporkan checksum berbeda di `migrate dev`. `migrate deploy` tidak memeriksanya. Putuskan apakah dibiarkan atau komentar dikembalikan ke angka lama.
- `npm run jurnal:bentuk-ulang` mencetak "Belum dijurnal skrip ini: 2 dokumen menu_waste punya gerak stok" padahal jurnal waste sudah dibuat saat posting (2 jurnal `menu_waste` ada). Hanya pesan, kode keluar 0. Di luar lingkup, tidak diubah.

## Catatan rilis (untuk tugas 003)

| Hal | Isi |
|---|---|
| Hash dirilis | `0f23686` di cabang `ag/002-gabung-rilis` (belum di-push; putaran 1 `dfe7dda`). Kalau Claude menggabungkannya ke `dreinst/greenbox-tahap2` dengan fast-forward, hash tetap `0f23686`; kalau tidak, pakai hash hasil gabung |
| Rilis yang tayang | `/root/greenbox-admin/AKTIF` berisi `ef6946a` |
| Migrasi baru sejak `ef6946a` | 4: `20261127100000_template_posisi_kas`, `20261127100100_template_ambil_laci`, `20261127100200_template_serah_terima`, `20261127100300_template_waste_menu` (`git diff --name-only ef6946a HEAD -- sistem/prisma/migrations`). `9b62353` tanpa migrasi |
| Isi migrasi | Izin `kas.posisi` dan `stok.waste` per peran. Kolom baru di `shift_cash_move` (`taken_by`, `taken_by_name`, `must_return`, `return_of_id`). Tabel baru `shift_handover` dan `menu_waste`. Akun `1-1900 Piutang Pengambilan Laci` dan `6-1800 Beban Waste Menu` beserta kunci pemetaan `laci_pinjam` dan `beban_waste`. Alasan stok "Pecah". Semuanya aditif dan memakai `ON CONFLICT DO NOTHING` |
| Skrip sesudah migrasi | `db:setup` (migrate deploy dan seed) seperti CATATAN. `jurnal:bentuk-ulang` tidak wajib untuk membentuk data (tidak ada dokumen lama yang butuh jurnal baru dari fitur ini), tetapi tetap dijalankan sebagai pemeriksa "cocok" sesuai CATATAN. Di replika uji (`greenbox_agy_002_e2e`) hasilnya: persediaan, piutang, hutang `cocok`, rc=0 |
| Image mundur | `greenbox-admin:ef6946a` (jangan dihapus). Kode saja: `./jalankan-app.sh ef6946a`. Karena rilis ini membawa migrasi, rollback penuh berarti pulihkan dump yang dibuat `cadangan.sh` tepat sebelum `db:setup`, lalu `./jalankan-app.sh ef6946a` |
| Langkah CATATAN yang berlaku | (1) `mkdir rilis/$H` dan `git archive HEAD sistem src/data.ts public/img \| ssh ... tar -x` terpisah dari build. (2) Di VPS: `docker build -f sistem/Dockerfile -t greenbox-admin:$H .` dan target `alat`, pantau `free -m`. (3) `./cadangan.sh` wajib. (4) `./alat.sh $H npm run -s db:setup`. (5) `./alat.sh $H npm run -s jurnal:bentuk-ulang` harus "cocok". (6) `./jalankan-app.sh $H`. Jangan jalankan `seed:contoh` atau `impor:*`. Folder `rilis/$H` harus baru (jangan ekstrak ke folder lama) |
| Yang tidak berubah | `Dockerfile`, `package.json`, `package-lock.json` sama dengan `ef6946a` (tanpa paket baru), jadi cek modul biner di Dockerfile tidak terpengaruh |
| Izin pengguna sesudah rilis | Owner, Superadmin, Finance Lihat Posisi Kas; Owner, Superadmin, Admin Lihat, Tambah, Posting Waste Menu; Kasir Lihat dan Tambah; Finance tanpa Waste |

## Putaran 2

Status: SELESAI | Tanggal: 27 November 2026 | Cabang: `ag/002-gabung-rilis` | Commit terakhir: `0f23686` (sudah di-push: tidak)

### Jawaban temuan
1. Diperbaiki. Keempat `migration.sql` template dikembalikan persis ke isi `863376c` dengan `git checkout 863376c -- sistem/prisma/migrations`, lalu di-commit di `0f23686`. Komentar baris pertama di berkas itu kini memakai nomor lama (164 sampai 167), sedangkan butir di KONTRAK 166 sampai 169. Itu disengaja demi checksum.

### Bukti
| Cek | Hasil |
|---|---|
| `git diff --stat 863376c HEAD -- sistem/prisma/migrations` | kosong |
| `npx prisma validate` | `The schema at prisma/schema.prisma is valid` |
| `lockf -k /tmp/greenbox-berat.lock npm test` | `ℹ tests 340`, `ℹ pass 340`, `ℹ fail 0`, `rc=0` |
| Penulis `0f23686` | `dreinst <asteinec@gmail.com>`, tanpa atribusi AI |

Uji klik penuh tidak diulang sesuai perintah Claude. Hash di Catatan rilis diperbarui ke `0f23686`.
