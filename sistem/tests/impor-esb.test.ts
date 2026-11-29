// Tes impor master ESB (tugas 007, KONTRAK 11 butir 170). Fixture di tests/fixtures/esb berbentuk sama dengan berkas
// ekspor ESB, tetapi isinya karangan. Basis data uji memakai greenbox_uji_<acak> dari db-uji.ts.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import type { Db } from '../src/lib/db'
import { isiMetodeBayar } from '../src/lib/impor-menu'
import { bacaFolderEsb, rupiahApi, type DataEsb } from '../src/lib/impor-esb/baca'
import { cetakRencana, pathLembarSah, susunLembarOpname, tulisLembarOpname } from '../src/lib/impor-esb/cetak'
import { bacaKeadaan, kanonSatuan, kunciMenu, kunciSatuan, petaSatuan, susunRencana, type Rencana } from '../src/lib/impor-esb/rencana'
import { terapkanRencana } from '../src/lib/impor-esb/terapkan'
import { isiBawaanStok } from '../src/lib/stok/bawaan'
import { siapkanDbUji } from './db-uji'

const FIXTURE = path.resolve('tests', 'fixtures', 'esb')
let db: Db
let hapus: () => Promise<void>
let data: DataEsb
let rencana: Rencana

const nama = (x: { nama: string }[]) => x.map((y) => y.nama)

before(async () => {
  ;({ db, hapus } = await siapkanDbUji('esb'))
  data = bacaFolderEsb(FIXTURE)
  // Keadaan mirip produksi: satuan bawaan, metode bayar bawaan, satu menu lama yang cocok, satu yang tidak ada di ESB,
  // dan satu pemasok lama yang namanya sama dengan pemasok ESB.
  await isiBawaanStok(db)
  await isiMetodeBayar(db)
  await db.menuCategory.create({ data: { code: 'kopi', name: 'Kopi' } })
  await db.menuItem.create({ data: { name: 'Kopi Susu Tiruan', category: 'kopi', price: 25000n } })
  await db.menuItem.create({ data: { name: 'Menu Lama Tiruan', category: 'kopi', price: 18000n } })
  await db.supplier.create({ data: { code: 'SUP-LAMA', name: 'Warung Tiruan' } })
  // Bahan lama bernama sama dengan produk ESB, bersatuan dasar mililiter (ESB memakai ML).
  const ml = await db.unit.findUniqueOrThrow({ where: { name: 'mililiter' } })
  await db.product.create({ data: { code: 'BHN-SUSU-UJI', name: 'Susu Tiruan', kind: 'bahan', baseUnitId: ml.id } })
  rencana = susunRencana(data, await bacaKeadaan(db))
})
after(async () => {
  await hapus()
})

describe('pembaca berkas ESB', () => {
  test('baris kosong dan baris total dibuang, format angka Indonesia dibaca', () => {
    assert.equal(data.formula.length, 5)
    assert.equal(data.formula.reduce((n, f) => n + f.baris.length, 0), 10)
    const kopiSusu = data.formula.find((f) => f.nama === 'KOPI SUSU TIRUAN')!
    assert.equal(kopiSusu.baris[0].qty!.toString(), '0.02')
    assert.equal(kopiSusu.baris[1].qty!.toString(), '1100')
    const kopi = data.produk.find((p) => p.nama === 'Biji Kopi Tiruan')!
    assert.equal(kopi.satuan.find((s) => s.nama === 'PACK@1000GR')!.faktor.toString(), '1000')
    assert.equal(data.posisiStok.length, 2)
    assert.equal(data.posisiStok[0].qty.toString(), '1350.5')
  })

  test('harga API POS dan kunci pencocokan', () => {
    assert.equal(rupiahApi('60000.0000'), 60000n)
    assert.equal(rupiahApi('0'), null)
    assert.equal(kunciSatuan('batch@500gr'), kunciSatuan('batch @500GR'))
    assert.equal(kunciMenu('kopi-susu  tiruan'), kunciMenu('Kopi Susu Tiruan'))
    assert.equal(data.menu.find((m) => m.nama === 'Tambahan Tanpa Harga')!.harga.dineIn, null)
  })
})

describe('padanan satuan', () => {
  test('GR, ML, KG, LITER, PCS sama dengan gram, mililiter, kilogram, liter, pcs; lainnya tidak ditebak', () => {
    assert.deepEqual(['GR', 'ml', 'Kg', 'LITER', 'PCS'].map(kanonSatuan), ['gram', 'mililiter', 'kilogram', 'liter', 'pcs'])
    assert.equal(kanonSatuan('Porsi'), 'porsi')
    assert.notEqual(kanonSatuan('KG'), kanonSatuan('GR'))
    const peta = petaSatuan([
      { name: 'gram', nilai: 1 },
      { name: 'GR', nilai: 2 },
    ])
    assert.equal(peta.cari('GR'), 2, 'nama persis didahulukan')
    assert.equal(peta.cari('gr'), 2)
    assert.equal(peta.cari('gram'), 1)
    assert.equal(petaSatuan([{ name: 'gram', nilai: 1 }]).cari('GR'), 1)
    assert.equal(petaSatuan([{ name: 'gram', nilai: 1 }]).cari('ons'), undefined)
  })

  test('resep memakai bahan lama bersatuan dasar mililiter dengan faktor dari tabel satuan ESB', () => {
    const sirup = rencana.resep.baru.find((r) => r.name === 'WIP SIRUP TIRUAN')!
    assert.deepEqual(sirup.baris.map((b) => [b.produk, b.qty.toString()]), [['Gula Tiruan', '300'], ['Susu Tiruan', '250']])
    const kopiSusu = rencana.resep.baru.find((r) => r.name === 'KOPI SUSU TIRUAN')!
    assert.deepEqual(kopiSusu.baris.map((b) => [b.produk, b.qty.toString()]), [['Biji Kopi Tiruan', '20'], ['Susu Tiruan', '1100']])
  })
})

describe('rencana (mode baca)', () => {
  test('menghitung jumlah per jenis tanpa menulis', async () => {
    const [unit, produk] = [await db.unit.count(), await db.product.count()]
    const r = susunRencana(data, await bacaKeadaan(db))
    assert.equal(await db.unit.count(), unit)
    assert.equal(await db.product.count(), produk)
    assert.deepEqual(r.sumber, { satuan: 7, bahan: 6, formula: 5, barisFormula: 10, menu: 6, menuAktif: 5, paket: 2, paketDuaIsi: 1, pemasok: 3 })
    const teks = cetakRencana(r)
    assert.match(teks, /6 bahan, 5 formula berbaris/)
    assert.doesNotMatch(teks, /Toko Tiruan|Budi Contoh|Jl\. Contoh/)
  })

  test('satuan dicocokkan tanpa peduli huruf besar dan spasi', () => {
    assert.deepEqual(rencana.satuan.baru.map((s) => s.name), ['batch @500GR', 'PACK@1000GR', 'Botol@1 L', 'KARUNG@5000GR'])
    assert.deepEqual(rencana.satuan.dilewati, [
      { nama: 'GR', alasan: 'sudah ada sebagai gram' },
      { nama: 'ML', alasan: 'sudah ada sebagai mililiter' },
      { nama: 'Pcs', alasan: 'sudah ada sebagai pcs' },
    ])
  })

  test('produk tanpa tabel satuan gagal dengan alasan, resep yang memakainya ikut gagal', () => {
    assert.equal(rencana.produk.baru.length, 4)
    assert.deepEqual(rencana.produk.dilewati, [{ nama: 'Susu Tiruan', alasan: 'nama sudah dipakai produk BHN-SUSU-UJI' }])
    assert.deepEqual(nama(rencana.produk.gagal), ['Produk Rusak Tiruan'])
    assert.equal(rencana.produk.konversiNonaktif, 1)
    assert.deepEqual(nama(rencana.resep.gagal), ['RESEP RUSAK', 'BAHAN HILANG'])
    assert.match(rencana.resep.gagal[1].alasan, /Bahan Tak Ada \(tidak ditemukan\)/)
  })

  test('menu cocok, baru, paket, dan tanpa harga', () => {
    assert.deepEqual(rencana.menu.baru.map((m) => m.name), ['Latte Tiruan', 'Roti Tiruan', 'Menu Resep Rusak'])
    assert.deepEqual(rencana.menu.diperbarui.map((m) => [m.name, m.hargaLama, m.hargaBaru, m.resepBaru]), [['Kopi Susu Tiruan', 25000n, 27000n, 'KOPI SUSU TIRUAN']])
    assert.deepEqual(rencana.menu.dilewati, [{ nama: 'Roti + Latte Hemat', alasan: 'menu paket, diimpor sebagai paket set' }])
    assert.deepEqual(nama(rencana.menu.gagal), ['Tambahan Tanpa Harga'])
    assert.equal(rencana.menu.baru.find((m) => m.name === 'Menu Resep Rusak')!.resep, null)
    assert.deepEqual(rencana.kategoriMenu.baru, [
      { code: 'kopi-tiruan', name: 'KOPI TIRUAN' },
      { code: 'makanan-tiruan', name: 'MAKANAN TIRUAN' },
    ])
  })

  test('catatan untuk laporan', () => {
    assert.deepEqual(rencana.catatan.menuLamaTanpaEsb, ['Menu Lama Tiruan'])
    assert.deepEqual(rencana.catatan.hargaBeda.map((h) => h.nama), ['Latte Tiruan', 'Roti Tiruan'])
    assert.deepEqual(rencana.catatan.metodeTanpaPadanan, ['EDC BCA (nonaktif di ESB)', 'TRANSFER'])
    assert.deepEqual(rencana.catatan.resepTanpaMenu, ['BAHAN HILANG'])
    assert.equal(rencana.catatan.pilihanSusu.length, 1)
  })
})

describe('terapkan', () => {
  before(async () => {
    await terapkanRencana(db, rencana)
  })

  test('produk, kategori, satuan dasar, dan konversi', async () => {
    const kopi = await db.product.findUniqueOrThrow({ where: { code: 'ESB-011' }, include: { baseUnit: true, category: true, productUnits: { include: { unit: true } } } })
    assert.equal(kopi.name, 'Biji Kopi Tiruan')
    assert.equal(kopi.kind, 'bahan')
    assert.equal(kopi.baseUnit.name, 'gram')
    assert.equal(kopi.category!.name, 'DRY')
    assert.equal(kopi.avgCost.toString(), '0')
    assert.deepEqual(
      kopi.productUnits.map((u) => [u.unit.name, u.factorToBase.toString(), u.isPurchase, u.isDefault]),
      [['PACK@1000GR', '1000', true, true]],
    )
    const gelas = await db.product.findUniqueOrThrow({ where: { code: 'ESB-013' }, include: { baseUnit: true } })
    assert.equal(gelas.baseUnit.name, 'pcs')
    const wip = await db.product.findUniqueOrThrow({ where: { code: 'ESB-014' }, include: { category: true } })
    assert.equal(wip.kind, 'setengah_jadi')
    assert.equal(wip.category!.kind, 'setengah_jadi')
    assert.equal((await db.product.findUniqueOrThrow({ where: { code: 'ESB-015' } })).active, false)
    assert.equal(await db.product.count({ where: { code: 'ESB-016' } }), 0)
    assert.equal(await db.unit.count({ where: { name: { in: ['batch@500gr', 'batch @500GR'] } } }), 1)
  })

  test('BOM assembly dengan satuan batch dan qty ke satuan dasar', async () => {
    const bom = await db.bom.findFirstOrThrow({ where: { name: 'WIP SIRUP TIRUAN' }, include: { product: true, unit: true, bomLines: { include: { product: true }, orderBy: { id: 'asc' } } } })
    assert.equal(bom.kind, 'assembly')
    assert.match(bom.code, /^BA-/)
    assert.equal(bom.product!.name, 'WIP Sirup Tiruan')
    assert.equal(bom.unit!.name, 'gram')
    assert.equal(bom.outputQty.toString(), '500')
    assert.deepEqual(bom.bomLines.map((l) => [l.product.name, l.qty.toString()]), [['Gula Tiruan', '300'], ['Susu Tiruan', '250']])
    assert.equal(bom.product!.bomId, bom.id)
  })

  test('resep menu ditautkan ke menu baru dan menu lama yang cocok', async () => {
    const latte = await db.menuItem.findFirstOrThrow({ where: { name: 'Latte Tiruan' }, include: { bom: { include: { bomLines: { include: { product: true }, orderBy: { id: 'asc' } } } } } })
    assert.equal(latte.price, 30000n)
    assert.equal(latte.category, 'kopi-tiruan')
    assert.equal(latte.bom!.kind, 'menu')
    assert.deepEqual(latte.bom!.bomLines.map((l) => [l.product.name, l.qty.toString()]), [['Biji Kopi Tiruan', '18'], ['Susu Tiruan', '150'], ['Gelas Tiruan', '1'], ['WIP Sirup Tiruan', '20']])
    const lama = await db.menuItem.findFirstOrThrow({ where: { name: 'Kopi Susu Tiruan' }, include: { bom: { include: { bomLines: { orderBy: { id: 'asc' } } } }, priceRows: true } })
    assert.equal(lama.price, 27000n)
    assert.equal(lama.category, 'kopi')
    assert.equal(lama.bom!.name, 'KOPI SUSU TIRUAN')
    assert.deepEqual(lama.bom!.bomLines.map((l) => l.qty.toString()), ['20', '1100'])
    assert.deepEqual(lama.priceRows.map((r) => [r.oldPrice, r.newPrice]), [[25000n, 27000n]])
    assert.equal((await db.menuItem.findFirstOrThrow({ where: { name: 'Roti Tiruan' } })).active, false)
    assert.equal((await db.menuItem.findFirstOrThrow({ where: { name: 'Menu Resep Rusak' } })).bomId, null)
    assert.equal(await db.menuItem.count({ where: { name: { in: ['Tambahan Tanpa Harga', 'Roti + Latte Hemat'] } } }), 0)
    assert.equal((await db.menuItem.findFirstOrThrow({ where: { name: 'Menu Lama Tiruan' } })).price, 18000n)
  })

  test('paket dan pemasok', async () => {
    const paket = await db.menuSet.findMany({ include: { mainItem: true, drinkItem: true } })
    assert.deepEqual(paket.map((p) => [p.name, p.mainItem.name, p.drinkItem.name, p.price, p.normalPrice]), [['Roti + Latte Hemat', 'Roti Tiruan', 'Latte Tiruan', 42000n, 50000n]])
    const pemasok = await db.supplier.findMany({ where: { code: { startsWith: 'SUP-ESB-' } }, orderBy: { code: 'asc' } })
    assert.deepEqual(pemasok.map((s) => [s.code, s.name, s.creditDays, s.address, s.contact, s.phone]), [
      ['SUP-ESB-001', 'Toko Tiruan Satu', 14, 'Jl. Contoh 1', 'Budi Contoh', ''],
      ['SUP-ESB-002', 'Toko Tiruan Dua', 0, '', '', '0800000000'],
    ])
  })

  test('stok, saldo, dan jurnal tidak disentuh, audit satu baris per jenis', async () => {
    assert.equal(await db.stockLedger.count(), 0)
    assert.equal(await db.journal.count(), 0)
    const audit = await db.auditLog.findMany({ where: { action: 'impor.esb' }, orderBy: { id: 'asc' } })
    assert.deepEqual(audit.map((a) => a.docType), ['unit', 'product', 'bom', 'menu_item', 'menu_set', 'supplier'])
    assert.match(audit[2].summary, /resep: 3 baru, 0 diperbarui, 0 dilewati, 2 gagal/)
  })

  test('jalan kedua 0 baru dan 0 diperbarui', async () => {
    const auditSebelum = await db.auditLog.count()
    const r2 = susunRencana(data, await bacaKeadaan(db))
    for (const jenis of ['satuan', 'kategoriProduk', 'produk', 'resep', 'kategoriMenu', 'menu', 'paket', 'pemasok'] as const) assert.equal(r2[jenis].baru.length, 0, jenis)
    assert.equal(r2.menu.diperbarui.length, 0)
    const h = await terapkanRencana(db, r2)
    assert.deepEqual(Object.values(h), Array(6).fill({ baru: 0, diperbarui: 0 }))
    assert.equal(await db.auditLog.count(), auditSebelum)
    assert.equal(await db.menuPriceHistory.count(), 1)
  })
})

describe('lembar opname', () => {
  test('CSV berisi produk, satuan dasar, dan qty ESB, hanya ke folder sementara', () => {
    const csv = susunLembarOpname(data).trim().split('\n')
    assert.equal(csv[0], 'produk,satuan_dasar,qty_esb')
    assert.equal(csv[1], 'Biji Kopi Tiruan,GR,1350.5')
    assert.equal(csv[2], 'Susu Tiruan,ML,-40')
    assert.equal(csv[3], 'Gelas Tiruan,Pcs,')
    assert.equal(pathLembarSah(path.resolve('tests', 'opname.csv')), null)
    const berkas = `/tmp/uji-opname-esb-${process.pid}.csv`
    const h = tulisLembarOpname(data, berkas)
    assert.equal(h.jumlah, 6)
    assert.equal(readFileSync(h.tujuan, 'utf8').split('\n')[1], 'Biji Kopi Tiruan,GR,1350.5')
    rmSync(h.tujuan)
    assert.equal(existsSync(h.tujuan), false)
    assert.throws(() => tulisLembarOpname(data, path.resolve('tests', 'opname.csv')), /hanya boleh ditulis ke \/tmp/)
  })
})
