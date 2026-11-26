// Posisi Kas dan Bank harian (KONTRAK 11 butir 164): saldo per dana sama dengan Buku Besar, saldo berjalan antarhari
// menyambung, rekening dipecah, jurnal draf diabaikan, dan CSV.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { buatJurnal } from '../src/lib/akuntansi/jurnal'
import { bukuBesar } from '../src/lib/akuntansi/laporan'
import type { Db } from '../src/lib/db'
import { muatIzin, punyaIzin, type Pengguna } from '../src/lib/izin-inti'
import { keCsv } from '../src/lib/laporan-kolom'
import { simpanPenjualan } from '../src/lib/penjualan'
import { posisiKas, rentangPosisi, tabelHarianPosisi, tabelRingkasPosisi } from '../src/lib/posisi-kas'
import { bukaShift, tutupShift } from '../src/lib/shift'
import { buatAktor, k, siapkanDbUji } from './db-uji'
import { hariKe, siapkanToko } from './toko-uji'

let db: Db
let hapus: () => Promise<void>
let kasir: Pengguna
const D0 = hariKe(-3)
const D1 = hariKe(-2)
const D2 = hariKe(-1)
const HARI_INI = hariKe(0)
const akun: Record<string, number> = {}
let r1 = 0
let r2 = 0
let terima = 0
let docId = 1

const jurnal = (tanggal: string, baris: Parameters<typeof buatJurnal>[2]) =>
  db.$transaction((tx) => buatJurnal(tx, { docType: 'uji_posisi', docId: docId++, docNo: `UJI-${docId}`, tanggal: new Date(`${tanggal}T00:00:00Z`), memo: 'uji posisi', oleh: null }, baris))

before(async () => {
  ;({ db, hapus } = await siapkanDbUji('posisi'))
  kasir = await buatAktor(db, 'kasir', 'kasir1')
  const toko = await siapkanToko(db)
  for (const a of await db.account.findMany({ where: { code: { in: ['1-1100', '1-1200', '1-1310', '3-1000', '4-9000', '6-1900'] } } })) akun[a.code] = a.id
  r1 = (await db.bankAccount.create({ data: { bankName: 'BCA', accountNo: '1234567890', accountId: akun['1-1310'] } })).id
  r2 = (await db.bankAccount.create({ data: { bankName: 'Mandiri', accountNo: '9876543210', accountId: akun['1-1310'] } })).id
  // Sebelum rentang: modal masuk ke Kas Besar.
  await jurnal(D0, [{ akun: akun['1-1200'], debit: 1_000_000n }, { akun: akun['3-1000'], kredit: 1_000_000n }])
  // D1: Kas Besar disetor ke BCA. D2: transfer masuk ke Mandiri dan belanja dari Kas Besar.
  await jurnal(D1, [{ akun: akun['1-1310'], debit: 500_000n, bankAccountId: r1 }, { akun: akun['1-1200'], kredit: 500_000n }])
  await jurnal(D2, [{ akun: akun['1-1310'], debit: 200_000n, bankAccountId: r2 }, { akun: akun['4-9000'], kredit: 200_000n }])
  await jurnal(D2, [{ akun: akun['6-1900'], debit: 50_000n }, { akun: akun['1-1200'], kredit: 50_000n }])
  // Hari ini: penjualan tunai sungguhan masuk Kas Laci lewat jurnal penjualan.
  const s = await bukaShift(db, k(kasir), kasir, { modal: '100000' })
  const j = await simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuItemId: toko.menu['Kopi Susu'], qty: 1 }], bayar: [{ metodeId: toko.metode.Tunai, jumlah: 50000 }] })
  terima = Number(j.total) + j.pembulatan
  await tutupShift(db, k(kasir), kasir, s.id, { kasDihitung: String(100000 + terima) })
  // Jurnal yang belum berlaku (posted_at kosong, misalnya memorial Draft) tidak ikut.
  await db.journal.create({ data: { no: 'MEM-DRAFT', date: new Date(`${D2}T00:00:00Z`), sourceType: 'memorial', status: 'Draft', journalLines: { create: [{ accountId: akun['1-1200'], debit: 999n }, { accountId: akun['6-1900'], credit: 999n }] } } })
})
after(() => hapus())

describe('posisi kas dan bank', () => {
  test('rentang bawaan hari ini, dibalik bila terbalik, paling panjang 31 hari', () => {
    assert.deepEqual(rentangPosisi({}, '2026-11-26'), { dari: '2026-11-26', sampai: '2026-11-26', catatan: undefined })
    assert.equal(rentangPosisi({ dari: '2026-11-26', sampai: '2026-11-01' }).dari, '2026-11-01')
    const r = rentangPosisi({ dari: '2026-01-01', sampai: '2026-11-26' })
    assert.equal(r.dari, '2026-10-27')
    assert.ok(r.catatan)
  })

  test('dana per akun dan rekening, saldo dan mutasi sesuai jurnal', async () => {
    const d = await posisiKas(db, { dari: D1, sampai: HARI_INI })
    const per = new Map(d.ringkas.map((b) => [b.nama, b]))
    assert.deepEqual(
      d.ringkas.map((b) => b.nama),
      ['Kas Laci', 'Kas Besar', 'BCA 1234567890', 'Mandiri 9876543210'],
      'Bank Usaha dipecah per rekening, akun tanpa baris rekening tidak muncul lagi',
    )
    assert.deepEqual([per.get('Kas Besar')!.awal, per.get('Kas Besar')!.masuk, per.get('Kas Besar')!.keluar, per.get('Kas Besar')!.akhir], [1_000_000, 0, 550_000, 450_000], 'jurnal draf tidak ikut')
    assert.deepEqual([per.get('BCA 1234567890')!.awal, per.get('BCA 1234567890')!.akhir], [0, 500_000])
    assert.equal(per.get('Mandiri 9876543210')!.akhir, 200_000)
    assert.equal(per.get('Kas Laci')!.akhir, terima, 'Kas Laci tanpa modal awal laci')
    assert.equal(d.jumlah.akhir, d.jumlah.awal + d.jumlah.masuk - d.jumlah.keluar)
  })

  test('saldo tiap akun sama dengan Buku Besar, dan saldo akhir satu hari sama dengan saldo awal hari berikutnya', async () => {
    const d = await posisiKas(db, { dari: D1, sampai: HARI_INI })
    for (const kode of ['1-1100', '1-1200', '1-1310']) {
      const bb = await bukuBesar(db, { akun: String(akun[kode]), dari: D1, sampai: HARI_INI })
      const baris = d.ringkas.filter((b) => b.akunId === akun[kode])
      assert.equal(baris.reduce((n, b) => n + b.awal, 0), bb.saldoAwal, `saldo awal ${kode}`)
      assert.equal(baris.reduce((n, b) => n + b.akhir, 0), bb.saldoAkhir, `saldo akhir ${kode}`)
      assert.equal(baris.reduce((n, b) => n + b.masuk, 0), bb.debit, `masuk ${kode}`)
      assert.equal(baris.reduce((n, b) => n + b.keluar, 0), bb.kredit, `keluar ${kode}`)
    }
    assert.equal(d.hari.length, 3)
    for (let i = 1; i < d.hari.length; i++) for (const b of d.hari[i].baris) assert.equal(b.awal, d.hari[i - 1].baris.find((x) => x.kunci === b.kunci)!.akhir)
    const satu = await posisiKas(db, { dari: D2, sampai: D2 })
    assert.equal(satu.ringkas.find((b) => b.nama === 'Kas Besar')!.awal, 500_000)
    assert.equal(satu.ringkas.find((b) => b.nama === 'Kas Besar')!.keluar, 50_000)
  })

  test('migrasi izin kas.posisi untuk basis data yang sudah berjalan: Owner, Superadmin, Finance Lihat; Admin dan Kasir tidak', async () => {
    await db.rolePermission.deleteMany({ where: { menuCode: 'kas.posisi' } })
    const sql = readFileSync(new URL('../prisma/migrations/20261127100000_template_posisi_kas/migration.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '')
    for (const q of sql.split(';').filter((x) => x.trim())) await db.$executeRawUnsafe(q)
    const izin = Object.fromEntries((await db.rolePermission.findMany({ where: { menuCode: 'kas.posisi' }, include: { role: true } })).map((r) => [r.role.code, r.canView]))
    assert.deepEqual(izin, { owner: true, superadmin: true, finance: true, admin: false, kasir: false })
    assert.equal(punyaIzin(await muatIzin(db, kasir.peran.id), 'kas.posisi', 'L'), false)
  })

  test('CSV per hari dan tabel ringkas dengan baris jumlah', async () => {
    const d = await posisiKas(db, { dari: D1, sampai: D2 })
    const mentah = keCsv(tabelHarianPosisi(d))
    assert.ok(mentah.startsWith('﻿Tanggal,'), 'BOM UTF-8')
    const csv = mentah.trim().split('\r\n')
    assert.equal(csv[0], 'Tanggal,Dana,Akun,Saldo awal,Masuk,Keluar,Saldo akhir')
    assert.equal(csv.length, 1 + 2 * d.dana.length)
    assert.ok(csv.includes(`${D1},BCA 1234567890,1-1310 Bank Usaha,0,500000,0,500000`), csv.join('\n'))
    const t = tabelRingkasPosisi(d)
    assert.equal(t.jumlah?.akhir, d.ringkas.reduce((n, b) => n + b.akhir, 0))
  })
})
