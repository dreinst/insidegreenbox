// Harga pokok awal dari salinan ESB (tugas 013, KONTRAK 11 butir 180 dan 181). susunHargaAwal adalah fungsi murni yang
// menyusun usulan harga per satuan dasar produk sistem. Usulan ditulis ke CSV di luar repo untuk dicek dan dilengkapi
// pemilik di kolom harga_manual, lalu CSV itu dibaca lagi untuk mengisi product.last_cost. WIP dihitung dari resep
// assembly sistem dengan fungsi yang sama saat menyusun dan saat membaca. Harga tidak pernah dicetak.
import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { GalatAturan } from '../aksi'
import { catatAudit, type Konteks } from '../audit'
import type { Db, DbAtauTx } from '../db'
import { Desimal, des, keHarga } from '../stok/angka'
import { produkBergerak } from '../stok/gerak-berlaku'
import type { FormulaEsb, NilaiEsb, ProdukEsb, QtyNilai } from './baca'
import { sel } from './cetak'
import { faktorEsb, kanonSatuan, kunciNama, kunciSatuan, pencocokProduk } from './rencana'

// ===== WIP dari resep =====

// Resep assembly aktif per kode produk hasil. Qty bahan dalam satuan dasar bahan, hasil dalam satuan dasar produk.
export type ResepWip = { hasil: Desimal; tambahan: bigint; bahan: { kode: string; qty: Desimal }[] }
export type ResepSistem = Map<string, ResepWip>

export async function bacaResepSistem(db: DbAtauTx): Promise<ResepSistem> {
  const p = await db.product.findMany({
    where: { kind: 'setengah_jadi', bom: { is: { kind: 'assembly', active: true } } },
    select: { code: true, bom: { select: { outputQty: true, extraCost: true, bomLines: { select: { qty: true, product: { select: { code: true } } }, orderBy: { id: 'asc' } } } } },
  })
  return new Map(p.map((x) => [x.code, { hasil: des(x.bom!.outputQty), tambahan: x.bom!.extraCost, bahan: x.bom!.bomLines.map((l) => ({ kode: l.product.code, qty: des(l.qty) })) }]))
}

// manual menang atas semuanya. dasar adalah harga dari sumber selain resep, dipakai bila resepnya tidak bisa dihitung.
export type HargaDasar = { kode: string; nama: string; manual: Desimal | null; dasar: Desimal | null }
export type HasilResep = { harga: Desimal } | { alasan: string }

// Harga tiap produk yang punya resep, dihitung bertingkat dari harga akhir bahannya: manual, lalu hasil resep, lalu
// dasar. Anggota lingkaran ditentukan dari bentuk resepnya, jadi hasilnya tidak bergantung pada urutan baris. Produk
// berharga manual memutus lingkaran.
export function hitungWip(baris: HargaDasar[], resep: ResepSistem): Map<string, HasilResep> {
  const per = new Map(baris.map((b) => [b.kode, b]))
  const nama = (kode: string) => per.get(kode)?.nama ?? kode
  const jalurPulang = (asal: string, kini: string, sudah: Set<string>): string[] | null => {
    for (const b of resep.get(kini)?.bahan ?? []) {
      if (b.kode === asal) return [kini, asal]
      if (sudah.has(b.kode) || per.get(b.kode)?.manual) continue
      sudah.add(b.kode)
      const lanjut = jalurPulang(asal, b.kode, sudah)
      if (lanjut) return [kini, ...lanjut]
    }
    return null
  }
  const hasil = new Map<string, HasilResep>()
  const hargaAkhir = (kode: string): Desimal | null => {
    const b = per.get(kode)
    if (b?.manual) return b.manual
    const r = b && resep.has(kode) ? hitung(kode) : null
    return r && 'harga' in r ? r.harga : (b?.dasar ?? null)
  }
  const dariResep = (kode: string, r: ResepWip): HasilResep => {
    const lingkaran = per.get(kode)!.manual ? null : jalurPulang(kode, kode, new Set())
    if (lingkaran) return { alasan: `resep melingkar: ${lingkaran.map(nama).join(' > ')}` }
    if (!r.bahan.length || !r.hasil.gt(0)) return { alasan: 'resep tanpa bahan atau tanpa hasil' }
    const bahan = r.bahan.map((x) => ({ ...x, harga: hargaAkhir(x.kode) }))
    const kurang = bahan.filter((x) => !x.harga)
    if (kurang.length) return { alasan: `bahan tanpa harga: ${kurang.map((x) => nama(x.kode)).join(', ')}` }
    const harga = keHarga(bahan.reduce((n, x) => n.add(x.qty.mul(x.harga!)), des(r.tambahan)).div(r.hasil))
    return harga.gt(0) ? { harga } : { alasan: 'hasil hitungan resep 0' }
  }
  const hitung = (kode: string): HasilResep => {
    const ada = hasil.get(kode)
    if (ada) return ada
    const h = dariResep(kode, resep.get(kode)!)
    hasil.set(kode, h)
    return h
  }
  for (const b of baris) if (resep.has(b.kode)) hitung(b.kode)
  return hasil
}

// ===== Susun usulan =====

export type ProdukSistem = { code: string; name: string; kind: string; satuanDasar: string }
export type BarisHarga = {
  kode: string
  produk: string
  jenis: string
  satuanDasar: string
  akhir: Desimal | null
  beli: Desimal | null
  oktober: Desimal | null
  biayaResep: Desimal | null
  usulan: Desimal | null
  manual: Desimal | null
  sumber: string
  catatan: string
}
export type HasilSusun = { baris: BarisHarga[]; faktor: string[]; nilaiTanpaProduk: string[]; sistemTanpaEsb: string[] }

export const SUMBER_RESEP = 'dihitung dari resep'
const MANUAL = 'ISI MANUAL'
const BATAS_JAUH = { bawah: '0.67', atas: '1.5' }
const jauhDari = (harga: Desimal, pembanding: Desimal) => harga.lt(pembanding.mul(BATAS_JAUH.bawah)) || harga.gt(pembanding.mul(BATAS_JAUH.atas))

export async function bacaProdukSistem(db: Db): Promise<ProdukSistem[]> {
  const p = await db.product.findMany({ select: { code: true, name: true, kind: true, baseUnit: { select: { name: true } } }, orderBy: { id: 'asc' } })
  return p.map((x) => ({ code: x.code, name: x.name, kind: x.kind, satuanDasar: x.baseUnit.name }))
}

// Harga per satuan dasar, 4 desimal. Hanya dari qty dan nilai yang sama-sama plus: dua angka minus juga menghasilkan
// bagi yang plus, tetapi itu saldo minus ESB. Hasil 0 tidak dipakai.
function hargaDari({ qty, nilai }: QtyNilai, faktor: Desimal | null) {
  if (!faktor || !qty.gt(0) || !nilai.gt(0)) return null
  const h = keHarga(nilai.div(qty).div(faktor))
  return h.gt(0) ? h : null
}

// Isi 1 satuan ESB dalam satuan dasar sistem, lewat tabel satuan produk ESB. Null bila salah satunya tidak ada.
function faktorKeSistem(p: ProdukEsb, satuanEsb: string, satuanSistem: string) {
  const isi = faktorEsb(p, satuanEsb)
  const dasar = p.satuan.find((s) => kanonSatuan(s.nama) === kanonSatuan(satuanSistem))?.faktor
  return isi?.gt(0) && dasar?.gt(0) ? isi.div(dasar) : null
}

function median(angka: Desimal[]) {
  const a = [...angka].sort((x, y) => x.comparedTo(y))
  const t = Math.floor(a.length / 2)
  return a.length % 2 ? a[t] : a[t - 1].add(a[t]).div(2)
}

// Median biaya per satuan dasar dari semua baris resep ESB yang memakai bahan itu.
function biayaResepEsb(p: ProdukEsb, satuanSistem: string, baris: FormulaEsb['baris']) {
  const biaya = baris.flatMap((b) => {
    const f = faktorKeSistem(p, b.satuan, satuanSistem)
    return f && b.qty?.gt(0) && b.biaya?.gt(0) ? [b.biaya.div(b.qty).div(f)] : []
  })
  const h = biaya.length ? keHarga(median(biaya)) : null
  return h?.gt(0) ? h : null
}

type Cadangan = { harga: Desimal | null; sumber: string; jauh: boolean; catatan: string[] }

// Semua harga pembanding satu produk dan harga dari sumber selain resep (urutan A2 di tugas 013).
function hargaSumber(p: ProdukEsb, s: ProdukSistem, n: NilaiEsb | undefined, resepEsb: FormulaEsb['baris'], faktorLain: string[]) {
  const faktor = n ? faktorKeSistem(p, n.satuan, s.satuanDasar) : null
  const dari = (x: QtyNilai | undefined) => (x ? hargaDari(x, faktor) : null)
  const banding = { akhir: dari(n?.akhir), beli: dari(n?.beli), oktober: dari(n?.awal), biayaResep: biayaResepEsb(p, s.satuanDasar, resepEsb) }
  const catatan: string[] = []
  if (n && !faktor) catatan.push(`satuan ${n.satuan} di ESB tidak bisa dihitung ke ${s.satuanDasar}`)
  for (const satuan of new Set([...(n ? [n.satuan] : []), ...resepEsb.map((b) => b.satuan)].map((x) => p.satuan.find((y) => kunciSatuan(y.nama) === kunciSatuan(x))?.nama ?? x))) {
    const f = faktorKeSistem(p, satuan, s.satuanDasar)
    if (!f || f.eq(1)) continue
    const isi = `1 ${satuan} = ${f.toFixed()} ${s.satuanDasar}`
    faktorLain.push(`${s.name}: ${isi}`)
    catatan.push(`faktor satuan: ${isi}`)
  }
  const jauh = banding.akhir !== null && banding.beli !== null && jauhDari(banding.akhir, banding.beli)
  const calon: [Desimal | null, string][] = [
    [jauh ? null : banding.akhir, 'harga akhir November'],
    [banding.beli, 'pembelian November'],
    [dari(n?.produksi), 'hasil produksi November'],
    [banding.oktober, 'saldo 31 Oktober'],
    [banding.biayaResep, 'biaya resep ESB'],
  ]
  const [harga, sumber] = calon.find(([h]) => h !== null) ?? [null, '']
  return { banding, cadangan: { harga, sumber, jauh, catatan } satisfies Cadangan }
}

// manual: harga_manual per kode dari CSV sebelumnya (--isi).
export function susunHargaAwal(data: { produk: ProdukEsb[]; formula: FormulaEsb[]; nilai: NilaiEsb[] }, sistem: ProdukSistem[], resep: ResepSistem, manual = new Map<string, Desimal>()): HasilSusun {
  const nilai = new Map(data.nilai.map((n) => [kunciNama(n.nama), n]))
  if (nilai.size !== data.nilai.length) throw new Error('Ada produk yang muncul lebih dari sekali di nilai persediaan ESB.')
  const cocokkan = pencocokProduk(sistem)
  const pasangan = data.produk.map((p) => ({ p, s: cocokkan(p).ada }))
  const belum = pasangan.filter((x) => !x.s).map((x) => x.p.nama)
  if (belum.length) throw new Error(`${belum.length} produk ESB belum ada di basis data (${belum.slice(0, 5).join(', ')}${belum.length > 5 ? ', dan lainnya' : ''}). Jalankan impor:esb dulu.`)
  const terpakai = new Set(pasangan.map((x) => x.s!.code))
  if (terpakai.size !== pasangan.length) throw new Error('Ada dua produk ESB yang cocok dengan satu produk sistem.')
  const asing = [...manual.keys()].filter((kode) => !terpakai.has(kode))
  if (asing.length) throw new Error(`harga_manual untuk kode ${asing.slice(0, 5).join(', ')} tidak bisa dibawa, karena kodenya tidak ada di daftar baru.`)

  const resepEsb = new Map<string, FormulaEsb['baris']>()
  for (const b of data.formula.flatMap((f) => f.baris)) resepEsb.set(kunciNama(b.bahan), [...(resepEsb.get(kunciNama(b.bahan)) ?? []), b])
  const faktor: string[] = []
  const isi = pasangan.map(({ p, s }) => ({ s: s!, manual: manual.get(s!.code) ?? null, ...hargaSumber(p, s!, nilai.get(kunciNama(p.nama)), resepEsb.get(kunciNama(p.nama)) ?? [], faktor) }))
  const wip = hitungWip(
    isi.map((x) => ({ kode: x.s.code, nama: x.s.name, manual: x.manual, dasar: x.cadangan.harga })),
    resep,
  )
  const baris = isi.map(({ s, manual: m, banding, cadangan }): BarisHarga => {
    const r = wip.get(s.code)
    const pakaiResep = r !== undefined && 'harga' in r
    const usulan = pakaiResep ? r.harga : cadangan.harga
    const alasan = r && 'alasan' in r ? r.alasan : s.kind === 'setengah_jadi' && !r ? 'tidak ada resep assembly' : ''
    const catatan: string[] = []
    if (usulan) {
      if (r && 'alasan' in r) catatan.push(`CEK: resep tidak lengkap (${r.alasan})`)
      const pembanding: [string, Desimal | null, boolean][] = [
        // Harga akhir yang sudah diganti harga beli selalu disebut, juga saat kebalikan rasionya masih di dalam batas.
        ['harga akhir November', banding.akhir, !pakaiResep && cadangan.jauh],
        ['harga beli November', banding.beli, false],
        ['harga 31 Oktober', banding.oktober, false],
        ['biaya resep ESB', banding.biayaResep, false],
      ]
      const jauh = pembanding.filter(([, h, pasti]) => pasti || (h && jauhDari(usulan, h))).map(([n]) => n)
      if (jauh.length) catatan.push(`CEK: jauh dari ${jauh.join(', ')}`)
    } else if (!m) catatan.push(alasan ? `${MANUAL}: ${alasan}` : MANUAL)
    return {
      kode: s.code,
      produk: s.name,
      jenis: s.kind,
      satuanDasar: s.satuanDasar,
      ...banding,
      usulan,
      manual: m,
      sumber: !usulan ? '' : pakaiResep ? SUMBER_RESEP : cadangan.sumber,
      catatan: [...catatan, ...cadangan.catatan].join('; '),
    }
  })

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
  const cek = h.baris.filter((b) => b.catatan.includes('CEK: '))
  const manual = h.baris.filter((b) => b.catatan.startsWith(MANUAL))
  const daftar = (judul: string, baris: BarisHarga[]) => [`${judul}: ${baris.length}`, ...baris.map((b) => `  - ${b.produk}${b.catatan === MANUAL ? '' : `: ${b.catatan}`}`)]
  return [
    `${h.baris.length} produk ditulis ke ${tujuan} (izin 600). Basis data tidak diubah.`,
    'Usulan harga per sumber:',
    ...[...perSumber].map(([s, n]) => `  ${s}: ${n}`),
    `harga_manual terisi: ${h.baris.filter((b) => b.manual).length}`,
    ...daftar('CEK', cek),
    ...daftar(MANUAL, manual),
    `Faktor satuan selain 1: ${h.faktor.length}`,
    ...h.faktor.map((f) => `  - ${f}`),
    `Baris nilai persediaan ESB tanpa produk: ${h.nilaiTanpaProduk.length}${h.nilaiTanpaProduk.length ? ` (${h.nilaiTanpaProduk.join(', ')})` : ''}`,
    `Produk sistem yang tidak ada di ESB dan tidak masuk CSV: ${h.sistemTanpaEsb.length}${h.sistemTanpaEsb.length ? ` (${h.sistemTanpaEsb.join(', ')})` : ''}`,
  ].join('\n')
}

// ===== Berkas CSV =====

const KOLOM = ['kode', 'produk', 'jenis', 'satuan_dasar', 'nilai_stok_esb', 'harga_beli_nov', 'harga_oktober', 'biaya_resep_esb', 'harga_usulan', 'harga_manual', 'sumber', 'catatan']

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
  const isi = [KOLOM, ...baris.map((b) => [b.kode, b.produk, b.jenis, b.satuanDasar, h(b.akhir), h(b.beli), h(b.oktober), h(b.biayaResep), h(b.usulan), h(b.manual), b.sumber, b.catatan])]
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

type ProdukDb = { id: number; code: string; name: string; lastCost: Desimal; baseUnit: { name: string } }
type BarisCsv = { produk: ProdukDb; usulan: Desimal | null; manual: Desimal | null; sumber: string }

// Membaca dan memeriksa baris CSV. Semua galat dikumpulkan, dan satu galat saja membatalkan seluruh pemakaian berkasnya.
async function bacaBarisCsv(db: DbAtauTx, teks: string, wajib: string[]): Promise<{ galat: string[]; baris: BarisCsv[] }> {
  const galat: string[] = []
  const baris: BarisCsv[] = []
  let isi: string[][]
  try {
    isi = uraikanCsv(teks)
  } catch (e) {
    if (!(e instanceof GalatAturan)) throw e
    return { galat: [e.message], baris }
  }
  const kepala = (isi[0] ?? []).map((x) => x.trim().toLowerCase())
  for (const nama of wajib) if (kepala.filter((x) => x === nama).length !== 1) galat.push(`kolom ${nama} harus ada tepat satu`)
  if (!galat.length && isi.length < 2) galat.push('CSV tidak berisi baris produk')
  if (galat.length) return { galat, baris }

  const produk = new Map((await db.product.findMany({ select: { id: true, code: true, name: true, lastCost: true, baseUnit: { select: { name: true } } } })).map((p) => [p.code, p]))
  const sudah = new Set<string>()
  for (const [i, b] of isi.slice(1).entries()) {
    const tolak = (alasan: string) => galat.push(`data ke-${i + 1}: ${alasan}`)
    // Harga "12,5" tanpa kutip di CSV berpemisah koma akan terbelah, jadi jumlah kolom yang berbeda ditolak.
    if (b.length !== kepala.length) {
      tolak(`jumlah kolom ${b.length}, seharusnya ${kepala.length}`)
      continue
    }
    const isiKolom = (nama: string) => (kepala.includes(nama) ? b[kepala.indexOf(nama)].trim() : '')
    const kode = isiKolom('kode')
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
    if (kunciSatuan(isiKolom('satuan_dasar')) !== kunciSatuan(p.baseUnit.name)) tolak(`satuan dasar ${kode} di CSV berbeda dari sistem (${p.baseUnit.name})`)
    const harga = (nama: string) => {
      const h = bacaSelHarga(isiKolom(nama))
      if ('harga' in h) return h.harga
      tolak(`${kode}, ${nama}: ${h.galat}`)
      return null
    }
    baris.push({ produk: p, usulan: harga('harga_usulan'), manual: harga('harga_manual'), sumber: isiKolom('sumber') })
  }
  return { galat, baris }
}

// harga_manual dari CSV sebelumnya (--isi). Kolom lain tidak dibawa.
export async function bacaHargaManual(db: DbAtauTx, teks: string): Promise<Map<string, Desimal>> {
  const { galat, baris } = await bacaBarisCsv(db, teks, ['kode', 'satuan_dasar', 'harga_manual'])
  if (galat.length) throw new GalatAturan(`CSV untuk --isi tidak bisa dipakai. ${galat.join('; ')}`)
  return new Map(baris.flatMap((b) => (b.manual ? [[b.produk.code, b.manual] as const] : [])))
}

// WIP yang harga_usulan-nya tidak sama lagi dengan hitungan dari harga bahan di CSV dan resep sistem saat ini. WIP
// berharga manual tidak diperiksa, karena usulannya tidak dipakai.
async function wipBasi(db: DbAtauTx, baris: BarisCsv[]) {
  const resep = await bacaResepSistem(db)
  const hasil = hitungWip(
    baris.map((b) => ({ kode: b.produk.code, nama: b.produk.name, manual: b.manual, dasar: b.sumber === SUMBER_RESEP ? null : b.usulan })),
    resep,
  )
  return baris.filter((b) => {
    if (b.manual) return false
    const r = hasil.get(b.produk.code)
    const seharusnya = r && 'harga' in r ? r.harga : b.sumber === SUMBER_RESEP ? null : b.usulan
    return seharusnya && b.usulan ? !seharusnya.eq(b.usulan) : seharusnya !== b.usulan
  })
}

export type UbahHarga = { id: number; kode: string; nama: string; lama: Desimal; baru: Desimal }
export type RencanaHarga = { galat: string[]; ubah: UbahHarga[]; tetap: number; kosong: string[]; dilewati: string[] }

export async function rencanaHarga(db: DbAtauTx, teks: string): Promise<RencanaHarga> {
  const r: RencanaHarga = { galat: [], ubah: [], tetap: 0, kosong: [], dilewati: [] }
  const { galat, baris } = await bacaBarisCsv(db, teks, ['kode', 'satuan_dasar', 'harga_usulan', 'harga_manual', 'sumber'])
  if (galat.length) return { ...r, galat }
  const basi = await wipBasi(db, baris)
  if (basi.length) {
    const nama = basi.slice(0, 5).map((b) => b.produk.name)
    const pesan = `harga_usulan ${basi.length} WIP sudah basi (${nama.join(', ')}${basi.length > 5 ? ', dan lainnya' : ''}), karena harga bahan atau resepnya berubah. Tulis perbaikan harga di harga_manual, lalu jalankan --susun <csv baru> --isi <csv ini> dan pakai CSV barunya`
    return { ...r, galat: [pesan] }
  }
  const bergerak = await produkBergerak(db)
  for (const b of baris) {
    const p = b.produk
    const harga = b.manual ?? b.usulan
    if (!harga) r.kosong.push(p.name)
    else if (bergerak.has(p.id)) r.dilewati.push(p.name)
    else if (p.lastCost.eq(harga)) r.tetap++
    else r.ubah.push({ id: p.id, kode: p.code, nama: p.name, lama: p.lastCost, baru: harga })
  }
  return r
}

export const KONTEKS_HARGA_AWAL: Konteks = { userId: null, actorName: 'harga awal', ip: 'lokal', userAgent: 'harga-awal' }

// Rencana dihitung ulang di dalam transaksi sesudah stock_ledger dikunci dari penulisan. Gerak yang sedang berjalan
// selesai dulu dan ikut terbaca, dan gerak baru menunggu sampai harga tersimpan. Opname saldo awal mengambil kunci
// tulis tabel yang sama sebelum membaca last_cost (opname.ts), jadi ia tidak memakai harga lama yang sedang diganti.
// Mode ini juga membuat dua harga:awal bergantian.
export async function terapkanHarga(db: Db, teks: string, k = KONTEKS_HARGA_AWAL): Promise<RencanaHarga> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE stock_ledger IN SHARE ROW EXCLUSIVE MODE`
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
