// Modul Member dan Tingkat, "Greenbox Key" (tahap 3A). Izin memakai menu.member. Tanpa Next.
// Tingkat seorang member adalah tingkat aktif dengan syarat kunjungan tertinggi yang sudah ia penuhi.
import { z } from 'zod'
import { GalatAturan } from './aksi'
import { catatAudit, selisih, type Konteks } from './audit'
import type { Db, Tx } from './db'
import { labelPotonganMember, rupiah, TANPA_POTONGAN, type PotonganMember } from './hitung-kasir'
import { pastikanIzin, punyaIzin, type Pengguna } from './izin-inti'
import { PER_HALAMAN, pesanUnik, sesuaiHalaman, skemaCentang, skemaPersen, skemaTeksOpsional, skemaUang, labelKolom } from './master'
import { normalisasiWa } from './wa'

// Normalisasi WA ada di wa.ts supaya layar kasir (klien) bisa memakainya tanpa ikut memuat modul server ini.
export { formatWa, normalisasiWa } from './wa'

type Aktor = Pick<Pengguna, 'id' | 'izin'>
const MENU = 'menu.member'
const TINGKAT = 'menu.tingkat'

// ===== Tingkat =====

const dasarTingkat = {
  name: z.string().trim().min(2, 'Nama tingkat minimal 2 huruf.').max(40, 'Nama tingkat paling panjang 40 huruf.'),
  minVisits: z
    .string()
    .trim()
    .regex(/^\d{1,5}$/, 'Syarat kunjungan harus angka bulat, 0 atau lebih.')
    .transform(Number),
  minSubtotal: z.string().default('').pipe(skemaUang({ label: 'Belanja minimum', wajib: false, min: 0n })),
  perk: skemaTeksOpsional('Keterangan', 160),
}

// Isian jenis potongan yang tidak dipilih harus kosong atau nol.
const harusKosong = (pesan: string) =>
  z
    .string()
    .default('')
    .refine((v) => /^0*([.,]0*)?$/.test(v.trim()), pesan)

// Satu tingkat memakai persen atau rupiah per transaksi, tidak keduanya (KONTRAK 11 butir 185). Tanpa discountKind
// berarti persen, seperti sebelum tugas 015.
export const skemaTingkat = z
  .preprocess(
    (v) => ({ discountKind: 'persen', ...(v as object) }),
    z.discriminatedUnion(
      'discountKind',
      [
        z.object({
          ...dasarTingkat,
          discountKind: z.literal('persen'),
          discountPct: skemaPersen('Potongan', { max: 100 }),
          discountAmount: harusKosong('Potongan rupiah harus kosong untuk jenis Persen. Satu tingkat hanya memakai satu jenis potongan.'),
        }),
        z.object({
          ...dasarTingkat,
          discountKind: z.literal('rupiah'),
          discountPct: harusKosong('Potongan persen harus kosong untuk jenis Rupiah per transaksi. Satu tingkat hanya memakai satu jenis potongan.'),
          discountAmount: skemaUang({ label: 'Potongan rupiah' }),
        }),
      ],
      { error: 'Pilih jenis potongan: persen atau rupiah per transaksi.' },
    ),
  )
  .transform((d) => ({
    name: d.name,
    minVisits: d.minVisits,
    discountPct: d.discountKind === 'persen' ? Number(d.discountPct).toString() : '0',
    discountAmount: d.discountKind === 'rupiah' ? d.discountAmount : 0n,
    minSubtotal: d.minSubtotal,
    perk: d.perk,
  }))

type IsiTingkat = z.infer<typeof skemaTingkat>
type PotonganTingkat = { discountPct: { toString(): string }; discountAmount: bigint; minSubtotal: bigint }

// Potongan satu tingkat dari kolom basis data, tanpa melihat status tingkat atau membernya.
export const potonganTingkat = (t: PotonganTingkat): PotonganMember => ({ persen: Number(t.discountPct.toString()), nominal: Number(t.discountAmount), minBelanja: Number(t.minSubtotal) })

// Teks potongan untuk halaman tingkat dan member: "5%" atau "Rp 5.000 per transaksi", ditambah belanja minimum bila ada.
// kosong dipakai bila tidak ada potongan.
export const teksPotongan = (p: PotonganMember, kosong = labelPotonganMember(p)) =>
  p.persen || p.nominal ? `${labelPotonganMember(p)}${p.minBelanja ? `, belanja minimum ${rupiah(p.minBelanja)}` : ''}` : kosong

// Kolom tingkat yang dibandingkan dan dicatat di audit.
const isiAudit = (t: PotonganTingkat & Pick<IsiTingkat, 'name' | 'minVisits' | 'perk'>) => ({
  name: t.name,
  minVisits: t.minVisits,
  discountPct: t.discountPct.toString(),
  discountAmount: t.discountAmount,
  minSubtotal: t.minSubtotal,
  perk: t.perk,
})

// Menghitung ulang tingkat semua member sesudah tingkat berubah, dalam satu pernyataan.
async function hitungUlangTingkat(tx: Tx) {
  await tx.$executeRaw`UPDATE member m SET tier_id = (SELECT t.id FROM member_tier t WHERE t.active AND t.min_visits <= m.visits ORDER BY t.min_visits DESC LIMIT 1) WHERE m.tier_id IS DISTINCT FROM (SELECT t.id FROM member_tier t WHERE t.active AND t.min_visits <= m.visits ORDER BY t.min_visits DESC LIMIT 1)`
}

// Tingkat aktif dengan syarat kunjungan tertinggi yang sudah dipenuhi, atau null bila belum ada.
export async function tingkatUntuk(tx: Db | Tx, kunjungan: number) {
  return tx.memberTier.findFirst({ where: { active: true, minVisits: { lte: kunjungan } }, orderBy: { minVisits: 'desc' } })
}

async function periksaTingkat(tx: Tx, d: IsiTingkat, kecuali?: number) {
  const dasar = kecuali ? { NOT: { id: kecuali } } : {}
  if (await tx.memberTier.findFirst({ where: { name: { equals: d.name, mode: 'insensitive' }, ...dasar } })) throw new GalatAturan('Nama tingkat sudah dipakai.', 'name')
  if (await tx.memberTier.findFirst({ where: { minVisits: d.minVisits, active: true, ...dasar } })) throw new GalatAturan(`Sudah ada tingkat aktif dengan syarat ${d.minVisits} kunjungan.`, 'minVisits')
}

export async function tambahTingkat(db: Db, k: Konteks, aktor: Aktor, masukan: unknown) {
  pastikanIzin(aktor, TINGKAT, 'T')
  const d = skemaTingkat.parse(masukan)
  return db.$transaction((tx) => buatTingkatTx(tx, k, d))
}

export async function ubahTingkat(db: Db, k: Konteks, aktor: Aktor, id: number, masukan: unknown) {
  pastikanIzin(aktor, TINGKAT, 'U')
  const d = skemaTingkat.parse(masukan)
  return db.$transaction((tx) => ubahTingkatTx(tx, k, id, d))
}

export async function ubahStatusTingkat(db: Db, k: Konteks, aktor: Aktor, id: number, aktif: boolean) {
  pastikanIzin(aktor, TINGKAT, 'U')
  return db.$transaction((tx) => ubahStatusTingkatTx(tx, k, id, aktif))
}

// Tiga fungsi berikut tanpa cek izin. Pemanggilnya fungsi di atas dan skrip member:esb (src/lib/member-esb.ts), yang
// butuh semua langkahnya dalam satu transaksi.
export async function buatTingkatTx(tx: Tx, k: Konteks, d: IsiTingkat) {
  await periksaTingkat(tx, d)
  const t = await tx.memberTier.create({ data: d })
  await hitungUlangTingkat(tx)
  await catatAudit(tx, k, {
    action: 'tingkat.tambah',
    docType: 'member_tier',
    docId: t.id,
    summary: `Menambah tingkat ${t.name} (${t.minVisits} kunjungan, potongan ${teksPotongan(potonganTingkat(t))})`,
    after: isiAudit(t),
  })
  return t
}

export async function ubahTingkatTx(tx: Tx, k: Konteks, id: number, d: IsiTingkat) {
  const t = await tx.memberTier.findUnique({ where: { id } })
  if (!t) throw new GalatAturan('Tingkat tidak ditemukan.')
  if (t.active) await periksaTingkat(tx, d, id)
  else if (await tx.memberTier.findFirst({ where: { name: { equals: d.name, mode: 'insensitive' }, NOT: { id } } })) throw new GalatAturan('Nama tingkat sudah dipakai.', 'name')
  const s = selisih(isiAudit(t), isiAudit(d))
  if (!s.berubah.length) return { t, berubah: 0 }
  const b = await tx.memberTier.update({ where: { id }, data: d })
  await hitungUlangTingkat(tx)
  await catatAudit(tx, k, { action: 'tingkat.ubah', docType: 'member_tier', docId: id, summary: `Mengubah ${labelKolom(s.berubah)} tingkat ${b.name}`, before: s.sebelum, after: s.sesudah })
  return { t: b, berubah: s.berubah.length }
}

export async function ubahStatusTingkatTx(tx: Tx, k: Konteks, id: number, aktif: boolean) {
  const t = await tx.memberTier.findUnique({ where: { id } })
  if (!t) throw new GalatAturan('Tingkat tidak ditemukan.')
  if (t.active === aktif) return t
  if (aktif && (await tx.memberTier.findFirst({ where: { active: true, minVisits: t.minVisits, NOT: { id } } }))) {
    throw new GalatAturan(`Sudah ada tingkat aktif dengan syarat ${t.minVisits} kunjungan. Ubah syarat tingkat ini dulu.`)
  }
  const baru = await tx.memberTier.update({ where: { id }, data: { active: aktif } })
  await hitungUlangTingkat(tx)
  await catatAudit(tx, k, { action: aktif ? 'tingkat.aktifkan' : 'tingkat.nonaktifkan', docType: 'member_tier', docId: id, summary: `${aktif ? 'Mengaktifkan' : 'Menonaktifkan'} tingkat ${t.name}`, before: { active: t.active }, after: { active: aktif } })
  return baru
}

export async function daftarTingkat(db: Db) {
  const baris = await db.memberTier.findMany({ include: { _count: { select: { members: true } } }, orderBy: [{ active: 'desc' }, { minVisits: 'asc' }] })
  return baris
}

// ===== Member =====

export const skemaMember = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 huruf.').max(80, 'Nama paling panjang 80 huruf.'),
  wa: z.string().trim().min(1, 'Nomor WhatsApp wajib diisi.'),
  visits: z
    .string()
    .trim()
    .regex(/^\d{0,6}$/, 'Kunjungan harus angka bulat, 0 atau lebih.')
    .default('')
    .transform((v) => (v === '' ? 0 : Number(v))),
  discountOn: skemaCentang,
  note: skemaTeksOpsional('Catatan', 300),
  // Keputusan pemilik 24 November 2026 (KONTRAK 11 butir 157): perubahan kunjungan wajib beralasan.
  alasanKunjungan: z.string().trim().max(200, 'Alasan paling panjang 200 huruf.').default(''),
  // Kunjungan yang tampil saat formulir dibuka. Bila isian kunjungan sama dengannya, kunjungan dianggap tidak diubah
  // (penjualan di kasir bisa menambahnya selama formulir terbuka).
  kunjunganAwal: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(0).optional()),
})

export const ALASAN_KUNJUNGAN_MIN = 5

function wajibAlasanKunjungan(alasan: string) {
  if (alasan.length < ALASAN_KUNJUNGAN_MIN) throw new GalatAturan(`Isi alasan perubahan jumlah kunjungan, minimal ${ALASAN_KUNJUNGAN_MIN} huruf.`, 'alasanKunjungan')
}

function bacaWa(teks: string) {
  const wa = normalisasiWa(teks)
  if (!wa) throw new GalatAturan('Nomor WhatsApp tidak sah. Pakai nomor seluler Indonesia, misalnya 0812 3456 7890.', 'wa')
  return wa
}

async function waDipakai(tx: Tx, wa: string, kecuali?: number) {
  const ada = await tx.member.findFirst({ where: { wa, ...(kecuali ? { NOT: { id: kecuali } } : {}) } })
  if (ada) throw new GalatAturan(`Nomor WhatsApp ini sudah dipakai member ${ada.name}.`, 'wa')
}

// Kunjungan dan saklar potongan menentukan tingkat dan potongan, jadi hanya pemegang Ubah menu.tingkat yang boleh
// mengisinya (KONTRAK 11 butir 9 dan 129, temuan audit A-1). Pengguna lain: member baru mulai 0 kunjungan dengan
// potongan bawaan nyala, dan ubah member tidak menyentuh keduanya.
export const bolehAturTingkat = (aktor: Pick<Aktor, 'izin'>) => punyaIzin(aktor.izin, 'menu.tingkat', 'U')

export async function tambahMember(db: Db, k: Konteks, aktor: Aktor, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'T')
  const isi = skemaMember.parse(masukan)
  const d = bolehAturTingkat(aktor) ? isi : { ...isi, visits: 0, discountOn: true }
  const wa = bacaWa(d.wa)
  // Member baru mulai 0 kunjungan; kunjungan awal di atas 0 sama dengan mengubah kunjungan, jadi wajib beralasan.
  if (d.visits > 0) wajibAlasanKunjungan(d.alasanKunjungan)
  try {
    return await db.$transaction(async (tx) => {
      await waDipakai(tx, wa)
      const tingkat = await tingkatUntuk(tx, d.visits)
      const m = await tx.member.create({ data: { name: d.name, wa, visits: d.visits, discountOn: d.discountOn, note: d.note, tierId: tingkat?.id ?? null, createdBy: aktor.id, updatedBy: aktor.id } })
      await catatAudit(tx, k, {
        action: 'member.tambah',
        docType: 'member',
        docId: m.id,
        summary: `Menambah member ${m.name} (${wa})${tingkat ? `, tingkat ${tingkat.name}` : ''}${m.visits ? `, ${m.visits} kunjungan. Alasan: ${d.alasanKunjungan}` : ''}`,
        after: { name: m.name, wa: m.wa, visits: m.visits, discountOn: m.discountOn, tingkat: tingkat?.name ?? null, ...(m.visits ? { alasanKunjungan: d.alasanKunjungan } : {}) },
      })
      return m
    })
  } catch (e) {
    if (pesanUnik(e)) throw new GalatAturan('Nomor WhatsApp ini sudah dipakai member lain.', 'wa')
    throw e
  }
}

export async function ubahMember(db: Db, k: Konteks, aktor: Aktor, id: number, masukan: unknown) {
  pastikanIzin(aktor, MENU, 'U')
  const isi = skemaMember.parse(masukan)
  const wa = bacaWa(isi.wa)
  try {
    return await db.$transaction(async (tx) => {
      // Dikunci supaya penjualan atau void di kasir tidak menimpa atau tertimpa kunjungan yang disimpan di sini.
      await tx.$executeRaw`SELECT id FROM member WHERE id = ${id} FOR UPDATE`
      const m = await tx.member.findUnique({ where: { id } })
      if (!m) throw new GalatAturan('Member tidak ditemukan.')
      const aturTingkat = bolehAturTingkat(aktor)
      // Isian kunjungan yang sama dengan yang tampil saat formulir dibuka berarti tidak diubah, jadi nilai sekarang
      // dipertahankan walau kasir menambah kunjungan selama formulir terbuka.
      const visits = !aturTingkat || (isi.kunjunganAwal !== undefined && isi.visits === isi.kunjunganAwal) ? m.visits : isi.visits
      const d = aturTingkat ? { ...isi, visits } : { ...isi, visits: m.visits, discountOn: m.discountOn }
      if (d.visits !== m.visits) wajibAlasanKunjungan(d.alasanKunjungan)
      await waDipakai(tx, wa, id)
      const tingkat = await tingkatUntuk(tx, d.visits)
      const s = selisih({ name: m.name, wa: m.wa, visits: m.visits, discountOn: m.discountOn, note: m.note }, { name: d.name, wa, visits: d.visits, discountOn: d.discountOn, note: d.note })
      if (!s.berubah.length) return { m, berubah: 0 }
      const b = await tx.member.update({ where: { id }, data: { name: d.name, wa, visits: d.visits, discountOn: d.discountOn, note: d.note, tierId: tingkat?.id ?? null, updatedBy: aktor.id } })
      const alasan = s.berubah.includes('visits') ? d.alasanKunjungan : ''
      await catatAudit(tx, k, {
        action: 'member.ubah',
        docType: 'member',
        docId: id,
        summary: `Mengubah ${labelKolom(s.berubah)} member ${b.name}${alasan ? ` (kunjungan ${m.visits} menjadi ${d.visits}). Alasan: ${alasan}` : ''}`,
        before: s.sebelum,
        after: { ...s.sesudah, ...(alasan ? { alasanKunjungan: alasan } : {}) },
      })
      return { m: b, berubah: s.berubah.length }
    })
  } catch (e) {
    if (pesanUnik(e)) throw new GalatAturan('Nomor WhatsApp ini sudah dipakai member lain.', 'wa')
    throw e
  }
}

export async function ubahStatusMember(db: Db, k: Konteks, aktor: Aktor, id: number, aktif: boolean) {
  pastikanIzin(aktor, MENU, 'U')
  return db.$transaction(async (tx) => {
    const m = await tx.member.findUnique({ where: { id } })
    if (!m) throw new GalatAturan('Member tidak ditemukan.')
    if (m.active === aktif) return m
    const baru = await tx.member.update({ where: { id }, data: { active: aktif, updatedBy: aktor.id } })
    await catatAudit(tx, k, { action: aktif ? 'member.aktifkan' : 'member.nonaktifkan', docType: 'member', docId: id, summary: `${aktif ? 'Mengaktifkan' : 'Menonaktifkan'} member ${m.name}`, before: { active: m.active }, after: { active: aktif } })
    return baru
  })
}

export type SaringMember = { q?: string; tingkat?: string; status?: string; hal?: string }

export async function daftarMember(db: Db, s: SaringMember) {
  const q = s.q?.trim().slice(0, 64)
  const digit = q?.replace(/\D/g, '')
  const status = s.status === 'aktif' || s.status === 'nonaktif' ? s.status : undefined
  const tierId = Number(s.tingkat) || undefined
  const hal = sesuaiHalaman(s.hal)
  // Pencarian angka dicocokkan ke nomor berformat 62, jadi "0812" menemukan 62812....
  const cariWa = digit && digit.length >= 3 ? (digit.startsWith('0') ? `62${digit.slice(1)}` : digit) : null
  const where = {
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' as const } }, ...(cariWa ? [{ wa: { contains: cariWa } }] : [])] } : {}),
    ...(tierId ? { tierId } : {}),
    ...(status ? { active: status === 'aktif' } : {}),
  }
  const [baris, total] = await Promise.all([
    db.member.findMany({ where, include: { tier: true }, orderBy: [{ active: 'desc' }, { name: 'asc' }], skip: (hal - 1) * PER_HALAMAN, take: PER_HALAMAN }),
    db.member.count({ where }),
  ])
  return { baris, total, hal, jumlahHal: Math.max(1, Math.ceil(total / PER_HALAMAN)) }
}

// Potongan yang berlaku untuk member, satu-satunya sumber aturan ini (halaman member dan kasir): potongan tingkatnya,
// atau TANPA_POTONGAN bila member nonaktif, potongannya dimatikan, belum punya tingkat, atau tingkatnya nonaktif.
// Kasir mengisi tier dengan tingkatUntuk(visits) saat transaksi, jadi tier_id yang tertinggal tidak ikut terpakai.
export const potonganMember = (m: { active: boolean; discountOn: boolean; tier: ({ active: boolean } & PotonganTingkat) | null }): PotonganMember =>
  m.active && m.discountOn && m.tier?.active ? potonganTingkat(m.tier) : TANPA_POTONGAN

// Menambah atau mengurangi satu kunjungan (penjualan dan void di kasir) sekaligus menghitung ulang tingkatnya,
// dalam satu pernyataan supaya penjualan bersamaan tidak saling menimpa. Kunjungan tidak pernah di bawah 0.
export async function catatKunjungan(tx: Tx, memberId: number, arah: 1 | -1) {
  await tx.$executeRaw`
    UPDATE member m SET
      visits = GREATEST(m.visits + ${arah}::int, 0),
      tier_id = (SELECT t.id FROM member_tier t WHERE t.active AND t.min_visits <= GREATEST(m.visits + ${arah}::int, 0) ORDER BY t.min_visits DESC LIMIT 1),
      updated_at = now()
    WHERE m.id = ${memberId}`
}
