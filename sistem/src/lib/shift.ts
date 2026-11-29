// Shift kasir (tahap 3B, RANCANGAN 6.1): buka dengan modal, kas masuk dan keluar laci, dan tutup dengan hitung buta.
// Sejak tahap 6C tutup shift selalu berhasil dengan kas dihitung yang dikirim, tanpa persetujuan Owner. Selisih tanpa
// alasan menandai shift (reason_missing) dan menahan kasirnya membuka shift baru sampai alasan diisi (KONTRAK 11
// butir 121). Persetujuan Owner hanya tersisa untuk shift lama yang masih "Perlu persetujuan".
// Tanpa Next, dipanggil aksi server dan tes.
import { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { GalatAturan } from './aksi'
import { jurnalKasLaci, jurnalSelisihShift } from './akuntansi/dokumen'
import { catatAudit, type Konteks } from './audit'
import type { Db, DbAtauTx, Tx } from './db'
import { pastikanIzin, punyaIzin, type Pengguna } from './izin-inti'
import { ALASAN_SELISIH_MIN, kasSeharusnya, PECAHAN, rupiah, totalPecahan } from './hitung-kasir'
import { periksaPenerimaShift } from './pin'
import { akhirHari, awalHari } from './waktu'

type Aktor = Pick<Pengguna, 'id' | 'izin' | 'saklar' | 'peran'>

// Pemegang Lihat laporan penjualan melihat semua shift dan transaksi; selain itu hanya milik sendiri
// (RANCANGAN 8.2 "milik sendiri", admin lama memakai izin laporan untuk riwayat semua shift).
export const lihatSemuaKasir = (p: Pick<Pengguna, 'izin'>) => punyaIzin(p.izin, 'laporan.penjualan', 'L')

const BATAS_UANG = 1_000_000_000

// Rupiah dari isian teks: titik, spasi, dan "Rp" diabaikan.
export const uang = (pesan: string, opsi: { boleh0?: boolean } = {}) =>
  z.preprocess(
    (v) => (typeof v === 'number' ? String(v) : String(v ?? '').replace(/[^\d]/g, '')),
    z
      .string()
      .min(1, pesan)
      .transform(Number)
      .refine((n) => n <= BATAS_UANG, 'Nilai terlalu besar.')
      .refine((n) => opsi.boleh0 || n > 0, pesan),
  )

export const skemaBuka = z.object({ modal: uang('Isi modal awal laci.', { boleh0: true }) })

// Kas masuk dan keluar laci. Sejak butir 167 kas keluar boleh menyebut pengambilnya (u:<id pengguna> atau "lain" dengan
// nama bebas) dan penanda harus dikembalikan, dan kas masuk boleh merujuk pengambilan yang dikembalikan (kembaliDari).
export const skemaKas = z
  .object({
    jenis: z.enum(['masuk', 'keluar'], { message: 'Pilih kas masuk atau kas keluar.' }),
    jumlah: uang('Isi jumlah kas lebih dari nol.'),
    alasan: z.string().trim().max(120, 'Alasan paling panjang 120 huruf.').default(''),
    diambilOleh: z.string().regex(/^(|lain|u:[1-9]\d{0,9})$/, 'Pilih pengambil dari daftar.').default(''),
    namaPengambil: z.string().trim().max(80, 'Nama pengambil paling panjang 80 huruf.').default(''),
    harusKembali: z.preprocess((v) => v === 'on' || v === '1' || v === 'true' || v === true, z.boolean()).default(false),
    kembaliDari: z.preprocess((v) => String(v ?? '').trim(), z.string().regex(/^(|[1-9]\d{0,9})$/, 'Pilih pengambilan dari daftar.')).default(''),
  })
  .superRefine((d, ctx) => {
    const salah = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
    const kembali = d.jenis === 'masuk' && d.kembaliDari !== ''
    if (!kembali && d.alasan.length < 3) salah('alasan', d.jenis === 'keluar' ? 'Keperluan minimal 3 huruf.' : 'Alasan minimal 3 huruf.')
    if (d.jenis === 'keluar') {
      if (d.kembaliDari) salah('kembaliDari', 'Pengembalian hanya untuk kas masuk.')
      if (d.diambilOleh === 'lain' && d.namaPengambil.length < 2) salah('namaPengambil', 'Isi nama pengambil, minimal 2 huruf.')
      if (d.harusKembali && !d.diambilOleh) salah('diambilOleh', 'Pilih siapa yang mengambil uang yang harus dikembalikan.')
    } else if (d.harusKembali || d.diambilOleh) salah('diambilOleh', 'Pengambil hanya untuk kas keluar.')
  })

const jumlahLembar = z.preprocess((v) => String(v ?? '').replace(/[^\d]/g, '') || '0', z.string().transform(Number).refine((n) => n <= 100000, 'Jumlah lembar terlalu besar.'))

export const skemaTutup = z
  .object({
    kasDihitung: z.preprocess((v) => String(v ?? '').replace(/[^\d]/g, ''), z.string()),
    // Alasan selisih, boleh kosong. Aturannya sama untuk angka cocok maupun tidak, supaya hitung buta tidak bocor.
    catatan: z
      .string()
      .trim()
      .max(200, 'Alasan paling panjang 200 huruf.')
      .refine((t) => t === '' || t.length >= ALASAN_SELISIH_MIN, `Alasan minimal ${ALASAN_SELISIH_MIN} huruf, atau kosongkan.`)
      .default(''),
    ...Object.fromEntries(PECAHAN.map((p) => [`pecahan_${p}`, jumlahLembar])),
    // Serah terima ke kasir berikutnya (butir 168): penerima, PIN-nya, dan uang yang diserahkan (kosong = semua).
    serah: z.preprocess((v) => v === 'on' || v === '1' || v === true, z.boolean()).default(false),
    penerimaId: z.preprocess((v) => String(v ?? '').trim(), z.string()).default(''),
    pinPenerima: z.preprocess((v) => String(v ?? ''), z.string()).default(''),
    diserahkan: z.preprocess((v) => String(v ?? '').replace(/[^\d]/g, ''), z.string()).default(''),
  })
  .transform((d, ctx) => {
    const lembar: Record<number, number> = {}
    for (const p of PECAHAN) {
      const n = (d as Record<string, unknown>)[`pecahan_${p}`] as number
      if (n > 0) lembar[p] = n
    }
    const dariPecahan = Object.keys(lembar).length > 0
    if (!dariPecahan && d.kasDihitung === '') {
      ctx.addIssue({ code: 'custom', path: ['kasDihitung'], message: 'Isi kas dihitung atau hitung per pecahan.' })
      return z.NEVER
    }
    const kas = dariPecahan ? totalPecahan(lembar) : Number(d.kasDihitung)
    if (kas > BATAS_UANG) {
      ctx.addIssue({ code: 'custom', path: ['kasDihitung'], message: 'Nilai terlalu besar.' })
      return z.NEVER
    }
    let serah: { penerimaId: number; pin: string; diserahkan: number } | null = null
    if (d.serah) {
      let ada = false
      const salah = (path: string, message: string) => {
        ctx.addIssue({ code: 'custom', path: [path], message })
        ada = true
      }
      if (!/^[1-9]\d{0,9}$/.test(d.penerimaId)) salah('penerimaId', 'Pilih kasir penerima.')
      if (!/^\d{4,6}$/.test(d.pinPenerima)) salah('pinPenerima', 'Isi PIN kasir penerima, 4 sampai 6 angka.')
      const diserahkan = d.diserahkan === '' ? kas : Number(d.diserahkan)
      // Membandingkan dengan kas dihitung kasir sendiri, jadi tidak membuka kas seharusnya.
      if (diserahkan > kas) salah('diserahkan', 'Uang yang diserahkan tidak boleh lebih dari kas dihitung.')
      if (ada) return z.NEVER
      serah = { penerimaId: Number(d.penerimaId), pin: d.pinPenerima, diserahkan }
    }
    return { kas, lembar: dariPecahan ? lembar : null, catatan: d.catatan, serah }
  })

export const skemaAlasan = z.object({
  alasan: z.string().trim().min(ALASAN_SELISIH_MIN, `Alasan minimal ${ALASAN_SELISIH_MIN} huruf.`).max(200, 'Alasan paling panjang 200 huruf.'),
})

export const skemaSetujui = z.object({ catatan: z.string().trim().min(3, 'Catatan persetujuan minimal 3 huruf.').max(200, 'Catatan paling panjang 200 huruf.') })

// Lokasi shift: lokasi bawaan pengguna, lalu lokasi aktif berjenis outlet, lalu lokasi aktif mana saja.
export async function lokasiKasir(db: DbAtauTx, userId: number) {
  const u = await db.appUser.findUnique({ where: { id: userId }, select: { location: { include: { branch: true } } } })
  if (u?.location?.active) return u.location
  return (
    (await db.location.findFirst({ where: { active: true, kind: 'outlet' }, include: { branch: true }, orderBy: { id: 'asc' } })) ??
    (await db.location.findFirst({ where: { active: true }, include: { branch: true }, orderBy: { id: 'asc' } }))
  )
}

export const shiftTerbuka = (db: DbAtauTx, userId: number) => db.shift.findFirst({ where: { userId, status: 'Buka' }, orderBy: { id: 'desc' } })

// Shift tertutup milik pengguna yang selisihnya belum beralasan (tahap 6C). Menahan buka shift baru.
export const shiftTanpaAlasan = (db: DbAtauTx, userId: number) => db.shift.findFirst({ where: { userId, reasonMissing: true }, orderBy: { id: 'asc' }, select: { id: true } })

// Mengunci baris shift sampai transaksi selesai. Penjualan, void, kas laci, dan tutup shift semuanya mengunci
// shift lebih dulu, jadi tidak ada penjualan yang lolos sesudah kas dihitung.
export async function kunciShift(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT id FROM shift WHERE id = ${id} FOR UPDATE`
  return tx.shift.findUnique({ where: { id }, include: { user: { select: { id: true, name: true, username: true, roleId: true } } } })
}

export async function bukaShift(db: Db, k: Konteks, aktor: Aktor, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.shift', 'T')
  const d = skemaBuka.parse(masukan)
  return db.$transaction(async (tx) => {
    // Kunci baris pengguna supaya dua permintaan bersamaan tidak membuka dua shift.
    await tx.$queryRaw`SELECT id FROM app_user WHERE id = ${aktor.id} FOR UPDATE`
    if (await shiftTerbuka(tx, aktor.id)) throw new GalatAturan('Kamu masih punya shift terbuka. Tutup dulu sebelum membuka shift baru.')
    const tanpaAlasan = await shiftTanpaAlasan(tx, aktor.id)
    if (tanpaAlasan) throw new GalatAturan(`Shift #${tanpaAlasan.id} ditutup dengan selisih kas tanpa alasan. Isi alasan selisihnya dulu di rincian shift #${tanpaAlasan.id}, lalu buka shift baru.`)
    const lokasi = await lokasiKasir(tx, aktor.id)
    if (!lokasi) throw new GalatAturan('Belum ada lokasi outlet aktif. Hubungi Owner.')
    const s = await tx.shift.create({ data: { userId: aktor.id, locationId: lokasi.id, openCash: BigInt(d.modal) } })
    await catatAudit(tx, k, {
      action: 'shift.buka',
      docType: 'shift',
      docId: s.id,
      summary: `Membuka shift #${s.id} di ${lokasi.name} dengan modal ${rupiah(d.modal)}`,
      after: { openCash: s.openCash, locationId: lokasi.id, status: s.status },
    })
    return s
  })
}

function pastikanPemilik(aktor: Aktor, s: { userId: number }) {
  if (s.userId !== aktor.id && !lihatSemuaKasir(aktor)) throw new GalatAturan('Shift tidak ditemukan.')
}

export async function catatKasLaci(db: Db, k: Konteks, aktor: Aktor, shiftId: number, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.shift', 'U')
  const d = skemaKas.parse(masukan)
  return db.$transaction(async (tx) => {
    const s = await kunciShift(tx, shiftId)
    if (!s) throw new GalatAturan('Shift tidak ditemukan.')
    pastikanPemilik(aktor, s)
    if (s.status !== 'Buka') throw new GalatAturan('Shift sudah ditutup, kas laci tidak bisa dicatat lagi.')
    // Pengambil (butir 167): pengguna aktif atau nama bebas; nama pengguna disalin supaya slip lama tidak berubah.
    let takenBy: number | null = null
    let takenByName = ''
    if (d.diambilOleh.startsWith('u:')) {
      const u = await tx.appUser.findUnique({ where: { id: Number(d.diambilOleh.slice(2)) }, select: { id: true, name: true, active: true } })
      if (!u?.active) throw new GalatAturan('Pengambil tidak ditemukan atau nonaktif. Pilih dari daftar.', 'diambilOleh')
      takenBy = u.id
      takenByName = u.name
    } else if (d.diambilOleh === 'lain') takenByName = d.namaPengambil
    // Pengembalian: kas masuk yang merujuk pengambilan harus kembali di laci lokasi yang sama, paling banyak sisanya.
    let asal: { id: number; takenByName: string; sisa: number; shiftId: number } | null = null
    if (d.jenis === 'masuk' && d.kembaliDari) {
      const id = Number(d.kembaliDari)
      await tx.$queryRaw`SELECT id FROM shift_cash_move WHERE id = ${id} FOR UPDATE`
      const w = await tx.shiftCashMove.findUnique({ where: { id }, include: { shift: { select: { locationId: true } }, returns: { select: { amount: true } } } })
      if (!w || w.kind !== 'keluar' || !w.mustReturn) throw new GalatAturan('Pengambilan yang dikembalikan tidak ditemukan.', 'kembaliDari')
      if (w.shift.locationId !== s.locationId) throw new GalatAturan('Pengembalian dicatat di laci lokasi tempat uang itu diambil.', 'kembaliDari')
      const sisa = Number(w.amount) - w.returns.reduce((n, r) => n + Number(r.amount), 0)
      if (sisa <= 0) throw new GalatAturan('Pengambilan ini sudah dikembalikan semua.', 'kembaliDari')
      if (d.jumlah > sisa) throw new GalatAturan(`Jumlah melebihi sisa yang belum kembali (${rupiah(sisa)}).`, 'jumlah')
      asal = { id, takenByName: w.takenByName, sisa: sisa - d.jumlah, shiftId: w.shiftId }
    }
    const alasan = d.alasan || (asal ? `Pengembalian ${asal.takenByName || 'pengambilan'} (ambil #${asal.id})` : '')
    const m = await tx.shiftCashMove.create({
      data: { shiftId, kind: d.jenis, amount: BigInt(d.jumlah), reason: alasan, createdBy: aktor.id, takenBy, takenByName, mustReturn: d.jenis === 'keluar' && d.harusKembali, returnOfId: asal?.id ?? null },
    })
    // tahap 5B: kas laci di luar penjualan dijurnal ke lawan dari pemetaan laci_masuk atau laci_keluar; pengambilan yang
    // harus kembali dan pengembaliannya ke laci_pinjam (butir 167).
    const jurnal = await jurnalKasLaci(tx, m.id, aktor.id)
    if (asal) {
      await catatAudit(tx, k, {
        action: 'shift.kas_kembali',
        docType: 'shift',
        docId: shiftId,
        summary: `Pengembalian ${rupiah(d.jumlah)} dari ${asal.takenByName || 'pengambil'} untuk pengambilan #${asal.id} (shift #${asal.shiftId}) di shift #${shiftId}, sisa ${rupiah(asal.sisa)}`,
        after: { moveId: m.id, kind: 'masuk', amount: m.amount, reason: alasan, returnOf: asal.id, sisa: asal.sisa, jurnal: jurnal?.no ?? null },
      })
    } else {
      const pengambil = takenByName ? `, diambil ${takenByName}${m.mustReturn ? ', harus kembali' : ''}` : ''
      await catatAudit(tx, k, {
        action: 'shift.kas',
        docType: 'shift',
        docId: shiftId,
        summary: `Kas ${d.jenis} ${rupiah(d.jumlah)} di shift #${shiftId}: ${alasan}${pengambil}`,
        after: { moveId: m.id, kind: d.jenis, amount: m.amount, reason: alasan, takenBy, takenByName, mustReturn: m.mustReturn, jurnal: jurnal?.no ?? null },
      })
    }
    return m
  })
}

// Pengambilan uang laci yang harus kembali (butir 167), beserta jumlah yang sudah kembali. Saringan lokasi (untuk
// pilihan pengembalian dan peringatan di shift yang berjalan) atau shift (pengambilan di shift itu); terbuka = sisa > 0.
export type Pengambilan = { id: number; shiftId: number; at: Date; amount: number; reason: string; takenByName: string; kembali: number; sisa: number }
export async function daftarPengambilan(db: DbAtauTx, s: { locationId?: number; shiftId?: number; terbuka?: boolean }) {
  const lokasi = s.locationId ?? null
  const shift = s.shiftId ?? null
  const baris = await db.$queryRaw<{ id: number; shift_id: number; at: Date; amount: bigint; reason: string; taken_by_name: string; kembali: bigint }[]>`
    SELECT m.id, m.shift_id, m.at, m.amount, m.reason, m.taken_by_name, COALESCE(SUM(r.amount), 0)::bigint AS kembali
    FROM shift_cash_move m JOIN shift sh ON sh.id = m.shift_id LEFT JOIN shift_cash_move r ON r.return_of_id = m.id
    WHERE m.must_return AND (${lokasi}::int IS NULL OR sh.location_id = ${lokasi}) AND (${shift}::int IS NULL OR m.shift_id = ${shift})
    GROUP BY m.id HAVING (NOT ${!!s.terbuka}::boolean OR m.amount > COALESCE(SUM(r.amount), 0))
    ORDER BY m.id LIMIT 200`
  return baris.map((m): Pengambilan => ({ id: m.id, shiftId: m.shift_id, at: m.at, amount: Number(m.amount), reason: m.reason, takenByName: m.taken_by_name, kembali: Number(m.kembali), sisa: Number(m.amount) - Number(m.kembali) }))
}

// Isi slip cetak pengambilan atau pengembalian uang laci (butir 167). Hanya untuk yang boleh melihat shift-nya.
export async function ambilSlipLaci(db: DbAtauTx, aktor: Aktor, id: number) {
  const m = await db.shiftCashMove.findUnique({
    where: { id },
    include: {
      shift: { select: { id: true, userId: true, user: { select: { name: true } }, location: { select: { name: true } } } },
      returnOf: { select: { id: true, at: true, amount: true, takenByName: true, reason: true } },
      returns: { select: { amount: true } },
    },
  })
  if (!m || (m.shift.userId !== aktor.id && !lihatSemuaKasir(aktor))) return null
  const pencatat = m.createdBy ? await db.appUser.findUnique({ where: { id: m.createdBy }, select: { name: true } }) : null
  let sisaAsal: number | null = null
  if (m.returnOf) {
    const semua = await db.shiftCashMove.aggregate({ where: { returnOfId: m.returnOf.id, id: { lte: m.id } }, _sum: { amount: true } })
    sisaAsal = Number(m.returnOf.amount) - Number(semua._sum.amount ?? 0)
  }
  return { ...m, pencatat: pencatat?.name ?? null, sudahKembali: m.returns.reduce((n, r) => n + Number(r.amount), 0), sisaAsal }
}

// Pilihan "Diambil oleh": pengguna aktif, urut nama.
export const pilihanPengambil = (db: DbAtauTx) => db.appUser.findMany({ where: { active: true }, orderBy: { name: 'asc' }, select: { id: true, name: true }, take: 200 })

// Uang tunai penjualan, kas masuk, dan kas keluar satu shift. Penjualan void tidak dihitung.
export async function angkaKasShift(db: DbAtauTx, shiftId: number) {
  const [tunai, gerak] = await Promise.all([
    db.salePayment.aggregate({ _sum: { amount: true }, where: { sale: { shiftId, status: 'Selesai' }, paymentMethod: { kind: 'tunai' } } }),
    db.shiftCashMove.groupBy({ by: ['kind'], _sum: { amount: true }, where: { shiftId } }),
  ])
  const dari = (jenis: string) => Number(gerak.find((g) => g.kind === jenis)?._sum.amount ?? 0)
  return { tunai: Number(tunai._sum.amount ?? 0), masuk: dari('masuk'), keluar: dari('keluar') }
}

export async function tutupShift(db: Db, k: Konteks, aktor: Aktor, shiftId: number, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.shift', 'U')
  const d = skemaTutup.parse(masukan)
  // Serah terima (butir 168): penerima dan PIN-nya diperiksa sebelum transaksi, supaya percobaan PIN salah tetap
  // tercatat. Penolakan di sini tidak bergantung pada selisih, jadi hitung buta tetap utuh.
  let penerima: { id: number; name: string; username: string } | null = null
  if (d.serah) {
    const awal = await db.shift.findUnique({ where: { id: shiftId }, select: { userId: true, status: true } })
    if (!awal) throw new GalatAturan('Shift tidak ditemukan.')
    pastikanPemilik(aktor, awal)
    if (awal.status !== 'Buka') throw new GalatAturan('Shift ini sudah ditutup.')
    const idPenerima = d.serah.penerimaId
    penerima = await periksaPenerimaShift(db, { userId: idPenerima, pin: d.serah.pin, ip: k.ip, userAgent: k.userAgent }, awal.userId, () => pastikanBisaTerima(db, idPenerima))
  }
  return db.$transaction(async (tx) => {
    const s = await kunciShift(tx, shiftId)
    if (!s) throw new GalatAturan('Shift tidak ditemukan.')
    pastikanPemilik(aktor, s)
    if (s.status !== 'Buka') throw new GalatAturan('Shift ini sudah ditutup.')
    const a = await angkaKasShift(tx, shiftId)
    const harus = kasSeharusnya(Number(s.openCash), a.tunai, a.masuk, a.keluar)
    const selisih = d.kas - harus
    // Hitung buta (butir 17): tutup selalu berhasil dengan kas dihitung yang dikirim. Selisih tanpa alasan hanya
    // menandai shift, dan kasir mengisi alasannya sesudah melihat selisih di rincian shift (KONTRAK 11 butir 121).
    const reasonMissing = selisih !== 0 && d.catatan === ''
    const baru = await tx.shift.update({
      where: { id: shiftId },
      data: {
        closedAt: new Date(),
        closedBy: aktor.id,
        expectedCash: BigInt(harus),
        countedCash: BigInt(d.kas),
        cashDiff: BigInt(selisih),
        denominationsJson: (d.lembar ?? undefined) as Prisma.InputJsonValue | undefined,
        note: d.catatan,
        diffLimit: null,
        reasonMissing,
        status: 'Tutup',
      },
    })
    // tahap 5B: selisih kas dijurnal saat shift ditutup (RANCANGAN 6.1).
    const jurnal = await jurnalSelisihShift(tx, shiftId, aktor.id)
    const serah = penerima && d.serah ? await serahkanShift(tx, k, { asal: s, kas: d.kas, diserahkan: d.serah.diserahkan, penerima, oleh: aktor.id }) : null
    await catatAudit(tx, k, {
      action: 'shift.tutup',
      docType: 'shift',
      docId: shiftId,
      summary: `Menutup shift #${shiftId} ${s.user.name}: seharusnya ${rupiah(harus)}, dihitung ${rupiah(d.kas)}, selisih ${selisih < 0 ? '-' : selisih > 0 ? '+' : ''}${rupiah(Math.abs(selisih))}${selisih === 0 ? '' : d.catatan ? `, alasan: ${d.catatan}` : ', alasan belum diisi'}${serah ? `, diserahkan ke ${penerima!.name} (shift #${serah.toShiftId})` : ''}`,
      before: { status: s.status },
      after: { status: 'Tutup', expectedCash: harus, countedCash: d.kas, cashDiff: selisih, denominations: d.lembar, note: d.catatan, reasonMissing, ...a, jurnal: jurnal?.no ?? null, serahTerima: serah ? { id: serah.id, keShift: serah.toShiftId, penerima: penerima!.id, diserahkan: d.serah!.diserahkan } : null },
    })
    return baru
  })
}

// Penerima tidak boleh sedang punya shift terbuka atau shift berselisih tanpa alasan (aturan buka shift, butir 19 dan
// 121). Diperiksa sebelum PIN supaya PIN tidak terpakai sia-sia, lalu diperiksa lagi di dalam transaksi.
async function pastikanBisaTerima(db: DbAtauTx, userId: number) {
  const u = await db.appUser.findUnique({ where: { id: userId }, select: { name: true } })
  if (!u) return
  if (await shiftTerbuka(db, userId)) throw new GalatAturan(`${u.name} masih punya shift terbuka. Tutup dulu shift itu, atau pilih kasir lain.`, 'penerimaId')
  const tanpa = await shiftTanpaAlasan(db, userId)
  if (tanpa) throw new GalatAturan(`${u.name} belum mengisi alasan selisih shift #${tanpa.id}, jadi belum bisa menerima shift.`, 'penerimaId')
}

// Membuka shift penerima di laci (lokasi) yang sama dengan modal = uang yang diserahkan, lalu mencatat serah terimanya
// (butir 168). Dipanggil di transaksi tutup shift sesudah shift asal ditutup.
async function serahkanShift(tx: Tx, k: Konteks, x: { asal: { id: number; locationId: number; userId: number; user: { name: string } }; kas: number; diserahkan: number; penerima: { id: number; name: string }; oleh: number }) {
  await tx.$queryRaw`SELECT id FROM app_user WHERE id = ${x.penerima.id} FOR UPDATE`
  await pastikanBisaTerima(tx, x.penerima.id)
  const ke = await tx.shift.create({ data: { userId: x.penerima.id, locationId: x.asal.locationId, openCash: BigInt(x.diserahkan) } })
  const disisihkan = x.kas - x.diserahkan
  const h = await tx.shiftHandover.create({
    data: { fromShiftId: x.asal.id, toShiftId: ke.id, countedCash: BigInt(x.kas), handedCash: BigInt(x.diserahkan), keptCash: BigInt(disisihkan), giverId: x.oleh, receiverId: x.penerima.id },
  })
  await catatAudit(tx, k, {
    action: 'shift.buka',
    docType: 'shift',
    docId: ke.id,
    summary: `Membuka shift #${ke.id} ${x.penerima.name} lewat serah terima dari shift #${x.asal.id} dengan modal ${rupiah(x.diserahkan)}, dikonfirmasi PIN penerima`,
    after: { openCash: ke.openCash, locationId: ke.locationId, status: ke.status, userId: x.penerima.id, dariShift: x.asal.id },
  })
  await catatAudit(tx, k, {
    action: 'shift.serah_terima',
    docType: 'shift_handover',
    docId: h.id,
    summary: `Serah terima shift #${x.asal.id} ${x.asal.user.name} ke ${x.penerima.name} (shift #${ke.id}): kas dihitung ${rupiah(x.kas)}, diserahkan ${rupiah(x.diserahkan)}, disisihkan untuk setoran ${rupiah(disisihkan)}`,
    after: { fromShiftId: x.asal.id, toShiftId: ke.id, countedCash: x.kas, handedCash: x.diserahkan, keptCash: disisihkan, giverId: x.oleh, receiverId: x.penerima.id },
  })
  return h
}

// Alasan selisih diisi sesudah shift ditutup (tahap 6C): oleh kasir pemilik shift, atau oleh pemegang Lihat laporan
// penjualan (Owner dan Admin). Hanya untuk shift yang ditandai belum beralasan; angka shift dan jurnal tidak berubah.
export async function isiAlasanSelisih(db: Db, k: Konteks, aktor: Aktor, shiftId: number, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.shift', 'U')
  const d = skemaAlasan.parse(masukan)
  return db.$transaction(async (tx) => {
    const s = await kunciShift(tx, shiftId)
    if (!s) throw new GalatAturan('Shift tidak ditemukan.')
    pastikanPemilik(aktor, s)
    if (!s.reasonMissing) throw new GalatAturan('Shift ini tidak sedang menunggu alasan selisih.')
    const baru = await tx.shift.update({ where: { id: shiftId }, data: { note: d.alasan, reasonMissing: false } })
    await catatAudit(tx, k, {
      action: 'shift.alasan_selisih',
      docType: 'shift',
      docId: shiftId,
      summary: `Mengisi alasan selisih ${rupiah(Number(s.cashDiff ?? 0))} shift #${shiftId} ${s.user.name}: ${d.alasan}`,
      before: { note: s.note, reasonMissing: true },
      after: { note: d.alasan, reasonMissing: false },
    })
    return baru
  })
}

// Hanya untuk shift lama yang ditutup sebelum tahap 6C dan masih berstatus "Perlu persetujuan" (KONTRAK 11 butir 121).
export async function setujuiShift(db: Db, k: Konteks, aktor: Aktor, shiftId: number, masukan: unknown) {
  pastikanIzin(aktor, 'kasir.shift', 'S')
  const d = skemaSetujui.parse(masukan)
  return db.$transaction(async (tx) => {
    const s = await kunciShift(tx, shiftId)
    if (!s) throw new GalatAturan('Shift tidak ditemukan.')
    if (s.status !== 'PerluPersetujuan') throw new GalatAturan('Shift ini tidak sedang menunggu persetujuan.')
    const baru = await tx.shift.update({ where: { id: shiftId }, data: { status: 'Tutup', approvedBy: aktor.id, approvedAt: new Date(), approvalNote: d.catatan } })
    await catatAudit(tx, k, {
      action: 'shift.setujui',
      docType: 'shift',
      docId: shiftId,
      summary: `Menyetujui selisih kas ${rupiah(Number(s.cashDiff ?? 0))} shift #${shiftId} ${s.user.name}: ${d.catatan}`,
      before: { status: s.status },
      after: { status: 'Tutup', approvalNote: d.catatan },
    })
    return baru
  })
}

export const PER_HALAMAN_SHIFT = 50
export const STATUS_SHIFT = { Buka: 'Buka', Tutup: 'Ditutup', PerluPersetujuan: 'Perlu persetujuan' } as const
export type SaringShift = { dari?: string; sampai?: string; status?: string; kasir?: string; hal?: string }

const tanggalSah = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined)

export async function daftarShift(db: Db, aktor: Aktor, s: SaringShift) {
  const hal = Math.max(1, Math.min(1000, Number(s.hal) || 1))
  const dari = tanggalSah(s.dari)
  const sampai = tanggalSah(s.sampai)
  const where: Prisma.ShiftWhereInput = {}
  if (dari || sampai) where.openedAt = { ...(dari ? { gte: awalHari(dari) } : {}), ...(sampai ? { lte: akhirHari(sampai) } : {}) }
  if (s.status && s.status in STATUS_SHIFT) where.status = s.status as keyof typeof STATUS_SHIFT
  if (!lihatSemuaKasir(aktor)) where.userId = aktor.id
  else if (Number(s.kasir) > 0) where.userId = Number(s.kasir)
  const [baris, total] = await Promise.all([
    db.shift.findMany({ where, orderBy: { id: 'desc' }, skip: (hal - 1) * PER_HALAMAN_SHIFT, take: PER_HALAMAN_SHIFT, include: { user: { select: { name: true } }, location: { select: { name: true } }, _count: { select: { sales: { where: { status: 'Selesai' } } } } } }),
    db.shift.count({ where }),
  ])
  return { baris, total, hal, jumlahHal: Math.max(1, Math.ceil(total / PER_HALAMAN_SHIFT)) }
}

export async function ambilShift(db: Db, aktor: Aktor, id: number) {
  const s = await db.shift.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, username: true } },
      approver: { select: { name: true } },
      location: { select: { name: true } },
      shiftCashMoves: { orderBy: { id: 'asc' } },
      // Serah terima (butir 168): ke shift berikutnya dan dari shift sebelumnya.
      handoverOut: { include: { toShift: { select: { id: true, userId: true, user: { select: { name: true } } } } } },
      handoverIn: { include: { fromShift: { select: { id: true, userId: true, user: { select: { name: true } } } } } },
    },
  })
  if (!s || (s.userId !== aktor.id && !lihatSemuaKasir(aktor))) return null
  return s
}

// Rekap per metode bayar untuk shift yang sudah ditutup (dipakai rincian dan layar sesudah tutup).
export async function rekapMetode(db: DbAtauTx, shiftId: number) {
  const [per, jumlah] = await Promise.all([
    db.salePayment.groupBy({ by: ['paymentMethodId'], _sum: { amount: true }, _count: { _all: true }, where: { sale: { shiftId, status: 'Selesai' } } }),
    db.sale.groupBy({ by: ['status'], _count: { _all: true }, _sum: { total: true, rounding: true }, where: { shiftId } }),
  ])
  const metode = await db.paymentMethod.findMany({ where: { id: { in: per.map((p) => p.paymentMethodId) } } })
  return {
    metode: per.map((p) => ({ nama: metode.find((m) => m.id === p.paymentMethodId)?.name ?? `#${p.paymentMethodId}`, n: p._count._all, total: Number(p._sum.amount ?? 0) })),
    selesai: jumlah.find((j) => j.status === 'Selesai')?._count._all ?? 0,
    void: jumlah.find((j) => j.status === 'Void')?._count._all ?? 0,
    omzet: Number(jumlah.find((j) => j.status === 'Selesai')?._sum.total ?? 0),
    // Pembulatan tunai (KONTRAK 11 butir 155): jumlah per metode = omzet + pembulatan.
    pembulatan: Number(jumlah.find((j) => j.status === 'Selesai')?._sum.rounding ?? 0),
  }
}
