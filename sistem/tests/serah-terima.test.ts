// Serah terima shift (KONTRAK 11 butir 168): PIN penerima benar dan salah, modal shift baru dari uang diserahkan (penuh
// dan sebagian), lokasi laci sama, satu shift terbuka per kasir, shift tanpa alasan selisih, dan audit.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import bcrypt from 'bcryptjs'
import { ZodError } from 'zod'
import { GalatAturan } from '../src/lib/aksi'
import type { Db } from '../src/lib/db'
import { kasSeharusnya } from '../src/lib/hitung-kasir'
import type { Pengguna } from '../src/lib/izin-inti'
import { simpanPenjualan } from '../src/lib/penjualan'
import { daftarPenerimaShift } from '../src/lib/pin'
import { angkaKasShift, bukaShift, isiAlasanSelisih, shiftTerbuka, tutupShift } from '../src/lib/shift'
import { buatAktor, k, siapkanDbUji } from './db-uji'
import { siapkanToko } from './toko-uji'

let db: Db
let hapus: () => Promise<void>
let kasir1: Pengguna
let kasir2: Pengguna
let finance: Pengguna
let toko: Awaited<ReturnType<typeof siapkanToko>>
let s1 = 0

const galatZod = (kolom: string) => (e: unknown) => e instanceof ZodError && e.issues.some((i) => i.path[0] === kolom)
const galatAturan = (pesan: RegExp, kolom?: string) => (e: unknown) => e instanceof GalatAturan && pesan.test(e.message) && (!kolom || e.kolom === kolom)
const harusDi = async (id: number) => {
  const s = await db.shift.findUniqueOrThrow({ where: { id } })
  const a = await angkaKasShift(db, id)
  return kasSeharusnya(Number(s.openCash), a.tunai, a.masuk, a.keluar)
}
const jual = (aktor: Pengguna, jumlah: number) =>
  simpanPenjualan(db, k(aktor), aktor, { mode: 'takeaway', baris: [{ menuItemId: toko.menu['Kopi Susu'], qty: 1 }], bayar: [{ metodeId: toko.metode.Tunai, jumlah }] })

before(async () => {
  ;({ db, hapus } = await siapkanDbUji('serah'))
  kasir1 = await buatAktor(db, 'kasir', 'kasir1')
  kasir2 = await buatAktor(db, 'kasir', 'kasir2')
  finance = await buatAktor(db, 'finance', 'finance1')
  toko = await siapkanToko(db)
  for (const [u, pin] of [[kasir1, '111111'], [kasir2, '222222'], [finance, '333333']] as const) await db.appUser.update({ where: { id: u.id }, data: { pinHash: await bcrypt.hash(pin, 4) } })
  s1 = (await bukaShift(db, k(kasir1), kasir1, { modal: '200000' })).id
  await jual(kasir1, 50000)
})
after(() => hapus())

describe('serah terima shift', () => {
  test('daftar penerima: berPIN dan boleh buka shift serta layar kasir, tanpa pemilik shift', async () => {
    const d = await daftarPenerimaShift(db, kasir1.id)
    assert.deepEqual(d.map((u) => u.name), ['kasir2'], 'Finance tanpa layar kasir tidak bisa menerima')
  })

  test('validasi isian serah terima', async () => {
    const kas = String(await harusDi(s1))
    await assert.rejects(tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: kas, serah: 'on', pinPenerima: '222222' }), galatZod('penerimaId'))
    await assert.rejects(tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: kas, serah: 'on', penerimaId: String(kasir2.id), pinPenerima: '12' }), galatZod('pinPenerima'))
    await assert.rejects(tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: kas, serah: 'on', penerimaId: String(kasir2.id), pinPenerima: '222222', diserahkan: String(Number(kas) + 1) }), galatZod('diserahkan'))
    await assert.rejects(tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: kas, serah: 'on', penerimaId: String(kasir1.id), pinPenerima: '111111' }), galatAturan(/Pilih kasir penerima/, 'penerimaId'))
    await assert.rejects(tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: kas, serah: 'on', penerimaId: String(finance.id), pinPenerima: '333333' }), galatAturan(/Pilih kasir penerima/, 'penerimaId'))
    assert.equal((await db.shift.findUniqueOrThrow({ where: { id: s1 } })).status, 'Buka')
  })

  test('PIN penerima salah ditolak, shift tetap terbuka, percobaan tercatat walau tutup batal', async () => {
    await assert.rejects(
      tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: String(await harusDi(s1)), serah: 'on', penerimaId: String(kasir2.id), pinPenerima: '999999' }),
      galatAturan(/PIN kasir penerima salah/, 'pinPenerima'),
    )
    assert.equal((await db.shift.findUniqueOrThrow({ where: { id: s1 } })).status, 'Buka')
    assert.equal(await db.shiftHandover.count(), 0)
    assert.equal(await db.loginAttempt.count({ where: { username: 'pin:kasir2', success: false } }), 1)
    assert.ok(await db.auditLog.findFirst({ where: { action: 'masuk.gagal', summary: { contains: 'terima serah terima shift' } } }))
  })

  test('penerima yang masih punya shift terbuka atau shift tanpa alasan selisih ditolak', async () => {
    const s2 = (await bukaShift(db, k(kasir2), kasir2, { modal: '0' })).id
    const tolak = () => tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: '1', serah: 'on', penerimaId: String(kasir2.id), pinPenerima: '222222' })
    await assert.rejects(tolak(), galatAturan(/kasir2 masih punya shift terbuka/, 'penerimaId'))
    // Tutup shift kasir2 dengan selisih tanpa alasan: kasir2 belum boleh menerima shift.
    await tutupShift(db, k(kasir2), kasir2, s2, { kasDihitung: '5000' })
    await assert.rejects(tolak(), galatAturan(/belum mengisi alasan selisih shift/, 'penerimaId'))
    await isiAlasanSelisih(db, k(kasir2), kasir2, s2, { alasan: 'Uang receh dari rumah' })
    assert.equal((await db.shift.findUniqueOrThrow({ where: { id: s1 } })).status, 'Buka')
  })

  test('serah terima penuh dengan PIN benar: shift baru di laci yang sama dengan modal = kas dihitung, tercatat dan diaudit', async () => {
    const harus = await harusDi(s1)
    // Kas kurang 1.000 tanpa alasan: shift asal tetap ditutup dan ditandai, serah terima tetap jalan (hitung buta).
    await tutupShift(db, k(kasir1), kasir1, s1, { kasDihitung: String(harus - 1000), serah: 'on', penerimaId: String(kasir2.id), pinPenerima: '222222' })
    const asal = await db.shift.findUniqueOrThrow({ where: { id: s1 }, include: { handoverOut: true } })
    assert.equal(asal.status, 'Tutup')
    assert.equal(asal.reasonMissing, true)
    const h = asal.handoverOut!
    assert.deepEqual([Number(h.countedCash), Number(h.handedCash), Number(h.keptCash), h.giverId, h.receiverId], [harus - 1000, harus - 1000, 0, kasir1.id, kasir2.id])
    const baru = await db.shift.findUniqueOrThrow({ where: { id: h.toShiftId } })
    assert.deepEqual([baru.userId, baru.status, Number(baru.openCash), baru.locationId], [kasir2.id, 'Buka', harus - 1000, asal.locationId])
    assert.equal((await shiftTerbuka(db, kasir2.id))?.id, baru.id)
    assert.equal(await db.loginAttempt.count({ where: { username: 'pin:kasir2', success: true } }), 1, 'PIN benar ditandai berhasil')
    const serah = await db.auditLog.findFirstOrThrow({ where: { action: 'shift.serah_terima' } })
    assert.equal(serah.docType, 'shift_handover')
    assert.match(serah.summary, /ke kasir2 .*disisihkan untuk setoran Rp\s?0/)
    const bukaB = await db.auditLog.findFirstOrThrow({ where: { action: 'shift.buka', docId: String(baru.id) } })
    assert.match(bukaB.summary, /lewat serah terima dari shift #\d+/)
    const tutupA = await db.auditLog.findFirstOrThrow({ where: { action: 'shift.tutup', docId: String(s1) } })
    assert.equal((tutupA.afterJson as { serahTerima: { keShift: number } }).serahTerima.keShift, baru.id)
  })

  test('serah terima sebagian: sisa disisihkan untuk setoran, total setoran harian tetap sama', async () => {
    const sb = (await shiftTerbuka(db, kasir2.id))!.id
    await jual(kasir2, 50000)
    const harus = await harusDi(sb)
    const serahKe1 = { kasDihitung: String(harus), serah: 'on', penerimaId: String(kasir1.id), pinPenerima: '111111', diserahkan: '100.000' }
    // kasir1 masih punya s1 yang selisihnya belum beralasan, jadi aturan buka shift menolaknya sebagai penerima.
    await assert.rejects(tutupShift(db, k(kasir2), kasir2, sb, serahKe1), galatAturan(/kasir1 belum mengisi alasan selisih/, 'penerimaId'))
    await isiAlasanSelisih(db, k(kasir1), kasir1, s1, { alasan: 'Kembalian salah hitung' })
    await tutupShift(db, k(kasir2), kasir2, sb, serahKe1)
    const h = await db.shiftHandover.findUniqueOrThrow({ where: { fromShiftId: sb } })
    assert.deepEqual([Number(h.handedCash), Number(h.keptCash), h.receiverId], [100000, harus - 100000, kasir1.id])
    const sc = await db.shift.findUniqueOrThrow({ where: { id: h.toShiftId } })
    assert.equal(Number(sc.openCash), 100000)
    // Nilai tunai menurut sistem per shift (counted - open, butir 40) menjumlah ke uang yang harus disetor hari itu:
    // modal pertama 200.000 tetap di laci, sisanya disetor.
    await tutupShift(db, k(kasir1), kasir1, sc.id, { kasDihitung: '300000' })
    const semua = await db.shift.findMany({ where: { id: { in: [s1, sb, sc.id] } } })
    const sistem = semua.reduce((n, s) => n + Number(s.countedCash) - Number(s.openCash), 0)
    assert.equal(sistem, 300000 + (harus - 100000) - 200000, 'setoran = kas akhir + uang disisihkan - modal pertama')
  })
})
