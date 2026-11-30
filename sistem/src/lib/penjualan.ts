// Penjualan kasir dan void (tahap 3B). Tanpa Next, dipanggil aksi server dan tes.
// tahap 4B: penjualan memotong bahan dari resep lewat mesin stok di transaksi yang sama (docType sale), dan HPP diisi dari
// nilai keluar. Void membalik gerak itu lewat balikDokumen.
// tahap 5B: jurnal penjualan dan jurnal balik void dibentuk di transaksi yang sama (KONTRAK 14.3).
import { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { GalatAturan } from './aksi'
import { balikJurnalPenjualan, jurnalPenjualan } from './akuntansi/dokumen'
import { catatAudit, type Konteks } from './audit'
import type { Db, DbAtauTx } from './db'
import { bagiBayar, hargaDenganPilihan, hitungKeranjang, labelPotonganMember, namaPromo, periksaPilihan, rupiah, TANPA_POTONGAN, type JenisBaris, type PotonganMember } from './hitung-kasir'
import { isOwner, pastikanIzin, punyaIzin, saklarNyala, type Pengguna } from './izin-inti'
import { setaraOwner } from './katalog'
import { catatKunjungan, potonganMember, tingkatUntuk } from './member'
import { ambilNomor } from './nomor'
import { periksaPenyetujuVoid } from './pin'
import { promoBerlaku } from './promo'
import { bawaanWajib, grupKasir } from './pilihan'
import { pemakaianJual } from './produksi/resep'
import { hariIni } from './stok/dokumen'
import { balikDokumen, catatGerak } from './stok/mesin'
import { kunciShift, lihatSemuaKasir } from './shift'
import { normalisasiWa } from './wa'
import { akhirHari, awalHari } from './waktu'

type Aktor = Pick<Pengguna, 'id' | 'izin' | 'saklar' | 'peran'>

export const MODE = { dinein: 'Dine in', takeaway: 'Take away' } as const

const bulat = (pesan: string, min: number, maks: number) => z.coerce.number({ message: pesan }).int(pesan).min(min, pesan).max(maks, pesan)

// Satu baris keranjang berisi menu (menuItemId) atau paket set (menuSetId), tidak keduanya.
const skemaBaris = z
  .object({
    menuItemId: bulat('Menu tidak sah.', 1, 2_000_000_000).optional(),
    menuSetId: bulat('Paket tidak sah.', 1, 2_000_000_000).optional(),
    qty: bulat('Qty 1 sampai 999.', 1, 999),
    catatan: z.string().trim().max(80, 'Catatan baris paling panjang 80 huruf.').default(''),
    // Pilihan tambahan menu (KONTRAK 11 butir 173): id menu_option yang dipilih kasir untuk baris ini.
    pilihan: z.array(bulat('Pilihan tidak sah.', 1, 2_000_000_000)).max(25, 'Paling banyak 25 pilihan per baris.').default([]),
  })
  .refine((b) => (b.menuItemId === undefined) !== (b.menuSetId === undefined), { message: 'Baris harus berisi satu menu atau satu paket.' })
  .refine((b) => !b.menuSetId || !b.pilihan.length, { message: 'Paket set tidak memakai pilihan tambahan.' })

export const skemaJual = z
  .object({
    mode: z.enum(['dinein', 'takeaway'], { message: 'Pilih dine in atau take away.' }),
    meja: z.string().trim().max(10, 'Nomor meja paling panjang 10 huruf.').default(''),
    memberId: z.coerce.number().int().positive().nullable().default(null),
    baris: z.array(skemaBaris).min(1, 'Keranjang masih kosong.').max(100, 'Paling banyak 100 baris per transaksi.'),
    bayar: z.array(z.object({ metodeId: bulat('Metode bayar tidak sah.', 1, 2_000_000_000), jumlah: bulat('Jumlah bayar tidak sah.', 0, 1_000_000_000) })).max(10, 'Paling banyak 10 pembayaran.'),
    // Total yang tampil di layar kasir saat Bayar ditekan (temuan audit A-9). Kosong untuk pemanggil lain.
    totalLayar: bulat('Total layar tidak sah.', 0, 10_000_000_000).optional(),
    // Promo yang dipakai layar kasir (id, atau null bila tanpa promo). Kosong untuk pemanggil lain (KONTRAK 11 butir 160).
    promoLayar: z.number().int().positive().nullable().optional(),
  })
  .refine((d) => d.mode !== 'dinein' || d.meja !== '', { path: ['meja'], message: 'Isi nomor meja untuk dine in.' })

// Mengambil persen pajak dan service lokasi shift.
const biayaDari = (b: { taxPct: Prisma.Decimal; servicePct: Prisma.Decimal }) => ({ pajak: Number(b.taxPct), service: Number(b.servicePct) })

// Tingkat dan potongan member saat transaksi. Tingkat dihitung dari kunjungan dan tingkat yang aktif sekarang
// (tingkatUntuk), lalu potongannya (persen atau rupiah) lewat potonganMember, sumber aturan yang sama dengan halaman Member.
async function potonganSaatIni(db: DbAtauTx, m: { active: boolean; discountOn: boolean; visits: number }) {
  const tier = await tingkatUntuk(db, m.visits)
  return { tingkat: tier?.name ?? '', ...potonganMember({ ...m, tier }) }
}

// Mencari member aktif lewat nomor WA. Nomor dinormalisasi ke format 62 dengan aturan modul member, jadi
// "0812...", "+62 812..." dan "812..." menemukan member yang sama. Member nonaktif dianggap tidak ada.
export async function cariMember(db: DbAtauTx, wa: string) {
  const nomor = normalisasiWa(wa)
  if (!nomor) return null
  const m = await db.member.findFirst({ where: { wa: nomor, active: true } })
  if (!m) return null
  return { id: m.id, name: m.name, ...(await potonganSaatIni(db, m)) }
}

type PilihanJual = { id: number; nama: string; tambah: bigint; bomId: number | null }
// harga = harga satuan sesudah tambahan harga pilihan (KONTRAK 11 butir 173). bawaan = pilihan bawaan grup wajib yang
// resepnya ikut dipotong pada baris paket dan hadiah tanpa disimpan sebagai pilihan dan tanpa mengubah harga (butir 179).
type BarisJual = { jenis: JenisBaris; menuItemId: number; menuSetId: number | null; drinkId: number | null; name: string; category: string; harga: bigint; qty: number; catatan: string; hadiah?: boolean; pilihan: PilihanJual[]; bawaan?: { nama: string; bomId: number | null }[] }

// Kode kategori yang disimpan di sale_line.category untuk baris paket (bukan kode menu_category).
export const KATEGORI_PAKET = 'paket'

// Menyusun baris penjualan dari isi keranjang dengan harga dan nama dari database. Menu harus aktif dan
// kategorinya aktif; paket harus aktif beserta menu utama dan minumannya.
async function susunBaris(tx: DbAtauTx, baris: z.infer<typeof skemaJual>['baris']): Promise<BarisJual[]> {
  const idMenu = [...new Set(baris.flatMap((b) => (b.menuItemId ? [b.menuItemId] : [])))]
  const idPaket = [...new Set(baris.flatMap((b) => (b.menuSetId ? [b.menuSetId] : [])))]
  const menu = idMenu.length ? await tx.menuItem.findMany({ where: { id: { in: idMenu }, active: true, categoryRef: { active: true } } }) : []
  if (menu.length !== idMenu.length) throw new GalatAturan('Ada menu yang sudah tidak aktif atau terhapus. Muat ulang layar kasir.')
  const paket = idPaket.length
    ? await tx.menuSet.findMany({ where: { id: { in: idPaket }, active: true, mainItem: { active: true }, drinkItem: { active: true } }, include: { mainItem: { select: { name: true } }, drinkItem: { select: { name: true } } } })
    : []
  if (paket.length !== idPaket.length) throw new GalatAturan('Ada paket yang sudah tidak aktif. Muat ulang layar kasir.')
  const perMenu = new Map(menu.map((m) => [m.id, m]))
  const perPaket = new Map(paket.map((p) => [p.id, p]))
  // Grup aktif dengan pilihan aktif dibaca ulang di transaksi simpan. Grup wajib yang kosong ditolak di sini walau layar
  // kasir sudah memeriksanya (KONTRAK 11 butir 175).
  const grup = await grupKasir(tx, idMenu)
  return baris.map((b) => {
    if (b.menuSetId) {
      const p = perPaket.get(b.menuSetId)!
      return { jenis: 'paket', menuItemId: p.mainItemId, menuSetId: p.id, drinkId: p.drinkItemId, name: `Paket ${p.name}`, category: KATEGORI_PAKET, harga: p.price, qty: b.qty, catatan: b.catatan, pilihan: [] }
    }
    const m = perMenu.get(b.menuItemId!)!
    const g = grup.get(m.id) ?? []
    const cek = periksaPilihan(m.name, g, b.pilihan)
    if (!cek.ok) throw new GalatAturan(cek.pesan)
    const bom = new Map(g.flatMap((x) => x.pilihan.map((o) => [o.id, o.bomId] as const)))
    const pilihan = cek.pilihan.map((o) => ({ id: o.id, nama: o.nama, tambah: BigInt(o.tambah), bomId: bom.get(o.id) ?? null }))
    return { jenis: 'menu', menuItemId: m.id, menuSetId: null, drinkId: null, name: m.name, category: m.category, harga: BigInt(hargaDenganPilihan(Number(m.price), cek.pilihan)), qty: b.qty, catatan: b.catatan, pilihan }
  })
}

export async function simpanPenjualan(db: Db, k: Konteks, aktor: Aktor, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.layar', 'T')
  const d = skemaJual.parse(masukan)
  return db.$transaction(async (tx) => {
    const buka = await tx.shift.findFirst({ where: { userId: aktor.id, status: 'Buka' }, select: { id: true } })
    if (!buka) throw new GalatAturan('Belum ada shift terbuka atas namamu. Buka shift dulu.')
    const s = await kunciShift(tx, buka.id)
    if (!s || s.status !== 'Buka') throw new GalatAturan('Shift sudah ditutup. Buka shift baru dulu.')
    const lokasi = await tx.location.findUniqueOrThrow({ where: { id: s.locationId }, include: { branch: true } })

    const baris = await susunBaris(tx, d.baris)

    let member: { id: number; name: string } | null = null
    let potongan: PotonganMember = TANPA_POTONGAN
    if (d.memberId) {
      const m = await tx.member.findUnique({ where: { id: d.memberId } })
      if (!m || !m.active) throw new GalatAturan('Member tidak ditemukan atau sudah nonaktif. Cari ulang membernya.', 'member')
      member = { id: m.id, name: m.name }
      potongan = await potonganSaatIni(tx, m)
    }

    const biaya = biayaDari(lokasi.branch)
    const sekarang = new Date()
    // Potongan member hanya untuk baris menu biasa; paket set tidak kena (admin lama, KONTRAK 11). Promo yang berlaku hari
    // ini dibaca ulang di sini dan tidak digabung dengan potongan member: yang lebih besar untuk pembeli dipakai (butir 160).
    const promo = await promoBerlaku(tx, sekarang)
    const t = hitungKeranjang(baris.map((b) => ({ harga: Number(b.harga), qty: b.qty, jenis: b.jenis })), potongan, biaya, promo)
    // Harga, potongan member, pajak, atau service bisa berubah selama layar kasir terbuka. Total yang sudah disebut ke
    // pelanggan harus sama dengan yang disimpan (KONTRAK 11 butir 141).
    if (d.totalLayar !== undefined && d.totalLayar !== t.total) {
      throw new GalatAturan(`Harga, potongan, atau pajak berubah sejak layar kasir dibuka: total sekarang ${rupiah(t.total)}, di layar ${rupiah(d.totalLayar)}. Muat ulang layar kasir, lalu sebut total baru ke pelanggan.`, 'bayar')
    }

    if (d.promoLayar !== undefined && (d.promoLayar ?? null) !== (t.promo?.id ?? null)) {
      throw new GalatAturan(
        `Promo berubah sejak layar kasir dibuka: sekarang ${t.promo ? `promo ${namaPromo(t.promo.nama)} yang berlaku` : 'tidak ada promo yang berlaku'} untuk pesanan ini. Muat ulang layar kasir, lalu sebut total baru ke pelanggan.`,
        'bayar',
      )
    }
    // Promo hadiah: satu baris menu gratis yang tetap memotong stok resep dan ber-HPP.
    if (t.hadiah) {
      const m = await tx.menuItem.findUniqueOrThrow({ where: { id: t.hadiah.menuItemId }, select: { id: true, name: true, category: true } })
      baris.push({ jenis: 'menu', menuItemId: m.id, menuSetId: null, drinkId: null, name: m.name, category: m.category, harga: 0n, qty: 1, catatan: `Hadiah ${t.promo!.nama}`, hadiah: true, pilihan: [] })
    }

    // Baris paket set dan hadiah promo memotong resep pilihan bawaan grup wajib menunya (KONTRAK 11 butir 179).
    const menuBaris = (b: BarisJual) => (b.drinkId ? [b.menuItemId, b.drinkId] : [b.menuItemId])
    const tanpaPilihan = baris.filter((b) => b.jenis === 'paket' || b.hadiah)
    if (tanpaPilihan.length) {
      const grupBawaan = await grupKasir(tx, [...new Set(tanpaPilihan.flatMap(menuBaris))])
      for (const b of tanpaPilihan) b.bawaan = menuBaris(b).flatMap((id) => bawaanWajib(grupBawaan.get(id) ?? []).map((o) => ({ nama: o.nama, bomId: o.bomId })))
    }

    const idMetode = [...new Set(d.bayar.map((b) => b.metodeId))]
    const metode = await tx.paymentMethod.findMany({ where: { id: { in: idMetode }, active: true } })
    if (metode.length !== idMetode.length) throw new GalatAturan('Ada metode bayar yang tidak aktif. Muat ulang layar kasir.', 'bayar')
    const perMetode = new Map(metode.map((m) => [m.id, m]))
    const bagi = bagiBayar(
      t.total,
      d.bayar.map((b) => ({ metodeId: b.metodeId, jumlah: b.jumlah, tunai: perMetode.get(b.metodeId)!.kind === 'tunai', nama: perMetode.get(b.metodeId)!.name })),
    )
    if (!bagi.ok) throw new GalatAturan(bagi.pesan, 'bayar')

    const no = await ambilNomor(tx, 'sale', 'GB', sekarang)
    const jual = await tx.sale.create({
      data: {
        shiftId: s.id,
        memberId: member?.id ?? null,
        no,
        at: sekarang,
        mode: d.mode,
        tableNo: d.mode === 'dinein' ? d.meja : null,
        sub: BigInt(t.sub),
        disc: BigInt(t.disc),
        svc: BigInt(t.svc),
        tax: BigInt(t.tax),
        total: BigInt(t.total),
        // Pembulatan bagian tunai ke Rp 500 (KONTRAK 11 butir 155); uang diterima = total + rounding.
        rounding: BigInt(bagi.pembulatan),
        hpp: 0n,
        memberPct: t.pctMember,
        // Nilai potongan member yang dipakai, persen maupun rupiah per transaksi (KONTRAK 11 butir 187).
        memberDisc: BigInt(t.discMember),
        promoId: t.promo?.id ?? null,
        promoName: t.promo?.nama ?? '',
        promoDisc: BigInt(t.discPromo),
        svcPct: biaya.service,
        taxPct: biaya.pajak,
        createdBy: aktor.id,
        saleLines: {
          create: baris.map((b) => ({
            menuItemId: b.menuItemId,
            menuSetId: b.menuSetId,
            drinkId: b.drinkId,
            qty: b.qty,
            price: b.harga,
            note: b.catatan,
            hpp: 0n,
            name: b.name,
            category: b.category,
            promoGift: !!b.hadiah,
            // Salinan nama dan tambahan harga saat dijual, supaya struk lama tidak ikut berubah (KONTRAK 11 butir 173).
            ...(b.pilihan.length ? { options: { create: b.pilihan.map((o) => ({ menuOptionId: o.id, name: o.nama, priceAdd: o.tambah })) } } : {}),
          })),
        },
        salePayments: { create: bagi.baris.map((b) => ({ paymentMethodId: b.metodeId, amount: BigInt(b.amount), paid: BigInt(b.paid), change: BigInt(b.change) })) },
      },
    })
    if (member) await catatKunjungan(tx, member.id, 1)
    const stok = await potongStokJual(tx, aktor, { id: jual.id, no, at: sekarang, locationId: s.locationId }, baris)
    const jurnal = await jurnalPenjualan(tx, jual.id, aktor.id)
    const namaBayar = bagi.baris.map((b) => `${perMetode.get(b.metodeId)!.name} ${rupiah(b.amount)}`).join(', ')
    await catatAudit(tx, k, {
      action: 'penjualan.simpan',
      docType: 'sale',
      docId: jual.id,
      summary: `Penjualan ${no} ${rupiah(t.total)}${t.promo ? `, promo ${t.promo.nama}${t.discPromo ? ` -${rupiah(t.discPromo)}` : ` hadiah ${t.hadiah!.nama}`}` : ''}${bagi.pembulatan ? `, pembulatan ${bagi.pembulatan > 0 ? '+' : ''}${rupiah(bagi.pembulatan)}` : ''} di shift #${s.id}${namaBayar ? `, ${namaBayar}` : ''}`,
      after: {
        no,
        shiftId: s.id,
        mode: d.mode,
        meja: d.mode === 'dinein' ? d.meja : null,
        member: member?.name ?? null,
        memberPct: t.pctMember,
        memberDisc: t.discMember,
        ...(t.discMember ? { potonganTingkat: labelPotonganMember(potongan) } : {}),
        sub: t.sub,
        disc: t.disc,
        net: t.net,
        svc: t.svc,
        tax: t.tax,
        total: t.total,
        // Promo yang dipakai dan alasan pilihannya terhadap potongan member (KONTRAK 11 butir 160).
        promo: t.promo ? { id: t.promo.id, nama: t.promo.nama, jenis: t.promo.jenis, potongan: t.discPromo, hadiah: t.hadiah?.nama ?? null } : null,
        ...(t.alasan ? { alasanPotongan: t.alasan, potonganMemberTersedia: t.nilaiMember } : {}),
        pembulatan: bagi.pembulatan,
        hpp: stok.hpp,
        jurnal: jurnal?.no ?? null,
        ...(stok.tanpaResep.length ? { tanpaResep: stok.tanpaResep } : {}),
        ...(stok.minus.length ? { stokMinus: stok.minus } : {}),
        baris: baris.map((b) => ({
          menu: b.name,
          ...(b.menuSetId ? { paketId: b.menuSetId } : {}),
          ...(b.hadiah ? { hadiah: true } : {}),
          ...(b.pilihan.length ? { pilihan: b.pilihan.map((o) => ({ id: o.id, nama: o.nama, tambah: o.tambah })) } : {}),
          ...(b.bawaan?.length ? { pilihanBawaan: b.bawaan.map((o) => o.nama) } : {}),
          qty: b.qty,
          harga: b.harga,
          catatan: b.catatan,
        })),
        bayar: bagi.baris.map((b) => ({ metode: perMetode.get(b.metodeId)!.name, amount: b.amount, paid: b.paid, change: b.change })),
      },
    })
    return { id: jual.id, no, total: t.total, pembulatan: bagi.pembulatan, kembalian: bagi.kembalian, hpp: stok.hpp, promo: t.promo?.nama ?? null, potonganPromo: t.discPromo }
  })
}

// Potong bahan dari resep untuk semua baris penjualan dalam satu panggilan mesin (KONTRAK 12.2 aturan 2), di lokasi shift.
// Baris paket memakai resep menu utama dan minuman dari baris itu (KONTRAK 11 butir 27). Menu tanpa resep tidak memotong
// stok dan ber-HPP 0. Stok boleh minus khusus gerak penjualan bila saklar pos.jual_stok_minus nyala (KONTRAK 11).
async function potongStokJual(tx: Prisma.TransactionClient, aktor: Aktor, jual: { id: number; no: string; at: Date; locationId: number }, baris: BarisJual[]) {
  const idBaris = await tx.saleLine.findMany({ where: { saleId: jual.id }, select: { id: true }, orderBy: { id: 'asc' } })
  const { pakai, tanpaResep } = await pemakaianJual(
    tx,
    baris.map((b, i) => ({ lineId: idBaris[i].id, menu: b.drinkId ? [b.menuItemId, b.drinkId] : [b.menuItemId], qty: b.qty, bom: [...b.pilihan, ...(b.bawaan ?? [])].flatMap((o) => (o.bomId ? [o.bomId] : [])) })),
  )
  const gerak = pakai.length
    ? await catatGerak(
        tx,
        { docType: 'sale', docId: jual.id, docNo: jual.no, tanggal: hariIni(jual.at), oleh: aktor.id },
        pakai.map((u) => ({ productId: u.productId, locationId: jual.locationId, qty: u.qty.neg(), lineId: u.lineId })),
        { izinkanMinus: saklarNyala(aktor, 'pos.jual_stok_minus') },
      )
    : []
  const perBaris = new Map<number, bigint>()
  for (const g of gerak) perBaris.set(g.lineId!, (perBaris.get(g.lineId!) ?? 0n) - g.nilai)
  for (const [lineId, hpp] of perBaris) await tx.saleLine.update({ where: { id: lineId }, data: { hpp } })
  const hpp = [...perBaris.values()].reduce((n, v) => n + v, 0n)
  if (hpp) await tx.sale.update({ where: { id: jual.id }, data: { hpp } })
  // Bahan yang saldonya minus sesudah penjualan ini, untuk audit dan peringatan.
  const minus = [...new Map(gerak.filter((g) => g.saldoQty.isNeg()).map((g) => [g.productId, g])).values()]
  const nama = minus.length ? new Map((await tx.product.findMany({ where: { id: { in: minus.map((g) => g.productId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name])) : new Map()
  return { hpp, tanpaResep, minus: minus.map((g) => ({ produk: nama.get(g.productId), saldo: g.saldoQty.toString() })) }
}

export const skemaVoid = z.object({
  alasan: z.string().trim().min(3, 'Alasan void minimal 3 huruf.').max(200, 'Alasan paling panjang 200 huruf.'),
  penyetujuId: z.preprocess((v) => (v === '' || v === undefined || v === null ? null : v), z.coerce.number().int().positive().nullable()).default(null),
  pinPenyetuju: z.string().max(10).default(''),
})

// Void langsung butuh Ubah di kasir.transaksi dan saklar pos.void. Tanpa itu, void butuh PIN penyetuju yang berhak
// (RANCANGAN 8.3: Kasir meminta PIN Admin).
export const bolehVoidLangsung = (p: Pick<Pengguna, 'izin' | 'saklar'>) => punyaIzin(p.izin, 'kasir.transaksi', 'U') && saklarNyala(p, 'pos.void')

export async function voidPenjualan(db: Db, k: Konteks, aktor: Aktor, saleId: number, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.transaksi', 'L')
  const d = skemaVoid.parse(masukan)
  const langsung = bolehVoidLangsung(aktor)
  let penyetuju: { id: number; name: string; roleCode: string } | null = null
  if (!langsung) {
    if (!d.penyetujuId) throw new GalatAturan('Pilih penyetuju void.', 'penyetujuId')
    if (!d.pinPenyetuju) throw new GalatAturan('Isi PIN penyetuju.', 'pinPenyetuju')
    // Cek isi transaksi dulu supaya PIN tidak dipakai menebak untuk transaksi yang memang tidak bisa di-void.
    // Peran calon penyetuju ikut menentukan boleh tidaknya void sesudah shift ditutup.
    const calon = await db.appUser.findUnique({ where: { id: d.penyetujuId }, select: { role: { select: { code: true } } } })
    await cekBisaVoid(db, aktor, saleId, { roleCode: calon?.role.code ?? '' })
    penyetuju = await periksaPenyetujuVoid(db, { userId: d.penyetujuId, pin: d.pinPenyetuju, ip: k.ip, userAgent: k.userAgent })
  }
  return db.$transaction(async (tx) => {
    const awal = await tx.sale.findUnique({ where: { id: saleId }, select: { shiftId: true } })
    if (!awal) throw new GalatAturan('Transaksi tidak ditemukan.')
    const s = await kunciShift(tx, awal.shiftId)
    await tx.$queryRaw`SELECT id FROM sale WHERE id = ${saleId} FOR UPDATE`
    const jual = await cekBisaVoid(tx, aktor, saleId, penyetuju)
    const baru = await tx.sale.update({
      where: { id: saleId },
      data: { status: 'Void', voidBy: aktor.id, voidAt: new Date(), voidReason: d.alasan, voidApprovedBy: penyetuju?.id ?? null },
    })
    if (jual.memberId) await catatKunjungan(tx, jual.memberId, -1)
    // Bahan resep kembali lewat gerak balik bertanggal hari void, dengan nilai sama persis (KONTRAK 12.2 aturan 4).
    const balik = await balikDokumen(tx, { docType: 'sale', docId: saleId, docNo: jual.no, tanggal: hariIni(), oleh: aktor.id })
    const jurnal = await balikJurnalPenjualan(tx, saleId, hariIni(), aktor.id)
    await catatAudit(tx, k, {
      action: 'penjualan.void',
      docType: 'sale',
      docId: saleId,
      summary: `Void ${jual.no} ${rupiah(jual.total)}${penyetuju ? `, disetujui ${penyetuju.name} dengan PIN` : ''}${s?.status !== 'Buka' ? ' sesudah shift ditutup' : ''}. Alasan: ${d.alasan}`,
      before: { status: jual.status },
      after: { status: 'Void', voidReason: d.alasan, voidApprovedBy: penyetuju?.id ?? null, shiftStatus: s?.status, pembulatan: jual.rounding, gerakBalik: balik.length, nilaiKembali: balik.reduce((n, g) => n + g.nilai, 0n), jurnalBalik: jurnal?.no ?? null },
    })
    return baru
  })
}

// Aturan void: transaksi terlihat oleh aktor, belum void, dan shiftnya masih terbuka kecuali yang mengizinkan Owner.
async function cekBisaVoid(db: DbAtauTx, aktor: Aktor, saleId: number, penyetuju: { roleCode: string } | null) {
  const jual = await db.sale.findUnique({ where: { id: saleId }, include: { shift: { select: { userId: true, status: true } } } })
  if (!jual || (jual.shift.userId !== aktor.id && !lihatSemuaKasir(aktor))) throw new GalatAturan('Transaksi tidak ditemukan.')
  if (jual.status === 'Void') throw new GalatAturan('Transaksi ini sudah void.')
  const pemberiIzinOwner = penyetuju ? setaraOwner(penyetuju.roleCode) : isOwner(aktor)
  if (jual.shift.status !== 'Buka' && !pemberiIzinOwner) throw new GalatAturan('Shift transaksi ini sudah ditutup. Void sesudah shift ditutup hanya bisa oleh Owner atau Superadmin.')
  return jual
}

export const PER_HALAMAN_JUAL = 50
export type SaringJual = { dari?: string; sampai?: string; shift?: string; metode?: string; status?: string; q?: string; hal?: string }

const tanggalSah = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined)

export function syaratJual(aktor: Aktor, s: SaringJual): Prisma.SaleWhereInput {
  const w: Prisma.SaleWhereInput = {}
  const dari = tanggalSah(s.dari)
  const sampai = tanggalSah(s.sampai)
  if (dari || sampai) w.at = { ...(dari ? { gte: awalHari(dari) } : {}), ...(sampai ? { lte: akhirHari(sampai) } : {}) }
  if (Number(s.shift) > 0) w.shiftId = Number(s.shift)
  if (Number(s.metode) > 0) w.salePayments = { some: { paymentMethodId: Number(s.metode) } }
  if (s.status === 'Selesai' || s.status === 'Void') w.status = s.status
  const q = s.q?.trim().slice(0, 30)
  if (q) w.no = { contains: q.toUpperCase() }
  if (!lihatSemuaKasir(aktor)) w.shift = { userId: aktor.id }
  return w
}

export async function daftarPenjualan(db: Db, aktor: Aktor, s: SaringJual) {
  const hal = Math.max(1, Math.min(1000, Number(s.hal) || 1))
  const where = syaratJual(aktor, s)
  const [baris, total, jumlah] = await Promise.all([
    db.sale.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (hal - 1) * PER_HALAMAN_JUAL,
      take: PER_HALAMAN_JUAL,
      include: { shift: { select: { id: true, user: { select: { name: true } } } }, salePayments: { include: { paymentMethod: { select: { name: true } } } } },
    }),
    db.sale.count({ where }),
    // Ringkasan hanya menghitung penjualan selesai; saringan status Void membuat ringkasannya nol.
    s.status === 'Void' ? { _sum: { total: 0n }, _count: { _all: 0 } } : db.sale.aggregate({ where: { ...where, status: 'Selesai' }, _sum: { total: true }, _count: { _all: true } }),
  ])
  return { baris, total, hal, jumlahHal: Math.max(1, Math.ceil(total / PER_HALAMAN_JUAL)), omzet: Number(jumlah._sum.total ?? 0), selesai: jumlah._count._all }
}

export async function ambilPenjualan(db: Db, aktor: Aktor, id: number) {
  const j = await db.sale.findUnique({
    where: { id },
    include: {
      saleLines: { orderBy: { id: 'asc' }, include: { options: { orderBy: { id: 'asc' } } } },
      salePayments: { include: { paymentMethod: { select: { name: true, kind: true } } }, orderBy: { id: 'asc' } },
      member: { select: { name: true, wa: true } },
      shift: { select: { id: true, status: true, userId: true, user: { select: { name: true } }, location: { select: { name: true, branch: true } } } },
    },
  })
  if (!j || (j.shift.userId !== aktor.id && !lihatSemuaKasir(aktor))) return null
  const ids = [j.voidBy, j.voidApprovedBy, j.createdBy].filter((x): x is number => !!x)
  const nama = new Map((await db.appUser.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
  return { ...j, namaVoid: j.voidBy ? nama.get(j.voidBy) : undefined, namaPenyetuju: j.voidApprovedBy ? nama.get(j.voidApprovedBy) : undefined, namaKasir: j.createdBy ? nama.get(j.createdBy) : j.shift.user.name }
}
