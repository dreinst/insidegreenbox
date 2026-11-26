import type { Metadata } from 'next'
import Link from 'next/link'
import { LencanaStatus } from '@/components/stok'
import { Halaman, KepalaHalaman, PesanFlash } from '@/components/umum'
import { db } from '@/lib/db'
import { rupiah } from '@/lib/hitung-kasir'
import { wajibIzin } from '@/lib/izin'
import { punyaIzin, saklarNyala } from '@/lib/izin-inti'
import { lokasiKasir } from '@/lib/shift'
import { daftarWaste, SARAN_ALASAN_WASTE, type SaringWaste } from '@/lib/stok/waste'
import { formatWaktu } from '@/lib/waktu'
import { catatWasteAksi } from './aksi'
import { FormWaste } from './form'
import '@/components/kasir.css'

export const metadata: Metadata = { title: 'Waste Menu' }

// Waste Menu (KONTRAK 11 butir 167), padanan tabel Menu Waste/Boros di Form Penjualan.
export default async function HalamanWaste({ searchParams }: { searchParams: Promise<SaringWaste & { pesan?: string }> }) {
  const p = await wajibIzin('stok.waste', 'L')
  const s = await searchParams
  const bolehCatat = punyaIzin(p.izin, 'stok.waste', 'T')
  const nilai = saklarNyala(p, 'stok.lihat_nilai')
  const [d, menu, lokasi, awal] = await Promise.all([
    daftarWaste(db, s),
    bolehCatat ? db.menuItem.findMany({ where: { active: true, categoryRef: { active: true } }, orderBy: [{ category: 'asc' }, { sort: 'asc' }, { name: 'asc' }], select: { id: true, name: true, bomId: true }, take: 500 }) : [],
    bolehCatat ? db.location.findMany({ where: { active: true }, orderBy: { id: 'asc' }, select: { id: true, name: true } }) : [],
    bolehCatat ? lokasiKasir(db, p.id) : null,
  ])
  return (
    <>
      <KepalaHalaman judul="Waste Menu" keterangan="Menu yang dibuang atau rusak. Bahan resepnya langsung dikurangi dari stok dan nilainya masuk beban waste." />
      <PesanFlash kode={s.pesan} />
      {bolehCatat ? (
        <section className="kartu sorot" aria-labelledby="j-catat">
          <h2 id="j-catat">Catat waste</h2>
          <FormWaste
            aksi={catatWasteAksi}
            menu={menu.map((m) => ({ nilai: String(m.id), label: `${m.name}${m.bomId ? '' : ' (tanpa resep)'}` }))}
            lokasi={lokasi.map((l) => ({ nilai: String(l.id), label: l.name }))}
            lokasiAwal={awal ? String(awal.id) : ''}
            saran={SARAN_ALASAN_WASTE}
          />
          <p className="redup kecil">
            Barang pecah atau rusak yang bukan menu (gelas, piring) dicatat lewat{' '}
            {punyaIzin(p.izin, 'stok.penyesuaian', 'T') ? <Link href="/penyesuaian">Penyesuaian</Link> : 'Penyesuaian'} dengan alasan Pecah, bila barangnya terdaftar sebagai produk stok.
          </p>
        </section>
      ) : null}

      <h2 className="judul-bagian">Riwayat waste</h2>
      <form className="saring" method="get" role="search" aria-label="Saring waste">
        <div className="kolom">
          <label htmlFor="s-dari">Dari tanggal</label>
          <input id="s-dari" name="dari" type="date" defaultValue={d.rentang.dari} />
        </div>
        <div className="kolom">
          <label htmlFor="s-sampai">Sampai tanggal</label>
          <input id="s-sampai" name="sampai" type="date" defaultValue={d.rentang.sampai} />
        </div>
        <div className="kolom">
          <label htmlFor="s-status">Status</label>
          <select id="s-status" name="status" defaultValue={s.status ?? ''}>
            <option value="">Semua status</option>
            <option value="Diposting">Berlaku</option>
            <option value="Batal">Batal</option>
          </select>
        </div>
        <div className="saring-tombol">
          <button type="submit" className="btn sekunder">
            Tampilkan
          </button>
        </div>
      </form>
      {d.baris.length ? (
        <div className="kartu tanpa-isi">
          <table className="tabel">
            <thead>
              <tr>
                <th scope="col">Nomor</th>
                <th scope="col">Waktu</th>
                <th scope="col">Menu</th>
                <th scope="col">Porsi</th>
                <th scope="col">Alasan</th>
                <th scope="col">Lokasi</th>
                <th scope="col">Dicatat</th>
                {nilai ? <th scope="col">Nilai bahan</th> : null}
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {d.baris.map((w) => (
                <tr key={w.id}>
                  <td data-label="Nomor">
                    <Link href={`/waste/${w.id}`}>{w.no}</Link>
                  </td>
                  <td data-label="Waktu">{formatWaktu(w.at)}</td>
                  <td data-label="Menu">
                    {w.menuName}
                    {w.noRecipe ? <small className="redup"> tanpa resep</small> : null}
                  </td>
                  <td data-label="Porsi">{Number(w.qty).toLocaleString('id-ID')}</td>
                  <td data-label="Alasan" className="pecah">
                    {w.reason}
                  </td>
                  <td data-label="Lokasi">{w.location.name}</td>
                  <td data-label="Dicatat">{w.pembuat}</td>
                  {nilai ? <td data-label="Nilai bahan">{rupiah(w.value)}</td> : null}
                  <td data-label="Status">
                    <LencanaStatus status={w.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="kosong">Belum ada waste pada rentang ini.</p>
      )}
      <Halaman hal={d.hal} jumlahHal={d.jumlahHal} total={d.total} dasar="/waste" query={{ dari: d.rentang.dari, sampai: d.rentang.sampai, status: s.status }} />
    </>
  )
}
