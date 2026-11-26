import type { Metadata } from 'next'
import { RingkasLaporan, TabelLaporan } from '@/components/laporan'
import { KepalaHalaman } from '@/components/umum'
import { db } from '@/lib/db'
import { rupiah } from '@/lib/hitung-kasir'
import { wajibIzin } from '@/lib/izin'
import { saklarNyala } from '@/lib/izin-inti'
import { KELOMPOK_WASTE, laporanWaste, tabelWaste, type SaringWaste } from '@/lib/stok/waste'

export const metadata: Metadata = { title: 'Laporan Waste Menu' }

// Laporan waste per hari atau per menu (KONTRAK 11 butir 167). Waste yang dibatalkan tidak ikut.
export default async function LaporanWaste({ searchParams }: { searchParams: Promise<SaringWaste> }) {
  const p = await wajibIzin('stok.waste', 'L')
  const s = await searchParams
  const d = await laporanWaste(db, s)
  const nilai = saklarNyala(p, 'stok.lihat_nilai')
  const csv = new URLSearchParams({ dari: d.rentang.dari, sampai: d.rentang.sampai, kelompok: d.kelompok })
  return (
    <>
      <KepalaHalaman judul="Laporan Waste Menu" keterangan={`Waste yang berlaku ${d.rentang.dari} sampai ${d.rentang.sampai}. Waste yang dibatalkan tidak ikut.`} />
      <form className="saring lap-saring" method="get" role="search" aria-label="Saring laporan waste">
        <div className="kolom">
          <label htmlFor="s-dari">Dari tanggal</label>
          <input id="s-dari" name="dari" type="date" defaultValue={d.rentang.dari} />
        </div>
        <div className="kolom">
          <label htmlFor="s-sampai">Sampai tanggal</label>
          <input id="s-sampai" name="sampai" type="date" defaultValue={d.rentang.sampai} />
        </div>
        <div className="kolom">
          <label htmlFor="s-kelompok">Kelompok</label>
          <select id="s-kelompok" name="kelompok" defaultValue={d.kelompok}>
            {Object.entries(KELOMPOK_WASTE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="saring-tombol">
          <button type="submit" className="btn sekunder">
            Tampilkan
          </button>
          <a href={`/waste/unduh?${csv.toString()}`} className="lap-unduh" download>
            Unduh CSV
          </a>
        </div>
      </form>
      {d.rentang.catatan ? <p className="lap-catatan">{d.rentang.catatan}</p> : null}
      <RingkasLaporan
        isi={[
          { label: 'Catatan waste', nilai: d.jumlah.n.toLocaleString('id-ID') },
          { label: 'Porsi', nilai: d.jumlah.qty.toLocaleString('id-ID') },
          ...(nilai ? [{ label: 'Nilai bahan', nilai: rupiah(d.jumlah.nilai), catatan: 'Masuk akun beban waste' }] : []),
        ]}
      />
      <TabelLaporan tabel={tabelWaste(d, { nilai })} judul={`Waste ${KELOMPOK_WASTE[d.kelompok].toLowerCase()}`} kunci={(b) => b.kunci} kosong="Tidak ada waste pada rentang ini." />
    </>
  )
}
