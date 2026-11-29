// Mode tulis impor master ESB (tugas 007, KONTRAK 11 butir 170). Menjalankan rencana dari susunRencana dengan satu
// db.$transaction per jenis data (satuan, produk, resep, menu, paket, pemasok) dan satu baris audit impor.esb per
// jenis yang menambah atau mengubah data. Di dalam transaksi tiap baris dicek ulang, jadi baris yang sudah dibuat
// orang lain sejak rencana disusun dilewati, bukan digandakan. Stok, saldo, jurnal, dan harga pokok tidak disentuh.
import { catatAudit, type Konteks } from '../audit'
import type { Db, Tx } from '../db'
import { ambilNomor } from '../nomor'
import { hariIni } from '../stok/dokumen'
import { kunciNama, petaSatuan, type Rencana } from './rencana'

export const KONTEKS_IMPOR_ESB: Konteks = { userId: null, actorName: 'impor', ip: 'lokal', userAgent: 'impor-esb' }

export type HasilJenis = { baru: number; diperbarui: number }
export type HasilTerapkan = Record<'satuan' | 'produk' | 'resep' | 'menu' | 'paket' | 'pemasok', HasilJenis>

const OPSI_TX = { timeout: 120_000, maxWait: 20_000 }

// Satuan sistem menurut nama persis lalu padanan (GR = gram dan seterusnya), urut id supaya hasilnya tetap.
async function satuanSistem(tx: Tx) {
  return petaSatuan((await tx.unit.findMany({ select: { id: true, name: true }, orderBy: { id: 'asc' } })).map((u) => ({ name: u.name, nilai: u.id })))
}

async function audit(tx: Tx, k: Konteks, docType: string, jenis: string, hasil: HasilJenis, rencana: { dilewati: unknown[]; gagal?: unknown[] }, rincian?: unknown) {
  if (!hasil.baru && !hasil.diperbarui) return
  await catatAudit(tx, k, {
    action: 'impor.esb',
    docType,
    summary: `Impor master ESB ${jenis}: ${hasil.baru} baru, ${hasil.diperbarui} diperbarui, ${rencana.dilewati.length} dilewati, ${rencana.gagal?.length ?? 0} gagal`,
    after: { jenis, ...hasil, dilewati: rencana.dilewati.length, gagal: rencana.gagal?.length ?? 0, ...(rincian ? { rincian } : {}) },
  })
}

export async function terapkanSatuan(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilJenis> {
  return db.$transaction(async (tx) => {
    const h = { baru: 0, diperbarui: 0 }
    const ada = await satuanSistem(tx)
    for (const s of r.satuan.baru) {
      if (ada.cari(s.name) !== undefined) continue
      const u = await tx.unit.create({ data: { name: s.name, symbol: s.symbol, active: s.active } })
      ada.tambah(s.name, u.id)
      h.baru++
    }
    await audit(tx, k, 'unit', 'satuan', h, r.satuan)
    return h
  }, OPSI_TX)
}

export async function terapkanProduk(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilJenis> {
  return db.$transaction(async (tx) => {
    const h = { baru: 0, diperbarui: 0 }
    let kategoriBaru = 0
    const kategori = new Map((await tx.productCategory.findMany({ select: { id: true, name: true } })).map((c) => [kunciNama(c.name), c.id]))
    for (const c of r.kategoriProduk.baru) {
      if (kategori.has(kunciNama(c.name))) continue
      kategori.set(kunciNama(c.name), (await tx.productCategory.create({ data: { name: c.name, kind: c.kind } })).id)
      kategoriBaru++
    }
    const satuan = await satuanSistem(tx)
    for (const p of r.produk.baru) {
      const ada = await tx.product.findFirst({ where: { OR: [{ code: p.code }, { name: { equals: p.name, mode: 'insensitive' } }] } })
      if (ada) continue
      const baseUnitId = satuan.cari(p.satuanDasar)
      if (!baseUnitId) throw new Error(`Produk ${p.name}: satuan dasar ${p.satuanDasar} belum ada. Jalankan langkah satuan dulu.`)
      const baru = await tx.product.create({
        data: { code: p.code, name: p.name, kind: p.kind, categoryId: p.kategori ? (kategori.get(kunciNama(p.kategori)) ?? null) : null, baseUnitId, purchasable: p.purchasable, active: p.active },
      })
      const konversi = p.konversi.flatMap((c) => {
        const unitId = satuan.cari(c.satuan)
        return unitId && unitId !== baseUnitId ? [{ productId: baru.id, unitId, factorToBase: c.faktor, isPurchase: c.beli, isDefault: c.bawaan }] : []
      })
      if (konversi.length) await tx.productUnit.createMany({ data: konversi, skipDuplicates: true })
      h.baru++
    }
    await audit(tx, k, 'product', 'produk', h, r.produk, { kategoriBaru, konversiNonaktifDilewati: r.produk.konversiNonaktif })
    return h
  }, OPSI_TX)
}

export async function terapkanResep(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilJenis> {
  return db.$transaction(async (tx) => {
    const h = { baru: 0, diperbarui: 0 }
    const produk = new Map((await tx.product.findMany({ select: { id: true, name: true, baseUnitId: true, bomId: true } })).map((p) => [kunciNama(p.name), p]))
    const tanggal = hariIni()
    for (const b of r.resep.baru) {
      if (await tx.bom.findFirst({ where: { name: { equals: b.name, mode: 'insensitive' } } })) continue
      const hasil = b.produkHasil ? produk.get(kunciNama(b.produkHasil)) : null
      if (b.produkHasil && !hasil) throw new Error(`Resep ${b.name}: produk hasil ${b.produkHasil} belum ada. Jalankan langkah produk dulu.`)
      const baris = b.baris.map((l) => {
        const p = produk.get(kunciNama(l.produk))
        if (!p) throw new Error(`Resep ${b.name}: bahan ${l.produk} belum ada. Jalankan langkah produk dulu.`)
        return { productId: p.id, unitId: p.baseUnitId, qty: l.qty }
      })
      const code = await ambilNomor(tx, 'bom', b.kind === 'menu' ? 'RM' : 'BA', tanggal)
      const bom = await tx.bom.create({
        data: { code, name: b.name, kind: b.kind, productId: hasil?.id ?? null, unitId: hasil?.baseUnitId ?? null, outputQty: b.outputQty, bomLines: { create: baris } },
      })
      // Produk hasil menunjuk BOM assembly aktifnya (KONTRAK 13.1), kecuali sudah menunjuk BOM aktif lain.
      if (hasil) {
        const lama = hasil.bomId ? await tx.bom.findUnique({ where: { id: hasil.bomId } }) : null
        if (!lama?.active) {
          await tx.product.update({ where: { id: hasil.id }, data: { bomId: bom.id } })
          hasil.bomId = bom.id
        }
      }
      h.baru++
    }
    await audit(tx, k, 'bom', 'resep', h, r.resep)
    return h
  }, OPSI_TX)
}

export async function terapkanMenu(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilJenis> {
  return db.$transaction(async (tx) => {
    const h = { baru: 0, diperbarui: 0 }
    let kategoriBaru = 0
    const resep = new Map((await tx.bom.findMany({ where: { kind: 'menu' }, select: { id: true, name: true } })).map((b) => [kunciNama(b.name), b.id]))
    const idResep = (nama: string | null) => (nama ? (resep.get(kunciNama(nama)) ?? null) : null)
    let urutKategori = (await tx.menuCategory.aggregate({ _max: { sort: true } }))._max.sort ?? 0
    for (const c of r.kategoriMenu.baru) {
      if (await tx.menuCategory.findFirst({ where: { OR: [{ code: c.code }, { name: { equals: c.name, mode: 'insensitive' } }] } })) continue
      await tx.menuCategory.create({ data: { code: c.code, name: c.name, sort: ++urutKategori } })
      kategoriBaru++
    }
    let urut = (await tx.menuItem.aggregate({ _max: { sort: true } }))._max.sort ?? 0
    for (const m of r.menu.baru) {
      if (await tx.menuItem.findFirst({ where: { name: { equals: m.name, mode: 'insensitive' } } })) continue
      await tx.menuItem.create({ data: { name: m.name, category: m.kategori, price: m.price, active: m.active, bomId: idResep(m.resep), sort: ++urut } })
      h.baru++
    }
    // Harga yang berubah lewat jalur riwayat harga yang sama dengan harga massal: satu batch, satu baris per menu.
    const riwayat: { menuItemId: number; oldPrice: bigint; newPrice: bigint }[] = []
    const contoh: { menu: string; lama: string; baru: string }[] = []
    for (const u of r.menu.diperbarui) {
      const lama = await tx.menuItem.findUnique({ where: { id: u.id }, include: { bom: { select: { name: true } } } })
      if (!lama) continue
      const bomId = u.resepBaru && kunciNama(lama.bom?.name ?? '') !== kunciNama(u.resepBaru) ? idResep(u.resepBaru) : lama.bomId
      if (lama.price === u.hargaBaru && bomId === lama.bomId) continue
      await tx.menuItem.update({ where: { id: u.id }, data: { price: u.hargaBaru, bomId } })
      if (lama.price !== u.hargaBaru) {
        riwayat.push({ menuItemId: u.id, oldPrice: lama.price, newPrice: u.hargaBaru })
        if (contoh.length < 5) contoh.push({ menu: lama.name, lama: lama.price.toString(), baru: u.hargaBaru.toString() })
      }
      h.diperbarui++
    }
    if (riwayat.length) {
      const b = await tx.menuPriceBatch.create({ data: { label: 'Impor harga DINE IN ESB', rule: 'impor.esb: harga DINE IN dari menu ESB' } })
      await tx.menuPriceHistory.createMany({ data: riwayat.map((x) => ({ batchId: b.id, ...x })) })
    }
    await audit(tx, k, 'menu_item', 'menu', h, r.menu, { kategoriBaru, hargaBerubah: riwayat.length, contoh })
    return h
  }, OPSI_TX)
}

export async function terapkanPaket(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilJenis> {
  return db.$transaction(async (tx) => {
    const h = { baru: 0, diperbarui: 0 }
    let urut = (await tx.menuSet.aggregate({ _max: { sort: true } }))._max.sort ?? 0
    for (const p of r.paket.baru) {
      if (await tx.menuSet.findFirst({ where: { name: { equals: p.name, mode: 'insensitive' } } })) continue
      const [utama, minum] = await Promise.all([
        tx.menuItem.findFirst({ where: { name: { equals: p.utama, mode: 'insensitive' } } }),
        tx.menuItem.findFirst({ where: { name: { equals: p.minuman, mode: 'insensitive' } } }),
      ])
      if (!utama || !minum) throw new Error(`Paket ${p.name}: menu ${!utama ? p.utama : p.minuman} belum ada. Jalankan langkah menu dulu.`)
      await tx.menuSet.create({ data: { name: p.name, mainItemId: utama.id, drinkItemId: minum.id, normalPrice: p.normalPrice, price: p.price, active: p.active, sort: ++urut } })
      h.baru++
    }
    await audit(tx, k, 'menu_set', 'paket', h, r.paket)
    return h
  }, OPSI_TX)
}

export async function terapkanPemasok(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilJenis> {
  return db.$transaction(async (tx) => {
    const h = { baru: 0, diperbarui: 0 }
    const kode: string[] = []
    for (const s of r.pemasok.baru) {
      if (await tx.supplier.findFirst({ where: { OR: [{ code: s.code }, { name: { equals: s.name, mode: 'insensitive' } }] } })) continue
      await tx.supplier.create({ data: { code: s.code, name: s.name, creditDays: s.creditDays, address: s.address, contact: s.contact, phone: s.phone, active: s.active } })
      kode.push(s.code)
      h.baru++
    }
    await audit(tx, k, 'supplier', 'pemasok', h, r.pemasok, { kode })
    return h
  }, OPSI_TX)
}

// Urutan penting: produk butuh satuan, resep butuh produk, menu butuh resep, paket butuh menu. Rencana untuk tiap
// langkah sudah disusun dari keadaan sebelum impor, jadi langkah berikutnya mencari baris langkah sebelumnya menurut nama.
export async function terapkanRencana(db: Db, r: Rencana, k = KONTEKS_IMPOR_ESB): Promise<HasilTerapkan> {
  const satuan = await terapkanSatuan(db, r, k)
  const produk = await terapkanProduk(db, r, k)
  const resep = await terapkanResep(db, r, k)
  const menu = await terapkanMenu(db, r, k)
  const paket = await terapkanPaket(db, r, k)
  const pemasok = await terapkanPemasok(db, r, k)
  return { satuan, produk, resep, menu, paket, pemasok }
}
