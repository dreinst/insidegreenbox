// Waste menu (KONTRAK 11 butir 167): bahan resep berkurang lewat mesin stok, nilai dijurnal ke beban waste, menu tanpa
// resep, stok minus mengikuti saklar, izin per peran, pembatalan membalik stok dan jurnal, laporan per hari dan per menu,
// alasan bawaan Pecah, dan migrasi izin.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { ZodError } from 'zod'
import { GalatAturan, GalatIzin } from '../src/lib/aksi'
import { pasangBawaanAkuntansi } from '../src/lib/akuntansi/pemetaan'
import type { Db } from '../src/lib/db'
import { muatIzin, type Pengguna } from '../src/lib/izin-inti'
import { keCsv } from '../src/lib/laporan-kolom'
import { simpanBahan, tambahResep } from '../src/lib/produksi/resep'
import { bukaShift } from '../src/lib/shift'
import { isiBawaanStok } from '../src/lib/stok/bawaan'
import { hariIni } from '../src/lib/stok/dokumen'
import { catatGerak, saldoDi } from '../src/lib/stok/mesin'
import { batalWaste, catatWaste, daftarWaste, laporanWaste, tabelWaste } from '../src/lib/stok/waste'
import { tanggalIso } from '../src/lib/waktu'
import { buatAktor, k, muatAktor, siapkanDbUji } from './db-uji'
import { siapkanToko } from './toko-uji'

let db: Db
let hapus: () => Promise<void>
let owner: Pengguna
let kasir: Pengguna
let finance: Pengguna
let toko: Awaited<ReturnType<typeof siapkanToko>>
let teh = 0
let daun = 0
let outlet = 0
let w1 = 0
const HARI = tanggalIso(new Date())

const saldoAkun = async (kode: string) => {
  const [r] = await db.$queryRaw<{ n: bigint }[]>`SELECT COALESCE(SUM(l.debit - l.credit), 0)::bigint AS n FROM journal_line l JOIN journal j ON j.id = l.journal_id JOIN account a ON a.id = l.account_id WHERE a.code = ${kode} AND j.posted_at IS NOT NULL`
  return Number(r.n)
}
const qtyDaun = async () => Number((await saldoDi(db, daun, outlet)).qty)

before(async () => {
  ;({ db, hapus } = await siapkanDbUji('waste'))
  owner = await buatAktor(db, 'owner', 'owner1')
  kasir = await buatAktor(db, 'kasir', 'kasir1')
  finance = await buatAktor(db, 'finance', 'finance1')
  toko = await siapkanToko(db)
  await isiBawaanStok(db)
  await pasangBawaanAkuntansi(db)
  outlet = (await db.location.findUniqueOrThrow({ where: { code: 'OUTLET' } })).id
  const gram = (await db.unit.findFirstOrThrow({ where: { name: 'gram' } })).id
  daun = (await db.product.create({ data: { code: 'DAUN', name: 'Daun teh', baseUnitId: gram, kind: 'bahan' } })).id
  await db.$transaction((tx) => catatGerak(tx, { docType: 'uji', docId: 1, docNo: 'UJI-1', tanggal: hariIni(), oleh: null }, [{ productId: daun, locationId: outlet, qty: 1000, hargaSatuan: 200 }]))
  teh = (await db.menuItem.create({ data: { name: 'Teh Tarik', category: 'kopi', price: 18000n } })).id
  const r = await tambahResep(db, k(owner), owner, { kind: 'menu', name: 'Resep Teh Tarik', menuItemId: String(teh) })
  await simpanBahan(db, k(owner), owner, r.id, { productId: String(daun), qty: '10' })
  await bukaShift(db, k(kasir), kasir, { modal: '0' })
})
after(() => hapus())

describe('waste menu', () => {
  test('kasir mencatat waste: bahan resep berkurang, nilai ke beban waste, tercatat di shift dan audit', async () => {
    const w = await catatWaste(db, k(kasir), kasir, { menuItemId: String(teh), qty: '3', alasan: 'Basi lewat jam' })
    w1 = w.id
    assert.match(w.no, /^WM-\d{4}-\d{4}$/)
    assert.deepEqual([w.status, Number(w.value), w.noRecipe, w.locationId, w.menuName], ['Diposting', 6000, false, outlet, 'Teh Tarik'])
    assert.ok(w.shiftId, 'waste dari kasir yang shift-nya terbuka ditautkan ke shift itu')
    assert.equal(await qtyDaun(), 970)
    const baris = await db.journalLine.findMany({ where: { journal: { sourceType: 'menu_waste', sourceId: w.id } }, include: { account: { select: { code: true } } }, orderBy: { account: { code: 'asc' } } })
    assert.deepEqual(baris.map((l) => [l.account.code, Number(l.debit), Number(l.credit)]), [['1-1500', 0, 6000], ['6-1800', 6000, 0]])
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'waste.catat', docId: String(w.id) } })
    assert.match(audit.summary, /3 x Teh Tarik di Outlet, alasan: Basi lewat jam/)
  })

  test('menu tanpa resep tetap tercatat bernilai 0 tanpa gerak stok dan tanpa jurnal', async () => {
    const w = await catatWaste(db, k(kasir), kasir, { menuItemId: String(toko.menu.Croissant), qty: '2', alasan: 'Jatuh' })
    assert.deepEqual([Number(w.value), w.noRecipe, w.tanpaResep], [0, true, true])
    assert.equal(await db.stockLedger.count({ where: { docType: 'menu_waste', docId: w.id } }), 0)
    assert.equal(await db.journal.count({ where: { sourceType: 'menu_waste', sourceId: w.id } }), 0)
  })

  test('validasi, izin per peran, dan stok kurang tanpa saklar jual stok minus', async () => {
    await assert.rejects(catatWaste(db, k(kasir), kasir, { menuItemId: String(teh), qty: '0', alasan: 'Basi' }), (e: unknown) => e instanceof ZodError)
    await assert.rejects(catatWaste(db, k(kasir), kasir, { menuItemId: String(teh), qty: '1', alasan: 'x' }), (e: unknown) => e instanceof ZodError)
    await assert.rejects(catatWaste(db, k(finance), finance, { menuItemId: String(teh), qty: '1', alasan: 'Basi' }), (e: unknown) => e instanceof GalatIzin)
    const nonaktif = await db.menuItem.create({ data: { name: 'Menu Lama', category: 'kopi', price: 1000n, active: false } })
    await assert.rejects(catatWaste(db, k(kasir), kasir, { menuItemId: String(nonaktif.id), qty: '1', alasan: 'Basi' }), (e: unknown) => e instanceof GalatAturan && e.kolom === 'menuItemId')
    const izin = await muatIzin(db, kasir.peran.id)
    assert.equal(izin['stok.waste'], 'LT')
    assert.equal((await muatIzin(db, owner.peran.id))['stok.waste'], 'LTP')
    // Tanpa saklar pos.jual_stok_minus, waste yang membuat stok minus ditolak dan tidak menyimpan apa pun.
    await db.roleFeatureSwitch.updateMany({ where: { roleId: kasir.peran.id, featureSwitch: { code: 'pos.jual_stok_minus' } }, data: { enabled: false } })
    const tanpaMinus = await muatAktor(db, 'kasir1')
    const sebelum = await db.menuWaste.count()
    await assert.rejects(catatWaste(db, k(tanpaMinus), tanpaMinus, { menuItemId: String(teh), qty: '200', alasan: 'Salah buat' }), (e: unknown) => e instanceof GalatAturan && /tidak cukup/.test(e.message))
    assert.equal(await db.menuWaste.count(), sebelum)
    assert.equal(await qtyDaun(), 970)
  })

  test('batal: butuh Posting dan saklar batal posting, bahan kembali, jurnal dibalik, laporan tidak menghitungnya', async () => {
    await assert.rejects(batalWaste(db, k(kasir), kasir, w1, { alasan: 'Salah catat menu' }), (e: unknown) => e instanceof GalatIzin)
    await assert.rejects(batalWaste(db, k(owner), owner, w1, { alasan: 'x' }), (e: unknown) => e instanceof ZodError)
    const w2 = await catatWaste(db, k(owner), owner, { menuItemId: String(teh), qty: '1', alasan: 'Uji resep' })
    const b = await batalWaste(db, k(owner), owner, w1, { alasan: 'Salah catat menu' })
    assert.equal(b.status, 'Batal')
    assert.ok(b.reversalJournalId)
    assert.equal(await qtyDaun(), 990)
    assert.equal(await saldoAkun('6-1800'), 2000, 'hanya waste w2 yang tersisa di beban')
    await assert.rejects(batalWaste(db, k(owner), owner, w1, { alasan: 'Salah catat lagi' }), (e: unknown) => e instanceof GalatAturan && /sudah dibatalkan/.test(e.message))
    assert.ok(await db.auditLog.findFirst({ where: { action: 'waste.batal', docId: String(w1) } }))

    const hari = await laporanWaste(db, { dari: HARI, sampai: HARI, kelompok: 'hari' })
    assert.deepEqual(hari.baris.map((x) => [x.label, x.n, x.qty, x.nilai]), [[HARI, 2, 3, 2000]], 'Croissant 2 porsi bernilai 0 dan Teh 1 porsi; yang batal tidak ikut')
    const menu = await laporanWaste(db, { dari: HARI, sampai: HARI, kelompok: 'menu' })
    assert.deepEqual(menu.baris.map((x) => [x.label, x.qty, x.nilai]), [['Teh Tarik', 1, 2000], ['Croissant', 2, 0]])
    const csv = keCsv(tabelWaste(menu, { nilai: true })).trim().split('\r\n')
    assert.equal(csv[0], 'Menu,Catatan,Porsi,Nilai bahan')
    assert.equal(csv.at(-1), 'Jumlah,2,3,2000')
    assert.ok(!keCsv(tabelWaste(menu, { nilai: false })).includes('Nilai bahan'))
    const daftar = await daftarWaste(db, { dari: HARI, sampai: HARI })
    assert.deepEqual(daftar.baris.map((x) => x.id), [w2.id, w1 + 1, w1], 'urut terbaru dulu, yang batal tetap tampil')
  })

  test('alasan bawaan Pecah untuk barang pecah, dan migrasi izin stok.waste untuk basis data yang sudah berjalan', async () => {
    assert.ok(await db.stockReason.findFirst({ where: { name: 'Pecah', appliesTo: 'sesuai' } }))
    await db.rolePermission.deleteMany({ where: { menuCode: 'stok.waste' } })
    const sql = readFileSync(new URL('../prisma/migrations/20261127100300_template_waste_menu/migration.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '')
    for (const q of sql.split(';').filter((x) => x.includes('role_permission'))) await db.$executeRawUnsafe(q)
    const izin = Object.fromEntries((await db.rolePermission.findMany({ where: { menuCode: 'stok.waste' }, include: { role: true } })).map((r) => [r.role.code, `${r.canView ? 'L' : ''}${r.canCreate ? 'T' : ''}${r.canPost ? 'P' : ''}`]))
    assert.deepEqual(izin, { owner: 'LTP', superadmin: 'LTP', admin: 'LTP', kasir: 'LT', finance: '' })
  })
})
