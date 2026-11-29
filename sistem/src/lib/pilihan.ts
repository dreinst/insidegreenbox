// Pilihan tambahan (add-on) menu (KONTRAK 11 butir 171 sampai 177). Grup pilihan milik satu menu, pilihan di dalamnya
// membawa tambahan harga dan resep opsional. Izin memakai menu.menu Ubah. Master tidak dihapus, hanya dinonaktifkan
// (KONTRAK 11 butir 10). Semua perubahan tercatat di audit dengan peristiwa menu.pilihan. Tanpa Next, dipanggil aksi
// server, halaman kasir, penjualan, dan tes.
import { z } from 'zod'
import { GalatAturan } from './aksi'
import { catatAudit, selisih, type Konteks } from './audit'
import type { Db, DbAtauTx, Tx } from './db'
import type { GrupKasir, PilihanKasir } from './hitung-kasir'
import { pastikanIzin, type Pengguna } from './izin-inti'
import { formatRupiah, labelKolom, skemaCentang, skemaUang } from './master'

type Aktor = Pick<Pengguna, 'id' | 'izin'>
const MENU = 'menu.menu'
const PERISTIWA = 'menu.pilihan'

export const MAKS_PILIH = 5
// Jenis bom yang boleh dipasang ke pilihan.
export const JENIS_RESEP_PILIHAN = ['pilihan', 'menu']
export const BATAS_TAMBAHAN = 1_000_000n

const nama = (label: string) => z.string().trim().min(2, `${label} minimal 2 huruf.`).max(40, `${label} paling panjang 40 huruf.`)
const urutan = z
  .string()
  .trim()
  .regex(/^\d{0,4}$/, 'Urutan harus angka 0 sampai 9999.')
  .default('')

export const skemaGrup = z.object({
  name: nama('Nama grup'),
  required: skemaCentang,
  maxSelect: z.coerce.number({ message: `Batas pilihan 1 sampai ${MAKS_PILIH}.` }).int(`Batas pilihan 1 sampai ${MAKS_PILIH}.`).min(1, `Batas pilihan 1 sampai ${MAKS_PILIH}.`).max(MAKS_PILIH, `Batas pilihan 1 sampai ${MAKS_PILIH}.`),
  sort: urutan,
})

export const skemaPilihan = z.object({
  name: nama('Nama pilihan'),
  priceAdd: skemaUang({ label: 'Tambahan harga', min: 0n, max: BATAS_TAMBAHAN, wajib: false }),
  bomId: z.string().trim().regex(/^\d{0,10}$/, 'Resep tidak sah.').default(''),
  isDefault: skemaCentang,
  sort: urutan,
})

// Aturan grup dalam kalimat pendek, dipakai halaman admin, dialog kasir, dan ringkasan audit.
export const aturanGrup = (g: { required: boolean; maxSelect: number }) => `${g.required ? 'wajib' : 'opsional'}, ${g.maxSelect === 1 ? 'pilih 1' : `paling banyak ${g.maxSelect}`}`
export const teksTambahan = (n: bigint | number) => (Number(n) ? `+${formatRupiah(n)}` : 'tanpa tambahan')

async function kunci(tx: Tx, tabel: 'menu_item' | 'menu_option_group', id: number) {
  if (tabel === 'menu_item') await tx.$queryRaw`SELECT id FROM menu_item WHERE id = ${id} FOR UPDATE`
  else await tx.$queryRaw`SELECT id FROM menu_option_group WHERE id = ${id} FOR UPDATE`
}

// Jumlah pilihan bawaan yang aktif di satu grup tidak boleh melebihi batas pilihannya, karena semuanya tercentang saat
// dialog kasir dibuka.
async function periksaBawaan(tx: Tx, grup: { id: number; name: string; maxSelect: number }) {
  const n = await tx.menuOption.count({ where: { groupId: grup.id, active: true, isDefault: true } })
  if (n > grup.maxSelect) throw new GalatAturan(`Grup ${grup.name} paling banyak ${grup.maxSelect} pilihan, jadi pilihan bawaannya juga paling banyak ${grup.maxSelect}. Lepas tanda bawaan pilihan lain dulu.`, 'isDefault')
}

// Resep pilihan harus resep pilihan (bom berjenis pilihan, KONTRAK 11 butir 178) atau resep menu yang aktif. Resep lama
// yang sudah nonaktif boleh tetap dipakai selama tidak diganti. BOM assembly ditolak.
async function bacaResep(tx: Tx, isian: string, lama: number | null) {
  if (!isian) return null
  const id = Number(isian)
  if (id === lama) return id
  const b = await tx.bom.findUnique({ where: { id }, select: { kind: true, active: true } })
  if (!b || !JENIS_RESEP_PILIHAN.includes(b.kind)) throw new GalatAturan('Resep tidak ditemukan. Pilih resep pilihan atau resep menu.', 'bomId')
  if (!b.active) throw new GalatAturan('Resep itu sedang nonaktif. Pilih resep yang aktif.', 'bomId')
  return id
}

// ===== Grup =====

export async function tambahGrup(db: Db, k: Konteks, aktor: Aktor, menuId: number, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'U')
  const d = skemaGrup.parse(masukan)
  return db.$transaction(async (tx) => {
    const m = await tx.menuItem.findUnique({ where: { id: menuId }, select: { id: true, name: true } })
    if (!m) throw new GalatAturan('Menu tidak ditemukan.')
    await kunci(tx, 'menu_item', m.id)
    if (await tx.menuOptionGroup.findFirst({ where: { menuItemId: m.id, name: { equals: d.name, mode: 'insensitive' } } })) throw new GalatAturan('Nama grup sudah dipakai di menu ini.', 'name')
    const akhir = await tx.menuOptionGroup.aggregate({ where: { menuItemId: m.id }, _max: { sort: true } })
    const g = await tx.menuOptionGroup.create({
      data: { menuItemId: m.id, name: d.name, required: d.required, maxSelect: d.maxSelect, sort: d.sort === '' ? (akhir._max.sort ?? 0) + 1 : Number(d.sort), createdBy: aktor.id, updatedBy: aktor.id },
    })
    await catatAudit(tx, k, {
      action: PERISTIWA,
      docType: 'menu_item',
      docId: m.id,
      summary: `Menambah grup pilihan ${g.name} (${aturanGrup(g)}) pada menu ${m.name}`,
      after: { jenis: 'grup', grupId: g.id, name: g.name, required: g.required, maxSelect: g.maxSelect, sort: g.sort },
    })
    return g
  })
}

export async function ubahGrup(db: Db, k: Konteks, aktor: Aktor, grupId: number, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'U')
  const d = skemaGrup.parse(masukan)
  return db.$transaction(async (tx) => {
    const awal = await tx.menuOptionGroup.findUnique({ where: { id: grupId }, select: { id: true } })
    if (!awal) throw new GalatAturan('Grup pilihan tidak ditemukan.')
    await kunci(tx, 'menu_option_group', grupId)
    const g = await tx.menuOptionGroup.findUniqueOrThrow({ where: { id: grupId }, include: { menuItem: { select: { name: true } } } })
    if (await tx.menuOptionGroup.findFirst({ where: { menuItemId: g.menuItemId, name: { equals: d.name, mode: 'insensitive' }, NOT: { id: grupId } } })) throw new GalatAturan('Nama grup sudah dipakai di menu ini.', 'name')
    const sort = d.sort === '' ? g.sort : Number(d.sort)
    const s = selisih({ name: g.name, required: g.required, maxSelect: g.maxSelect, sort: g.sort }, { name: d.name, required: d.required, maxSelect: d.maxSelect, sort })
    if (!s.berubah.length) return { g, berubah: 0 }
    const b = await tx.menuOptionGroup.update({ where: { id: grupId }, data: { name: d.name, required: d.required, maxSelect: d.maxSelect, sort, updatedBy: aktor.id } })
    await periksaBawaan(tx, b).catch((e) => {
      throw e instanceof GalatAturan ? new GalatAturan(`Ada lebih dari ${b.maxSelect} pilihan bawaan di grup ini. Lepas tanda bawaan pilihannya dulu, atau naikkan batas pilihan.`, 'maxSelect') : e
    })
    await catatAudit(tx, k, {
      action: PERISTIWA,
      docType: 'menu_item',
      docId: g.menuItemId,
      summary: `Mengubah ${labelKolom(s.berubah)} grup pilihan ${b.name} menu ${g.menuItem.name}`,
      before: { jenis: 'grup', grupId, ...s.sebelum },
      after: { jenis: 'grup', grupId, ...s.sesudah },
    })
    return { g: b, berubah: s.berubah.length }
  })
}

export async function ubahStatusGrup(db: Db, k: Konteks, aktor: Aktor, grupId: number, aktif: boolean) {
  pastikanIzin(aktor, MENU, 'U')
  return db.$transaction(async (tx) => {
    const g = await tx.menuOptionGroup.findUnique({ where: { id: grupId }, include: { menuItem: { select: { name: true } } } })
    if (!g) throw new GalatAturan('Grup pilihan tidak ditemukan.')
    if (g.active === aktif) return g
    const b = await tx.menuOptionGroup.update({ where: { id: grupId }, data: { active: aktif, updatedBy: aktor.id } })
    await catatAudit(tx, k, {
      action: PERISTIWA,
      docType: 'menu_item',
      docId: g.menuItemId,
      summary: `${aktif ? 'Mengaktifkan' : 'Menonaktifkan'} grup pilihan ${g.name} menu ${g.menuItem.name}`,
      before: { jenis: 'grup', grupId, active: g.active },
      after: { jenis: 'grup', grupId, active: aktif },
    })
    return b
  })
}

// ===== Pilihan =====

export async function tambahPilihan(db: Db, k: Konteks, aktor: Aktor, grupId: number, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'U')
  const d = skemaPilihan.parse(masukan)
  return db.$transaction(async (tx) => {
    const awal = await tx.menuOptionGroup.findUnique({ where: { id: grupId }, select: { id: true } })
    if (!awal) throw new GalatAturan('Grup pilihan tidak ditemukan.')
    await kunci(tx, 'menu_option_group', grupId)
    const g = await tx.menuOptionGroup.findUniqueOrThrow({ where: { id: grupId }, include: { menuItem: { select: { name: true } } } })
    if (await tx.menuOption.findFirst({ where: { groupId: grupId, name: { equals: d.name, mode: 'insensitive' } } })) throw new GalatAturan('Nama pilihan sudah dipakai di grup ini.', 'name')
    const bomId = await bacaResep(tx, d.bomId, null)
    const akhir = await tx.menuOption.aggregate({ where: { groupId: grupId }, _max: { sort: true } })
    const o = await tx.menuOption.create({
      data: { groupId: grupId, name: d.name, priceAdd: d.priceAdd, bomId, isDefault: d.isDefault, sort: d.sort === '' ? (akhir._max.sort ?? 0) + 1 : Number(d.sort), createdBy: aktor.id, updatedBy: aktor.id },
    })
    await periksaBawaan(tx, g)
    await catatAudit(tx, k, {
      action: PERISTIWA,
      docType: 'menu_item',
      docId: g.menuItemId,
      summary: `Menambah pilihan ${o.name} (${teksTambahan(o.priceAdd)}) di grup ${g.name} menu ${g.menuItem.name}`,
      after: { jenis: 'pilihan', grupId, pilihanId: o.id, name: o.name, priceAdd: o.priceAdd, bomId: o.bomId, isDefault: o.isDefault, sort: o.sort },
    })
    return o
  })
}

export async function ubahPilihan(db: Db, k: Konteks, aktor: Aktor, pilihanId: number, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'U')
  const d = skemaPilihan.parse(masukan)
  return db.$transaction(async (tx) => {
    const awal = await tx.menuOption.findUnique({ where: { id: pilihanId }, select: { groupId: true } })
    if (!awal) throw new GalatAturan('Pilihan tidak ditemukan.')
    await kunci(tx, 'menu_option_group', awal.groupId)
    const o = await tx.menuOption.findUniqueOrThrow({ where: { id: pilihanId }, include: { group: { include: { menuItem: { select: { name: true } } } } } })
    if (await tx.menuOption.findFirst({ where: { groupId: o.groupId, name: { equals: d.name, mode: 'insensitive' }, NOT: { id: pilihanId } } })) throw new GalatAturan('Nama pilihan sudah dipakai di grup ini.', 'name')
    const bomId = await bacaResep(tx, d.bomId, o.bomId)
    const sort = d.sort === '' ? o.sort : Number(d.sort)
    const s = selisih({ name: o.name, priceAdd: o.priceAdd, bomId: o.bomId, isDefault: o.isDefault, sort: o.sort }, { name: d.name, priceAdd: d.priceAdd, bomId, isDefault: d.isDefault, sort })
    if (!s.berubah.length) return { o, berubah: 0 }
    const b = await tx.menuOption.update({ where: { id: pilihanId }, data: { name: d.name, priceAdd: d.priceAdd, bomId, isDefault: d.isDefault, sort, updatedBy: aktor.id } })
    await periksaBawaan(tx, o.group)
    await catatAudit(tx, k, {
      action: PERISTIWA,
      docType: 'menu_item',
      docId: o.group.menuItemId,
      summary: `Mengubah ${labelKolom(s.berubah)} pilihan ${b.name} di grup ${o.group.name} menu ${o.group.menuItem.name}`,
      before: { jenis: 'pilihan', pilihanId, ...s.sebelum },
      after: { jenis: 'pilihan', pilihanId, ...s.sesudah },
    })
    return { o: b, berubah: s.berubah.length }
  })
}

export async function ubahStatusPilihan(db: Db, k: Konteks, aktor: Aktor, pilihanId: number, aktif: boolean) {
  pastikanIzin(aktor, MENU, 'U')
  return db.$transaction(async (tx) => {
    const awal = await tx.menuOption.findUnique({ where: { id: pilihanId }, select: { groupId: true } })
    if (!awal) throw new GalatAturan('Pilihan tidak ditemukan.')
    await kunci(tx, 'menu_option_group', awal.groupId)
    const o = await tx.menuOption.findUniqueOrThrow({ where: { id: pilihanId }, include: { group: { include: { menuItem: { select: { name: true } } } } } })
    if (o.active === aktif) return o
    const b = await tx.menuOption.update({ where: { id: pilihanId }, data: { active: aktif, updatedBy: aktor.id } })
    if (aktif) await periksaBawaan(tx, o.group)
    await catatAudit(tx, k, {
      action: PERISTIWA,
      docType: 'menu_item',
      docId: o.group.menuItemId,
      summary: `${aktif ? 'Mengaktifkan' : 'Menonaktifkan'} pilihan ${o.name} di grup ${o.group.name} menu ${o.group.menuItem.name}`,
      before: { jenis: 'pilihan', pilihanId, active: o.active },
      after: { jenis: 'pilihan', pilihanId, active: aktif },
    })
    return b
  })
}

// ===== Baca =====

// Grup dan pilihan satu menu untuk halaman admin, termasuk yang nonaktif.
export function grupMenu(db: DbAtauTx, menuId: number) {
  return db.menuOptionGroup.findMany({
    where: { menuItemId: menuId },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    include: { options: { orderBy: [{ sort: 'asc' }, { id: 'asc' }], include: { bom: { select: { id: true, code: true, name: true, active: true } } } } },
  })
}

export type GrupServer = Omit<GrupKasir, 'pilihan'> & { pilihan: (PilihanKasir & { bomId: number | null })[] }

// Grup aktif beserta pilihan aktif per menu, untuk layar kasir dan server saat simpan. Grup tanpa pilihan aktif tidak
// ikut, karena kasir tidak bisa memilih apa pun di sana. bomId hanya dipakai server untuk potong stok.
export async function grupKasir(db: DbAtauTx, menuIds: number[]) {
  const hasil = new Map<number, GrupServer[]>()
  if (!menuIds.length) return hasil
  const grup = await db.menuOptionGroup.findMany({
    where: { menuItemId: { in: menuIds }, active: true },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    include: { options: { where: { active: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] } },
  })
  for (const g of grup) {
    if (!g.options.length) continue
    const daftar = hasil.get(g.menuItemId) ?? []
    daftar.push({ id: g.id, nama: g.name, wajib: g.required, maks: g.maxSelect, pilihan: g.options.map((o) => ({ id: o.id, nama: o.name, tambah: Number(o.priceAdd), bawaan: o.isDefault, bomId: o.bomId })) })
    hasil.set(g.menuItemId, daftar)
  }
  return hasil
}

// Pilihan bawaan grup wajib (KONTRAK 11 butir 179). Baris paket set dan hadiah promo tidak memakai pilihan dan harganya
// tidak berubah, tetapi stok dan HPP-nya memakai pilihan bawaan tiap grup wajib menu itu, supaya menu yang resep dasarnya
// tanpa susu tetap memotong susu bawaannya. Grup opsional dan grup wajib tanpa bawaan tidak menambah apa pun.
export const bawaanWajib = (grup: GrupServer[]) => grup.filter((g) => g.wajib).flatMap((g) => g.pilihan.filter((p) => p.bawaan).slice(0, g.maks))
