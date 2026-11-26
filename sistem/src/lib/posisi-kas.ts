// Posisi Kas dan Bank harian (KONTRAK 11 butir 164): saldo awal, masuk, keluar, dan saldo akhir per dana untuk tiap hari
// di rentang, dibaca dari journal_line jurnal yang sudah berlaku. Padanan baris saldo awal dan Sisa per seksi di sheet
// PENGELUARAN dan saldo berjalan di Buku Kas dan Bank. Tanpa impor Next.
//
// Dana = akun berbendera kas atau bank (account.is_cash_bank) yang bisa diposting, dipecah per rekening bila baris
// jurnalnya membawa bank_account_id. Dompet kas tambahan (Petty Cash, Modal Kas) cukup dibuat sebagai akun berbendera
// kas atau bank di Bagan Akun, lalu otomatis tampil di sini tanpa perubahan kode.
import type { DbAtauTx } from './db'
import type { Kolom, Tabel } from './laporan-kolom'
import { namaRekening } from './rekening'
import { tanggalIso } from './waktu'

export const BATAS_HARI_POSISI = 31
const tglSah = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s ? s : undefined)
const tgl = (iso: string) => new Date(`${iso}T00:00:00Z`)
const geser = (iso: string, hari: number) => new Date(tgl(iso).getTime() + hari * 86_400_000).toISOString().slice(0, 10)
const N = (v: unknown) => Number(v ?? 0)

// Rentang bawaan hari ini saja (WIB), paling panjang 31 hari.
export function rentangPosisi(s: { dari?: string; sampai?: string }, hariIni = tanggalIso(new Date())) {
  let sampai = tglSah(s.sampai) ?? hariIni
  let dari = tglSah(s.dari) ?? sampai
  if (dari > sampai) [dari, sampai] = [sampai, dari]
  let catatan: string | undefined
  if (geser(dari, BATAS_HARI_POSISI - 1) < sampai) {
    dari = geser(sampai, -(BATAS_HARI_POSISI - 1))
    catatan = `Rentang paling panjang ${BATAS_HARI_POSISI} hari, jadi dimulai dari ${dari}.`
  }
  return { dari, sampai, catatan }
}

export type Dana = { kunci: string; akunId: number; kode: string; namaAkun: string; rekeningId: number | null; nama: string }
export type BarisPosisi = Dana & { tanggal: string; awal: number; masuk: number; keluar: number; akhir: number }

type BarisMutasi = { account_id: number; bank_account_id: number | null; tanggal: Date | null; awal: bigint; masuk: bigint; keluar: bigint }

export async function posisiKas(db: DbAtauTx, s: { dari?: string; sampai?: string }) {
  const r = rentangPosisi(s)
  const [akun, mutasi] = await Promise.all([
    db.account.findMany({ where: { isCashBank: true, isPostable: true }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true, active: true } }),
    // Saldo sebelum rentang (tanggal null) dan debit serta kredit per hari di dalam rentang, per akun dan rekening.
    db.$queryRaw<BarisMutasi[]>`
      SELECT l.account_id, l.bank_account_id, CASE WHEN j.date < ${tgl(r.dari)} THEN NULL ELSE j.date END AS tanggal,
        COALESCE(SUM(l.debit - l.credit) FILTER (WHERE j.date < ${tgl(r.dari)}), 0)::bigint AS awal,
        COALESCE(SUM(l.debit) FILTER (WHERE j.date >= ${tgl(r.dari)}), 0)::bigint AS masuk,
        COALESCE(SUM(l.credit) FILTER (WHERE j.date >= ${tgl(r.dari)}), 0)::bigint AS keluar
      FROM journal_line l JOIN journal j ON j.id = l.journal_id JOIN account a ON a.id = l.account_id
      WHERE j.posted_at IS NOT NULL AND j.date <= ${tgl(r.sampai)} AND a.is_cash_bank AND a.is_postable
      GROUP BY 1, 2, 3`,
  ])
  const rekeningIds = [...new Set(mutasi.map((m) => m.bank_account_id).filter((x): x is number => x !== null))]
  const rekening = new Map((rekeningIds.length ? await db.bankAccount.findMany({ where: { id: { in: rekeningIds } } }) : []).map((b) => [b.id, b]))
  const perAkun = new Map(akun.map((a) => [a.id, a]))
  const kunci = (akunId: number, rek: number | null) => `${akunId}:${rek ?? ''}`

  // Daftar dana: tiap akun aktif selalu tampil (walau 0), ditambah pasangan akun dan rekening yang punya mutasi.
  const dana = new Map<string, Dana>()
  const tambahDana = (akunId: number, rek: number | null) => {
    const a = perAkun.get(akunId)
    if (!a || dana.has(kunci(akunId, rek))) return
    const b = rek === null ? null : rekening.get(rek)
    dana.set(kunci(akunId, rek), { kunci: kunci(akunId, rek), akunId, kode: a.code, namaAkun: a.name, rekeningId: rek, nama: b ? namaRekening(b) : a.name })
  }
  for (const m of mutasi) tambahDana(m.account_id, m.bank_account_id)
  for (const a of akun) if (a.active && ![...dana.values()].some((d) => d.akunId === a.id)) tambahDana(a.id, null)
  const urut = [...dana.values()].sort((x, y) => x.kode.localeCompare(y.kode, 'id', { numeric: true }) || (x.rekeningId ?? 0) - (y.rekeningId ?? 0))

  const awal = new Map<string, number>()
  const harian = new Map<string, { masuk: number; keluar: number }>()
  for (const m of mutasi) {
    const k = kunci(m.account_id, m.bank_account_id)
    if (m.tanggal === null) awal.set(k, (awal.get(k) ?? 0) + N(m.awal))
    else harian.set(`${k}|${m.tanggal.toISOString().slice(0, 10)}`, { masuk: N(m.masuk), keluar: N(m.keluar) })
  }

  // Saldo berjalan per hari: saldo akhir hari ini = saldo awal hari berikutnya. Saldo bertanda saldo normal aset.
  const hari: { tanggal: string; baris: BarisPosisi[]; jumlah: Omit<BarisPosisi, keyof Dana> }[] = []
  const jalan = new Map(urut.map((d) => [d.kunci, awal.get(d.kunci) ?? 0]))
  for (let t = r.dari; t <= r.sampai; t = geser(t, 1)) {
    const baris = urut.map((d): BarisPosisi => {
      const m = harian.get(`${d.kunci}|${t}`) ?? { masuk: 0, keluar: 0 }
      const a = jalan.get(d.kunci) ?? 0
      const akhir = a + m.masuk - m.keluar
      jalan.set(d.kunci, akhir)
      return { ...d, tanggal: t, awal: a, masuk: m.masuk, keluar: m.keluar, akhir }
    })
    const jumlah = baris.reduce((x, b) => ({ tanggal: t, awal: x.awal + b.awal, masuk: x.masuk + b.masuk, keluar: x.keluar + b.keluar, akhir: x.akhir + b.akhir }), { tanggal: t, awal: 0, masuk: 0, keluar: 0, akhir: 0 })
    hari.push({ tanggal: t, baris, jumlah })
  }
  // Ringkasan seluruh rentang: saldo awal hari pertama, jumlah masuk dan keluar, saldo akhir hari terakhir.
  const ringkas = urut.map((d): BarisPosisi => {
    const semua = hari.map((h) => h.baris.find((b) => b.kunci === d.kunci)!)
    return { ...d, tanggal: `${r.dari}..${r.sampai}`, awal: semua[0].awal, masuk: semua.reduce((n, b) => n + b.masuk, 0), keluar: semua.reduce((n, b) => n + b.keluar, 0), akhir: semua.at(-1)!.akhir }
  })
  const jumlah = ringkas.reduce((x, b) => ({ awal: x.awal + b.awal, masuk: x.masuk + b.masuk, keluar: x.keluar + b.keluar, akhir: x.akhir + b.akhir }), { awal: 0, masuk: 0, keluar: 0, akhir: 0 })
  return { rentang: r, dana: urut, hari, ringkas, jumlah }
}

// --- Kolom tabel halaman dan CSV ---

type DataPosisi = Awaited<ReturnType<typeof posisiKas>>
const kolomAngka: Kolom<BarisPosisi>[] = [
  { h: 'Saldo awal', v: (b) => b.awal, jenis: 'uang' },
  { h: 'Masuk', v: (b) => b.masuk, jenis: 'uang' },
  { h: 'Keluar', v: (b) => b.keluar, jenis: 'uang' },
  { h: 'Saldo akhir', v: (b) => b.akhir, jenis: 'uang' },
]
const kolomDana = (bukuBesar?: (b: BarisPosisi) => string | null): Kolom<BarisPosisi>[] => [
  { h: 'Dana', v: (b) => b.nama, href: bukuBesar },
  { h: 'Akun', v: (b) => (b.kode ? `${b.kode} ${b.namaAkun}` : '') },
]

// Ringkasan rentang per dana dengan baris jumlah. bukuBesar: alamat Buku Besar akun itu, bila boleh dilihat.
export function tabelRingkasPosisi(d: DataPosisi, bukuBesar?: (b: BarisPosisi) => string | null): Tabel<BarisPosisi> {
  const jumlah: BarisPosisi = { kunci: 'jumlah', akunId: 0, kode: '', namaAkun: '', rekeningId: null, nama: 'Jumlah', tanggal: '', ...d.jumlah }
  return { kolom: [...kolomDana(bukuBesar), ...kolomAngka], baris: d.ringkas, jumlah }
}

// Satu baris per hari per dana, seperti buku kas harian. Dipakai tabel per hari dan CSV.
export function tabelHarianPosisi(d: DataPosisi, bukuBesar?: (b: BarisPosisi) => string | null): Tabel<BarisPosisi> {
  return { kolom: [{ h: 'Tanggal', v: (b) => b.tanggal }, ...kolomDana(bukuBesar), ...kolomAngka], baris: d.hari.flatMap((h) => h.baris) }
}
