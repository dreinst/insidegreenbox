// Pilihan tambahan (add-on) menu (KONTRAK 11 butir 171 sampai 177): hitung harga baris dengan pilihan, potongan member
// dan promo dari harga baris, pemeriksaan pilihan wajib dan batas, master grup dan pilihan beserta izin dan audit,
// penjualan yang menyalin pilihan dan memotong resep menu ditambah resep pilihan, jurnal seimbang, void yang
// mengembalikan bahan pilihan, dan penolakan server untuk pilihan wajib yang kosong.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { GalatAturan, GalatIzin } from '../src/lib/aksi'
import { pasangBawaanAkuntansi } from '../src/lib/akuntansi/pemetaan'
import type { Db } from '../src/lib/db'
import { hargaDenganPilihan, hitungKeranjang, periksaPilihan, pilihanBawaan, type GrupKasir, type PromoKasir } from '../src/lib/hitung-kasir'
import type { Pengguna } from '../src/lib/izin-inti'
import { rekapMenu } from '../src/lib/laporan'
import { ambilPenjualan, simpanPenjualan, voidPenjualan } from '../src/lib/penjualan'
import { grupKasir, tambahGrup, tambahPilihan, ubahGrup, ubahPilihan, ubahStatusGrup, ubahStatusPilihan } from '../src/lib/pilihan'
import { simpanBahan, tambahResep } from '../src/lib/produksi/resep'
import { bukaShift } from '../src/lib/shift'
import { isiBawaanStok } from '../src/lib/stok/bawaan'
import { hariIni } from '../src/lib/stok/dokumen'
import { catatGerak, periksaRantai, periksaSaldo, saldoDi } from '../src/lib/stok/mesin'
import { tanggalIso } from '../src/lib/waktu'
import { buatAktor, k, siapkanDbUji } from './db-uji'
import { siapkanToko } from './toko-uji'

const galat = async (f: () => Promise<unknown>, pesan?: RegExp) => {
  await assert.rejects(f, (e: unknown) => {
    assert.ok(e instanceof GalatAturan, `harus GalatAturan, dapat ${String(e)}`)
    if (pesan) assert.match(e.message, pesan)
    return true
  })
}
const biaya = { pajak: 10, service: 5 }

describe('hitung pilihan (tanpa basis data)', () => {
  const grup: GrupKasir[] = [
    {
      id: 1,
      nama: 'Susu',
      wajib: true,
      maks: 1,
      pilihan: [
        { id: 11, nama: 'Fresh Milk', tambah: 0, bawaan: true },
        { id: 12, nama: 'Cashew', tambah: 5000, bawaan: false },
        { id: 13, nama: 'Distilled', tambah: 10000, bawaan: false },
      ],
    },
    {
      id: 2,
      nama: 'Tambahan',
      wajib: false,
      maks: 2,
      pilihan: [
        { id: 21, nama: 'Extra shot', tambah: 6000, bawaan: false },
        { id: 22, nama: 'Gula aren', tambah: 3000, bawaan: false },
        { id: 23, nama: 'Krim', tambah: 4000, bawaan: false },
      ],
    },
  ]

  test('harga baris = harga menu + jumlah tambahan harga pilihan', () => {
    assert.equal(hargaDenganPilihan(38000, []), 38000)
    assert.equal(hargaDenganPilihan(38000, [{ tambah: 5000 }, { tambah: 6000 }]), 49000)
  })

  test('pilihan bawaan tercentang, paling banyak sebanyak batas grupnya', () => {
    assert.deepEqual(pilihanBawaan(grup), [11])
    const dua: GrupKasir = { id: 3, nama: 'X', wajib: false, maks: 1, pilihan: [{ id: 31, nama: 'a', tambah: 0, bawaan: true }, { id: 32, nama: 'b', tambah: 0, bawaan: true }] }
    assert.deepEqual(pilihanBawaan([dua]), [31])
  })

  test('periksaPilihan: wajib kosong, lebih dari batas, ganda, dan pilihan lain ditolak; hasil berurutan', () => {
    assert.deepEqual(periksaPilihan('Iced White', grup, []), { ok: false, pesan: 'Pilih Susu untuk Iced White.' })
    assert.deepEqual(periksaPilihan('Iced White', grup, [11, 12]), { ok: false, pesan: 'Susu untuk Iced White paling banyak 1 pilihan.' })
    assert.deepEqual(periksaPilihan('Iced White', grup, [12, 21, 22, 23]), { ok: false, pesan: 'Tambahan untuk Iced White paling banyak 2 pilihan.' })
    assert.deepEqual(periksaPilihan('Iced White', grup, [12, 12]), { ok: false, pesan: 'Ada pilihan Iced White yang terpilih dua kali.' })
    assert.deepEqual(periksaPilihan('Iced White', grup, [12, 99]), { ok: false, pesan: 'Ada pilihan Iced White yang sudah tidak tersedia. Muat ulang layar kasir.' })
    const r = periksaPilihan('Iced White', grup, [22, 12])
    assert.ok(r.ok)
    assert.deepEqual(
      r.pilihan.map((p) => p.id),
      [12, 22],
      'urut menurut grup lalu urutan pilihan, jadi kunci baris keranjang sama',
    )
    assert.deepEqual(periksaPilihan('Teh', [], []), { ok: true, pilihan: [] })
  })

  test('potongan member, service, pajak dihitung dari harga baris sesudah tambahan', () => {
    const harga = hargaDenganPilihan(38000, [{ tambah: 5000 }])
    const t = hitungKeranjang([{ harga, qty: 2, jenis: 'menu' }], 10, biaya)
    // sub 86.000, member 10% 8.600, bersih 77.400, service 5% 3.870, pajak 10% dari 81.270 = 8.127.
    assert.deepEqual([t.sub, t.disc, t.net, t.svc, t.tax, t.total], [86000, 8600, 77400, 3870, 8127, 89397])
  })

  test('promo persen dan belanja minimal memakai harga baris sesudah tambahan', () => {
    const promo: PromoKasir = { id: 1, nama: 'Hemat', jenis: 'persen', persen: 20, nominal: 0, minBelanja: 80000, syarat: '', hadiah: null }
    // Tanpa pilihan 2 x 38.000 = 76.000 belum mencapai belanja minimal; dengan Cashew 86.000 mencapainya.
    assert.equal(hitungKeranjang([{ harga: 38000, qty: 2, jenis: 'menu' }], 0, biaya, [promo]).promo, null)
    const t = hitungKeranjang([{ harga: hargaDenganPilihan(38000, [{ tambah: 5000 }]), qty: 2, jenis: 'menu' }], 0, biaya, [promo])
    assert.equal(t.promo?.id, 1)
    assert.equal(t.discPromo, 17200)
  })
})

describe('pilihan tambahan dengan basis data', () => {
  let db: Db
  let hapus: () => Promise<void>
  let owner: Pengguna
  let admin: Pengguna
  let kasir: Pengguna
  let toko: Awaited<ReturnType<typeof siapkanToko>>
  let outlet = 0
  let iced = 0
  let susu = 0
  let tambahan = 0
  const opsi: Record<string, number> = {}
  const bahan: Record<string, number> = {}
  let jual = 0
  const qty = async (x: string) => Number((await saldoDi(db, bahan[x], outlet)).qty)
  const bersih = async () => {
    assert.deepEqual(await periksaSaldo(db), [], 'saldo cocok dengan ledger')
    assert.equal(await periksaRantai(db), 0, 'kartu stok tidak putus')
  }
  // Resep menu untuk menu tertentu, atau resep pilihan (bom.kind pilihan, KONTRAK 11 butir 178) bila tanpa menu.
  const resep = async (namaResep: string, isi: [string, string][], menuItemId?: number) => {
    const r = menuItemId ? await tambahResep(db, k(owner), owner, { kind: 'menu', name: namaResep, menuItemId: String(menuItemId) }) : await tambahResep(db, k(owner), owner, { kind: 'pilihan', name: namaResep })
    for (const [x, q] of isi) await simpanBahan(db, k(owner), owner, r.id, { productId: String(bahan[x]), qty: q })
    return r.id
  }

  before(async () => {
    ;({ db, hapus } = await siapkanDbUji('pilihan'))
    owner = await buatAktor(db, 'owner', 'owner1')
    admin = await buatAktor(db, 'admin', 'admin1')
    kasir = await buatAktor(db, 'kasir', 'kasir1')
    toko = await siapkanToko(db)
    await isiBawaanStok(db)
    await pasangBawaanAkuntansi(db)
    outlet = (await db.location.findUniqueOrThrow({ where: { code: 'OUTLET' } })).id
    const gram = (await db.unit.findFirstOrThrow({ where: { name: 'gram' } })).id
    const ml = (await db.unit.findFirstOrThrow({ where: { name: 'mililiter' } })).id
    const pcs = (await db.unit.findFirstOrThrow({ where: { name: 'pcs' } })).id
    for (const [kode, nama, satuan] of [
      ['KOPI', 'Espresso uji', gram],
      ['SUSU', 'Fresh milk uji', ml],
      ['CASHEW', 'Susu cashew uji', ml],
      ['CUP', 'Cup uji', pcs],
    ] as const) {
      bahan[kode] = (await db.product.create({ data: { code: kode, name: nama, baseUnitId: satuan, kind: 'bahan' } })).id
    }
    await db.$transaction((tx) =>
      catatGerak(tx, { docType: 'uji', docId: 1, docNo: 'UJI-1', tanggal: hariIni(), oleh: null }, [
        { productId: bahan.KOPI, locationId: outlet, qty: 1000, hargaSatuan: 300 },
        { productId: bahan.SUSU, locationId: outlet, qty: 5000, hargaSatuan: 20 },
        { productId: bahan.CASHEW, locationId: outlet, qty: 3000, hargaSatuan: 60 },
        { productId: bahan.CUP, locationId: outlet, qty: 100, hargaSatuan: 750 },
      ]),
    )
    iced = (await db.menuItem.create({ data: { name: 'Iced White', category: 'kopi', price: 38000n } })).id
    // Resep menu dasar tanpa susu; susu dibawa pilihan (KONTRAK 11 butir 174).
    await resep('Resep Iced White', [
      ['KOPI', '18'],
      ['CUP', '1'],
    ], iced)
    await bukaShift(db, k(kasir), kasir, { modal: '100000' })
  })
  after(() => hapus())

  test('Owner dan Admin mengatur grup dan pilihan; Kasir ditolak; nama ganda dan bawaan berlebih ditolak; audit menu.pilihan', async () => {
    const rSusu = await resep('Resep susu fresh', [['SUSU', '150']])
    const rCashew = await resep('Resep susu cashew', [['CASHEW', '150']])
    const rShot = await resep('Resep extra shot', [['KOPI', '18']])
    // Resep pilihan dibuat lewat modul Resep tanpa menu dan tanpa produk hasil, berkode RP.
    const rp = (await db.bom.findUniqueOrThrow({ where: { id: rCashew }, include: { menuItems: true } }))!
    assert.deepEqual([rp.kind, rp.productId, rp.menuItems.length], ['pilihan', null, 0])
    assert.match(rp.code, /^RP-\d{4}-\d{4}$/)
    assert.equal(await db.auditLog.count({ where: { action: 'resep.tambah', docId: String(rCashew), summary: { contains: 'resep pilihan' } } }), 1)
    await assert.rejects(() => tambahResep(db, k(owner), owner, { kind: 'pilihan', name: 'X' }))
    await assert.rejects(() => tambahResep(db, k(kasir), kasir, { kind: 'pilihan', name: 'Resep kasir' }), (e: unknown) => e instanceof GalatIzin)
    await assert.rejects(() => tambahGrup(db, k(kasir), kasir, iced, { name: 'Susu', maxSelect: '1' }), (e: unknown) => e instanceof GalatIzin)
    susu = (await tambahGrup(db, k(owner), owner, iced, { name: 'Susu', required: 'on', maxSelect: '1' })).id
    await galat(() => tambahGrup(db, k(owner), owner, iced, { name: 'susu', maxSelect: '1' }), /Nama grup sudah dipakai/)
    await assert.rejects(() => tambahGrup(db, k(owner), owner, iced, { name: 'Gula', maxSelect: '6' }))
    tambahan = (await tambahGrup(db, k(admin), admin, iced, { name: 'Tambahan', maxSelect: '2' })).id
    opsi.fresh = (await tambahPilihan(db, k(owner), owner, susu, { name: 'Fresh Milk', priceAdd: '0', bomId: String(rSusu), isDefault: 'on' })).id
    opsi.cashew = (await tambahPilihan(db, k(owner), owner, susu, { name: 'Cashew', priceAdd: '5.000', bomId: String(rCashew) })).id
    opsi.distilled = (await tambahPilihan(db, k(owner), owner, susu, { name: 'Distilled', priceAdd: '10000' })).id
    await galat(() => tambahPilihan(db, k(owner), owner, susu, { name: 'Oat', priceAdd: '0', isDefault: 'on' }), /pilihan bawaannya juga paling banyak 1/)
    await galat(() => tambahPilihan(db, k(owner), owner, susu, { name: 'CASHEW', priceAdd: '0' }), /Nama pilihan sudah dipakai/)
    await assert.rejects(() => tambahPilihan(db, k(owner), owner, susu, { name: 'Emas', priceAdd: '1000001' }))
    await assert.rejects(() => tambahPilihan(db, k(kasir), kasir, susu, { name: 'Soy', priceAdd: '0' }), (e: unknown) => e instanceof GalatIzin)
    opsi.shot = (await tambahPilihan(db, k(admin), admin, tambahan, { name: 'Extra shot', priceAdd: '6000', bomId: String(rShot) })).id
    opsi.aren = (await tambahPilihan(db, k(admin), admin, tambahan, { name: 'Gula aren', priceAdd: '3000' })).id
    // BOM assembly dan resep yang tidak ada tidak boleh dipakai pilihan; resep menu boleh.
    const assembly = await db.bom.create({ data: { code: `BA-UJI-${Date.now()}`, name: 'Sirup aren uji', kind: 'assembly' } })
    await galat(() => ubahPilihan(db, k(owner), owner, opsi.aren, { name: 'Gula aren', priceAdd: '3000', bomId: String(assembly.id) }), /Resep tidak ditemukan. Pilih resep pilihan atau resep menu./)
    await galat(() => ubahPilihan(db, k(owner), owner, opsi.aren, { name: 'Gula aren', priceAdd: '3000', bomId: '999999' }), /Resep tidak ditemukan/)
    const u = await ubahPilihan(db, k(owner), owner, opsi.distilled, { name: 'Distilled', priceAdd: '10.000', sort: '9' })
    assert.equal(u.berubah, 1)
    assert.equal((await ubahGrup(db, k(owner), owner, susu, { name: 'Susu', required: 'on', maxSelect: '1' })).berubah, 0)
    const n = await db.auditLog.count({ where: { action: 'menu.pilihan', docType: 'menu_item', docId: String(iced) } })
    assert.equal(n, 8, 'dua grup, lima pilihan, satu ubah')
    const a = await db.auditLog.findFirstOrThrow({ where: { action: 'menu.pilihan', docId: String(iced) }, orderBy: { id: 'desc' } })
    assert.match(a.summary, /Mengubah urutan pilihan Distilled di grup Susu menu Iced White/)
    const g = (await grupKasir(db, [iced])).get(iced)!
    assert.deepEqual(
      g.map((x) => [x.nama, x.wajib, x.maks, x.pilihan.map((p) => `${p.nama}:${p.tambah}:${p.bawaan ? 'b' : ''}`).join(',')]),
      [
        ['Susu', true, 1, 'Fresh Milk:0:b,Cashew:5000:,Distilled:10000:'],
        ['Tambahan', false, 2, 'Extra shot:6000:,Gula aren:3000:'],
      ],
    )
  })

  test('pilihan wajib yang kosong ditolak server; pilihan grup lain, berlebih, dan paket berpilihan juga ditolak', async () => {
    const jualDengan = (baris: unknown[]) => simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris, bayar: [{ metodeId: toko.metode.Tunai, jumlah: 500000 }] })
    await galat(() => jualDengan([{ menuItemId: iced, qty: 1 }]), /^Pilih Susu untuk Iced White\.$/)
    await galat(() => jualDengan([{ menuItemId: iced, qty: 1, pilihan: [opsi.fresh, opsi.cashew] }]), /Susu untuk Iced White paling banyak 1 pilihan/)
    await galat(() => jualDengan([{ menuItemId: toko.menu.Americano, qty: 1, pilihan: [opsi.cashew] }]), /pilihan Americano yang sudah tidak tersedia/)
    await assert.rejects(() => jualDengan([{ menuSetId: toko.paket, qty: 1, pilihan: [opsi.cashew] }]), /Paket set tidak memakai pilihan tambahan/)
    assert.equal(await db.sale.count(), 0)
  })

  test('jual Iced White Cashew qty 2: harga baris, salinan pilihan, resep menu + resep pilihan terpotong, HPP, jurnal seimbang', async () => {
    const kopi = await qty('KOPI')
    const cashew = await qty('CASHEW')
    const susuAwal = await qty('SUSU')
    // Layar menghitung dengan fungsi yang sama: (38.000 + 5.000) x 2 = 86.000, tanpa member.
    const harap = hitungKeranjang([{ harga: 43000, qty: 2, jenis: 'menu' }], 0, biaya)
    const j = await simpanPenjualan(db, k(kasir), kasir, {
      mode: 'takeaway',
      baris: [{ menuItemId: iced, qty: 2, pilihan: [opsi.cashew] }],
      bayar: [{ metodeId: toko.metode.Tunai, jumlah: 200000 }],
      totalLayar: harap.total,
    })
    jual = j.id
    assert.equal(j.total, harap.total)
    const s = (await ambilPenjualan(db, owner, j.id))!
    assert.equal(s.sub, 86000n)
    assert.deepEqual(
      s.saleLines.map((l) => [l.name, l.qty, Number(l.price), l.options.map((o) => [o.menuOptionId, o.name, Number(o.priceAdd)])]),
      [['Iced White', 2, 43000, [[opsi.cashew, 'Cashew', 5000]]]],
    )
    assert.equal(await qty('KOPI'), kopi - 36)
    assert.equal(await qty('CASHEW'), cashew - 300)
    assert.equal(await qty('SUSU'), susuAwal, 'Fresh milk tidak terpotong karena tidak dipilih')
    // HPP: (18 x 300 + 750 + 150 x 60) x 2.
    assert.equal(s.hpp, 2n * (5400n + 750n + 9000n))
    const g = await db.stockLedger.findMany({ where: { docType: 'sale', docId: j.id } })
    assert.equal(g.length, 3, 'satu gerak per bahan per baris: espresso, cup, cashew')
    const jurnal = await db.journal.findMany({ where: { sourceType: 'sale', sourceId: j.id }, include: { journalLines: true } })
    assert.equal(jurnal.length, 1)
    const d = jurnal[0].journalLines.reduce((a, l) => a + l.debit, 0n)
    const c = jurnal[0].journalLines.reduce((a, l) => a + l.credit, 0n)
    assert.equal(d, c, 'jurnal penjualan seimbang')
    const a = await db.auditLog.findFirstOrThrow({ where: { action: 'penjualan.simpan', docId: String(j.id) } })
    assert.deepEqual((a.afterJson as { baris: { pilihan: { nama: string }[] }[] }).baris[0].pilihan.map((p) => p.nama), ['Cashew'])
    await bersih()
  })

  test('total layar basi ditolak bila tambahan harga berubah; member dan promo memakai harga baris', async () => {
    await ubahPilihan(db, k(owner), owner, opsi.cashew, { name: 'Cashew', priceAdd: '6000', bomId: String((await db.menuOption.findUniqueOrThrow({ where: { id: opsi.cashew } })).bomId) })
    const lama = hitungKeranjang([{ harga: 43000, qty: 1, jenis: 'menu' }], 0, biaya).total
    await galat(
      () => simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuItemId: iced, qty: 1, pilihan: [opsi.cashew] }], bayar: [{ metodeId: toko.metode.QRIS, jumlah: lama }], totalLayar: lama }),
      /Harga, potongan, atau pajak berubah/,
    )
    // Member 10% dari (38.000 + 6.000 + 6.000 extra shot) = 50.000.
    const harap = hitungKeranjang([{ harga: 50000, qty: 1, jenis: 'menu' }], 10, biaya)
    const j = await simpanPenjualan(db, k(kasir), kasir, {
      mode: 'takeaway',
      memberId: toko.member,
      baris: [{ menuItemId: iced, qty: 1, pilihan: [opsi.shot, opsi.cashew] }],
      bayar: [{ metodeId: toko.metode.QRIS, jumlah: harap.total }],
      totalLayar: harap.total,
    })
    const s = (await ambilPenjualan(db, owner, j.id))!
    assert.deepEqual([s.sub, s.disc, s.total], [50000n, 5000n, BigInt(harap.total)])
    assert.deepEqual(
      s.saleLines[0].options.map((o) => o.name),
      ['Cashew', 'Extra shot'],
      'disimpan menurut urutan grup',
    )
    await voidPenjualan(db, k(owner), owner, j.id, { alasan: 'Uji member' })
  })

  test('menu sama dengan pilihan berbeda menjadi baris berbeda; Rekap Penjualan Menu memasukkan tambahan ke menu induk dan menyebut pilihannya', async () => {
    const harap = hitungKeranjang(
      [
        { harga: 38000, qty: 1, jenis: 'menu' },
        { harga: 48000, qty: 1, jenis: 'menu' },
      ],
      0,
      biaya,
    )
    const j = await simpanPenjualan(db, k(kasir), kasir, {
      mode: 'takeaway',
      baris: [
        { menuItemId: iced, qty: 1, pilihan: [opsi.fresh] },
        { menuItemId: iced, qty: 1, pilihan: [opsi.distilled] },
      ],
      bayar: [{ metodeId: toko.metode.QRIS, jumlah: harap.total }],
      totalLayar: harap.total,
    })
    const s = (await ambilPenjualan(db, owner, j.id))!
    assert.deepEqual(
      s.saleLines.map((l) => [Number(l.price), l.options[0].name]),
      [
        [38000, 'Fresh Milk'],
        [48000, 'Distilled'],
      ],
    )
    const hari = tanggalIso(new Date())
    const r = await rekapMenu(db, { dari: hari, sampai: hari })
    const b = r.baris.find((x) => x.nama === 'Iced White')!
    // Penjualan pertama 2 x 43.000 dan penjualan ini 38.000 + 48.000; penjualan member sudah void.
    assert.equal(b.qty, 4)
    assert.equal(b.kotor, 86000 + 38000 + 48000)
    assert.deepEqual(b.pilihan, [
      { nama: 'Cashew', qty: 2 },
      { nama: 'Distilled', qty: 1 },
      { nama: 'Fresh Milk', qty: 1 },
    ])
    await voidPenjualan(db, k(owner), owner, j.id, { alasan: 'Uji rekap' })
  })

  test('void mengembalikan bahan resep pilihan dan membalik jurnal', async () => {
    const sebelum = { kopi: await qty('KOPI'), cashew: await qty('CASHEW') }
    await voidPenjualan(db, k(owner), owner, jual, { alasan: 'Salah pilih susu' })
    assert.equal(await qty('CASHEW'), sebelum.cashew + 300)
    assert.equal(await qty('KOPI'), sebelum.kopi + 36)
    assert.equal(await db.stockLedger.count({ where: { docType: 'sale', docId: jual, isReversal: true } }), 3)
    const baris = await db.journalLine.findMany({ where: { journal: { sourceType: 'sale', sourceId: jual } } })
    assert.equal(
      baris.reduce((a, l) => a + l.debit - l.credit, 0n),
      0n,
    )
    const perAkun = new Map<number, bigint>()
    for (const l of baris) perAkun.set(l.accountId, (perAkun.get(l.accountId) ?? 0n) + l.debit - l.credit)
    assert.ok([...perAkun.values()].every((n) => n === 0n), 'jurnal balik menihilkan tiap akun')
    await bersih()
  })

  test('grup atau pilihan nonaktif hilang dari kasir; grup wajib tanpa pilihan aktif tidak menghalangi penjualan', async () => {
    await ubahStatusPilihan(db, k(owner), owner, opsi.distilled, false)
    await galat(
      () => simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuItemId: iced, qty: 1, pilihan: [opsi.distilled] }], bayar: [{ metodeId: toko.metode.QRIS, jumlah: 100000 }] }),
      /sudah tidak tersedia/,
    )
    await ubahStatusGrup(db, k(owner), owner, tambahan, false)
    const g = (await grupKasir(db, [iced])).get(iced)!
    assert.deepEqual(
      g.map((x) => [x.nama, x.pilihan.map((p) => p.nama)]),
      [['Susu', ['Fresh Milk', 'Cashew']]],
    )
    await ubahStatusPilihan(db, k(owner), owner, opsi.fresh, false)
    await ubahStatusPilihan(db, k(owner), owner, opsi.cashew, false)
    assert.equal((await grupKasir(db, [iced])).get(iced), undefined)
    const j = await simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuItemId: iced, qty: 1 }], bayar: [{ metodeId: toko.metode.QRIS, jumlah: hitungKeranjang([{ harga: 38000, qty: 1, jenis: 'menu' }], 0, biaya).total }] })
    assert.equal((await ambilPenjualan(db, owner, j.id))!.saleLines[0].options.length, 0)
    // Mengaktifkan lagi pilihan bawaan diperiksa terhadap batas grup.
    await ubahStatusPilihan(db, k(owner), owner, opsi.fresh, true)
    await ubahStatusPilihan(db, k(owner), owner, opsi.cashew, true)
    await voidPenjualan(db, k(owner), owner, j.id, { alasan: 'Uji nonaktif' })
    assert.equal(await db.auditLog.count({ where: { action: 'menu.pilihan', summary: { startsWith: 'Menonaktifkan' } } }), 4)
  })

  test('paket set berisi menu bergrup wajib: harga paket tetap, tanpa sale_line_option, resep pilihan bawaan ikut terpotong dan ber-HPP', async () => {
    const paket = await db.menuSet.create({ data: { name: 'Pagi Iced', mainItemId: toko.menu.Croissant, drinkItemId: iced, normalPrice: 63000n, price: 50000n } })
    const awal = { susu: await qty('SUSU'), cashew: await qty('CASHEW'), kopi: await qty('KOPI') }
    const harap = hitungKeranjang([{ harga: 50000, qty: 2, jenis: 'paket' }], 0, biaya)
    const j = await simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuSetId: paket.id, qty: 2 }], bayar: [{ metodeId: toko.metode.QRIS, jumlah: harap.total }], totalLayar: harap.total })
    const s = (await ambilPenjualan(db, owner, j.id))!
    assert.deepEqual([s.sub, Number(s.saleLines[0].price), s.saleLines[0].options.length], [100000n, 50000, 0], 'harga paket tidak berubah dan tidak ada pilihan tersimpan')
    // Fresh Milk bawaan grup wajib Susu: 150 ml x 2. Cashew (bukan bawaan) tidak terpotong. Resep dasar: kopi 18 x 2.
    assert.equal(await qty('SUSU'), awal.susu - 300)
    assert.equal(await qty('CASHEW'), awal.cashew)
    assert.equal(await qty('KOPI'), awal.kopi - 36)
    assert.equal(s.hpp, 2n * (18n * 300n + 750n + 150n * 20n))
    const a = await db.auditLog.findFirstOrThrow({ where: { action: 'penjualan.simpan', docId: String(j.id) } })
    assert.deepEqual((a.afterJson as { baris: { pilihanBawaan?: string[] }[] }).baris[0].pilihanBawaan, ['Fresh Milk'])
    await voidPenjualan(db, k(owner), owner, j.id, { alasan: 'Uji paket' })
    assert.equal(await qty('SUSU'), awal.susu)
    await bersih()
  })

  test('hadiah promo menu bergrup wajib: baris gratis memotong resep pilihan bawaan; grup opsional tidak ikut', async () => {
    // Grup opsional Tambahan diaktifkan lagi dengan Extra shot sebagai bawaan: grup opsional tidak dipakai pada hadiah.
    await ubahStatusGrup(db, k(owner), owner, tambahan, true)
    await ubahPilihan(db, k(owner), owner, opsi.shot, { name: 'Extra shot', priceAdd: '6000', bomId: String((await db.menuOption.findUniqueOrThrow({ where: { id: opsi.shot } })).bomId), isDefault: 'on' })
    const promo = await db.promo.create({ data: { name: 'Gratis Iced White', kind: 'hadiah', giftItemId: iced } })
    const awal = { susu: await qty('SUSU'), kopi: await qty('KOPI') }
    const j = await simpanPenjualan(db, k(kasir), kasir, { mode: 'takeaway', baris: [{ menuItemId: toko.menu.Americano, qty: 1 }], bayar: [{ metodeId: toko.metode.Tunai, jumlah: 500000 }] })
    const s = (await ambilPenjualan(db, owner, j.id))!
    const hadiah = s.saleLines.find((l) => l.promoGift)!
    assert.deepEqual([hadiah.name, Number(hadiah.price), hadiah.options.length, s.sub], ['Iced White', 0, 0, 22000n])
    // Hadiah: kopi 18 dari resep dasar dan susu 150 dari Fresh Milk bawaan; extra shot (grup opsional) tidak.
    assert.equal(await qty('SUSU'), awal.susu - 150)
    assert.equal(await qty('KOPI'), awal.kopi - 18)
    assert.equal(hadiah.hpp, 18n * 300n + 750n + 150n * 20n)
    await voidPenjualan(db, k(owner), owner, j.id, { alasan: 'Uji hadiah' })
    assert.equal(await qty('SUSU'), awal.susu)
    await db.promo.update({ where: { id: promo.id }, data: { active: false } })
    await bersih()
  })
})
