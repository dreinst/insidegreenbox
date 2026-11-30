// Harga pokok awal dari salinan ESB (tugas 013, KONTRAK 11 butir 180 dan 181). susunHargaAwal adalah fungsi murni yang
// menyusun usulan harga per satuan dasar produk sistem. Usulan ditulis ke CSV di luar repo untuk dicek pemilik, lalu
// CSV itu dibaca lagi untuk mengisi product.last_cost. Harga tidak pernah dicetak, hanya jumlah dan nama produk.
import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { GalatAturan } from '../aksi'
import { catatAudit, type Konteks } from '../audit'
import type { Db, DbAtauTx } from '../db'
import { Desimal, keHarga } from '../stok/angka'
import type { FormulaEsb, NilaiEsb, ProdukEsb, QtyNilai } from './baca'
import { sel } from './cetak'
import { faktorEsb, kanonSatuan, kunciNama, kunciSatuan, pencocokProduk, satuanDasarEsb, susunResep, type ProdukPakai } from './rencana'

// ===== Susun usulan =====

export type ProdukSistem = { code: string; name: string; kind: string; satuanDasar: string }
export type BarisHarga = { kode: string; produk: string; jenis: string; satuanDasar: string; akhir: Desimal | null; beli: Desimal | null; usulan: Desimal | null; sumber: string; catatan: string }
export type HasilSusun = { baris: BarisHarga[]; faktor: string[]; nilaiTanpaProduk: string[]; sistemTanpaEsb: string[] }

const MANUAL = 'ISI MANUAL'
const CEK = 'CEK: harga akhir dan harga beli jauh'
export const BATAS_JAUH = { bawah: '0.67', atas: '1.5' }

export async function bacaProdukSistem(db: Db): Promise<ProdukSistem[]> {
  const p = await db.product.findMany({ select: { code: true, name: true, kind: true, baseUnit: { select: { name: true } } }, orderBy: { id: 'asc' } })
  return p.map((x) => ({ code: x.code, name: x.name, kind: x.kind, satuanDasar: x.baseUnit.name }))
}

// Harga per satuan dasar. Hanya dari qty dan nilai yang sama-sama plus: dua angka minus juga menghasilkan bagi yang plus,
// tetapi itu saldo minus ESB. Hasil yang menjadi 0 pada 4 desimal tidak dipakai.
function hargaDari({ qty, nilai }: QtyNilai, faktor: Desimal) {
  if (!qty.gt(0) || !nilai.gt(0)) return null
  const h = nilai.div(qty).div(faktor)
  return keHarga(h).gt(0) ? h : null
}

// Isi 1 satuan laporan ESB dalam satuan dasar sistem, lewat tabel satuan produk ESB. Null bila salah satunya tidak ada.
function faktorKeSistem(p: ProdukEsb, satuanLaporan: string, satuanSistem: string) {
  const laporan = faktorEsb(p, satuanLaporan)
  const dasar = p.satuan.find((s) => kanonSatuan(s.nama) === kanonSatuan(satuanSistem))?.faktor
  return laporan?.gt(0) && dasar?.gt(0) ? laporan.div(dasar) : null
}

function barisDasar(p: ProdukEsb, s: ProdukSistem, n: NilaiEsb | undefined, faktorLain: string[]): BarisHarga {
  const b: BarisHarga = { kode: s.code, produk: s.name, jenis: s.kind, satuanDasar: s.satuanDasar, akhir: null, beli: null, usulan: null, sumber: '', catatan: MANUAL }
  if (!n) return b
  const faktor = faktorKeSistem(p, n.satuan, s.satuanDasar)
  if (!faktor) return { ...b, catatan: `${MANUAL}: satuan ${n.satuan} di ESB tidak bisa dihitung ke ${s.satuanDasar}` }
  const akhir = hargaDari(n.akhir, faktor)
  const beli = hargaDari(n.beli, faktor)
  const jauh = akhir !== null && beli !== null && (akhir.lt(beli.mul(BATAS_JAUH.bawah)) || akhir.gt(beli.mul(BATAS_JAUH.atas)))
  const calon: [Desimal | null, string][] = [
    [jauh ? null : akhir, 'harga akhir November'],
    [beli, 'pembelian November'],
    [hargaDari(n.produksi, faktor), 'hasil produksi November'],
    [hargaDari(n.awal, faktor), 'saldo 31 Oktober'],
  ]
  const [harga, sumber] = calon.find(([h]) => h !== null) ?? [null, '']
  const catatan = [jauh ? CEK : '', harga ? '' : MANUAL]
  if (!faktor.eq(1)) {
    const isi = `1 ${n.satuan} = ${faktor.toFixed()} ${s.satuanDasar}`
    faktorLain.push(`${s.name}: ${isi}`)
    catatan.push(`faktor satuan: ${isi}`)
  }
  return { ...b, akhir: akhir && keHarga(akhir), beli: beli && keHarga(beli), usulan: harga && keHarga(harga), sumber, catatan: catatan.filter(Boolean).join('; ') }
}

// Mengisi WIP yang belum berharga dari resep assembly, bahan yang juga WIP dihitung dulu. Resep melingkar ditolak, jadi
// WIP di lingkaran itu dan semua yang memakainya tetap kosong.
function isiDariResep(baris: BarisHarga[], resep: Map<string, ReturnType<typeof susunResep>>) {
  const perNama = new Map(baris.map((b) => [b.produk, b]))
  const selesai = new Set<BarisHarga>()
  const hitung = (b: BarisHarga, jalur: string[]) => {
    if (b.usulan || b.jenis !== 'setengah_jadi' || selesai.has(b)) return
    const kosongkan = (alasan: string) => {
      b.catatan = `${MANUAL}: ${alasan}`
      selesai.add(b)
    }
    const r = resep.get(b.produk)
    if (!r) return kosongkan('tidak ada resep assembly')
    if ('alasan' in r) return kosongkan(r.alasan)
    const rantai = [...jalur, b.produk]
    const bahan = r.baris.map((l) => ({ qty: l.qty, b: perNama.get(l.produk)! }))
    for (const x of bahan) {
      const i = rantai.indexOf(x.b.produk)
      if (i >= 0) return kosongkan(`resep melingkar (${[...rantai.slice(i), x.b.produk].join(' > ')})`)
      hitung(x.b, rantai)
    }
    const kurang = bahan.filter((x) => !x.b.usulan).map((x) => x.b.produk)
    if (kurang.length) return kosongkan(`bahan tanpa harga (${kurang.join(', ')})`)
    const harga = keHarga(bahan.reduce((n, x) => n.add(x.qty.mul(x.b.usulan!)), new Desimal(0)).div(r.outputQty))
    if (!harga.gt(0)) return kosongkan('hasil hitungan resep 0')
    b.usulan = harga
    b.sumber = 'dihitung dari resep'
    b.catatan = b.catatan.split('; ').filter((c) => c !== MANUAL).join('; ')
  }
  for (const b of baris) hitung(b, [])
}

export function susunHargaAwal(data: { produk: ProdukEsb[]; formula: FormulaEsb[]; nilai: NilaiEsb[] }, sistem: ProdukSistem[]): HasilSusun {
  const nilai = new Map(data.nilai.map((n) => [kunciNama(n.nama), n]))
  if (nilai.size !== data.nilai.length) throw new Error('Ada produk yang muncul lebih dari sekali di nilai persediaan ESB.')
  const cocokkan = pencocokProduk(sistem)
  const pasangan = data.produk.map((p) => ({ p, s: cocokkan(p).ada }))
  const belum = pasangan.filter((x) => !x.s).map((x) => x.p.nama)
  if (belum.length) throw new Error(`${belum.length} produk ESB belum ada di basis data (${belum.slice(0, 5).join(', ')}${belum.length > 5 ? ', dan lainnya' : ''}). Jalankan impor:esb dulu.`)
  const terpakai = new Set(pasangan.map((x) => x.s!.code))
  if (terpakai.size !== pasangan.length) throw new Error('Ada dua produk ESB yang cocok dengan satu produk sistem.')

  const faktor: string[] = []
  const pakai = new Map<string, ProdukPakai>()
  const gagal = new Map<string, string>()
  const baris = pasangan.map(({ p, s }) => {
    const dasar = satuanDasarEsb(p)
    // Syarat yang sama dengan impor resep: qty resep dalam satuan dasar ESB hanya sah bila satuan dasarnya sama.
    if (dasar && kanonSatuan(dasar) === kanonSatuan(s!.satuanDasar)) pakai.set(kunciNama(p.nama), { nama: s!.name, satuanDasar: s!.satuanDasar, esb: p })
    else gagal.set(kunciNama(p.nama), `satuan dasarnya ${s!.satuanDasar}, di ESB ${dasar ?? 'tidak jelas'}`)
    return barisDasar(p, s!, nilai.get(kunciNama(p.nama)), faktor)
  })
  const resep = new Map<string, ReturnType<typeof susunResep>>()
  for (const f of data.formula) {
    const hasil = f.tipe === 'Assembly' ? pakai.get(kunciNama(f.produkHasil)) : undefined
    if (hasil && !resep.has(hasil.nama)) resep.set(hasil.nama, susunResep(f, pakai, gagal))
  }
  isiDariResep(baris, resep)

  const namaEsb = new Set(data.produk.map((p) => kunciNama(p.nama)))
  return {
    baris,
    faktor,
    nilaiTanpaProduk: data.nilai.filter((n) => !namaEsb.has(kunciNama(n.nama))).map((n) => n.nama),
    sistemTanpaEsb: sistem.filter((s) => !terpakai.has(s.code)).map((s) => s.name),
  }
}

export function cetakSusun(h: HasilSusun, tujuan: string) {
  const perSumber = new Map<string, number>()
  for (const b of h.baris) if (b.usulan) perSumber.set(b.sumber, (perSumber.get(b.sumber) ?? 0) + 1)
  const cek = h.baris.filter((b) => b.catatan.startsWith('CEK'))
  const manual = h.baris.filter((b) => !b.usulan)
  return [
    `${h.baris.length} produk ditulis ke ${tujuan} (izin 600). Basis data tidak diubah.`,
    'Usulan harga per sumber:',
    ...[...perSumber].map(([s, n]) => `  ${s}: ${n}`),
    `CEK: ${cek.length}${cek.length ? ` (${cek.map((b) => b.produk).join(', ')})` : ''}`,
    `ISI MANUAL: ${manual.length}`,
    ...manual.map((b) => `  - ${b.produk}${b.catatan === MANUAL ? '' : b.catatan.slice(MANUAL.length)}`),
    `Faktor satuan selain 1: ${h.faktor.length}`,
    ...h.faktor.map((f) => `  - ${f}`),
    `Baris nilai persediaan ESB tanpa produk: ${h.nilaiTanpaProduk.length}${h.nilaiTanpaProduk.length ? ` (${h.nilaiTanpaProduk.join(', ')})` : ''}`,
    `Produk sistem yang tidak ada di ESB dan tidak masuk CSV: ${h.sistemTanpaEsb.length}${h.sistemTanpaEsb.length ? ` (${h.sistemTanpaEsb.join(', ')})` : ''}`,
  ].join('\n')
}

// ===== Berkas CSV =====

const KOLOM = ['kode', 'produk', 'jenis', 'satuan_dasar', 'harga_akhir_esb', 'harga_beli_nov', 'harga_usulan', 'sumber', 'catatan']

export const hargaCsv = (isi: string[]) => isi.map(sel).join(',')

// Tujuan harus di luar repo git mana pun dan di luar folder aplikasi, karena isinya harga asli.
function pathLuarRepo(berkas: string) {
  const tujuan = resolve(berkas)
  let folder: string
  try {
    folder = realpathSync(dirname(tujuan))
  } catch {
    throw new Error('Folder tujuan CSV belum ada.')
  }
  const aplikasi = realpathSync(process.cwd())
  let diRepo = folder === aplikasi || folder.startsWith(aplikasi + sep)
  for (let d = folder; !diRepo; d = dirname(d)) {
    diRepo = existsSync(join(d, '.git'))
    if (dirname(d) === d) break
  }
  if (diRepo) throw new Error('CSV harga hanya boleh ditulis di luar repo.')
  return join(folder, tujuan.split(sep).at(-1)!)
}

// Harga ditulis 4 desimal dengan titik, supaya tidak berpola ribuan. Berkas yang sudah ada tidak ditimpa, karena bisa
// berisi harga yang sudah diperbaiki pemilik.
export function tulisCsvHarga(baris: BarisHarga[], berkas: string) {
  const tujuan = pathLuarRepo(berkas)
  const h = (x: Desimal | null) => x?.toFixed(4) ?? ''
  const isi = [KOLOM, ...baris.map((b) => [b.kode, b.produk, b.jenis, b.satuanDasar, h(b.akhir), h(b.beli), h(b.usulan), b.sumber, b.catatan])]
  try {
    writeFileSync(tujuan, isi.map(hargaCsv).join('\n') + '\n', { flag: 'wx', mode: 0o600 })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Berkas tujuan sudah ada dan tidak ditimpa. Pakai nama lain.')
    throw e
  }
  return tujuan
}

// Pembaca CSV: pemisah koma, atau titik koma bila baris judulnya memakai titik koma (hasil simpan Excel Indonesia).
export function uraikanCsv(teks: string): string[][] {
  const t = teks.replace(/^﻿/, '')
  const pisah = t.split('\n', 1)[0].includes(';') ? ';' : ','
  const hasil: string[][] = []
  let baris: string[] = []
  let isi = ''
  let kutip = false
  const tutup = () => {
    baris.push(isi)
    if (baris.some((x) => x.trim())) hasil.push(baris)
    baris = []
    isi = ''
  }
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (kutip) {
      if (c !== '"') isi += c
      else if (t[i + 1] === '"') isi += t[i++]
      else kutip = false
    } else if (c === '"') kutip = true
    else if (c === pisah) {
      baris.push(isi)
      isi = ''
    } else if (c === '\n') tutup()
    else if (c !== '\r') isi += c
  }
  if (kutip) throw new GalatAturan('Tanda kutip di CSV tidak ditutup.')
  tutup()
  return hasil
}

// Satu sel harga. Desimal boleh titik atau koma, tanpa pemisah ribuan. Pola seperti "1.250" atau "12,543" ditolak karena
// bisa berarti ribuan atau pecahan (alasan yang sama dengan butir 139). Isi sel tidak dikutip di pesan.
export function bacaSelHarga(teks: string): { harga: Desimal | null } | { galat: string } {
  const t = teks.trim()
  if (!t) return { harga: null }
  if (!/^-?\d+([.,]\d+)?$/.test(t)) return { galat: 'harga tidak terbaca, tulis angka tanpa pemisah ribuan' }
  if (t.startsWith('-')) return { galat: 'harga minus' }
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(t)) return { galat: 'harga rancu antara ribuan dan pecahan, tulis tanpa pemisah ribuan atau dengan 4 angka di belakang koma' }
  const harga = new Desimal(t.replace(',', '.'))
  if (harga.decimalPlaces() > 4) return { galat: 'harga paling banyak 4 angka di belakang koma' }
  if (harga.isZero()) return { galat: 'harga harus lebih dari 0, kosongkan sel bila belum ada harga' }
  if (harga.gt(10_000_000)) return { galat: 'harga paling besar 10000000 per satuan' }
  return { harga }
}

// ===== Baca dan terapkan =====

export type UbahHarga = { id: number; kode: string; nama: string; lama: Desimal; baru: Desimal }
export type RencanaHarga = { galat: string[]; ubah: UbahHarga[]; tetap: number; kosong: string[]; dilewati: string[] }

export async function rencanaHarga(db: DbAtauTx, teks: string): Promise<RencanaHarga> {
  const r: RencanaHarga = { galat: [], ubah: [], tetap: 0, kosong: [], dilewati: [] }
  let isi: string[][]
  try {
    isi = uraikanCsv(teks)
  } catch (e) {
    if (!(e instanceof GalatAturan)) throw e
    return { ...r, galat: [e.message] }
  }
  const kepala = (isi[0] ?? []).map((x) => x.trim().toLowerCase())
  const letak = { kode: kepala.indexOf('kode'), satuan: kepala.indexOf('satuan_dasar'), harga: kepala.indexOf('harga_usulan') }
  for (const [nama, i] of [['kode', letak.kode], ['satuan_dasar', letak.satuan], ['harga_usulan', letak.harga]] as const) {
    if (i < 0 || kepala.indexOf(nama, i + 1) >= 0) r.galat.push(`kolom ${nama} harus ada tepat satu`)
  }
  if (!r.galat.length && isi.length < 2) r.galat.push('CSV tidak berisi baris produk')
  if (r.galat.length) return r

  const produk = new Map((await db.product.findMany({ select: { id: true, code: true, name: true, lastCost: true, baseUnit: { select: { name: true } } } })).map((p) => [p.code, p]))
  const bergerak = new Set((await db.stockLedger.findMany({ distinct: ['productId'], select: { productId: true } })).map((g) => g.productId))
  const sudah = new Set<string>()
  for (const [i, b] of isi.slice(1).entries()) {
    const tolak = (alasan: string) => r.galat.push(`data ke-${i + 1}: ${alasan}`)
    // Harga "12,5" tanpa kutip di CSV berpemisah koma akan terbelah, jadi jumlah kolom yang berbeda ditolak.
    if (b.length !== kepala.length) {
      tolak(`jumlah kolom ${b.length}, seharusnya ${kepala.length}`)
      continue
    }
    const kode = b[letak.kode].trim()
    if (!kode) {
      tolak('kode kosong')
      continue
    }
    if (sudah.has(kode)) tolak(`kode ${kode} lebih dari sekali`)
    sudah.add(kode)
    const p = produk.get(kode)
    if (!p) {
      tolak(`kode ${kode} tidak ada di basis data`)
      continue
    }
    if (kunciSatuan(b[letak.satuan]) !== kunciSatuan(p.baseUnit.name)) tolak(`satuan dasar ${kode} di CSV berbeda dari sistem (${p.baseUnit.name})`)
    const h = bacaSelHarga(b[letak.harga])
    if ('galat' in h) tolak(`${kode}, ${h.galat}`)
    else if (!h.harga) r.kosong.push(p.name)
    else if (bergerak.has(p.id)) r.dilewati.push(p.name)
    else if (p.lastCost.eq(h.harga)) r.tetap++
    else r.ubah.push({ id: p.id, kode, nama: p.name, lama: p.lastCost, baru: h.harga })
  }
  return r
}

export const KONTEKS_HARGA_AWAL: Konteks = { userId: null, actorName: 'harga awal', ip: 'lokal', userAgent: 'harga-awal' }

// Rencana dihitung ulang di dalam transaksi sesudah semua baris produk dikunci. Gerak stok pertama sebuah produk
// mengambil kunci asing ke baris produknya, jadi gerak yang sedang berjalan selesai dulu dan ikut terbaca.
export async function terapkanHarga(db: Db, teks: string, k = KONTEKS_HARGA_AWAL): Promise<RencanaHarga> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM product ORDER BY id FOR UPDATE`
      const r = await rencanaHarga(tx, teks)
      if (r.galat.length) throw new GalatAturan(`Tidak ada harga yang ditulis. ${r.galat.join('; ')}`)
      if (!r.ubah.length) return r
      for (const u of r.ubah) await tx.product.update({ where: { id: u.id }, data: { lastCost: u.baru } })
      await catatAudit(tx, k, {
        action: 'harga.awal',
        docType: 'product',
        summary: `Mengisi harga pokok awal ${r.ubah.length} produk (${r.tetap} sudah sama, ${r.kosong.length} kosong, ${r.dilewati.length} dilewati karena sudah punya gerak stok)`,
        before: Object.fromEntries(r.ubah.map((u) => [u.kode, u.lama])),
        after: Object.fromEntries(r.ubah.map((u) => [u.kode, u.baru])),
      })
      return r
    },
    { timeout: 60_000, maxWait: 20_000 },
  )
}

export function cetakRencanaHarga(r: RencanaHarga) {
  const daftar = (judul: string, nama: string[]) => [`${judul}: ${nama.length}`, ...nama.map((n) => `  - ${n}`)]
  const baru = r.ubah.filter((u) => u.lama.isZero())
  return [
    ...(r.galat.length ? daftar('Galat (tidak ada harga yang ditulis)', r.galat) : []),
    `Harga berubah: ${r.ubah.length} (${baru.length} diisi pertama kali, ${r.ubah.length - baru.length} diganti)`,
    ...r.ubah.map((u) => `  - ${u.kode} ${u.nama}: ${u.lama.isZero() ? 'diisi' : 'diganti'}`),
    `Harga sudah sama: ${r.tetap}`,
    ...daftar('Sel kosong, tidak diubah', r.kosong),
    ...daftar('Dilewati karena sudah punya gerak stok', r.dilewati),
  ].join('\n')
}
