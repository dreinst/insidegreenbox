// Tes harga pokok awal (tugas 013, KONTRAK 11 butir 180 dan 181). Fixture di tests/fixtures/harga-awal isinya karangan.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import { GalatAturan } from '../src/lib/aksi'
import type { Db } from '../src/lib/db'
import { bacaDataHarga, uraikanNilai } from '../src/lib/impor-esb/baca'
import {
  bacaHargaManual,
  bacaResepSistem,
  bacaSelHarga,
  cetakRencanaHarga,
  cetakSusun,
  hargaCsv,
  hitungWip,
  rencanaHarga,
  susunHargaAwal,
  terapkanHarga,
  tulisCsvHarga,
  uraikanCsv,
  type BarisHarga,
  type ProdukSistem,
  type ResepSistem,
} from '../src/lib/impor-esb/harga-awal'
import { des } from '../src/lib/stok/angka'
import { isiBawaanStok } from '../src/lib/stok/bawaan'
import { catatGerak } from '../src/lib/stok/mesin'
import { siapkanDbUji } from './db-uji'

const FIXTURE = path.resolve('tests', 'fixtures', 'harga-awal')
const data = bacaDataHarga(FIXTURE)
const SATUAN: Record<string, string> = { GR: 'gram', ML: 'mililiter', Pcs: 'pcs', Porsi: 'Porsi' }
const sistem: ProdukSistem[] = data.produk.map((p) => ({
  code: `ESB-${p.idEsb.padStart(3, '0')}`,
  name: p.nama,
  kind: p.kategori === 'WIP' ? 'setengah_jadi' : 'bahan',
  satuanDasar: SATUAN[p.satuan.find((s) => s.dasar)!.nama],
}))

const kode = (nama: string) => sistem.find((p) => p.name === nama)!.code
const resepDari = (isi: Record<string, [number, Record<string, number>]>): ResepSistem =>
  new Map(Object.entries(isi).map(([nama, [hasil, bahan]]) => [kode(nama), { hasil: des(hasil), tambahan: 0n, bahan: Object.entries(bahan).map(([n, qty]) => ({ kode: kode(n), qty: des(qty) })) }]))
const resep = resepDari({
  'WIP ADONAN': [500, { 'Tepung Karangan': 400, 'Sirup Karangan': 100 }],
  'WIP ROTI': [1, { 'WIP ADONAN': 50, 'Gula Karangan': 3 }],
  'WIP SAUS': [1, { 'Saus Karangan': 2 }],
  'WIP PUTAR A': [1, { 'WIP PUTAR B': 1 }],
  'WIP PUTAR B': [1, { 'WIP PUTAR A': 1 }],
  'WIP JADI': [1, { 'Saus Karangan': 1 }],
  'WIP ASIN': [1, { 'Garam Karangan': 1 }],
  'WIP HAMBAR': [1, { 'Garam Karangan': 1 }],
})

describe('susun harga awal', () => {
  const hasil = susunHargaAwal(data, sistem, resep)
  const dari = (baris: BarisHarga[], nama: string) => baris.find((x) => x.produk === nama)!
  const ringkas = (x: BarisHarga) => [x.usulan?.toString() ?? null, x.sumber, x.catatan]
  const b = (nama: string) => dari(hasil.baris, nama)
  const isi = (nama: string) => ringkas(b(nama))

  test('semua produk ada, baris kosong dan total laporan dibuang, harga_manual kosong', () => {
    assert.equal(data.nilai.length, 17)
    assert.equal(hasil.baris.length, 17)
    assert.deepEqual(hasil.nilaiTanpaProduk, [])
    assert.ok(hasil.baris.every((x) => x.manual === null))
  })

  test('urutan sumber bahan: akhir November, pembelian, produksi, 31 Oktober, biaya resep ESB', () => {
    // Biaya resep Tepung 12, 13, dan 30: mediannya 13, jadi pencilan 30 tidak menandai harganya.
    assert.deepEqual([...isi('Tepung Karangan'), b('Tepung Karangan').biayaResep?.toString()], ['12.5', 'harga akhir November', '', '13'])
    assert.deepEqual(isi('Cuka Karangan').slice(0, 2), ['8', 'pembelian November'])
    assert.deepEqual(isi('WIP TANPA RESEP'), ['30', 'hasil produksi November', ''])
    assert.deepEqual(isi('Kertas Karangan'), ['333.333', 'saldo 31 Oktober', ''])
    // Dua baris (7 dan 9): mediannya rata-rata dua angka tengah.
    assert.deepEqual(isi('Saus Karangan'), ['8', 'biaya resep ESB', ''])
    // Qty 0 dan biaya "-" atau 0 tidak menjadi harga.
    assert.equal(b('Kertas Karangan').biayaResep, null)
    assert.equal(b('Garam Karangan').biayaResep, null)
  })

  test('qty dan nilai yang sama-sama minus tidak menjadi harga, hasil 0 tidak dipakai', () => {
    assert.equal(b('Cuka Karangan').akhir, null)
    assert.equal(b('Garam Karangan').akhir, null)
    assert.equal(b('Garam Karangan').oktober, null)
    assert.deepEqual(isi('Garam Karangan'), [null, '', 'ISI MANUAL'])
  })

  test('harga akhir bahan yang jauh dari harga beli diganti harga beli, batas 0,67 dan 1,5 masih diterima', () => {
    assert.deepEqual([b('Gula Karangan').akhir!.toString(), b('Gula Karangan').beli!.toString()], ['20', '10'])
    assert.deepEqual(isi('Gula Karangan'), ['10', 'pembelian November', 'CEK: jauh dari harga akhir November'])
    for (const [nilai, diganti] of [['1500', false], ['1500.01', true], ['670', false], ['669.99', true]] as const) {
      const nilaiBaru = data.nilai.map((n) => (n.nama === 'Gula Karangan' ? { ...n, beli: q(1, 10), akhir: q(100, nilai) } : n))
      const r = dari(susunHargaAwal({ ...data, formula: [], nilai: nilaiBaru }, sistem, resep).baris, 'Gula Karangan')
      // 6,6999 diganti 10: rasio balik 1,4926 masih di dalam batas, tetapi penggantiannya tetap ditandai.
      assert.deepEqual([r.sumber, r.catatan], diganti ? ['pembelian November', 'CEK: jauh dari harga akhir November'] : ['harga akhir November', ''], nilai)
    }
  })

  test('CEK menyebut setiap pembanding yang jauh dan melewati pembanding kosong', () => {
    assert.deepEqual(isi('Cuka Karangan')[2], 'CEK: jauh dari biaya resep ESB')
    const nilaiBaru = data.nilai.map((n) => (n.nama === 'Cuka Karangan' ? { ...n, awal: q(1, 100) } : n))
    assert.equal(dari(susunHargaAwal({ ...data, nilai: nilaiBaru }, sistem, resep).baris, 'Cuka Karangan').catatan, 'CEK: jauh dari harga 31 Oktober, biaya resep ESB')
    const minus = data.nilai.map((n) => (n.nama === 'Cuka Karangan' ? { ...n, awal: q(-1, -100) } : n))
    assert.equal(dari(susunHargaAwal({ ...data, formula: [], nilai: minus }, sistem, resep).baris, 'Cuka Karangan').catatan, '')
  })

  test('harga per satuan dasar memakai faktor satuan dan faktor selain 1 disebut', () => {
    assert.deepEqual(isi('Sirup Karangan'), ['50', 'harga akhir November', 'faktor satuan: 1 Botol@500ML = 500 mililiter'])
    assert.equal(b('Sirup Karangan').biayaResep!.toString(), '50')
    assert.deepEqual(hasil.faktor, ['Sirup Karangan: 1 Botol@500ML = 500 mililiter'])
    const ganti = (s: string) => dari(susunHargaAwal(data, sistem.map((p) => (p.name === 'Sirup Karangan' ? { ...p, satuanDasar: s } : p)), resep).baris, 'Sirup Karangan')
    assert.equal(ganti('Botol@500ML').usulan!.toString(), '25000')
    assert.equal(ganti('gram').usulan, null)
    assert.match(ganti('gram').catatan, /^ISI MANUAL; satuan Botol@500ML di ESB tidak bisa dihitung ke gram/)
  })

  test('WIP dihitung dari resep bertingkat dan mengalahkan nilai stok ESB', () => {
    // (400 x 12,5 + 100 x 50) / 500 = 20. Nilai stok ESB-nya 0,01 dan hanya menjadi pembanding.
    assert.deepEqual([b('WIP ADONAN').akhir!.toString(), ...isi('WIP ADONAN')], ['0.01', '20', 'dihitung dari resep', 'CEK: jauh dari harga akhir November'])
    // 50 x 20 + 3 x 10 = 1.030
    assert.deepEqual(isi('WIP ROTI'), ['1030', 'dihitung dari resep', ''])
    assert.deepEqual(isi('WIP SAUS'), ['16', 'dihitung dari resep', ''])
    assert.deepEqual(isi('WIP JADI'), ['8', 'dihitung dari resep', 'CEK: jauh dari harga 31 Oktober'])
  })

  test('WIP yang resepnya tidak bisa dihitung memakai sumber lain dengan tanda CEK, atau tetap kosong', () => {
    assert.deepEqual(isi('WIP ASIN'), ['60', 'saldo 31 Oktober', 'CEK: resep tidak lengkap (bahan tanpa harga: Garam Karangan)'])
    assert.deepEqual(isi('WIP HAMBAR'), [null, '', 'ISI MANUAL: bahan tanpa harga: Garam Karangan'])
    assert.deepEqual(isi('WIP KOSONG'), [null, '', 'ISI MANUAL: tidak ada resep assembly'])
  })

  test('resep melingkar ditolak dan hasilnya tidak bergantung pada urutan baris', () => {
    assert.deepEqual(isi('WIP PUTAR A'), ['40', 'saldo 31 Oktober', 'CEK: resep tidak lengkap (resep melingkar: WIP PUTAR A > WIP PUTAR B > WIP PUTAR A)'])
    assert.deepEqual(isi('WIP PUTAR B'), [null, '', 'ISI MANUAL: resep melingkar: WIP PUTAR B > WIP PUTAR A > WIP PUTAR B'])
    const balik = susunHargaAwal({ ...data, produk: [...data.produk].reverse() }, [...sistem].reverse(), new Map([...resep].reverse()))
    assert.deepEqual(Object.fromEntries(balik.baris.map((x) => [x.kode, ringkas(x)])), Object.fromEntries(hasil.baris.map((x) => [x.kode, ringkas(x)])))
  })

  test('harga_manual menang atas semua sumber, menghitung ulang WIP, dan memutus lingkaran', () => {
    const manual = new Map([
      [kode('Garam Karangan'), des(5)],
      [kode('WIP ADONAN'), des(21)],
      [kode('WIP PUTAR B'), des(9)],
    ])
    const r = susunHargaAwal(data, sistem, resep, manual).baris
    const c = (nama: string) => ringkas(dari(r, nama))
    assert.deepEqual(c('WIP ASIN'), ['5', 'dihitung dari resep', 'CEK: jauh dari harga 31 Oktober'])
    assert.deepEqual(c('WIP HAMBAR'), ['5', 'dihitung dari resep', ''])
    // Usulan WIP ADONAN tetap hasil resepnya, tetapi WIP ROTI memakai harga manualnya: 50 x 21 + 30.
    assert.deepEqual([c('WIP ADONAN')[0], dari(r, 'WIP ADONAN').manual!.toString(), c('WIP ROTI')[0]], ['20', '21', '1080'])
    assert.deepEqual(c('WIP PUTAR A').slice(0, 2), ['9', 'dihitung dari resep'])
    // Bahan yang hanya punya harga manual tidak lagi bertanda ISI MANUAL.
    assert.deepEqual([...c('Garam Karangan'), dari(r, 'Garam Karangan').manual!.toString()], [null, '', '', '5'])
    assert.throws(() => susunHargaAwal(data, sistem, resep, new Map([['LAIN', des(1)]])), /LAIN tidak bisa dibawa/)
  })

  test('biaya tambahan resep ikut, resep tanpa bahan tidak dihitung', () => {
    const baris = [{ kode: 'A', nama: 'A', manual: null, dasar: des(10) }, { kode: 'W', nama: 'W', manual: null, dasar: null }, { kode: 'X', nama: 'X', manual: null, dasar: null }]
    const h = hitungWip(baris, new Map([['W', { hasil: des(4), tambahan: 20n, bahan: [{ kode: 'A', qty: des(2) }] }], ['X', { hasil: des(1), tambahan: 5n, bahan: [] }]]))
    assert.deepEqual(h.get('W'), { harga: des(10) })
    assert.deepEqual(h.get('X'), { alasan: 'resep tanpa bahan atau tanpa hasil' })
  })

  test('produk ESB yang belum ada di sistem atau dobel menghentikan penyusunan', () => {
    assert.throws(() => susunHargaAwal(data, sistem.slice(1), resep), /1 produk ESB belum ada.*Tepung Karangan/)
    assert.throws(() => susunHargaAwal({ ...data, nilai: [...data.nilai, data.nilai[0]] }, sistem, resep), /lebih dari sekali/)
    const rusak = JSON.parse(readFileSync(path.join(FIXTURE, 'nilai-persediaan-nov.json'), 'utf8'))
    rusak.baris[0][14] = 'abc'
    assert.throws(() => uraikanNilai(rusak), /tidak terbaca/)
  })

  test('ringkasan menyebut jumlah dan alasan tanpa harga', () => {
    const teks = cetakSusun(hasil, 'contoh.csv')
    assert.match(teks, /17 produk/)
    assert.match(teks, /dihitung dari resep: 4/)
    assert.match(teks, /\nCEK: 6\n/)
    assert.match(teks, /\nISI MANUAL: 4\n/)
    assert.doesNotMatch(teks, /12[.,]5|25\.?000|1\.?030|333/)
  })
})

const q = (qty: number | string, nilai: number | string) => ({ qty: data.nilai[0].akhir.qty.mul(0).add(qty), nilai: data.nilai[0].akhir.qty.mul(0).add(nilai) })

describe('berkas CSV', () => {
  test('tulis hanya di luar repo, izin 600, tidak menimpa berkas yang ada', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'harga-awal-'))
    try {
      const berkas = path.join(folder, 'harga.csv')
      const { baris } = susunHargaAwal(data, sistem, resep, new Map([[kode('Garam Karangan'), des('5.5')]]))
      tulisCsvHarga(baris, berkas)
      assert.equal(statSync(berkas).mode & 0o777, 0o600)
      const isi = uraikanCsv(readFileSync(berkas, 'utf8'))
      assert.equal(isi.length, 18)
      assert.deepEqual(isi[0], ['kode', 'produk', 'jenis', 'satuan_dasar', 'nilai_stok_esb', 'harga_beli_nov', 'harga_oktober', 'biaya_resep_esb', 'harga_usulan', 'harga_manual', 'sumber', 'catatan'])
      assert.deepEqual(isi[1], ['ESB-001', 'Tepung Karangan', 'bahan', 'gram', '12.5000', '12.0000', '', '13.0000', '12.5000', '', 'harga akhir November', ''])
      assert.deepEqual(isi[7].slice(8), ['', '5.5000', '', ''])
      assert.throws(() => tulisCsvHarga(baris, berkas), /sudah ada/)
      assert.throws(() => tulisCsvHarga(baris, path.resolve('tests', 'harga.csv')), /di luar repo/)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  test('pembaca menerima koma, titik koma, kutip, BOM, dan CRLF', () => {
    assert.deepEqual(uraikanCsv('﻿a;b\r\n"1;2";"x ""y"""\r\n'), [['a', 'b'], ['1;2', 'x "y"']])
    assert.deepEqual(uraikanCsv('a,b\n"1,5",\n\n'), [['a', 'b'], ['1,5', '']])
    assert.throws(() => uraikanCsv('a,b\n"1,5'), /kutip/)
  })

  test('sel harga: kosong, desimal titik dan koma, dan yang ditolak', () => {
    const baca = (t: string) => {
      const h = bacaSelHarga(t)
      return 'galat' in h ? `galat: ${h.galat}` : (h.harga?.toString() ?? 'kosong')
    }
    assert.equal(baca('  '), 'kosong')
    assert.equal(baca('12.5000'), '12.5')
    assert.equal(baca('12,5'), '12.5')
    assert.equal(baca('0.125'), '0.125')
    assert.equal(baca('12500'), '12500')
    assert.match(baca('-5'), /minus/)
    assert.match(baca('0'), /lebih dari 0/)
    assert.match(baca('1.250'), /rancu/)
    assert.match(baca('12,543'), /rancu/)
    for (const t of ['abc', '1.250,50', 'Rp 500', '1e3', '5 000']) assert.match(baca(t), /tidak terbaca/, t)
    assert.match(baca('1.23456'), /4 angka/)
    assert.match(baca('10000001'), /paling besar/)
  })
})

describe('baca dan terapkan', () => {
  let db: Db
  let hapus: () => Promise<void>
  let gram: number
  // stock_ledger dan audit_log hanya bertambah, jadi tiap tes memakai kode produk dan batas id auditnya sendiri.
  let tes = 0
  let auditAwal = 0
  const kd = (huruf: string) => (huruf ? `${huruf}${tes}` : '')
  const KEPALA = 'kode,produk,jenis,satuan_dasar,nilai_stok_esb,harga_beli_nov,harga_oktober,biaya_resep_esb,harga_usulan,harga_manual,sumber,catatan'
  type BarisUji = [huruf: string, satuan: string, usulan: string, manual?: string, sumber?: string]
  const csv = (...baris: BarisUji[]) => [KEPALA, ...baris.map(([h, satuan, usulan, manual = '', sumber = '']) => hargaCsv([kd(h), 'Nama', 'bahan', satuan, '', '', '', '', usulan, manual, sumber, '']))].join('\n')
  const harga = async () => (await db.product.findMany({ where: { code: { in: ['A', 'B', 'C'].map(kd) } }, orderBy: { code: 'asc' } })).map((p) => p.lastCost.toString())
  const audit = () => db.auditLog.findMany({ where: { action: 'harga.awal', id: { gt: auditAwal } }, orderBy: { id: 'asc' } })

  before(async () => {
    ;({ db, hapus } = await siapkanDbUji('harga'))
    await isiBawaanStok(db)
    gram = (await db.unit.findUniqueOrThrow({ where: { name: 'gram' } })).id
  })
  after(() => hapus())
  beforeEach(async () => {
    tes++
    auditAwal = Number((await db.auditLog.aggregate({ _max: { id: true } }))._max.id ?? 0)
    for (const c of ['A', 'B', 'C']) await db.product.create({ data: { code: kd(c), name: `Produk ${kd(c)}`, kind: 'bahan', baseUnitId: gram } })
  })

  test('mode baca tidak menulis, terapkan hanya mengisi last_cost dan jalan kedua 0 perubahan', async () => {
    const isi = csv(['A', 'gram', '12.5000'], ['B', 'Gram', '7,25'], ['C', 'gram', ''])
    const r = await rencanaHarga(db, isi)
    assert.deepEqual([r.galat, r.ubah.map((u) => u.kode), r.kosong], [[], [kd('A'), kd('B')], [`Produk ${kd('C')}`]])
    assert.deepEqual(await harga(), ['0', '0', '0'])
    assert.doesNotMatch(cetakRencanaHarga(r), /12[.,]5|7[.,]25/)

    assert.equal((await terapkanHarga(db, isi)).ubah.length, 2)
    assert.deepEqual(await harga(), ['12.5', '7.25', '0'])
    assert.equal((await db.product.findUniqueOrThrow({ where: { code: kd('A') } })).avgCost.toString(), '0')
    const [a, ...lain] = await audit()
    assert.equal(lain.length, 0)
    assert.deepEqual([a.beforeJson, a.afterJson], [{ [kd('A')]: '0', [kd('B')]: '0' }, { [kd('A')]: '12.5', [kd('B')]: '7.25' }])

    const kedua = await terapkanHarga(db, isi)
    assert.deepEqual([kedua.ubah.length, kedua.tetap], [0, 2])
    assert.equal((await audit()).length, 1)
  })

  test('sel kosong tidak menghapus harga yang sudah ada', async () => {
    await db.product.update({ where: { code: kd('A') }, data: { lastCost: 9 } })
    await terapkanHarga(db, csv(['A', 'gram', ''], ['B', 'gram', '3']))
    assert.deepEqual(await harga(), ['9', '3', '0'])
  })

  test('produk yang sudah punya gerak stok dilewati dan didaftar', async () => {
    const [a, lokasi] = [await db.product.findUniqueOrThrow({ where: { code: kd('A') } }), await db.location.findUniqueOrThrow({ where: { code: 'HO' } })]
    await db.$transaction((tx) => catatGerak(tx, { docType: 'uji', docId: 1, docNo: 'UJI-1', tanggal: new Date('2026-11-30T00:00:00Z'), oleh: null }, [{ productId: a.id, locationId: lokasi.id, qty: 1, hargaSatuan: 5 }]))
    const r = await terapkanHarga(db, csv(['A', 'gram', '12'], ['B', 'gram', '3']))
    assert.deepEqual(r.dilewati, [`Produk ${kd('A')}`])
    assert.deepEqual(await harga(), ['0', '3', '0'])
    assert.ok(cetakRencanaHarga(r).includes(`Dilewati karena sudah punya gerak stok: 1\n  - Produk ${kd('A')}`))
  })

  test('harga_manual dipakai lebih dulu daripada harga_usulan', async () => {
    const isi = csv(['A', 'gram', '12', '15,5'], ['B', 'gram', '', '7'], ['C', 'gram', '3'])
    await terapkanHarga(db, isi)
    assert.deepEqual(await harga(), ['15.5', '7', '3'])
    assert.equal((await terapkanHarga(db, isi)).ubah.length, 0)
  })

  test('WIP yang basi membatalkan seluruh penulisan, WIP berharga manual tidak diperiksa', async () => {
    // Resep sistem: 1 hasil C = 2 A + 1 B, ditambah biaya tambahan 4 untuk 2 hasil.
    const id = Object.fromEntries((await db.product.findMany({ where: { code: { in: ['A', 'B', 'C'].map(kd) } } })).map((p) => [p.code, p.id]))
    const bom = await db.bom.create({
      data: { code: `BA-UJI-${tes}`, name: `Resep ${kd('C')}`, kind: 'assembly', productId: id[kd('C')], outputQty: 2, extraCost: 4n, bomLines: { create: [{ productId: id[kd('A')], qty: 4 }, { productId: id[kd('B')], qty: 2 }] } },
    })
    await db.product.update({ where: { code: kd('C') }, data: { kind: 'setengah_jadi', bomId: bom.id } })
    const r = (await bacaResepSistem(db)).get(kd('C'))!
    assert.deepEqual([r.hasil.toString(), r.tambahan, r.bahan.map((x) => [x.kode, x.qty.toString()])], ['2', 4n, [[kd('A'), '4'], [kd('B'), '2']]])

    const RESEP = 'dihitung dari resep'
    const basi: [string, string][] = [
      ['harga bahan diubah lewat harga_manual', csv(['A', 'gram', '10', '11'], ['B', 'gram', '5'], ['C', 'gram', '27', '', RESEP])],
      ['harga_usulan bahan diubah langsung', csv(['A', 'gram', '11'], ['B', 'gram', '5'], ['C', 'gram', '27', '', RESEP])],
      ['bahan yang tadinya kosong sekarang terisi', csv(['A', 'gram', '10'], ['B', 'gram', '', '5'], ['C', 'gram', ''])],
      ['sumber cadangan padahal resepnya sudah bisa dihitung', csv(['A', 'gram', '10'], ['B', 'gram', '', '5'], ['C', 'gram', '90', '', 'saldo 31 Oktober'])],
      ['harga bahan dihapus', csv(['A', 'gram', '10'], ['B', 'gram', ''], ['C', 'gram', '27', '', RESEP])],
      ['baris bahan dihapus', csv(['A', 'gram', '10'], ['C', 'gram', '27', '', RESEP])],
    ]
    for (const [nama, isi] of basi) {
      const pesan = /harga_usulan 1 WIP sudah basi \(Produk C\d+\).*--susun <csv baru> --isi <csv ini>/
      assert.match((await rencanaHarga(db, isi)).galat.join(), pesan, nama)
      await assert.rejects(terapkanHarga(db, isi), (e: unknown) => e instanceof GalatAturan && pesan.test(e.message))
      assert.deepEqual(await harga(), ['0', '0', '0'], nama)
    }
    // Tidak basi: cocok dengan resep (10 x 2 + 5 + 2 = 27), cadangan yang resepnya memang belum bisa dihitung, dan manual.
    for (const isi of [
      csv(['A', 'gram', '10'], ['B', 'gram', '5'], ['C', 'gram', '27', '', RESEP]),
      csv(['A', 'gram', '10'], ['B', 'gram', ''], ['C', 'gram', '90', '', 'saldo 31 Oktober']),
      csv(['A', 'gram', '10', '11'], ['B', 'gram', '5'], ['C', 'gram', '27', '40', RESEP]),
    ]) assert.deepEqual((await rencanaHarga(db, isi)).galat, [])
    await terapkanHarga(db, csv(['A', 'gram', '10'], ['B', 'gram', '5'], ['C', 'gram', '27', '', RESEP]))
    assert.deepEqual(await harga(), ['10', '5', '27'])
    // Resep diubah sesudah CSV disusun, atau dinonaktifkan: usulan lama ikut basi.
    await db.bomLine.updateMany({ where: { bomId: bom.id, productId: id[kd('B')] }, data: { qty: 3 } })
    assert.match((await rencanaHarga(db, csv(['A', 'gram', '10'], ['B', 'gram', '5'], ['C', 'gram', '27', '', RESEP]))).galat.join(), /sudah basi/)
    await db.bom.update({ where: { id: bom.id }, data: { active: false } })
    assert.match((await rencanaHarga(db, csv(['A', 'gram', '10'], ['B', 'gram', '5'], ['C', 'gram', '27', '', RESEP]))).galat.join(), /sudah basi/)
  })

  test('--isi hanya membawa harga_manual dan menolak berkas yang salah', async () => {
    const m = await bacaHargaManual(db, csv(['A', 'gram', '99', '12,5'], ['B', 'gram', '5']))
    assert.deepEqual([...m].map(([k, h]) => [k, h.toString()]), [[kd('A'), '12.5']])
    const lama = 'kode,produk,jenis,satuan_dasar,harga_akhir_esb,harga_beli_nov,harga_usulan,sumber,catatan\nX,Nama,bahan,gram,,,1,,'
    await assert.rejects(bacaHargaManual(db, lama), /kolom harga_manual/)
    await assert.rejects(bacaHargaManual(db, csv(['A', 'gram', '1', 'abc'])), /tidak terbaca/)
    await assert.rejects(bacaHargaManual(db, csv(['A', 'mililiter', '1', '5'])), /satuan dasar/)
  })

  test('satu baris salah membatalkan seluruh penulisan', async () => {
    const baik: BarisUji = ['A', 'gram', '12']
    const kasus: [string, RegExp][] = [
      [csv(baik, ['B', 'gram', '5', '-1']), /harga_manual: harga minus/],
      [csv(baik, ['B', 'gram', '5', '1.250']), /harga_manual: harga rancu/],
      [csv(baik, ['B', 'gram', '5', '0']), /harga_manual: harga harus lebih dari 0/],
      [csv(baik).replace('harga_manual', 'manual'), /kolom harga_manual/],
      [csv(baik, ['B', 'gram', '-1']), /minus/],
      [csv(baik, baik), /kode A\d+ lebih dari sekali/],
      [csv(baik, ['A', 'gram', '']), /kode A\d+ lebih dari sekali/],
      [csv(baik, ['X', 'gram', '']), /kode X\d+ tidak ada/],
      [csv(baik, ['B', 'mililiter', '']), /satuan dasar/],
      [csv(baik, ['B', 'gram', 'abc']), /tidak terbaca/],
      [csv(baik, ['', 'gram', '1']), /kode kosong/],
      [`${csv(baik)}\n${kd('B')},Nama,bahan,gram,,,,,12,5,,,`, /jumlah kolom 13/],
      [csv(baik).replace('harga_usulan', 'harga'), /kolom harga_usulan/],
      [KEPALA, /tidak berisi/],
      [`${csv(baik)}\n"`, /kutip/],
    ]
    for (const [isi, pesan] of kasus) {
      assert.match((await rencanaHarga(db, isi)).galat.join('\n'), pesan)
      await assert.rejects(terapkanHarga(db, isi), (e: unknown) => e instanceof GalatAturan && pesan.test(e.message))
      assert.deepEqual(await harga(), ['0', '0', '0'], String(pesan))
    }
    assert.equal((await audit()).length, 0)
  })
})

describe('alur pemilik lewat skrip harga:awal', () => {
  test('susun, isi harga_manual, ditolak karena basi, susun dengan --isi, lalu terapkan dua kali', async () => {
    const { db, url, hapus } = await siapkanDbUji('hargaalur')
    const folder = mkdtempSync(path.join(tmpdir(), 'harga-alur-'))
    try {
      await isiBawaanStok(db)
      await db.unit.create({ data: { name: 'Porsi', symbol: 'Porsi' } })
      const unit = new Map((await db.unit.findMany()).map((u) => [u.name, u.id]))
      const id = new Map<string, number>()
      for (const p of sistem) id.set(p.code, (await db.product.create({ data: { code: p.code, name: p.name, kind: p.kind, baseUnitId: unit.get(p.satuanDasar)! } })).id)
      for (const [hasil, r] of resep) {
        const bom = await db.bom.create({
          data: { code: `BA-${hasil}`, name: `Resep ${hasil}`, kind: 'assembly', productId: id.get(hasil)!, outputQty: r.hasil, bomLines: { create: r.bahan.map((b) => ({ productId: id.get(b.kode)!, qty: b.qty })) } },
        })
        await db.product.update({ where: { code: hasil }, data: { bomId: bom.id } })
      }
      const skrip = (...arg: string[]) => {
        const h = spawnSync('npx', ['tsx', 'scripts/harga-awal.ts', ...arg], { env: { ...process.env, DATABASE_URL: url, ESB_EKSPOR_DIR: FIXTURE }, encoding: 'utf8' })
        return { kode: h.status, teks: h.stdout + h.stderr }
      }
      const [satu, dua] = [path.join(folder, 'satu.csv'), path.join(folder, 'dua.csv')]
      const harga = async (nama: string) => (await db.product.findUniqueOrThrow({ where: { code: kode(nama) } })).lastCost.toString()

      assert.equal(skrip('--susun', satu).kode, 0)
      // Resep sistem di basis data menghasilkan usulan yang sama dengan susunHargaAwal.
      const usulan = (berkas: string, nama: string) => uraikanCsv(readFileSync(berkas, 'utf8')).find((b) => b[0] === kode(nama))!
      assert.deepEqual([usulan(satu, 'WIP ROTI')[8], usulan(satu, 'WIP HAMBAR')[8]], ['1030.0000', ''])
      const isi = uraikanCsv(readFileSync(satu, 'utf8')).map((b) => (b[0] === kode('Garam Karangan') ? b.map((x, i) => (i === 9 ? '5,5' : x)) : b))
      writeFileSync(satu, isi.map(hargaCsv).join('\n'))

      const basi = skrip('--baca', satu, '--terapkan')
      assert.equal(basi.kode, 1)
      assert.match(basi.teks, /2 WIP sudah basi \(WIP ASIN, WIP HAMBAR\).*--susun <csv baru> --isi <csv ini>/)
      assert.equal(await db.product.count({ where: { lastCost: { gt: 0 } } }), 0)

      assert.equal(skrip('--susun', dua, '--isi', satu).kode, 0)
      assert.deepEqual([usulan(dua, 'Garam Karangan')[9], usulan(dua, 'WIP HAMBAR')[8]], ['5.5000', '5.5000'])
      const tulis = skrip('--baca', dua, '--terapkan')
      assert.deepEqual([tulis.kode, /Diterapkan: 15 perubahan/.test(tulis.teks)], [0, true], tulis.teks)
      assert.deepEqual([await harga('Garam Karangan'), await harga('WIP HAMBAR'), await harga('WIP ROTI'), await harga('WIP KOSONG')], ['5.5', '5.5', '1030', '0'])
      assert.match(skrip('--baca', dua, '--terapkan').teks, /Diterapkan: 0 perubahan/)
      for (const salah of [['--isi', satu], ['--susun', dua, '--terapkan'], ['--baca', dua, '--isi', satu]]) assert.match(skrip(...salah).teks, /Argumen tidak dikenal/)
    } finally {
      rmSync(folder, { recursive: true, force: true })
      await hapus()
    }
  })
})
