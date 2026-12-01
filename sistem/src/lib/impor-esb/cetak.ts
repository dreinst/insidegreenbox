// Keluaran teks impor master ESB dan lembar opname (tugas 007, KONTRAK 11 butir 170). Nama pemasok, kontak, alamat,
// dan rekening tidak pernah dicetak; pemasok hanya disebut dengan kode dan jumlahnya.
import { realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve, sep } from 'node:path'
import type { DataEsb } from './baca'
import { kunciNama, type Lewat, type Rencana } from './rencana'
import type { HasilTerapkan } from './terapkan'

const rp = (n: bigint | null) => (n === null ? '-' : `Rp ${n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`)
const daftar = (judul: string, isi: Lewat[]) => (isi.length ? [`  ${judul}:`, ...isi.map((x) => `    - ${x.nama}: ${x.alasan}`)] : [])
const ringkas = (nama: string, baru: number, diperbarui: number | null, dilewati: number, gagal: number | null) =>
  `${nama}: ${baru} baru${diperbarui === null ? '' : `, ${diperbarui} diperbarui`}, ${dilewati} dilewati${gagal === null ? '' : `, ${gagal} gagal`}`

export function cetakRencana(r: Rencana): string {
  const s = r.sumber
  const c = r.catatan
  const baris: string[] = [
    `Sumber ESB: ${s.satuan} satuan, ${s.bahan} bahan, ${s.formula} formula berbaris (${s.barisFormula} baris bahan), ${s.menu} menu (${s.menuAktif} aktif), ${s.paket} paket (${s.paketDuaIsi} paket makanan dan minuman), ${s.pemasok} pemasok.`,
    '',
    'Rencana per jenis data:',
    ringkas('Satuan', r.satuan.baru.length, null, r.satuan.dilewati.length, null),
    ...daftar('Dilewati (dipakai ulang)', r.satuan.dilewati),
    ringkas('Kategori produk', r.kategoriProduk.baru.length, null, r.kategoriProduk.dilewati.length, null),
    ringkas('Produk', r.produk.baru.length, 0, r.produk.dilewati.length, r.produk.gagal.length) + (r.produk.konversiNonaktif ? ` (${r.produk.konversiNonaktif} konversi satuan nonaktif di ESB tidak dibawa)` : ''),
    ...daftar('Dilewati', r.produk.dilewati.slice(0, 10)),
    ...(r.produk.dilewati.length > 10 ? [`    (dan ${r.produk.dilewati.length - 10} lainnya dengan alasan yang sama)`] : []),
    ...daftar('Gagal', r.produk.gagal),
    ringkas('Resep (BOM)', r.resep.baru.length, 0, r.resep.dilewati.length, r.resep.gagal.length) +
      ` (baru: ${r.resep.baru.filter((b) => b.kind === 'menu').length} menu, ${r.resep.baru.filter((b) => b.kind === 'assembly').length} assembly)`,
    ...daftar('Dilewati', r.resep.dilewati.slice(0, 10)),
    ...(r.resep.dilewati.length > 10 ? [`    (dan ${r.resep.dilewati.length - 10} lainnya dengan alasan yang sama)`] : []),
    ...daftar('Gagal', r.resep.gagal),
    ringkas('Kategori menu', r.kategoriMenu.baru.length, null, r.kategoriMenu.dilewati.length, null) + (r.kategoriMenu.baru.length ? ` (baru: ${r.kategoriMenu.baru.map((k) => k.name).join(', ')})` : ''),
    ringkas('Menu', r.menu.baru.length, r.menu.diperbarui.length, r.menu.dilewati.length, r.menu.gagal.length) +
      ` (baru: ${r.menu.baru.filter((m) => m.active).length} aktif, ${r.menu.baru.filter((m) => !m.active).length} nonaktif, ${r.menu.baru.filter((m) => m.resep).length} dengan resep)`,
    ...(r.menu.diperbarui.length
      ? [
          '  Diperbarui:',
          ...r.menu.diperbarui.map(
            (u) =>
              `    - ${u.name}: harga ${u.hargaLama === u.hargaBaru ? `tetap ${rp(u.hargaBaru)}` : `${rp(u.hargaLama)} menjadi ${rp(u.hargaBaru)}`}${u.resepBaru !== u.resepLama ? `, resep ${u.resepLama ?? '(tanpa resep)'} menjadi ${u.resepBaru}` : ''}`,
          ),
        ]
      : []),
    ...daftar('Dilewati', r.menu.dilewati),
    ...daftar('Gagal', r.menu.gagal),
    ringkas('Paket set', r.paket.baru.length, 0, r.paket.dilewati.length, r.paket.gagal.length),
    ...(r.paket.baru.length ? ['  Baru:', ...r.paket.baru.map((p) => `    - ${p.name}: ${p.utama} dan ${p.minuman}, harga paket ${rp(p.price)}, harga normal ${rp(p.normalPrice)}`)] : []),
    ...daftar('Dilewati', r.paket.dilewati),
    ...daftar('Gagal', r.paket.gagal),
    ringkas('Pemasok', r.pemasok.baru.length, 0, r.pemasok.dilewati.length, 0) + (r.pemasok.baru.length ? ` (kode ${r.pemasok.baru[0].code} sampai ${r.pemasok.baru.at(-1)!.code})` : ''),
    ...daftar('Dilewati', r.pemasok.dilewati),
    'Tidak diimpor: bagan akun, metode bayar, promo, pengguna, stok, nilai persediaan, transaksi, harga pokok.',
    '',
    'Catatan untuk keputusan:',
    `  Menu admin lama yang tidak ada di ESB (${c.menuLamaTanpaEsb.length}, tidak diubah): ${c.menuLamaTanpaEsb.join(', ') || '-'}`,
    `  Resep menu ESB yang tidak dipakai menu mana pun (${c.resepTanpaMenu.length}, tetap diimpor tanpa menu): ${c.resepTanpaMenu.join(', ') || '-'}`,
    `  Metode bayar ESB tanpa padanan (${c.metodeTanpaPadanan.length}): ${c.metodeTanpaPadanan.join(', ') || '-'}`,
    `  Paket pilihan susu yang tidak diimpor (${c.pilihanSusu.length}): ${c.pilihanSusu.join('; ') || '-'}`,
    `  Menu dengan harga TAKEAWAY atau ESB ORDER berbeda dari DINE IN (${c.hargaBeda.length}, hanya DINE IN yang diimpor):`,
    ...c.hargaBeda.map((h) => `    - ${h.nama}: DINE IN ${rp(h.dineIn)}, TAKEAWAY ${rp(h.takeaway)}${h.esbOrder !== null ? `, ESB ORDER ${rp(h.esbOrder)}` : ''}`),
  ]
  return baris.join('\n')
}

export function cetakHasil(h: HasilTerapkan): string {
  return [
    'Diterapkan (satu transaksi per jenis):',
    ...Object.entries(h).map(([jenis, x]) => `  ${jenis}: ${x.baru} baru, ${x.diperbarui} diperbarui`),
  ].join('\n')
}

// Lembar opname hanya boleh ditulis ke folder sementara (/tmp atau folder sementara sistem).
export function pathLembarSah(berkas: string) {
  const tujuan = resolve(berkas)
  const folder = (() => {
    try {
      return realpathSync(dirname(tujuan))
    } catch {
      return null
    }
  })()
  if (!folder) return null
  const izin = ['/tmp', tmpdir()].flatMap((d) => {
    try {
      return [realpathSync(d)]
    } catch {
      return []
    }
  })
  return izin.some((d) => folder === d || folder.startsWith(d + sep)) ? resolve(folder, tujuan.split(sep).at(-1)!) : null
}

export const sel = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

// CSV pembanding untuk opname fisik di hari pindah: semua produk ESB, satuan dasarnya, dan qty buku ESB (jumlah semua
// lokasi di posisi-stok.json, desimal memakai titik). Produk yang tidak ada di posisi stok ESB diberi qty kosong.
export function susunLembarOpname(data: DataEsb): string {
  const stok = new Map(data.posisiStok.map((s) => [kunciNama(s.nama), s]))
  const baris = data.produk.map((p) => {
    const s = stok.get(kunciNama(p.nama))
    const dasar = p.satuan.find((x) => x.dasar)?.nama ?? s?.satuan ?? ''
    return [p.nama, dasar, s ? s.qty.toFixed() : ''].map(sel).join(',')
  })
  return ['produk,satuan_dasar,qty_esb', ...baris].join('\n') + '\n'
}

export function tulisLembarOpname(data: DataEsb, berkas: string) {
  const tujuan = pathLembarSah(berkas)
  if (!tujuan) throw new Error('Lembar opname hanya boleh ditulis ke /tmp atau folder sementara sistem, dan foldernya harus sudah ada.')
  writeFileSync(tujuan, susunLembarOpname(data))
  return { tujuan, jumlah: data.produk.length }
}
