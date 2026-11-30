// Opname saldo awal (tugas 013, KONTRAK 11 butir 182 dan 183): izin, syarat lokasi tanpa gerak, alasan sistem, harga wajib,
// jurnal ke Ekuitas Saldo Awal, pembatalan dan pengulangan, posting bersamaan, dan opname biasa yang tidak berubah.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { GalatAturan, GalatIzin } from '../src/lib/aksi'
import { buatKlien, type Db } from '../src/lib/db'
import type { Pengguna } from '../src/lib/izin-inti'
import { terapkanHarga } from '../src/lib/impor-esb/harga-awal'
import { pilihanAlasan } from '../src/lib/stok/alasan'
import { KODE_SALDO_AWAL, isiBawaanStok } from '../src/lib/stok/bawaan'
import { hariIni } from '../src/lib/stok/dokumen'
import { tambahLokasi } from '../src/lib/stok/lokasi'
import { catatGerak, periksaRantai, periksaSaldo } from '../src/lib/stok/mesin'
import { hppResep } from '../src/lib/produksi/resep'
import { buatOpname, muatOpname, simpanHitungan, ubahStatusOpname } from '../src/lib/stok/opname'
import { buatPenyesuaian, tambahBarisPenyesuaian, ubahStatusPenyesuaian } from '../src/lib/stok/penyesuaian'
import { buatAktor, k, siapkanDbUji } from './db-uji'

let db: Db
let url: string
let hapus: () => Promise<void>
let owner: Pengguna
let admin: Pengguna
let kategori: number
let saldoAwal: number
let rusak: number
let kopi: number
let gudang: number
let gula: number
const tanpaHarga: number[] = []
const tgl = () => hariIni().toISOString().slice(0, 10)

before(async () => {
  ;({ db, url, hapus } = await siapkanDbUji('saldoawal'))
  await isiBawaanStok(db)
  owner = await buatAktor(db, 'owner', 'owner1')
  admin = await buatAktor(db, 'admin', 'admin1')
  saldoAwal = (await db.stockReason.findUniqueOrThrow({ where: { code: KODE_SALDO_AWAL } })).id
  gudang = (await db.location.findUniqueOrThrow({ where: { code: 'HO' } })).id
  rusak = (await db.stockReason.findFirstOrThrow({ where: { name: 'Rusak' } })).id
  const baseUnitId = (await db.unit.findUniqueOrThrow({ where: { name: 'gram' } })).id
  kategori = (await db.productCategory.create({ data: { name: 'Bahan karangan', kind: 'bahan' } })).id
  const produk = async (code: string, lastCost: number) => (await db.product.create({ data: { code, name: `Produk ${code}`, kind: 'bahan', baseUnitId, categoryId: kategori, lastCost } })).id
  kopi = await produk('KOPI', 150.5)
  gula = await produk('GULA', 12)
  for (let i = 1; i <= 6; i++) tanpaHarga.push(await produk(`NOL${i}`, 0))
})
after(() => hapus())

let urut = 0
const lokasiBaru = async () => (await tambahLokasi(db, k(owner), owner, { code: `LK${++urut}`, name: `Lokasi ${urut}`, kind: 'gudang' })).id
const buat = (locationId: number, isi: Record<string, string> = { isOpening: 'on' }, aktor = owner) => buatOpname(db, k(aktor), aktor, { locationId: String(locationId), date: tgl(), ...isi })
const baris = async (id: number, productId: number) => (await muatOpname(db, id))!.stockOpnameLines.find((b) => b.productId === productId)!
async function hitung(id: number, isi: [number, string][]) {
  const d = (await muatOpname(db, id))!
  return simpanHitungan(db, k(owner), owner, id, Object.fromEntries(isi.map(([p, q]) => [`hitung_${d.stockOpnameLines.find((b) => b.productId === p)!.id}`, q])))
}
const status = (id: number, aksi: 'ajukan' | 'posting' | 'kembalikan') => ubahStatusOpname(db, k(owner), owner, id, aksi)
const batal = (id: number) => ubahStatusOpname(db, k(owner), owner, id, 'batal', { alasan: 'Hitung ulang' })
async function siap(locationId: number, isi: [number, string][] = [[kopi, '1000'], [gula, '500,5']]) {
  const d = await buat(locationId)
  await hitung(d.id, isi)
  await status(d.id, 'ajukan')
  return d.id
}
const galat = (f: () => Promise<unknown>, pesan: RegExp, kolom?: string) =>
  assert.rejects(f, (e: unknown) => {
    assert.ok(e instanceof GalatAturan, `harus GalatAturan, dapat ${String(e)}`)
    assert.match(e.message, pesan)
    if (kolom) assert.equal(e.kolom, kolom)
    return true
  })
const saldo = async (locationId: number) =>
  (await db.stockBalance.findMany({ where: { locationId, qty: { not: 0 } }, orderBy: { productId: 'asc' } })).map((b) => [b.productId, b.qty.toString(), b.value])
// Jumlah debit dikurangi kredit per kunci akun untuk satu dokumen opname.
async function jurnal(docId: number) {
  const peta = new Map((await db.accountMapping.findMany({ where: { key: { in: ['persediaan', 'saldo_awal', 'selisih_persediaan'] } } })).map((m) => [m.accountId, m.key]))
  const r: Record<string, bigint>[] = []
  for (const j of await db.journal.findMany({ where: { sourceType: 'stock_opname', sourceId: docId }, include: { journalLines: true }, orderBy: { id: 'asc' } })) {
    const isi: Record<string, bigint> = {}
    for (const l of j.journalLines) {
      const kunci = peta.get(l.accountId) ?? `akun ${l.accountId}`
      isi[kunci] = (isi[kunci] ?? 0n) + l.debit - l.credit
    }
    r.push(isi)
  }
  return r
}

describe('membuat opname saldo awal', () => {
  test('hanya pemegang Setujui opname yang bisa membuatnya', async () => {
    const l = await lokasiBaru()
    await assert.rejects(buat(l, { isOpening: 'on' }, admin), (e: unknown) => e instanceof GalatIzin && e.aksi === 'S')
    assert.equal(await db.stockOpname.count({ where: { locationId: l } }), 0)
    assert.equal((await buat(l)).isOpening, true)
    // Tanpa centang, Admin tetap bisa membuat opname biasa.
    assert.equal((await buat(l, {}, admin)).isOpening, false)
  })

  test('lokasi yang sudah punya gerak stok ditolak, lokasi lain tidak terpengaruh', async () => {
    const [l, lain] = [await lokasiBaru(), await lokasiBaru()]
    await db.$transaction((tx) => catatGerak(tx, { docType: 'uji', docId: l, docNo: 'UJI', tanggal: hariIni(), oleh: null }, [{ productId: kopi, locationId: l, qty: 1 }]))
    await galat(() => buat(l), /sudah punya gerak stok/, 'locationId')
    assert.ok(await buat(lain))
  })
})

describe('posting opname saldo awal', () => {
  test('alasan dan jurnal diatur server, pembatalan membalik, lalu bisa diulang', async () => {
    const l = await lokasiBaru()
    const d = await buat(l)
    await hitung(d.id, [[kopi, '1000'], [gula, '500,5'], [tanpaHarga[0], '0']])
    // Alasan kiriman form diabaikan, dan pengajuan tidak menuntut alasan.
    const bKopi = await baris(d.id, kopi)
    await simpanHitungan(db, k(owner), owner, d.id, { [`hitung_${bKopi.id}`]: '1000', [`alasan_${bKopi.id}`]: String(rusak) })
    assert.equal((await baris(d.id, kopi)).reasonId, null)
    await galat(() => status(d.id, 'posting'), /perlu disetujui/)
    await status(d.id, 'ajukan')
    await assert.rejects(ubahStatusOpname(db, k(admin), admin, d.id, 'posting'), (e: unknown) => e instanceof GalatIzin)
    await status(d.id, 'posting')

    // 1.000 x 150,5 = 150.500 dan 500,5 x 12 = 6.006
    assert.deepEqual(await saldo(l), [[kopi, '1000', 150500n], [gula, '500.5', 6006n]])
    assert.deepEqual([(await baris(d.id, kopi)).reasonId, (await baris(d.id, gula)).reasonId, (await baris(d.id, tanpaHarga[0])).reasonId], [saldoAwal, saldoAwal, null])
    assert.deepEqual(await jurnal(d.id), [{ persediaan: 156506n, saldo_awal: -156506n }])
    await galat(() => buat(l), /sudah punya gerak stok/)

    await batal(d.id)
    assert.deepEqual(await saldo(l), [])
    assert.deepEqual(await jurnal(d.id), [{ persediaan: 156506n, saldo_awal: -156506n }, { persediaan: -156506n, saldo_awal: 156506n }])

    const ulang = await siap(l, [[kopi, '900']])
    assert.equal((await baris(ulang, kopi)).systemQty.toString(), '0')
    await status(ulang, 'posting')
    assert.deepEqual(await saldo(l), [[kopi, '900', 135450n]])
    assert.deepEqual(await jurnal(ulang), [{ persediaan: 135450n, saldo_awal: -135450n }])
  })

  test('syarat lokasi diperiksa lagi saat posting, termasuk gerak sesudah pembatalan', async () => {
    const l = await lokasiBaru()
    const [a, b] = [await siap(l), await siap(l)]
    await status(a, 'posting')
    await galat(() => status(b, 'posting'), /sudah punya gerak stok/)
    await batal(a)
    const p = await buatPenyesuaian(db, k(owner), owner, { locationId: String(l), date: tgl() })
    await tambahBarisPenyesuaian(db, k(owner), owner, p.id, { productId: String(gula), reasonId: String(rusak), direction: 'tambah', qty: '1' })
    await ubahStatusPenyesuaian(db, k(owner), owner, p.id, 'ajukan')
    await ubahStatusPenyesuaian(db, k(owner), owner, p.id, 'posting')
    // Gerak penyesuaian tetap dihitung walau penyesuaiannya sudah dibatalkan.
    await ubahStatusPenyesuaian(db, k(owner), owner, p.id, 'batal', { alasan: 'Salah lokasi' })
    await galat(() => status(b, 'posting'), /sudah punya gerak stok/)
    assert.equal((await db.stockOpname.findUniqueOrThrow({ where: { id: b } })).status, 'Diajukan')
  })

  test('opname biasa yang dibatalkan tetap dihitung sebagai gerak', async () => {
    const l = await lokasiBaru()
    const d = await buat(l, {})
    const b = await baris(d.id, gula)
    const alasan = (await pilihanAlasan(db, 'opname'))[0].id
    await simpanHitungan(db, k(owner), owner, d.id, { [`hitung_${b.id}`]: '5', [`alasan_${b.id}`]: String(alasan) })
    await status(d.id, 'ajukan')
    await status(d.id, 'posting')
    await batal(d.id)
    await galat(() => buat(l), /sudah punya gerak stok/)
  })

  test('hitungan lebih dari 0 tanpa harga menolak posting dan menyebut paling banyak lima nama', async () => {
    const l = await lokasiBaru()
    const satu = await siap(l, [[kopi, '10'], [tanpaHarga[0], '3'], [tanpaHarga[1], '0']])
    await galat(() => status(satu, 'posting'), /^1 produk .*Produk NOL1\./)
    assert.deepEqual(await saldo(l), [])
    assert.deepEqual(await jurnal(satu), [])
    assert.equal((await baris(satu, kopi)).reasonId, null)

    const banyak = await siap(l, tanpaHarga.map((p): [number, string] => [p, '1']))
    await galat(() => status(banyak, 'posting'), /^6 produk .*NOL1, Produk NOL2, Produk NOL3, Produk NOL4, Produk NOL5, dan lainnya\./)
    // Sesudah harganya diisi, opname yang sama bisa diposting tanpa hitung ulang.
    await db.product.update({ where: { id: tanpaHarga[0] }, data: { lastCost: 7 } })
    await status(satu, 'posting')
    assert.deepEqual(await saldo(l), [[kopi, '10', 1505n], [tanpaHarga[0], '3', 21n]])
    await db.product.update({ where: { id: tanpaHarga[0] }, data: { lastCost: 0 } })
  })
})

// CSV harga:awal untuk satu produk bersatuan gram.
const csvHarga = async (id: number, harga: string) => {
  const p = await db.product.findUniqueOrThrow({ where: { id } })
  return `kode,satuan_dasar,harga_usulan,harga_manual,sumber\n${p.code},gram,,${harga},`
}
let urutProduk = 0
async function produkBaru(lastCost: number) {
  const baseUnitId = (await db.unit.findUniqueOrThrow({ where: { name: 'gram' } })).id
  const code = `BARU${++urutProduk}`
  return (await db.product.create({ data: { code, name: `Produk ${code}`, kind: 'bahan', baseUnitId, categoryId: kategori, lastCost } })).id
}
// Barang keluar seperti penjualan, di lokasi yang mengizinkan stok minus. Mengembalikan nilai keluar (HPP).
const keluar = (productId: number, locationId: number, qty: number) =>
  db.$transaction(async (tx) => -(await catatGerak(tx, { docType: 'uji_jual', docId: productId, docNo: 'UJI', tanggal: hariIni(), oleh: null }, [{ productId, locationId, qty: -qty }], { izinkanMinus: true }))[0].nilai)

describe('memperbaiki harga sesudah opname saldo awal dibatalkan', () => {
  test('harga salah, batal, perbaiki lewat harga:awal, hitung ulang: stok, jurnal, dan HPP memakai harga baru', async () => {
    const [l, p] = [await lokasiBaru(), await produkBaru(100)]
    const salah = await siap(l, [[p, '10']])
    await status(salah, 'posting')
    assert.deepEqual(await saldo(l), [[p, '10', 1000n]])
    // Selama masih berlaku, harganya tidak bisa diubah.
    assert.equal((await terapkanHarga(db, await csvHarga(p, '7'))).dilewati.length, 1)
    await batal(salah)
    const h = await terapkanHarga(db, await csvHarga(p, '7'))
    assert.deepEqual([h.ubah.length, h.dilewati.length], [1, 0])

    const ulang = await siap(l, [[p, '10']])
    await status(ulang, 'posting')
    assert.deepEqual(await saldo(l), [[p, '10', 70n]])
    assert.deepEqual(await jurnal(ulang), [{ persediaan: 70n, saldo_awal: -70n }])
    assert.equal((await baris(ulang, p)).unitCost.toString(), '7')
    assert.equal(await keluar(p, l, 4), 28n)
    // Sesudah ada gerak lain, produk dilewati lagi walau opname-nya tidak bisa diulang.
    const lagi = await terapkanHarga(db, await csvHarga(p, '9'))
    assert.deepEqual([lagi.ubah.length, lagi.dilewati.length], [0, 1])
  })

  test('produk yang tidak dihitung ulang tidak membawa harga rata-rata opname yang batal', async () => {
    const [l, p] = [await lokasiBaru(), await produkBaru(100)]
    const salah = await siap(l, [[p, '10']])
    await status(salah, 'posting')
    await batal(salah)
    const s = await db.stockBalance.findUniqueOrThrow({ where: { productId_locationId: { productId: p, locationId: l } } })
    assert.deepEqual([s.qty.toString(), s.value, s.avgCost.toString()], ['0', 0n, '0'])
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: p } })).avgCost.toString(), '0')
    await terapkanHarga(db, await csvHarga(p, '7'))
    // HPP di layar resep (tanpa lokasi) dan HPP penjualan sama-sama memakai harga baru.
    const hpp = await hppResep(db, [{ id: 1, outputQty: 1, extraCost: 0n, bomLines: [{ productId: p, qty: 2 }] }], null)
    assert.equal(hpp.get(1)!.total, 14n)
    assert.equal(await keluar(p, l, 2), 14n)
  })

  test('saldo lokasi lain tetap dipakai, dan pembatalan dokumen biasa tetap menyimpan rata-ratanya', async () => {
    const [l, lain, p] = [await lokasiBaru(), await lokasiBaru(), await produkBaru(100)]
    const a = await siap(l, [[p, '10']])
    await status(a, 'posting')
    await status(await siap(lain, [[p, '5']]), 'posting')
    await batal(a)
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: p } })).avgCost.toString(), '100')
    // Lokasi lain masih berlaku, jadi harga produk ini tetap terkunci.
    assert.equal((await terapkanHarga(db, await csvHarga(p, '7'))).dilewati.length, 1)

    const [l2, p2] = [await lokasiBaru(), await produkBaru(50)]
    const d = await buatPenyesuaian(db, k(owner), owner, { locationId: String(l2), date: tgl() })
    await tambahBarisPenyesuaian(db, k(owner), owner, d.id, { productId: String(p2), reasonId: String(rusak), direction: 'tambah', qty: '3' })
    await ubahStatusPenyesuaian(db, k(owner), owner, d.id, 'ajukan')
    await ubahStatusPenyesuaian(db, k(owner), owner, d.id, 'posting')
    await ubahStatusPenyesuaian(db, k(owner), owner, d.id, 'batal', { alasan: 'Salah catat' })
    assert.equal((await db.stockBalance.findUniqueOrThrow({ where: { productId_locationId: { productId: p2, locationId: l2 } } })).avgCost.toString(), '50')
    assert.equal((await terapkanHarga(db, await csvHarga(p2, '7'))).dilewati.length, 1)
  })

  test('last_cost 0 menolak posting walau produk punya harga rata-rata gabungan', async () => {
    const [l, p] = [await lokasiBaru(), await produkBaru(0)]
    await db.$transaction((tx) => catatGerak(tx, { docType: 'uji', docId: p, docNo: 'UJI', tanggal: hariIni(), oleh: null }, [{ productId: p, locationId: gudang, qty: 1, hargaSatuan: 80 }]))
    const d = await siap(l, [[p, '1']])
    await galat(() => status(d, 'posting'), /^1 produk .*belum punya harga pokok/)
  })
})

describe('harga:awal bersamaan dengan posting', () => {
  // Menahan satu transaksi sampai dilepas, untuk mengatur urutan dua transaksi.
  function penahan() {
    let lepas = () => {}
    const tahan = new Promise<void>((r) => (lepas = r))
    return { tahan, lepas: () => lepas() }
  }
  const menunggu = (p: Promise<unknown>) => Promise.race([p.then(() => 'selesai', () => 'selesai'), new Promise((r) => setTimeout(() => r('menunggu'), 400))])

  test('posting menunggu harga yang sedang diganti lalu memakai harga baru', async () => {
    const db1 = buatKlien(url)
    try {
      const [l, p] = [await lokasiBaru(), await produkBaru(100)]
      const d = await siap(l, [[p, '10']])
      const t = penahan()
      const m = penahan()
      const harga = db1.$transaction(async (tx) => {
        // Sama dengan terapkanHarga, tetapi ditahan sebelum selesai.
        await tx.$executeRaw`LOCK TABLE stock_ledger IN SHARE ROW EXCLUSIVE MODE`
        await tx.product.update({ where: { id: p }, data: { lastCost: 7 } })
        m.lepas()
        await t.tahan
      })
      await m.tahan
      const posting = status(d, 'posting')
      assert.equal(await menunggu(posting), 'menunggu')
      t.lepas()
      await harga
      await posting
      assert.deepEqual(await saldo(l), [[p, '10', 70n]])
    } finally {
      await db1.$disconnect()
    }
  })

  test('harga:awal menunggu gerak yang belum selesai lalu melewati produknya', async () => {
    const db1 = buatKlien(url)
    try {
      const [l, p] = [await lokasiBaru(), await produkBaru(100)]
      const t = penahan()
      const m = penahan()
      const lain = db1.$transaction(async (tx) => {
        await catatGerak(tx, { docType: 'uji', docId: p, docNo: 'UJI', tanggal: hariIni(), oleh: null }, [{ productId: p, locationId: l, qty: 1 }])
        m.lepas()
        await t.tahan
      })
      await m.tahan
      const harga = terapkanHarga(db, await csvHarga(p, '7'))
      assert.equal(await menunggu(harga), 'menunggu')
      t.lepas()
      await lain
      const h = await harga
      assert.deepEqual([h.ubah.length, h.dilewati.length], [0, 1])
      assert.equal((await db.product.findUniqueOrThrow({ where: { id: p } })).lastCost.toString(), '100')
    } finally {
      await db1.$disconnect()
    }
  })

  test('siapa pun yang lebih dulu, nilai stok selalu sama dengan last_cost yang tersimpan', async () => {
    const [db1, db2] = [buatKlien(url), buatKlien(url)]
    try {
      for (let putaran = 0; putaran < 12; putaran++) {
        const [l, p] = [await lokasiBaru(), await produkBaru(100)]
        const d = await siap(l, [[p, '10']])
        const csv = await csvHarga(p, '7')
        const jeda = (ms: number) => new Promise((r) => setTimeout(r, ms))
        const [, h] = await Promise.all([jeda(putaran % 3).then(() => ubahStatusOpname(db1, k(owner), owner, d, 'posting')), jeda((putaran * 2) % 5).then(() => terapkanHarga(db2, csv))])
        const harga = (await db.product.findUniqueOrThrow({ where: { id: p } })).lastCost
        assert.equal(harga.toString(), h.ubah.length ? '7' : '100')
        assert.deepEqual(await saldo(l), [[p, '10', BigInt(harga.times(10).toFixed(0))]])
      }
    } finally {
      await Promise.all([db1.$disconnect(), db2.$disconnect()])
    }
  })
})

describe('posting bersamaan', () => {
  test('dua opname saldo awal di lokasi yang sama: tepat satu yang berhasil', async () => {
    // Tiap posting memakai klien sendiri supaya benar-benar berjalan di dua koneksi.
    const [db1, db2] = [buatKlien(url), buatKlien(url)]
    try {
      for (let putaran = 0; putaran < 5; putaran++) {
        const l = await lokasiBaru()
        const [a, b] = [await siap(l), await siap(l, [[gula, '700']])]
        const hasil = await Promise.allSettled([ubahStatusOpname(db1, k(owner), owner, a, 'posting'), ubahStatusOpname(db2, k(owner), owner, b, 'posting')])
        const gagal = hasil.filter((h): h is PromiseRejectedResult => h.status === 'rejected')
        assert.equal(gagal.length, 1)
        assert.match(String(gagal[0].reason.message), /sudah punya gerak stok/)
        assert.equal(await db.stockOpname.count({ where: { id: { in: [a, b] }, status: 'Diposting' } }), 1)
        assert.equal((await jurnal(a)).length + (await jurnal(b)).length, 1)
      }
    } finally {
      await Promise.all([db1.$disconnect(), db2.$disconnect()])
    }
  })

  test('opname saldo awal dan dokumen lain di lokasi yang sama saling menunggu tanpa buntu', async () => {
    const [db1, db2] = [buatKlien(url), buatKlien(url)]
    try {
      for (let putaran = 0; putaran < 8; putaran++) {
        const l = await lokasiBaru()
        // Putaran genap: baris saldo sudah ada dari opname saldo awal yang dibatalkan.
        if (putaran % 2 === 0) {
          const lama = await siap(l)
          await status(lama, 'posting')
          await batal(lama)
        }
        const a = await siap(l)
        const p = await buatPenyesuaian(db, k(owner), owner, { locationId: String(l), date: tgl() })
        for (const x of [gula, kopi]) await tambahBarisPenyesuaian(db, k(owner), owner, p.id, { productId: String(x), reasonId: String(rusak), direction: 'tambah', qty: '2' })
        await ubahStatusPenyesuaian(db, k(owner), owner, p.id, 'ajukan')
        const [opname, sesuai] = await Promise.allSettled([ubahStatusOpname(db1, k(owner), owner, a, 'posting'), ubahStatusPenyesuaian(db2, k(owner), owner, p.id, 'posting')])
        assert.equal(sesuai.status, 'fulfilled', String((sesuai as PromiseRejectedResult).reason))
        if (opname.status === 'rejected') assert.match(String(opname.reason.message), /sudah punya gerak stok/)
        const gerak = await db.stockLedger.findMany({ where: { locationId: l, OR: [{ docType: 'stock_adjustment' }, { docId: a }] }, orderBy: { id: 'asc' } })
        // Bila opname berhasil, semua geraknya tertulis sebelum gerak dokumen lain.
        assert.deepEqual(gerak.map((g) => g.docType), [...(opname.status === 'fulfilled' ? ['stock_opname', 'stock_opname'] : []), 'stock_adjustment', 'stock_adjustment'])
      }
    } finally {
      await Promise.all([db1.$disconnect(), db2.$disconnect()])
    }
  })

  test('posting menunggu transaksi yang gerak stoknya belum selesai, lalu menolak', async () => {
    const db1 = buatKlien(url)
    try {
      const l = await lokasiBaru()
      const a = await siap(l)
      let lepas = () => {}
      const tahan = new Promise<void>((r) => (lepas = r))
      let mulai = () => {}
      const sudahGerak = new Promise<void>((r) => (mulai = r))
      const lain = db1.$transaction(async (tx) => {
        await catatGerak(tx, { docType: 'uji', docId: l, docNo: 'UJI', tanggal: hariIni(), oleh: null }, [{ productId: tanpaHarga[2], locationId: l, qty: 1 }])
        mulai()
        await tahan
      })
      await sudahGerak
      const posting = status(a, 'posting').then(
        () => 'berhasil',
        (e: Error) => e.message,
      )
      assert.equal(await Promise.race([posting, new Promise((r) => setTimeout(() => r('menunggu'), 400))]), 'menunggu')
      lepas()
      await lain
      assert.match(await posting, /sudah punya gerak stok/)
    } finally {
      await db1.$disconnect()
    }
  })
})

describe('opname biasa dan penyesuaian tidak berubah', () => {
  test('alasan Saldo awal tidak ditawarkan dan ditolak bila dikirim', async () => {
    for (const tempat of ['opname', 'sesuai'] as const) assert.ok((await pilihanAlasan(db, tempat)).every((a) => a.code === null))
    const l = await lokasiBaru()
    const d = await buat(l, {})
    const b = await baris(d.id, kopi)
    await galat(() => simpanHitungan(db, k(owner), owner, d.id, { [`hitung_${b.id}`]: '5', [`alasan_${b.id}`]: String(saldoAwal) }), /tidak berlaku untuk opname/, `alasan_${b.id}`)
    const p = await buatPenyesuaian(db, k(owner), owner, { locationId: String(l), date: tgl() })
    await galat(() => tambahBarisPenyesuaian(db, k(owner), owner, p.id, { productId: String(kopi), reasonId: String(saldoAwal), direction: 'tambah', qty: '1' }), /tidak berlaku untuk penyesuaian/, 'reasonId')
  })

  test('opname biasa tetap menuntut alasan, boleh di lokasi bergerak, boleh tanpa harga, dan masuk selisih persediaan', async () => {
    const l = await lokasiBaru()
    const d = await buat(l, {})
    const [bKopi, bNol] = [await baris(d.id, kopi), await baris(d.id, tanpaHarga[0])]
    const alasan = String((await db.stockReason.findFirstOrThrow({ where: { name: 'Selisih hitung' } })).id)
    await simpanHitungan(db, k(owner), owner, d.id, { [`hitung_${bKopi.id}`]: '10', [`hitung_${bNol.id}`]: '4' })
    await galat(() => status(d.id, 'ajukan'), /Alasan wajib/)
    await simpanHitungan(db, k(owner), owner, d.id, { [`hitung_${bKopi.id}`]: '10', [`alasan_${bKopi.id}`]: alasan, [`hitung_${bNol.id}`]: '4', [`alasan_${bNol.id}`]: alasan })
    await status(d.id, 'ajukan')
    await status(d.id, 'posting')
    assert.deepEqual(await jurnal(d.id), [{ persediaan: 1505n, selisih_persediaan: -1505n }])
    assert.deepEqual(await saldo(l), [[kopi, '10', 1505n], [tanpaHarga[0], '4', 0n]])
    assert.ok(await buat(l, {}))
  })
})

test('saldo cocok dengan ledger sesudah semua dokumen', async () => {
  assert.deepEqual(await periksaSaldo(db), [])
  assert.equal(await periksaRantai(db), 0)
})
