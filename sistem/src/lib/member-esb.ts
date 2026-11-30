// Menyiapkan tingkat member sesuai promo ESB "Membership GreenBox" (tugas 015, KONTRAK 11 butir 190): satu tingkat
// berpotongan Rp 5.000 per transaksi, dan tiga tingkat Greenbox Key bawaan dinonaktifkan tanpa dihapus.
import { GalatAturan } from './aksi'
import type { Konteks } from './audit'
import type { Db, DbAtauTx, Tx } from './db'
import { labelPotonganMember, rupiah } from './hitung-kasir'
import { TINGKAT_BAWAAN } from './impor-menu'
import { buatTingkatTx, potonganTingkat, skemaTingkat, ubahStatusTingkatTx, ubahTingkatTx } from './member'

export const TINGKAT_ESB = { name: 'Membership Greenbox', minVisits: '0', discountKind: 'rupiah', discountAmount: '5000', minSubtotal: '1000' }

const KONTEKS: Konteks = { userId: null, actorName: 'member:esb', ip: 'lokal', userAgent: 'member-esb' }

type Langkah = { teks: string; jalankan: (tx: Tx, k: Konteks) => Promise<unknown> }

// Rencana dari isi basis data sekarang. Kalau galat tidak kosong, tidak boleh ada yang ditulis. Penonaktifan berjalan
// lebih dulu karena tingkat aktif tidak boleh punya syarat kunjungan yang sama.
export async function rencanaMemberEsb(db: DbAtauTx): Promise<{ galat: string[]; langkah: Langkah[] }> {
  const sama = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const [jumlahMember, tingkat] = await Promise.all([db.member.count(), db.memberTier.findMany({ orderBy: { id: 'asc' } })])
  const lama = tingkat.filter((t) => TINGKAT_BAWAAN.some((b) => sama(b.name, t.name)))
  const ada = tingkat.find((t) => sama(t.name, TINGKAT_ESB.name))
  const asing = tingkat.filter((t) => t.active && t !== ada && !lama.includes(t))
  const galat = [
    ...(jumlahMember ? [`Sudah ada ${jumlahMember} member. Skrip ini hanya untuk basis data tanpa member.`] : []),
    ...(asing.length ? [`Ada tingkat aktif lain: ${asing.map((t) => t.name).join(', ')}. Periksa dulu di halaman Tingkat.`] : []),
  ]
  if (galat.length) return { galat, langkah: [] }

  // Keterangan (perk) yang sudah diisi Owner dipertahankan.
  const isi = skemaTingkat.parse({ ...TINGKAT_ESB, perk: ada?.perk ?? '' })
  const nilai = `syarat ${isi.minVisits} kunjungan, ${labelPotonganMember(potonganTingkat(isi))}, belanja minimum ${rupiah(isi.minSubtotal)}`
  const langkah: Langkah[] = lama.filter((t) => t.active).map((t) => ({ teks: `Nonaktifkan ${t.name}`, jalankan: (tx, k) => ubahStatusTingkatTx(tx, k, t.id, false) }))
  if (!ada) langkah.push({ teks: `Buat ${isi.name}: ${nilai}`, jalankan: (tx, k) => buatTingkatTx(tx, k, isi) })
  else {
    const p = potonganTingkat(ada)
    if (ada.name !== isi.name || ada.minVisits !== isi.minVisits || p.persen !== 0 || ada.discountAmount !== isi.discountAmount || ada.minSubtotal !== isi.minSubtotal) {
      langkah.push({ teks: `Ubah ${ada.name} menjadi ${isi.name}: ${nilai}`, jalankan: (tx, k) => ubahTingkatTx(tx, k, ada.id, isi) })
    }
    if (!ada.active) langkah.push({ teks: `Aktifkan ${isi.name}`, jalankan: (tx, k) => ubahStatusTingkatTx(tx, k, ada.id, true) })
  }
  return { galat, langkah }
}

// Menjalankan rencana dalam satu transaksi. Tabel dikunci dulu, lalu rencananya dibaca ulang, jadi member atau tingkat yang
// dibuat di saat yang sama tidak lolos dari pemeriksaan. Hasilnya langkah yang dijalankan.
export async function terapkanMemberEsb(db: Db, k: Konteks = KONTEKS): Promise<string[]> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE member_tier, member IN SHARE ROW EXCLUSIVE MODE`
    const { galat, langkah } = await rencanaMemberEsb(tx)
    if (galat.length) throw new GalatAturan(galat.join(' '))
    for (const l of langkah) await l.jalankan(tx, k)
    return langkah.map((l) => l.teks)
  })
}
