import type { Metadata } from 'next'
import { RingkasLaporan, TabelLaporan } from '@/components/laporan'
import { KepalaHalaman } from '@/components/umum'
import { db } from '@/lib/db'
import { rupiah } from '@/lib/hitung-kasir'
import { wajibIzin } from '@/lib/izin'
import { punyaIzin } from '@/lib/izin-inti'
import { BATAS_HARI_POSISI, posisiKas, tabelHarianPosisi, tabelRingkasPosisi, type BarisPosisi } from '@/lib/posisi-kas'

export const metadata: Metadata = { title: 'Posisi Kas dan Bank' }

type Saring = { dari?: string; sampai?: string }

// Posisi Kas dan Bank harian (KONTRAK 11 butir 166), padanan saldo awal dan Sisa per dana di sheet PENGELUARAN.
export default async function PosisiKas({ searchParams }: { searchParams: Promise<Saring> }) {
  const p = await wajibIzin('kas.posisi', 'L')
  const s = await searchParams
  const d = await posisiKas(db, s)
  const r = d.rentang
  const bb = punyaIzin(p.izin, 'akun.buku_besar', 'L') ? (b: BarisPosisi) => `/buku-besar?akun=${b.akunId}&dari=${r.dari}&sampai=${r.sampai}` : undefined
  const satuHari = r.dari === r.sampai
  const csv = new URLSearchParams({ dari: r.dari, sampai: r.sampai })
  return (
    <>
      <KepalaHalaman
        judul="Posisi Kas dan Bank"
        keterangan={`Saldo awal, uang masuk, uang keluar, dan saldo akhir tiap kas dan rekening ${satuHari ? `tanggal ${r.dari}` : `${r.dari} sampai ${r.sampai}`}, dari jurnal yang sudah berlaku.`}
      />
      <form className="saring lap-saring" method="get" role="search" aria-label="Saring posisi kas dan bank">
        <div className="kolom">
          <label htmlFor="s-dari">Dari tanggal</label>
          <input id="s-dari" name="dari" type="date" defaultValue={r.dari} />
        </div>
        <div className="kolom">
          <label htmlFor="s-sampai">Sampai tanggal</label>
          <input id="s-sampai" name="sampai" type="date" defaultValue={r.sampai} />
        </div>
        <div className="saring-tombol">
          <button type="submit" className="btn sekunder">
            Tampilkan
          </button>
          <a href={`/posisi-kas/unduh?${csv.toString()}`} className="lap-unduh" download>
            Unduh CSV
          </a>
        </div>
      </form>
      {r.catatan ? <p className="lap-catatan">{r.catatan}</p> : null}
      <RingkasLaporan
        isi={[
          { label: 'Saldo awal', nilai: rupiah(d.jumlah.awal), catatan: `Semua kas dan rekening, awal ${r.dari}` },
          { label: 'Masuk', nilai: rupiah(d.jumlah.masuk) },
          { label: 'Keluar', nilai: rupiah(d.jumlah.keluar) },
          { label: 'Saldo akhir', nilai: rupiah(d.jumlah.akhir), catatan: `Akhir ${r.sampai}` },
        ]}
      />
      <h2 className="judul-bagian">{satuHari ? `Posisi ${r.dari}` : 'Ringkasan rentang'}</h2>
      <TabelLaporan tabel={tabelRingkasPosisi(d, bb)} judul="Posisi per kas dan rekening" kunci={(b) => b.kunci} kosong="Belum ada akun berbendera kas atau bank." />
      {!satuHari ? (
        <>
          <h2 className="judul-bagian">Per hari</h2>
          <TabelLaporan tabel={tabelHarianPosisi(d, bb)} judul="Posisi per hari" kunci={(b) => `${b.tanggal}|${b.kunci}`} kosong="Tidak ada data." />
        </>
      ) : null}
      <p className="redup kecil">
        Dana adalah akun berbendera kas atau bank di Bagan Akun, dipecah per rekening bila jurnalnya menyebut rekening. Kas Laci tidak memuat modal awal laci, karena modal tetap di laci dan tidak dijurnal. Rentang paling panjang {BATAS_HARI_POSISI} hari.
      </p>
    </>
  )
}
