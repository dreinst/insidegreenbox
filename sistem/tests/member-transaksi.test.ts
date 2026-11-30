// Potongan member rupiah per transaksi (KONTRAK 11 butir 185 sampai 190, tugas 015): hitungan murni dengan angka yang
// dihitung manual, validasi tingkat, penjualan beserta jurnal dan void, laporan per menu, impor:menu, dan member:esb.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { GalatAturan, GalatIzin } from '../src/lib/aksi'
import { pasangBawaanAkuntansi } from '../src/lib/akuntansi/pemetaan'
import type { Db } from '../src/lib/db'
import { bagiBayar, bulatTunai, hargaDenganPilihan, hitungKeranjang, hitungTotal, labelPotonganMember, labelPotonganStruk, nilaiPotonganMember, TANPA_POTONGAN, type JenisBaris, type PromoKasir } from '../src/lib/hitung-kasir'
import { imporMenu, TINGKAT_BAWAAN } from '../src/lib/impor-menu'
import type { Pengguna } from '../src/lib/izin-inti'
import { rekapMenu, rekapPenjualan } from '../src/lib/laporan'
import { skemaTingkat, tambahTingkat, teksPotongan, ubahTingkat } from '../src/lib/member'
import { rencanaMemberEsb, terapkanMemberEsb } from '../src/lib/member-esb'
import { cariMember, simpanPenjualan, voidPenjualan } from '../src/lib/penjualan'
import { bukaShift } from '../src/lib/shift'
import { isiBawaanStok } from '../src/lib/stok/bawaan'
import { buatAktor, k, siapkanDbUji } from './db-uji'
import { hariKe, siapkanToko } from './toko-uji'

const PB1 = { pajak: 10, service: 0 }
const RUPIAH = { persen: 0, nominal: 5000, minBelanja: 1000 }
const menu = (harga: number, qty = 1) => ({ harga, qty, jenis: 'menu' as JenisBaris })
const paket = (harga: number, qty = 1) => ({ harga, qty, jenis: 'paket' as JenisBaris })
const promo = (p: Partial<PromoKasir> & Pick<PromoKasir, 'jenis'>): PromoKasir => ({ id: 1, nama: 'Karangan', persen: 0, nominal: 0, minBelanja: 0, syarat: '', hadiah: null, ...p })

describe('hitungan potongan member per transaksi', () => {
  // Kolom: nama, baris, potongan, pajak, total, total tunai sesudah pembulatan Rp 500. Semua dihitung manual.
  const tabel: [string, ReturnType<typeof menu>[], number, number, number, number][] = [
    ['satu menu 28.000', [menu(28000)], 5000, 2300, 25300, 25500],
    ['dua menu 28.000 dan 22.000', [menu(28000), menu(22000)], 5000, 4500, 49500, 49500],
    ['satu menu qty 3', [menu(28000, 3)], 5000, 7900, 86900, 87000],
    ['dua menu, satu qty 2', [menu(28000), menu(22000, 2)], 5000, 6700, 73700, 73500],
    ['reguler 3.000, di bawah potongan', [menu(3000)], 3000, 0, 0, 0],
    ['reguler 4.999', [menu(4999)], 4999, 0, 0, 0],
    ['reguler 5.000', [menu(5000)], 5000, 0, 0, 0],
    ['reguler 5.001', [menu(5001)], 5000, 0, 1, 0],
    ['subtotal 999, di bawah minimum', [menu(999)], 0, 100, 1099, 1000],
    ['subtotal 1.000, tepat minimum', [menu(1000)], 1000, 0, 0, 0],
    ['subtotal 1.001', [menu(1001)], 1001, 0, 0, 0],
    ['paket saja 45.000', [paket(45000)], 0, 4500, 49500, 49500],
    ['paket 45.000 dan menu 28.000', [paket(45000), menu(28000)], 5000, 6800, 74800, 75000],
    ['paket 45.000 dan menu 3.000, hanya menu jadi dasar', [paket(45000), menu(3000)], 3000, 4500, 49500, 49500],
    ['paket 600 dan menu 500, minimum dari semua baris', [paket(600), menu(500)], 500, 60, 660, 500],
    ['menu 38.000 dengan pilihan 5.000, qty 2', [menu(hargaDenganPilihan(38000, [{ tambah: 5000 }]), 2)], 5000, 8100, 89100, 89000],
    ['menu 3.000 dengan pilihan 1.500, pilihan ikut dasar', [menu(hargaDenganPilihan(3000, [{ tambah: 1500 }]))], 4500, 0, 0, 0],
  ]
  for (const [nama, baris, disc, tax, total, tunai] of tabel) {
    test(nama, () => {
      const t = hitungKeranjang(baris, RUPIAH, PB1)
      assert.deepEqual([t.disc, t.discMember, t.discPromo, t.pctMember, t.tax, t.total, bulatTunai(t.total)], [disc, disc, 0, 0, tax, total, tunai])
      assert.equal(t.net, t.sub - disc)
      // Fungsi yang sama menghasilkan angka yang sama di hitungTotal dan bila dipanggil langsung.
      assert.equal(hitungTotal(baris.map((b) => ({ ...b, reguler: b.jenis === 'menu' })), RUPIAH, PB1).disc, disc)
      assert.equal(nilaiPotonganMember(RUPIAH, t.sub, baris.reduce((n, b) => n + (b.jenis === 'menu' ? b.harga * b.qty : 0), 0)), disc)
    })
  }

  test('promo lebih kecil dan sama kalah dari potongan member, lebih besar menang, tidak pernah digabung', () => {
    const kopi = [menu(28000)]
    const isi = (p: PromoKasir, baris = kopi) => {
      const t = hitungKeranjang(baris, RUPIAH, PB1, [p])
      return [t.disc, t.discMember, t.discPromo, t.promo?.jenis ?? null, t.total]
    }
    assert.deepEqual(isi(promo({ jenis: 'nominal', nominal: 4999 })), [5000, 5000, 0, null, 25300])
    assert.deepEqual(isi(promo({ jenis: 'nominal', nominal: 5000 })), [5000, 5000, 0, null, 25300])
    assert.deepEqual(isi(promo({ jenis: 'nominal', nominal: 5001 })), [5001, 0, 5001, 'nominal', 25299])
    // 20 persen dari 28.000 = 5.600. Net 22.400, pajak 2.240.
    assert.deepEqual(isi(promo({ jenis: 'persen', persen: 20 })), [5600, 0, 5600, 'persen', 24640])
    const hadiah = (harga: number) => promo({ jenis: 'hadiah', hadiah: { menuItemId: 9, nama: 'Teh', harga } })
    assert.deepEqual(isi(hadiah(5000)), [5000, 5000, 0, null, 25300])
    assert.deepEqual(isi(hadiah(5001)), [0, 0, 0, 'hadiah', 30800])
    // Potongan member yang terpotong subtotal (3.000) dibandingkan dengan nilai yang benar-benar dipakai.
    assert.deepEqual(isi(promo({ jenis: 'nominal', nominal: 5000 }), [menu(3000)]), [3000, 3000, 0, null, 0])
    assert.deepEqual(isi(hadiah(3001), [menu(3000)]), [0, 0, 0, 'hadiah', 3300])
    // Di bawah minimum member bernilai 0, jadi promo sekecil apa pun dipakai: 10 persen dari 999 = 100.
    assert.deepEqual(isi(promo({ jenis: 'persen', persen: 10 }), [menu(999)]), [100, 0, 100, 'persen', 989])
    const t = hitungKeranjang(kopi, RUPIAH, PB1, [promo({ jenis: 'nominal', nominal: 5001 })])
    assert.match(t.alasan, /Promo Karangan \(Rp 5\.001\) lebih besar dari potongan member \(Rp 5\.000\)/)
  })

  test('potongan mati bernilai 0; service dan PB1 dihitung sesudah potongan; tunai dibulatkan sesudahnya', () => {
    assert.equal(hitungKeranjang([menu(28000)], TANPA_POTONGAN, PB1).disc, 0)
    // Sub 72.000, potongan 5.000, net 67.000, service 5% 3.350, pajak 10% dari 70.350 = 7.035, total 77.385.
    const t = hitungKeranjang([menu(28000), menu(22000, 2)], RUPIAH, { pajak: 10, service: 5 })
    assert.deepEqual([t.sub, t.disc, t.net, t.svc, t.tax, t.total], [72000, 5000, 67000, 3350, 7035, 77385])
    const b = bagiBayar(t.total, [{ metodeId: 1, tunai: true, jumlah: 100000 }])
    assert.ok(b.ok && b.pembulatan === 115 && b.kembalian === 22500 && b.baris[0].amount === 77500)
  })

  test('tidak pernah lebih dari Rp 5.000 per transaksi dan tidak pernah melebihi subtotal reguler', () => {
    for (let harga = 1; harga <= 60000; harga += 487) {
      for (const qty of [1, 2, 7, 999]) {
        const t = hitungKeranjang([menu(harga, qty), menu(harga + 13), paket(9000)], RUPIAH, PB1)
        assert.equal(t.discMember, Math.min(5000, harga * qty + harga + 13))
        assert.ok(t.net >= 9000 && t.total >= 9900)
      }
    }
  })

  test('belanja minimum juga berlaku untuk tingkat persen; minimum 0 sama dengan persen biasa', () => {
    const persen = { persen: 10, nominal: 0, minBelanja: 30000 }
    const a = hitungKeranjang([menu(29999)], persen, PB1)
    assert.deepEqual([a.disc, a.pctMember], [0, 0])
    const b = hitungKeranjang([menu(20000), paket(10000)], persen, PB1)
    assert.deepEqual([b.disc, b.discMember, b.pctMember], [2000, 2000, 10])
    for (const p of [0, 5, 7.5, 10, 15, 33.333, 100]) {
      const baris = [menu(18333, 3), paket(45000), menu(22777)]
      assert.deepEqual(hitungKeranjang(baris, { persen: p, nominal: 0, minBelanja: 0 }, PB1), hitungKeranjang(baris, p, PB1))
    }
  })

  test('label tidak pernah menampilkan 0% untuk potongan rupiah', () => {
    assert.equal(labelPotonganMember({ persen: 7.5, nominal: 0 }), '7,5%')
    assert.equal(labelPotonganMember({ persen: 0, nominal: 0 }), '0%')
    assert.equal(labelPotonganMember({ persen: 0, nominal: 5000 }), 'Rp 5.000 per transaksi')
    assert.equal(labelPotonganStruk(10, 2800, 28000), '10%')
    assert.equal(labelPotonganStruk(0, 5000, 28000), 'Rp 5.000 per transaksi')
    // Potongan yang sama dengan subtotal reguler bisa jadi sudah terpotong, jadi nilai tingkatnya tidak disebut.
    assert.equal(labelPotonganStruk(0, 3000, 3000), 'per transaksi')
  })
})

describe('validasi tingkat', () => {
  const dasar = { name: 'Karangan', minVisits: '3', perk: '' }
  const galat = (isi: object) => {
    const h = skemaTingkat.safeParse({ ...dasar, ...isi })
    return h.success ? null : h.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' | ')
  }
  const rupiahSah = { discountKind: 'rupiah', discountAmount: '5.000', minSubtotal: '1.000' }

  test('tanpa jenis berarti persen; rupiah boleh bertitik ribuan; belanja minimum kosong berarti 0', () => {
    assert.deepEqual(skemaTingkat.parse({ ...dasar, discountPct: '7,50' }), { ...dasar, minVisits: 3, discountPct: '7.5', discountAmount: 0n, minSubtotal: 0n })
    assert.deepEqual(skemaTingkat.parse({ ...dasar, ...rupiahSah }), { ...dasar, minVisits: 3, discountPct: '0', discountAmount: 5000n, minSubtotal: 1000n })
    assert.equal(skemaTingkat.parse({ ...dasar, ...rupiahSah, discountPct: '0' }).discountAmount, 5000n)
  })
  test('persen dan rupiah sekaligus, minus, pecahan, nol, terlalu besar, dan jenis asing ditolak dengan nama kolomnya', () => {
    assert.match(galat({ ...rupiahSah, discountPct: '5' })!, /^discountPct: Potongan persen harus kosong/)
    assert.match(galat({ discountKind: 'persen', discountPct: '5', discountAmount: '5000' })!, /^discountAmount: Potongan rupiah harus kosong/)
    assert.match(galat({ discountPct: '5', discountAmount: '-1' })!, /^discountAmount: Potongan rupiah harus kosong/)
    for (const v of ['-5000', '5000,5', '5000.5', '1e3', 'abc']) assert.match(galat({ ...rupiahSah, discountAmount: v })!, /^discountAmount: Potongan rupiah harus berupa rupiah bulat/)
    for (const v of ['-1', '999,9']) assert.match(galat({ ...rupiahSah, minSubtotal: v })!, /^minSubtotal: Belanja minimum harus berupa rupiah bulat/)
    assert.match(galat({ ...rupiahSah, discountAmount: '' })!, /^discountAmount: Potongan rupiah wajib diisi/)
    assert.match(galat({ ...rupiahSah, discountAmount: '0' })!, /^discountAmount: Potongan rupiah harus lebih dari 0/)
    for (const v of ['10.000.001', '99999999999999999999']) {
      assert.match(galat({ ...rupiahSah, discountAmount: v })!, /^discountAmount: Potongan rupiah paling besar Rp 10\.000\.000/)
      assert.match(galat({ ...rupiahSah, minSubtotal: v })!, /^minSubtotal: Belanja minimum paling besar Rp 10\.000\.000/)
    }
    assert.match(galat({ discountKind: 'hadiah', discountPct: '5' })!, /^discountKind: Pilih jenis potongan/)
    assert.match(galat({ discountPct: '-5' })!, /^discountPct: Potongan harus berupa angka/)
    assert.match(galat({ discountPct: '101' })!, /^discountPct: Potongan harus antara 0 dan 100/)
  })
  test('teks potongan menyebut jenis dan belanja minimum', () => {
    assert.equal(teksPotongan(RUPIAH), 'Rp 5.000 per transaksi, belanja minimum Rp 1.000')
    assert.equal(teksPotongan({ persen: 5, nominal: 0, minBelanja: 0 }), '5%')
    assert.equal(teksPotongan(TANPA_POTONGAN), '0%')
    assert.equal(teksPotongan(TANPA_POTONGAN, '-'), '-')
  })
})

describe('potongan rupiah di basis data', () => {
  let db: Db
  let hapus: () => Promise<void>
  let owner: Pengguna
  let kasir: Pengguna
  let toko: Awaited<ReturnType<typeof siapkanToko>>
  let tingkatId = 0
  const isiRupiah = { name: 'Sahabat', minVisits: '0', discountKind: 'rupiah', discountAmount: '5000', minSubtotal: '1000', perk: '' }

  before(async () => {
    ;({ db, hapus } = await siapkanDbUji('member_rupiah'))
    await isiBawaanStok(db)
    owner = await buatAktor(db, 'owner', 'owner1')
    kasir = await buatAktor(db, 'kasir', 'kasir1')
    toko = await siapkanToko(db)
    await pasangBawaanAkuntansi(db)
    tingkatId = (await db.memberTier.findFirstOrThrow()).id
    await bukaShift(db, k(kasir), kasir, { modal: '0' })
  })
  after(() => hapus())

  const jurnal = async (id: number, balik: boolean) => {
    const j = await db.journal.findFirstOrThrow({ where: { sourceType: 'sale', sourceId: id, reversalOfId: balik ? { not: null } : null }, include: { journalLines: { include: { account: true } } } })
    const jumlah = (f: 'debit' | 'credit') => j.journalLines.reduce((n, l) => n + l[f], 0n)
    assert.equal(jumlah('debit'), jumlah('credit'), `jurnal ${j.no} seimbang`)
    const peta: Record<string, bigint> = {}
    for (const l of j.journalLines) peta[l.account.code] = (peta[l.account.code] ?? 0n) + l.debit - l.credit
    return peta
  }
  const jual = (baris: object[], tunai: number, lain: object = {}) =>
    simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', memberId: toko.member, baris, bayar: tunai ? [{ metodeId: toko.metode.Tunai, jumlah: tunai }] : [], ...lain })

  test('mengubah tingkat persen menjadi rupiah tercatat dengan nilai lama dan baru, dan basis data menolak keduanya', async () => {
    const { berubah } = await ubahTingkat(db, k(owner), owner, tingkatId, isiRupiah)
    assert.equal(berubah, 3)
    const a = await db.auditLog.findFirstOrThrow({ where: { action: 'tingkat.ubah', docId: String(tingkatId) }, orderBy: { id: 'desc' } })
    assert.deepEqual(a.beforeJson, { discountPct: '10', discountAmount: '0', minSubtotal: '0' })
    assert.deepEqual(a.afterJson, { discountPct: '0', discountAmount: '5000', minSubtotal: '1000' })
    assert.equal((await ubahTingkat(db, k(owner), owner, tingkatId, isiRupiah)).berubah, 0)
    for (const data of [{ discountPct: 5 }, { discountAmount: -1n }, { minSubtotal: -1n }]) await assert.rejects(() => db.memberTier.update({ where: { id: tingkatId }, data }), /member_tier_potongan_sah/)
    await assert.rejects(() => tambahTingkat(db, k(kasir), kasir, { ...isiRupiah, name: 'Ilegal', minVisits: '9' }), GalatIzin)
  })

  test('dua menu (satu qty 2): disimpan sekali Rp 5.000, jurnal seimbang, laporan per menu tepat, lalu void', async () => {
    assert.deepEqual(await cariMember(db, '081234567890'), { id: toko.member, name: 'Budi', tingkat: 'Sahabat', ...RUPIAH })
    // Sub 28.000 + 2 x 22.000 = 72.000, potongan 5.000, service 3.350, pajak 7.035, total 77.385, tunai 77.500.
    const baris = [{ menuItemId: toko.menu['Kopi Susu'], qty: 1 }, { menuItemId: toko.menu.Americano, qty: 2 }]
    // Total tanpa potongan, atau dengan potongan per qty (3 x 5.000), ditolak.
    for (const totalLayar of [83160, 65835, 77384]) await assert.rejects(() => jual(baris, 100000, { totalLayar }), (e: GalatAturan) => e.kolom === 'bayar' && /total sekarang Rp 77\.385/.test(e.message))
    const j = await jual(baris, 100000, { totalLayar: 77385, promoLayar: null })
    assert.equal(j.kembalian, 22500)
    const s = await db.sale.findUniqueOrThrow({ where: { id: j.id } })
    assert.deepEqual([s.sub, s.disc, s.memberDisc, s.promoDisc, s.memberPct.toString(), s.svc, s.tax, s.total, s.rounding], [72000n, 5000n, 5000n, 0n, '0', 3350n, 7035n, 77385n, 115n])
    const audit = (await db.auditLog.findFirstOrThrow({ where: { action: 'penjualan.simpan', docId: String(j.id) } })).afterJson as Record<string, unknown>
    assert.deepEqual([audit.disc, audit.memberDisc, audit.memberPct, audit.potonganTingkat], [5000, 5000, 0, 'Rp 5.000 per transaksi'])

    const maju = await jurnal(j.id, false)
    assert.equal(maju['4-3000'], 5000n, 'debit Potongan Penjualan')
    const saring = { dari: hariKe(0), sampai: hariKe(0) }
    const menuRekap = await rekapMenu(db, saring)
    // 5.000 x 28.000 / 72.000 = 1.944,4 dan 5.000 x 44.000 / 72.000 = 3.055,6. Rupiah sisa ke pecahan terbesar.
    assert.deepEqual(Object.fromEntries(menuRekap.baris.map((b) => [b.nama, b.potongan])), { 'Kopi Susu': 1944, Americano: 3056 })
    assert.equal(menuRekap.jumlah.potongan, 5000)
    const rekap = (await rekapPenjualan(db, saring)).jumlah
    assert.deepEqual([rekap.potongan, rekap.potonganPromo, rekap.bersih, rekap.total], [5000, 0, 67000, 77500])

    await voidPenjualan(db, k(owner), owner, j.id, { alasan: 'uji void' })
    const balik = await jurnal(j.id, true)
    for (const [akun, n] of Object.entries(maju)) assert.equal(balik[akun], -n, `akun ${akun} kembali nol`)
    assert.equal((await rekapPenjualan(db, saring)).jumlah.potongan, 0)
    assert.equal((await db.sale.findUniqueOrThrow({ where: { id: j.id } })).memberDisc, 5000n)
  })

  test('paket saja tanpa potongan; subtotal reguler kecil menjadi Rp 0 dan jurnalnya tetap seimbang', async () => {
    const p = await db.sale.findUniqueOrThrow({ where: { id: (await jual([{ menuSetId: toko.paket, qty: 1 }], 100000)).id } })
    assert.deepEqual([p.disc, p.memberDisc], [0n, 0n])
    const murah = (await db.menuItem.create({ data: { name: 'Air Karangan', category: 'kopi', price: 3000n } })).id
    const j = await jual([{ menuItemId: murah, qty: 1 }], 0, { totalLayar: 0 })
    const s = await db.sale.findUniqueOrThrow({ where: { id: j.id } })
    assert.deepEqual([s.sub, s.disc, s.memberDisc, s.total], [3000n, 3000n, 3000n, 0n])
    assert.deepEqual(await jurnal(j.id, false), { '4-3000': 3000n, '4-1000': -3000n })
    const rekap = await rekapMenu(db, { dari: hariKe(0), sampai: hariKe(0) })
    const [{ disc }] = await db.$queryRaw<{ disc: bigint }[]>`SELECT SUM(disc)::bigint AS disc FROM sale WHERE status = 'Selesai'`
    assert.equal(BigInt(rekap.jumlah.potongan), disc)
  })

  test('pembagian ke banyak menu selalu berjumlah sama dengan sale.disc', async () => {
    const ids = []
    for (const [i, harga] of [1001n, 3333n, 7777n, 12347n, 19999n].entries()) ids.push((await db.menuItem.create({ data: { name: `Ganjil ${i}`, category: 'makan', price: harga } })).id)
    for (let n = 1; n <= ids.length; n++) await jual([...ids.slice(0, n).map((menuItemId, i) => ({ menuItemId, qty: i + 1 })), { menuSetId: toko.paket, qty: 1 }], 1_000_000)
    const [{ disc }] = await db.$queryRaw<{ disc: bigint }[]>`SELECT SUM(disc)::bigint AS disc FROM sale WHERE status = 'Selesai'`
    const rekap = await rekapMenu(db, { dari: hariKe(0), sampai: hariKe(0) })
    assert.equal(BigInt(rekap.baris.reduce((a, b) => a + b.potongan, 0)), disc)
    const rinci = await db.sale.findMany({ where: { status: 'Selesai' }, select: { disc: true, memberDisc: true } })
    assert.ok(rinci.every((s) => s.disc === s.memberDisc && s.memberDisc <= 5000n))
  })

  test('promo lebih besar dipakai sendiri; potongan mati, tingkat nonaktif, dan member nonaktif mengikuti aturan lama', async () => {
    const kopi = [{ menuItemId: toko.menu['Kopi Susu'], qty: 1 }]
    const p = await db.promo.create({ data: { name: 'Karangan', kind: 'nominal', amount: 5001n } })
    const a = await db.sale.findUniqueOrThrow({ where: { id: (await jual(kopi, 100000)).id } })
    assert.deepEqual([a.disc, a.memberDisc, a.promoDisc], [5001n, 0n, 5001n])
    await db.promo.update({ where: { id: p.id }, data: { amount: 5000n } })
    const b = await db.sale.findUniqueOrThrow({ where: { id: (await jual(kopi, 100000)).id } })
    assert.deepEqual([b.disc, b.memberDisc, b.promoDisc, b.promoId], [5000n, 5000n, 0n, null])
    await db.promo.update({ where: { id: p.id }, data: { active: false } })

    const disc = async () => (await db.sale.findUniqueOrThrow({ where: { id: (await jual(kopi, 100000)).id } })).disc
    await db.member.update({ where: { id: toko.member }, data: { discountOn: false } })
    assert.equal(await disc(), 0n)
    await db.member.update({ where: { id: toko.member }, data: { discountOn: true } })
    await db.memberTier.update({ where: { id: tingkatId }, data: { active: false } })
    assert.equal(await disc(), 0n)
    await db.memberTier.update({ where: { id: tingkatId }, data: { active: true } })
    assert.equal(await disc(), 5000n)
    await db.member.update({ where: { id: toko.member }, data: { active: false } })
    await assert.rejects(() => jual(kopi, 100000), /nonaktif/)
    await db.member.update({ where: { id: toko.member }, data: { active: true } })
  })

  test('tingkat persen dengan belanja minimum: di bawahnya disimpan 0 persen, di atasnya persen dan nilainya', async () => {
    await ubahTingkat(db, k(owner), owner, tingkatId, { name: 'Sahabat', minVisits: '0', discountPct: '10', minSubtotal: '30000', perk: '' })
    const simpan = async (baris: object[]) => {
      const s = await db.sale.findUniqueOrThrow({ where: { id: (await jual(baris, 200000)).id } })
      return [s.disc, s.memberDisc, s.memberPct.toString()]
    }
    assert.deepEqual(await simpan([{ menuItemId: toko.menu['Kopi Susu'], qty: 1 }]), [0n, 0n, '0'])
    assert.deepEqual(await simpan([{ menuItemId: toko.menu['Kopi Susu'], qty: 2 }]), [5600n, 5600n, '10'])
  })
})

describe('impor:menu dan member:esb', () => {
  let db: Db
  let hapus: () => Promise<void>
  const data = { kategori: [], menu: [], paket: [], tingkat: TINGKAT_BAWAAN }
  const isi = async () => (await db.memberTier.findMany({ orderBy: { id: 'asc' } })).map((t) => [t.name, t.minVisits, t.discountPct.toString(), t.discountAmount, t.minSubtotal, t.active].join('|'))
  const HASIL = ['Guest Key|0|5|0|0|false', 'House Key|10|10|0|0|false', 'Master Key|25|15|0|0|false', 'Membership Greenbox|0|0|5000|1000|true']

  before(async () => {
    ;({ db, hapus } = await siapkanDbUji('member_esb'))
  })
  after(() => hapus())
  beforeEach(async () => {
    await db.member.deleteMany()
    await db.memberTier.deleteMany()
  })

  test('rencana tidak menulis; terapkan satu transaksi beraudit; jalan kedua 0 perubahan; impor:menu tidak mengubah tingkat', async () => {
    await imporMenu(db, data)
    const awal = await isi()
    assert.equal(awal.length, 3)
    const r = await rencanaMemberEsb(db)
    assert.deepEqual(r.langkah.map((l) => l.teks), ['Nonaktifkan Guest Key', 'Nonaktifkan House Key', 'Nonaktifkan Master Key', 'Buat Membership Greenbox: syarat 0 kunjungan, Rp 5.000 per transaksi, belanja minimum Rp 1.000'])
    assert.deepEqual(await isi(), awal)
    const audit = () => db.auditLog.count({ where: { actorName: 'member:esb' } })
    assert.equal(await audit(), 0)
    assert.equal((await terapkanMemberEsb(db)).length, 4)
    assert.deepEqual(await isi(), HASIL)
    assert.equal(await audit(), 4)
    assert.deepEqual(await terapkanMemberEsb(db), [])
    assert.equal(await audit(), 4)
    assert.deepEqual((await imporMenu(db, data)).tingkat, { baru: 0, dilewati: 3 })
    assert.deepEqual(await isi(), HASIL)
  })

  test('basis data yang hanya berisi tingkat baru atau tingkat berganti nama tidak ditambah impor:menu', async () => {
    await terapkanMemberEsb(db)
    assert.deepEqual((await imporMenu(db, data)).tingkat, { baru: 0, dilewati: 3 })
    assert.deepEqual(await isi(), [HASIL[3]])
    await db.memberTier.deleteMany()
    await db.memberTier.create({ data: { name: 'Karangan Mati', minVisits: 0, active: false } })
    await imporMenu(db, data)
    assert.deepEqual(await isi(), ['Karangan Mati|0|0|0|0|false'])
  })

  test('berhenti tanpa menulis bila ada member (aktif atau nonaktif) atau tingkat aktif lain', async () => {
    await imporMenu(db, data)
    const awal = await isi()
    const m = await db.member.create({ data: { name: 'Karangan', wa: '628120000001', active: false } })
    assert.match((await rencanaMemberEsb(db)).galat[0], /Sudah ada 1 member/)
    await assert.rejects(() => terapkanMemberEsb(db), /Sudah ada 1 member/)
    assert.deepEqual(await isi(), awal)
    await db.member.delete({ where: { id: m.id } })
    const lain = await db.memberTier.create({ data: { name: 'Tingkat Lain', minVisits: 50 } })
    await assert.rejects(() => terapkanMemberEsb(db), /Ada tingkat aktif lain: Tingkat Lain/)
    assert.deepEqual((await isi()).slice(0, 3), awal)
    // Tingkat lain yang nonaktif tidak menghalangi.
    await db.memberTier.update({ where: { id: lain.id }, data: { active: false } })
    assert.equal((await terapkanMemberEsb(db)).length, 4)
  })

  test('tingkat baru yang sudah ada tetapi berbeda atau nonaktif diperbaiki; keterangannya dipertahankan', async () => {
    await imporMenu(db, data)
    await db.memberTier.create({ data: { name: 'membership greenbox', minVisits: 3, discountPct: 5, perk: 'Catatan Owner', active: false } })
    assert.deepEqual(await terapkanMemberEsb(db).then((l) => l.map((x) => x.split(':')[0])), ['Nonaktifkan Guest Key', 'Nonaktifkan House Key', 'Nonaktifkan Master Key', 'Ubah membership greenbox menjadi Membership Greenbox', 'Aktifkan Membership Greenbox'])
    assert.deepEqual(await isi(), HASIL)
    assert.equal((await db.memberTier.findFirstOrThrow({ where: { active: true } })).perk, 'Catatan Owner')
    assert.deepEqual(await terapkanMemberEsb(db), [])
  })

  test('gagal di tengah membatalkan semuanya', async () => {
    await imporMenu(db, data)
    const awal = await isi()
    const audit = await db.auditLog.count()
    // CHECK sementara menolak tingkat baru sesudah tiga penonaktifan.
    await db.$executeRawUnsafe(`ALTER TABLE member_tier ADD CONSTRAINT uji_tolak CHECK (name <> 'Membership Greenbox')`)
    await assert.rejects(() => terapkanMemberEsb(db), /uji_tolak/)
    await db.$executeRawUnsafe('ALTER TABLE member_tier DROP CONSTRAINT uji_tolak')
    assert.deepEqual(await isi(), awal)
    assert.equal(await db.auditLog.count(), audit)
  })
})
