// Waste menu (KONTRAK 11 butir 167), padanan tabel Menu Waste/Boros di Form Penjualan: menu yang dibuang atau rusak
// beserta jumlah porsi dan alasannya. Bahan resep keluar lewat mesin stok seperti penjualan (pemakaianJual), nilainya
// dijurnal debit kunci beban_waste kredit Persediaan lokasi, dan dokumennya langsung Diposting. Pembatalan membalik
// stok dan jurnal. Tanpa impor Next.
import { z } from 'zod'
import { GalatAturan, GalatSaklar } from '../aksi'
import { barisDariGerak } from '../akuntansi/dokumen'
import { buatJurnal, buatJurnalBalik } from '../akuntansi/jurnal'
import { catatAudit, type Konteks } from '../audit'
import type { Db, DbAtauTx } from '../db'
import { pastikanIzin, saklarNyala, type Pengguna } from '../izin-inti'
import type { Kolom, Tabel } from '../laporan-kolom'
import { rentang } from '../laporan'
import { ambilNomor } from '../nomor'
import { pemakaianJual } from '../produksi/resep'
import { lokasiKasir, shiftTerbuka } from '../shift'
import { des } from './angka'
import { hariIni } from './dokumen'
import { balikDokumen, catatGerak } from './mesin'

type Aktor = Pick<Pengguna, 'id' | 'izin' | 'saklar'>
const MENU = 'stok.waste'
export const PER_HALAMAN_WASTE = 50
// Saran alasan di formulir (datalist); alasan tetap teks bebas seperti kolom Alasan di Form Penjualan.
export const SARAN_ALASAN_WASTE = ['Basi atau lewat jam', 'Salah buat', 'Jatuh atau tumpah', 'Komplain tamu', 'Sisa tidak terjual', 'Uji resep']

export const skemaWaste = z.object({
  menuItemId: z.preprocess((v) => String(v ?? '').trim(), z.string().regex(/^[1-9]\d{0,9}$/, 'Pilih menu.')).transform(Number),
  qty: z.preprocess((v) => String(v ?? '').trim(), z.string().regex(/^[1-9]\d{0,2}$/, 'Isi jumlah porsi 1 sampai 999.')).transform(Number),
  alasan: z.string().trim().min(3, 'Alasan minimal 3 huruf.').max(200, 'Alasan paling panjang 200 huruf.'),
  lokasiId: z.preprocess((v) => String(v ?? '').trim(), z.string().regex(/^(|[1-9]\d{0,9})$/, 'Pilih lokasi.')).default(''),
})
export const skemaBatalWaste = z.object({ alasan: z.string().trim().min(5, 'Alasan pembatalan minimal 5 huruf.').max(200, 'Alasan paling panjang 200 huruf.') })

// Mencatat waste: nomor WM-YYMM-NNNN, bahan resep keluar dari lokasi (bawaan lokasi kasir), jurnal, dan audit dalam satu
// transaksi. Menu tanpa resep tetap tercatat dengan nilai 0 tanpa gerak stok. Stok boleh minus hanya dengan saklar
// pos.jual_stok_minus, sama dengan penjualan.
export async function catatWaste(db: Db, k: Konteks, aktor: Aktor, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'T')
  const d = skemaWaste.parse(masukan)
  return db.$transaction(async (tx) => {
    const menu = await tx.menuItem.findUnique({ where: { id: d.menuItemId }, select: { id: true, name: true, active: true } })
    if (!menu?.active) throw new GalatAturan('Menu tidak ditemukan atau nonaktif.', 'menuItemId')
    const lokasi = d.lokasiId ? await tx.location.findUnique({ where: { id: Number(d.lokasiId) } }) : await lokasiKasir(tx, aktor.id)
    if (!lokasi?.active) throw new GalatAturan('Lokasi tidak ditemukan atau nonaktif.', 'lokasiId')
    const shift = await shiftTerbuka(tx, aktor.id)
    const tanggal = hariIni()
    const no = await ambilNomor(tx, 'menu_waste', 'WM', tanggal)
    const w = await tx.menuWaste.create({
      data: { no, date: tanggal, locationId: lokasi.id, shiftId: shift?.id ?? null, menuItemId: menu.id, menuName: menu.name, qty: d.qty, reason: d.alasan, createdBy: aktor.id, postedBy: aktor.id, postedAt: new Date() },
    })
    const { pakai, tanpaResep } = await pemakaianJual(tx, [{ lineId: w.id, menu: [menu.id], qty: d.qty }])
    const dok = { docType: 'menu_waste', docId: w.id, docNo: no, tanggal, oleh: aktor.id }
    const gerak = pakai.length ? await catatGerak(tx, dok, pakai.map((u) => ({ productId: u.productId, locationId: lokasi.id, qty: u.qty.neg() })), { izinkanMinus: saklarNyala(aktor, 'pos.jual_stok_minus') }) : []
    const nilai = gerak.reduce((n, g) => n - g.nilai, 0n)
    const memo = `Waste menu ${no}: ${d.qty} x ${menu.name}`
    const jurnal = gerak.length ? await buatJurnal(tx, { docType: 'menu_waste', docId: w.id, docNo: no, tanggal, memo, oleh: aktor.id }, await barisDariGerak(tx, 'menu_waste', w.id, { lawan: 'beban_waste', memo })) : null
    const baru = await tx.menuWaste.update({ where: { id: w.id }, data: { value: nilai, noRecipe: tanpaResep.length > 0 } })
    const minus = gerak.filter((g) => g.saldoQty.isNeg()).map((g) => g.productId)
    await catatAudit(tx, k, {
      action: 'waste.catat',
      docType: 'menu_waste',
      docId: w.id,
      summary: `Mencatat waste ${no}: ${d.qty} x ${menu.name} di ${lokasi.name}, alasan: ${d.alasan}${tanpaResep.length ? ' (menu tanpa resep, stok tidak berkurang)' : ''}`,
      after: { no, menuItemId: menu.id, menu: menu.name, qty: d.qty, reason: d.alasan, locationId: lokasi.id, shiftId: shift?.id ?? null, value: nilai, bahan: gerak.length, tanpaResep: tanpaResep.length > 0, stokMinus: minus, jurnal: jurnal?.no ?? null },
    })
    return { ...baru, tanpaResep: tanpaResep.length > 0 }
  })
}

// Membatalkan waste yang Diposting: Posting stok.waste, saklar dok.batal_posting, alasan minimal 5 huruf. Bahan kembali
// lewat gerak balik bertanggal hari ini dan jurnalnya dibalik dari gerak balik itu (KONTRAK 14.2 aturan 3).
export async function batalWaste(db: Db, k: Konteks, aktor: Aktor, id: number, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'P')
  if (!saklarNyala(aktor, 'dok.batal_posting')) throw new GalatSaklar('dok.batal_posting', 'Membatalkan dokumen yang sudah Diposting butuh saklar Batalkan dokumen diposting.')
  const d = skemaBatalWaste.parse(masukan)
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM menu_waste WHERE id = ${id} FOR UPDATE`
    const w = await tx.menuWaste.findUnique({ where: { id } })
    if (!w) throw new GalatAturan('Waste menu tidak ditemukan.')
    if (w.status !== 'Diposting') throw new GalatAturan('Waste menu ini sudah dibatalkan.')
    const tanggal = hariIni()
    const memo = `Batal waste menu ${w.no}`
    const balik = await balikDokumen(tx, { docType: 'menu_waste', docId: id, docNo: w.no, tanggal, oleh: aktor.id })
    const jurnal = balik.length ? await buatJurnalBalik(tx, { docType: 'menu_waste', docId: id, docNo: w.no, tanggal, memo, oleh: aktor.id }, await barisDariGerak(tx, 'menu_waste', id, { lawan: 'beban_waste', balik: true, memo })) : null
    const baru = await tx.menuWaste.update({ where: { id }, data: { status: 'Batal', cancelledBy: aktor.id, cancelledAt: new Date(), cancelReason: d.alasan, reversalJournalId: jurnal?.id ?? null } })
    await catatAudit(tx, k, {
      action: 'waste.batal',
      docType: 'menu_waste',
      docId: id,
      summary: `Membatalkan waste ${w.no} (${des(w.qty).toString()} x ${w.menuName}): ${d.alasan}`,
      before: { status: w.status },
      after: { status: 'Batal', cancelReason: d.alasan, gerakBalik: balik.length, nilaiKembali: balik.reduce((n, g) => n + g.nilai, 0n), jurnalBalik: jurnal?.no ?? null },
    })
    return baru
  })
}

// --- Daftar, rincian, dan laporan ---

export type SaringWaste = { dari?: string; sampai?: string; menu?: string; status?: string; hal?: string; kelompok?: string }

export async function daftarWaste(db: DbAtauTx, s: SaringWaste) {
  const r = rentang(s)
  const hal = Math.max(1, Math.min(1000, Number(s.hal) || 1))
  const where = {
    date: { gte: new Date(`${r.dari}T00:00:00Z`), lte: new Date(`${r.sampai}T00:00:00Z`) },
    ...(Number(s.menu) > 0 ? { menuItemId: Number(s.menu) } : {}),
    ...(s.status === 'Diposting' || s.status === 'Batal' ? { status: s.status as 'Diposting' | 'Batal' } : {}),
  }
  const [baris, total] = await Promise.all([
    db.menuWaste.findMany({ where, orderBy: { id: 'desc' }, skip: (hal - 1) * PER_HALAMAN_WASTE, take: PER_HALAMAN_WASTE, include: { location: { select: { name: true } } } }),
    db.menuWaste.count({ where }),
  ])
  const pembuat = new Map((await db.appUser.findMany({ where: { id: { in: [...new Set(baris.map((b) => b.createdBy).filter((x): x is number => x !== null))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
  return { rentang: r, hal, total, jumlahHal: Math.max(1, Math.ceil(total / PER_HALAMAN_WASTE)), baris: baris.map((b) => ({ ...b, pembuat: b.createdBy ? (pembuat.get(b.createdBy) ?? `#${b.createdBy}`) : '-' })) }
}

export async function ambilWaste(db: DbAtauTx, id: number) {
  const w = await db.menuWaste.findUnique({ where: { id }, include: { location: { select: { name: true } } } })
  if (!w) return null
  const [gerak, orang] = await Promise.all([
    db.stockLedger.findMany({ where: { docType: 'menu_waste', docId: id }, orderBy: { id: 'asc' }, include: { product: { select: { name: true, baseUnit: { select: { symbol: true } } } } } }),
    db.appUser.findMany({ where: { id: { in: [w.createdBy, w.cancelledBy].filter((x): x is number => x !== null) } }, select: { id: true, name: true } }),
  ])
  const nama = (x: number | null) => (x ? (orang.find((u) => u.id === x)?.name ?? `#${x}`) : null)
  return { ...w, gerak, pembuat: nama(w.createdBy), pembatal: nama(w.cancelledBy) }
}

export const KELOMPOK_WASTE = { hari: 'Per hari', menu: 'Per menu' } as const
export type BarisLapWaste = { kunci: string; label: string; n: number; qty: number; nilai: number }

// Laporan waste per hari atau per menu untuk rentang (bawaan tujuh hari, paling panjang 366 hari). Waste batal tidak ikut.
export async function laporanWaste(db: DbAtauTx, s: SaringWaste) {
  const r = rentang(s)
  const kelompok = (s.kelompok && s.kelompok in KELOMPOK_WASTE ? s.kelompok : 'hari') as keyof typeof KELOMPOK_WASTE
  const baris =
    kelompok === 'hari'
      ? await db.$queryRaw<{ kunci: string; label: string; n: bigint; qty: string; nilai: bigint }[]>`
          SELECT to_char(w.date, 'YYYY-MM-DD') AS kunci, to_char(w.date, 'YYYY-MM-DD') AS label, COUNT(*)::bigint AS n, SUM(w.qty)::text AS qty, COALESCE(SUM(w.value), 0)::bigint AS nilai
          FROM menu_waste w WHERE w.status = 'Diposting' AND w.date >= ${new Date(`${r.dari}T00:00:00Z`)} AND w.date <= ${new Date(`${r.sampai}T00:00:00Z`)}
          GROUP BY 1, 2 ORDER BY 1`
      : await db.$queryRaw<{ kunci: string; label: string; n: bigint; qty: string; nilai: bigint }[]>`
          SELECT w.menu_item_id::text AS kunci, MIN(m.name) AS label, COUNT(*)::bigint AS n, SUM(w.qty)::text AS qty, COALESCE(SUM(w.value), 0)::bigint AS nilai
          FROM menu_waste w JOIN menu_item m ON m.id = w.menu_item_id
          WHERE w.status = 'Diposting' AND w.date >= ${new Date(`${r.dari}T00:00:00Z`)} AND w.date <= ${new Date(`${r.sampai}T00:00:00Z`)}
          GROUP BY 1 ORDER BY SUM(w.value) DESC, 2`
  const hasil: BarisLapWaste[] = baris.map((b) => ({ kunci: b.kunci, label: b.label, n: Number(b.n), qty: Number(b.qty), nilai: Number(b.nilai) }))
  const jumlah = hasil.reduce((a, b) => ({ ...a, n: a.n + b.n, qty: a.qty + b.qty, nilai: a.nilai + b.nilai }), { kunci: '', label: 'Jumlah', n: 0, qty: 0, nilai: 0 })
  return { rentang: r, kelompok, baris: hasil, jumlah }
}

// Kolom laporan waste untuk tabel dan CSV. nilai: pemegang saklar stok.lihat_nilai melihat nilai bahan.
export function tabelWaste(d: Awaited<ReturnType<typeof laporanWaste>>, opsi: { nilai: boolean }): Tabel<BarisLapWaste> {
  const kolom: Kolom<BarisLapWaste>[] = [
    { h: d.kelompok === 'hari' ? 'Tanggal' : 'Menu', v: (b) => b.label },
    { h: 'Catatan', v: (b) => b.n, jenis: 'angka' },
    { h: 'Porsi', v: (b) => b.qty, jenis: 'angka' },
  ]
  if (opsi.nilai) kolom.push({ h: 'Nilai bahan', v: (b) => b.nilai, jenis: 'uang' })
  return { kolom, baris: d.baris, jumlah: d.jumlah }
}
