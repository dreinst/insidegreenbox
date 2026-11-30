// Tes harga pokok awal (tugas 013, KONTRAK 11 butir 180 dan 181). Fixture di tests/fixtures/harga-awal isinya karangan.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'
import { GalatAturan } from '../src/lib/aksi'
import type { Db } from '../src/lib/db'
import { bacaDataHarga, uraikanNilai } from '../src/lib/impor-esb/baca'
import { bacaSelHarga, cetakRencanaHarga, cetakSusun, hargaCsv, rencanaHarga, susunHargaAwal, terapkanHarga, tulisCsvHarga, uraikanCsv, type ProdukSistem } from '../src/lib/impor-esb/harga-awal'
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

describe('susun harga awal', () => {
  const hasil = susunHargaAwal(data, sistem)
  const b = (nama: string) => hasil.baris.find((x) => x.produk === nama)!
  const isi = (nama: string) => [b(nama).usulan?.toString() ?? null, b(nama).sumber, b(nama).catatan]

  test('semua produk ada, baris kosong dan total laporan dibuang', () => {
    assert.equal(data.nilai.length, 14)
    assert.equal(hasil.baris.length, 14)
    assert.deepEqual(hasil.nilaiTanpaProduk, [])
  })

  test('urutan sumber: akhir November, pembelian, produksi, saldo 31 Oktober', () => {
    assert.deepEqual(isi('Tepung Karangan'), ['12.5', 'harga akhir November', ''])
    assert.deepEqual(isi('Cuka Karangan'), ['8', 'pembelian November', ''])
    assert.deepEqual(isi('WIP JADI'), ['25', 'hasil produksi November', ''])
    assert.deepEqual(isi('Kertas Karangan'), ['333.333', 'saldo 31 Oktober', ''])
  })

  test('qty dan nilai yang sama-sama minus tidak menjadi harga, hasil 0 tidak dipakai', () => {
    assert.equal(b('Cuka Karangan').akhir, null)
    assert.equal(b('Garam Karangan').akhir, null)
    assert.deepEqual(isi('Garam Karangan'), [null, '', 'ISI MANUAL'])
  })

  test('harga akhir yang jauh dari harga beli diganti harga beli dan diberi catatan CEK', () => {
    assert.equal(b('Gula Karangan').akhir!.toString(), '20')
    assert.equal(b('Gula Karangan').beli!.toString(), '10')
    assert.deepEqual(isi('Gula Karangan'), ['10', 'pembelian November', 'CEK: harga akhir dan harga beli jauh'])
    // Batasnya sendiri (0,67 dan 1,5) masih diterima.
    for (const [nilai, cek] of [['1500', false], ['1500.01', true], ['670', false], ['669.99', true]] as const) {
      const nilaiBaru = data.nilai.map((n) => (n.nama === 'Gula Karangan' ? { ...n, beli: q(1, 10), akhir: q(100, nilai) } : n))
      const r = susunHargaAwal({ ...data, nilai: nilaiBaru }, sistem).baris.find((x) => x.produk === 'Gula Karangan')!
      assert.equal(r.catatan.startsWith('CEK'), cek, nilai)
    }
  })

  test('harga per satuan dasar memakai faktor satuan dan faktor selain 1 disebut', () => {
    assert.deepEqual(isi('Sirup Karangan'), ['50', 'harga akhir November', 'faktor satuan: 1 Botol@500ML = 500 mililiter'])
    assert.deepEqual(hasil.faktor, ['Sirup Karangan: 1 Botol@500ML = 500 mililiter'])
    // Satuan dasar sistem yang bukan satuan dasar ESB tetap dihitung lewat tabel satuan, atau dikosongkan bila tidak ada.
    const ganti = (s: string) => susunHargaAwal(data, sistem.map((p) => (p.name === 'Sirup Karangan' ? { ...p, satuanDasar: s } : p))).baris.find((x) => x.produk === 'Sirup Karangan')!
    assert.equal(ganti('Botol@500ML').usulan!.toString(), '25000')
    assert.equal(ganti('gram').usulan, null)
    assert.match(ganti('gram').catatan, /^ISI MANUAL: satuan/)
  })

  test('WIP dihitung dari resep bertingkat dengan harga usulan', () => {
    // (400 x 12,5 + 100 x 50) / 500 = 20
    assert.deepEqual(isi('WIP ADONAN'), ['20', 'dihitung dari resep', ''])
    // 50 x 20 + 3 x 10 = 1.030
    assert.deepEqual(isi('WIP ROTI'), ['1030', 'dihitung dari resep', ''])
  })

  test('WIP dengan bahan tanpa harga, resep melingkar, atau tanpa resep tetap kosong', () => {
    assert.deepEqual(isi('Saus Karangan'), [null, '', 'ISI MANUAL'])
    assert.deepEqual(isi('WIP SAUS'), [null, '', 'ISI MANUAL: bahan tanpa harga (Saus Karangan)'])
    assert.equal(b('WIP PUTAR A').usulan, null)
    assert.equal(b('WIP PUTAR B').usulan, null)
    assert.ok([b('WIP PUTAR A').catatan, b('WIP PUTAR B').catatan].some((c) => c.startsWith('ISI MANUAL: resep melingkar')))
    assert.deepEqual(isi('WIP TANPA RESEP'), [null, '', 'ISI MANUAL: tidak ada resep assembly'])
  })

  test('produk ESB yang belum ada di sistem atau dobel menghentikan penyusunan', () => {
    assert.throws(() => susunHargaAwal(data, sistem.slice(1)), /1 produk ESB belum ada.*Tepung Karangan/)
    assert.throws(() => susunHargaAwal({ ...data, nilai: [...data.nilai, data.nilai[0]] }, sistem), /lebih dari sekali/)
    const rusak = JSON.parse(readFileSync(path.join(FIXTURE, 'nilai-persediaan-nov.json'), 'utf8'))
    rusak.baris[0][14] = 'abc'
    assert.throws(() => uraikanNilai(rusak), /tidak terbaca/)
  })

  test('ringkasan menyebut jumlah dan nama tanpa harga', () => {
    const teks = cetakSusun(hasil, 'contoh.csv')
    assert.match(teks, /14 produk/)
    assert.match(teks, /CEK: 1/)
    assert.match(teks, /ISI MANUAL: 6/)
    assert.doesNotMatch(teks, /12[.,]5|25\.?000|1\.?030/)
  })
})

const q = (qty: number | string, nilai: number | string) => ({ qty: data.nilai[0].akhir.qty.mul(0).add(qty), nilai: data.nilai[0].akhir.qty.mul(0).add(nilai) })

describe('berkas CSV', () => {
  test('tulis hanya di luar repo, izin 600, tidak menimpa berkas yang ada', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'harga-awal-'))
    try {
      const berkas = path.join(folder, 'harga.csv')
      const { baris } = susunHargaAwal(data, sistem)
      tulisCsvHarga(baris, berkas)
      assert.equal(statSync(berkas).mode & 0o777, 0o600)
      const isi = uraikanCsv(readFileSync(berkas, 'utf8'))
      assert.equal(isi.length, 15)
      assert.deepEqual(isi[0], ['kode', 'produk', 'jenis', 'satuan_dasar', 'harga_akhir_esb', 'harga_beli_nov', 'harga_usulan', 'sumber', 'catatan'])
      assert.deepEqual(isi[1], ['ESB-001', 'Tepung Karangan', 'bahan', 'gram', '12.5000', '12.0000', '12.5000', 'harga akhir November', ''])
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
  const KEPALA = 'kode,produk,jenis,satuan_dasar,harga_akhir_esb,harga_beli_nov,harga_usulan,sumber,catatan'
  const csv = (...baris: [string, string, string][]) => [KEPALA, ...baris.map(([h, satuan, harga]) => hargaCsv([kd(h), 'Nama', 'bahan', satuan, '', '', harga, '', '']))].join('\n')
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

  test('satu baris salah membatalkan seluruh penulisan', async () => {
    const baik: [string, string, string] = ['A', 'gram', '12']
    const kasus: [string, RegExp][] = [
      [csv(baik, ['B', 'gram', '-1']), /minus/],
      [csv(baik, baik), /kode A\d+ lebih dari sekali/],
      [csv(baik, ['A', 'gram', '']), /kode A\d+ lebih dari sekali/],
      [csv(baik, ['X', 'gram', '']), /kode X\d+ tidak ada/],
      [csv(baik, ['B', 'mililiter', '']), /satuan dasar/],
      [csv(baik, ['B', 'gram', 'abc']), /tidak terbaca/],
      [csv(baik, ['', 'gram', '1']), /kode kosong/],
      [`${csv(baik)}\n${kd('B')},Nama,bahan,gram,,,12,5,,`, /jumlah kolom 10/],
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
