// Rekening bank opsional di baris jurnal memorial (tugas 013 putaran 2, KONTRAK 11 butir 183): syarat rekening, pemeriksaan
// ulang, jurnal balik, Posisi Kas, Rekonsiliasi Bank, dan Neraca. Memorial tanpa rekening tetap seperti sebelumnya.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { GalatAturan } from '../src/lib/aksi'
import { neraca } from '../src/lib/akuntansi/laporan'
import { ambilJurnal, buatMemorial, tambahBarisMemorial, ubahStatusMemorial } from '../src/lib/akuntansi/memorial'
import { medanBarisMemorial, medanKepalaMemorial } from '../src/lib/akuntansi/memorial-form'
import type { Db } from '../src/lib/db'
import type { Pengguna } from '../src/lib/izin-inti'
import { buatKas, tambahBarisKas, ubahStatusKas } from '../src/lib/kas'
import { idMedan } from '../src/lib/medan'
import { CONTOH_FORMAT } from '../src/lib/mutasi-csv'
import { posisiKas } from '../src/lib/posisi-kas'
import { tambahRekening, ubahStatusRekening } from '../src/lib/rekening'
import { buatRekonsiliasi, hitungRekonsiliasi, imporMutasi, saranCocok, terapkanSaran } from '../src/lib/rekonsiliasi'
import { tanggalIso } from '../src/lib/waktu'
import { buatAktor, k, siapkanDbUji } from './db-uji'

let db: Db
let hapus: () => Promise<void>
let owner: Pengguna
const akun: Record<string, number> = {}
const hari = (n: number) => tanggalIso(new Date(Date.now() + n * 86_400_000))

before(async () => {
  ;({ db, hapus } = await siapkanDbUji('memorialrek'))
  owner = await buatAktor(db, 'owner', 'owner1')
  for (const a of await db.account.findMany()) akun[a.code] = a.id
})
after(() => hapus())

let urut = 0
const rekeningBaru = async () => (await tambahRekening(db, k(owner), owner, { bankName: 'Bank Karangan', accountNo: `55500${100 + ++urut}`, holderName: 'Toko Karangan' })).id
const draf = async (tanggal = hari(0)) => (await buatMemorial(db, k(owner), owner, { date: tanggal, memo: 'Saldo awal karangan' })).id
const baris = (id: number, kode: string, debit: string, kredit: string, rekening?: string) =>
  tambahBarisMemorial(db, k(owner), owner, id, { accountId: String(akun[kode]), debit, kredit, ...(rekening === undefined ? {} : { bankAccountId: rekening }) })
const status = (id: number, aksi: 'ajukan' | 'posting' | 'batal') => ubahStatusMemorial(db, k(owner), owner, id, aksi, aksi === 'batal' ? { alasan: 'Salah isi' } : {})
async function terposting(isi: [string, string, string, string?][], tanggal = hari(0)) {
  const id = await draf(tanggal)
  for (const b of isi) await baris(id, ...b)
  await status(id, 'ajukan')
  await status(id, 'posting')
  return id
}
const galat = (f: () => Promise<unknown>, pesan: RegExp, kolom?: string) =>
  assert.rejects(f, (e: unknown) => {
    assert.ok(e instanceof GalatAturan, `harus GalatAturan, dapat ${String(e)}`)
    assert.match(e.message, pesan)
    if (kolom) assert.equal(e.kolom, kolom)
    return true
  })
const dana = async (rekening: number | null, akunId = akun['1-1310']) => {
  const p = await posisiKas(db, { dari: hari(-20), sampai: hari(0) })
  return p.hari.at(-1)!.baris.filter((b) => b.akunId === akunId && b.rekeningId === rekening)
}

describe('tanpa rekening', () => {
  test('pilihan rekening hanya tampil bila ada rekening aktif, id medan tidak ganda', () => {
    const a = [{ id: 1, code: '1-1310', name: 'Bank Usaha' }]
    assert.ok(!medanBarisMemorial(a, [], []).some((m) => m.nama === 'bankAccountId'))
    const medan = medanBarisMemorial(a, [], [], [{ id: 7, nama: 'Bank Karangan 5550' }])
    const r = medan.find((m) => m.nama === 'bankAccountId')!
    assert.deepEqual(r.jenis === 'pilih' && r.pilihan, [{ nilai: '', label: 'Tanpa rekening' }, { nilai: '7', label: 'Bank Karangan 5550' }])
    const id = [...medanKepalaMemorial({ date: '2026-11-30', memo: '' }), ...medan].map(idMedan)
    assert.equal(new Set(id).size, id.length)
  })

  test('tanpa satu pun rekening, saldo awal bank tetap bisa diposting di akunnya', async () => {
    assert.equal(await db.bankAccount.count(), 0)
    const id = await terposting([['1-1310', '1.000', ''], ['1-1200', '500', '', ''], ['3-1100', '', '1.500']])
    assert.ok((await db.journalLine.findMany({ where: { journalId: id } })).every((l) => l.bankAccountId === null))
    assert.deepEqual((await dana(null)).map((d) => [d.nama, d.akhir]), [['Bank Usaha', 1000]])
    await status(id, 'batal')
    assert.equal((await dana(null))[0].akhir, 0)
  })
})

describe('syarat rekening', () => {
  test('rekening tersimpan di baris dan audit; yang tidak ada, nonaktif, atau berbeda akun ditolak', async () => {
    const [r, mati] = [await rekeningBaru(), await rekeningBaru()]
    await ubahStatusRekening(db, k(owner), owner, mati, false)
    const id = await draf()
    const l = await baris(id, '1-1310', '1.000', '', String(r))
    assert.equal(l.bankAccountId, r)
    assert.match((await ambilJurnal(db, id))!.rekening.get(r)!, /^Bank Karangan 55500/)
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: 'memorial.baris_tambah', docId: String(id) } })
    assert.match(JSON.stringify(audit.afterJson), /"rekening": ?"Bank Karangan/)

    await galat(() => baris(id, '1-1310', '1', '', String(mati)), /tidak ditemukan atau nonaktif/, 'bankAccountId')
    await galat(() => baris(id, '1-1310', '1', '', '999999'), /tidak ditemukan atau nonaktif/, 'bankAccountId')
    await galat(() => baris(id, '1-1200', '1', '', String(r)), /memakai akun 1-1310 Bank Usaha, sedangkan baris ini 1-1200 Kas Besar/, 'bankAccountId')
    await galat(() => baris(id, '3-1100', '', '1', String(r)), /sedangkan baris ini 3-1100/, 'bankAccountId')
    await assert.rejects(baris(id, '1-1310', '1', '', 'abc'), /Pilih rekening dari daftar/)
    assert.equal(await db.journalLine.count({ where: { journalId: id } }), 1)
  })

  test('pemetaan bank.<id> didahulukan daripada bank', async () => {
    const r = await rekeningBaru()
    const induk = await db.account.findUniqueOrThrow({ where: { code: '1-1310' } })
    const khusus = await db.account.create({ data: { code: '1-1399', name: 'Bank Khusus', kind: 'Aset', parentId: induk.parentId, isPostable: true, isCashBank: true } })
    akun['1-1399'] = khusus.id
    await db.accountMapping.create({ data: { key: `bank.${r}`, accountId: khusus.id } })
    const id = await draf()
    await galat(() => baris(id, '1-1310', '1', '', String(r)), /memakai akun 1-1399 Bank Khusus/, 'bankAccountId')
    assert.equal((await baris(id, '1-1399', '1', '', String(r))).bankAccountId, r)
  })

  test('rekening dan pemetaannya diperiksa lagi saat diajukan dan diposting', async () => {
    const r = await rekeningBaru()
    const id = await draf()
    await baris(id, '1-1310', '1.000', '', String(r))
    await baris(id, '3-1100', '', '1.000')
    await ubahStatusRekening(db, k(owner), owner, r, false)
    await galat(() => status(id, 'ajukan'), /tidak ditemukan atau nonaktif/)
    await ubahStatusRekening(db, k(owner), owner, r, true)
    await status(id, 'ajukan')
    await db.accountMapping.create({ data: { key: `bank.${r}`, accountId: akun['1-1399'] } })
    await galat(() => status(id, 'posting'), /memakai akun 1-1399/)
    assert.equal((await db.journal.findUniqueOrThrow({ where: { id } })).status, 'Diajukan')
    await db.accountMapping.delete({ where: { key: `bank.${r}` } })
    await status(id, 'posting')
  })
})

describe('jurnal balik, Posisi Kas, Rekonsiliasi Bank, dan Neraca', () => {
  test('jurnal balik membawa rekening yang sama dan tidak menggabung rekening berbeda', async () => {
    const [a, b] = [await rekeningBaru(), await rekeningBaru()]
    const id = await terposting([['1-1310', '100', '', String(a)], ['1-1310', '20', '', String(b)], ['1-1310', '3', ''], ['3-1100', '', '123']])
    await status(id, 'batal')
    const balik = await db.journalLine.findMany({ where: { journal: { reversalOfId: id }, accountId: akun['1-1310'] }, orderBy: { credit: 'desc' } })
    assert.deepEqual(balik.map((l) => [l.bankAccountId, l.debit, l.credit]), [[a, 0n, 100n], [b, 0n, 20n], [null, 0n, 3n]])
    for (const r of [a, b]) assert.equal((await dana(r))[0].akhir, 0)
    assert.ok((await ambilJurnal(db, balik[0].journalId))!.rekening.has(a))
  })

  test('saldo awal dan transaksi berikutnya satu baris di Posisi Kas, dikenali Rekonsiliasi Bank, Neraca seimbang', async () => {
    const [r, lain] = [await rekeningBaru(), await rekeningBaru()]
    const tanpaRekening = (await dana(null))[0]?.akhir ?? 0
    const id = await terposting([['1-1310', '5.000.000', '', String(r)], ['3-1100', '', '5.000.000']], hari(-3))
    const c = await buatKas(db, k(owner), owner, { kind: 'keluar', date: hari(-2), sumber: String(r), partyName: 'Toko Karangan' })
    await tambahBarisKas(db, k(owner), owner, c.id, { accountId: String(akun['6-1900']), amount: '750.000' })
    for (const aksi of ['ajukan', 'setujui', 'posting'] as const) await ubahStatusKas(db, k(owner), owner, c.id, aksi)

    const d = await dana(r)
    assert.deepEqual(d.map((x) => x.akhir), [4_250_000])
    assert.match(d[0].nama, /^Bank Karangan/)
    assert.equal((await dana(null))[0]?.akhir ?? 0, tanpaRekening)

    const dmy = (t: string) => `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`
    const csv = ['Tanggal,Keterangan,Referensi,Debit,Kredit,Saldo', `${dmy(hari(-3))},SALDO PINDAH BUKU,,,"5.000.000","5.000.000"`, `${dmy(hari(-2))},TRSF TOKO KARANGAN,,"750.000",,"4.250.000"`].join('\r\n')
    await imporMutasi(db, k(owner), owner, r, csv, CONTOH_FORMAT.umum.pemetaan)
    const rk = await buatRekonsiliasi(db, k(owner), owner, { bankAccountId: String(r), periodFrom: hari(-3), periodTo: hari(-1), stmtOpening: '0' })
    const memorial = await db.journalLine.findFirstOrThrow({ where: { journalId: id, bankAccountId: r } })
    assert.ok((await saranCocok(db, rk.id)).some((s) => s.journalLineId === memorial.id))
    assert.equal(await terapkanSaran(db, k(owner), owner, rk.id), 2)
    assert.ok((await db.journalLine.findUniqueOrThrow({ where: { id: memorial.id } })).clearedAt)
    assert.equal((await hitungRekonsiliasi(db, rk.id)).belumCocok, 0)
    await galat(() => status(id, 'batal'), /sudah dicocokkan/)

    // Rekening lain yang berbagi akun bank tidak melihat saldo awal rekening ini.
    const rkLain = await buatRekonsiliasi(db, k(owner), owner, { bankAccountId: String(lain), periodFrom: hari(-3), periodTo: hari(-1), stmtOpening: '0' })
    assert.equal((await hitungRekonsiliasi(db, rkLain.id)).saldoBuku, 0n)

    const n = await neraca(db, {})
    assert.equal(n.seimbang, true)
    assert.ok(n.ringkas.aset > 0)
  })
})
