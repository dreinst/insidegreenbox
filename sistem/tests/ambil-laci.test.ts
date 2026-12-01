// Pengambilan dan pengembalian uang laci (KONTRAK 11 butir 167): isian pengambil, penanda harus kembali, pengembalian
// sebagian dan lintas shift, kas seharusnya, jurnal ke Piutang Pengambilan Laci, audit, dan slip.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { ZodError } from 'zod'
import { GalatAturan } from '../src/lib/aksi'
import type { Db } from '../src/lib/db'
import { kasSeharusnya } from '../src/lib/hitung-kasir'
import type { Pengguna } from '../src/lib/izin-inti'
import { simpanPenjualan } from '../src/lib/penjualan'
import { ambilSlipLaci, bukaShift, catatKasLaci, daftarPengambilan, tutupShift } from '../src/lib/shift'
import { buatAktor, k, muatAktor, siapkanDbUji } from './db-uji'
import { siapkanToko } from './toko-uji'

let db: Db
let hapus: () => Promise<void>
let owner: Pengguna
let kasir: Pengguna
let kasir2: Pengguna
let toko: Awaited<ReturnType<typeof siapkanToko>>
let s1 = 0
let ambil = 0
let tunai = 0

const galatZod = (kolom: string) => (e: unknown) => e instanceof ZodError && e.issues.some((i) => i.path[0] === kolom)
const galatAturan = (pesan: RegExp, kolom?: string) => (e: unknown) => e instanceof GalatAturan && pesan.test(e.message) && (!kolom || e.kolom === kolom)
const saldoAkun = async (kode: string) => {
  const [r] = await db.$queryRaw<{ n: bigint }[]>`SELECT COALESCE(SUM(l.debit - l.credit), 0)::bigint AS n FROM journal_line l JOIN journal j ON j.id = l.journal_id JOIN account a ON a.id = l.account_id WHERE a.code = ${kode} AND j.posted_at IS NOT NULL`
  return Number(r.n)
}
const barisJurnal = (moveId: number) =>
  db.journalLine.findMany({ where: { journal: { sourceType: 'shift_cash_move', sourceId: moveId } }, include: { account: { select: { code: true } } }, orderBy: { account: { code: 'asc' } } })

before(async () => {
  ;({ db, hapus } = await siapkanDbUji('ambillaci'))
  owner = await buatAktor(db, 'owner', 'owner1')
  kasir = await buatAktor(db, 'kasir', 'kasir1')
  kasir2 = await buatAktor(db, 'kasir', 'kasir2')
  toko = await siapkanToko(db)
  s1 = (await bukaShift(db, k(kasir), kasir, { modal: '200000' })).id
  const j = await simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuItemId: toko.menu['Kopi Susu'], qty: 2 }], bayar: [{ metodeId: toko.metode.Tunai, jumlah: 100000 }] })
  tunai = Number(j.total) + j.pembulatan
})
after(() => hapus())

describe('pengambilan uang laci', () => {
  test('validasi isian pengambil, nama lain, dan penanda harus kembali', async () => {
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '50000', alasan: 'Belanja', harusKembali: 'on' }), galatZod('diambilOleh'))
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '50000', alasan: 'Belanja', diambilOleh: 'lain', namaPengambil: '' }), galatZod('namaPengambil'))
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'masuk', jumlah: '50000', alasan: 'Receh', harusKembali: 'on' }), galatZod('diambilOleh'))
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '50000', alasan: '', diambilOleh: 'lain', namaPengambil: 'Ujang' }), galatZod('alasan'))
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '50000', alasan: 'Belanja', diambilOleh: 'u:999999' }), galatAturan(/Pengambil tidak ditemukan/, 'diambilOleh'))
    assert.equal(await db.shiftCashMove.count(), 0)
  })

  test('ambil yang harus kembali dijurnal ke Piutang Pengambilan Laci, ambil biasa ke beban', async () => {
    const m = await catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '50.000', alasan: 'Belanja pasar mendadak', diambilOleh: `u:${kasir2.id}`, harusKembali: 'on' })
    ambil = m.id
    assert.deepEqual([m.takenBy, m.takenByName, m.mustReturn, m.returnOfId], [kasir2.id, 'kasir2', true, null])
    assert.deepEqual((await barisJurnal(m.id)).map((l) => [l.account.code, Number(l.debit), Number(l.credit)]), [['1-1100', 0, 50000], ['1-1900', 50000, 0]])
    const biasa = await catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '10000', alasan: 'Es batu', diambilOleh: 'lain', namaPengambil: 'Pak Ujang' })
    assert.deepEqual([biasa.takenBy, biasa.takenByName, biasa.mustReturn], [null, 'Pak Ujang', false])
    assert.ok((await barisJurnal(biasa.id)).some((l) => l.account.code === '6-1900' && Number(l.debit) === 10000))
    const terbuka = await daftarPengambilan(db, { locationId: (await db.shift.findUniqueOrThrow({ where: { id: s1 } })).locationId, terbuka: true })
    assert.deepEqual(terbuka.map((t) => [t.id, t.sisa, t.takenByName]), [[ambil, 50000, 'kasir2']])
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'shift.kas', docId: String(s1) }, orderBy: { id: 'asc' } })
    assert.match(audit.summary, /diambil kasir2, harus kembali/)
  })

  test('pengembalian sebagian, lebih dari sisa ditolak, kas seharusnya ikut, tutup buta tanpa selisih', async () => {
    const r = await catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'masuk', jumlah: '20000', alasan: '', kembaliDari: String(ambil) })
    assert.equal(r.returnOfId, ambil)
    assert.match(r.reason, /Pengembalian kasir2 \(ambil #\d+\)/)
    assert.deepEqual((await barisJurnal(r.id)).map((l) => [l.account.code, Number(l.debit), Number(l.credit)]), [['1-1100', 20000, 0], ['1-1900', 0, 20000]])
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'masuk', jumlah: '40000', kembaliDari: String(ambil) }), galatAturan(/melebihi sisa .*30\.000/, 'jumlah'))
    await assert.rejects(catatKasLaci(db, k(kasir), kasir, s1, { jenis: 'keluar', jumlah: '1000', alasan: 'Coba', kembaliDari: String(ambil) }), galatZod('kembaliDari'))
    const harus = kasSeharusnya(200000, tunai, 20000, 60000)
    const tutup = await tutupShift(db, k(kasir), kasir, s1, { kasDihitung: String(harus) })
    assert.equal(Number(tutup.expectedCash), harus)
    assert.equal(Number(tutup.cashDiff), 0)
    const kembali = await db.auditLog.findFirstOrThrow({ where: { action: 'shift.kas_kembali' } })
    assert.match(kembali.summary, /sisa Rp\s?30\.000/)
    assert.equal(await saldoAkun('1-1900'), 30000)
  })

  test('sisa dikembalikan di shift kasir lain di laci yang sama; laci lokasi lain ditolak; slip', async () => {
    const s2 = (await bukaShift(db, k(kasir2), kasir2, { modal: '100000' })).id
    // Laci di lokasi lain tidak bisa menerima pengembalian.
    const lain = await db.location.create({ data: { branchId: (await db.branch.findFirstOrThrow()).id, code: 'GDG2', name: 'Gudang Dua', kind: 'gudang' } })
    await db.appUser.update({ where: { id: owner.id }, data: { locationId: lain.id } })
    owner = await muatAktor(db, 'owner1')
    const so = (await bukaShift(db, k(owner), owner, { modal: '0' })).id
    await assert.rejects(catatKasLaci(db, k(owner), owner, so, { jenis: 'masuk', jumlah: '30000', kembaliDari: String(ambil) }), galatAturan(/lokasi tempat uang itu diambil/, 'kembaliDari'))
    const r2 = await catatKasLaci(db, k(kasir2), kasir2, s2, { jenis: 'masuk', jumlah: '30000', kembaliDari: String(ambil) })
    assert.deepEqual(await daftarPengambilan(db, { locationId: (await db.shift.findUniqueOrThrow({ where: { id: s2 } })).locationId, terbuka: true }), [])
    await assert.rejects(catatKasLaci(db, k(kasir2), kasir2, s2, { jenis: 'masuk', jumlah: '1000', kembaliDari: String(ambil) }), galatAturan(/sudah dikembalikan semua/))
    assert.equal(await saldoAkun('1-1900'), 0, 'piutang pengambilan kembali 0')
    const semua = await daftarPengambilan(db, { shiftId: s1 })
    assert.deepEqual(semua.map((t) => [t.amount, t.kembali, t.sisa]), [[50000, 50000, 0]])
    // Slip: pengembalian menyebut sisa sesudahnya; slip shift orang lain tidak terbuka bagi kasir biasa.
    const slip = await ambilSlipLaci(db, kasir2, r2.id)
    assert.equal(slip?.sisaAsal, 0)
    assert.equal(slip?.returnOf?.id, ambil)
    assert.equal(await ambilSlipLaci(db, kasir2, ambil), null)
    assert.equal((await ambilSlipLaci(db, kasir, ambil))?.sudahKembali, 50000)
  })
})
