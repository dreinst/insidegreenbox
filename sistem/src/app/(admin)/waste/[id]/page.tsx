import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LencanaStatus } from '@/components/stok'
import { KepalaHalaman, PesanFlash } from '@/components/umum'
import { db } from '@/lib/db'
import { rupiah } from '@/lib/hitung-kasir'
import { wajibIzin } from '@/lib/izin'
import { punyaIzin, saklarNyala } from '@/lib/izin-inti'
import { ambilWaste } from '@/lib/stok/waste'
import { formatWaktu } from '@/lib/waktu'
import { batalWasteAksi } from '../aksi'
import { FormBatalWaste } from '../form'
import '@/components/kasir.css'

export const metadata: Metadata = { title: 'Waste Menu' }

export default async function RincianWaste({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pesan?: string }> }) {
  const p = await wajibIzin('stok.waste', 'L')
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const [w, { pesan }] = await Promise.all([ambilWaste(db, id), searchParams])
  if (!w) notFound()
  const nilai = saklarNyala(p, 'stok.lihat_nilai')
  const bolehBatal = w.status === 'Diposting' && punyaIzin(p.izin, 'stok.waste', 'P') && saklarNyala(p, 'dok.batal_posting')
  return (
    <>
      <KepalaHalaman judul={`Waste ${w.no}`} keterangan={`${Number(w.qty).toLocaleString('id-ID')} x ${w.menuName} · ${w.location.name}`} jejak={{ href: '/waste', label: 'Waste Menu' }}>
        <LencanaStatus status={w.status} />
      </KepalaHalaman>
      <PesanFlash kode={pesan} />
      <div className="kisi rata-atas">
        <section className="kartu" aria-labelledby="j-data">
          <h2 id="j-data">Data waste</h2>
          <dl className="rincian">
            <dt>Menu</dt>
            <dd>{w.menuName}</dd>
            <dt>Jumlah porsi</dt>
            <dd>{Number(w.qty).toLocaleString('id-ID')}</dd>
            <dt>Alasan</dt>
            <dd className="pecah">{w.reason}</dd>
            <dt>Lokasi bahan</dt>
            <dd>{w.location.name}</dd>
            <dt>Dicatat</dt>
            <dd>
              {formatWaktu(w.at)} oleh {w.pembuat ?? '-'}
              {w.shiftId ? (
                <>
                  {' · '}shift #{w.shiftId}
                </>
              ) : null}
            </dd>
            {nilai ? (
              <>
                <dt>Nilai bahan</dt>
                <dd>{rupiah(w.value)}</dd>
              </>
            ) : null}
            {w.status === 'Batal' ? (
              <>
                <dt>Dibatalkan</dt>
                <dd className="pecah">
                  {w.cancelledAt ? formatWaktu(w.cancelledAt) : ''} oleh {w.pembatal ?? '-'}: {w.cancelReason}
                </dd>
              </>
            ) : null}
          </dl>
          {w.noRecipe ? <p className="pesan peringatan">Menu ini belum punya resep aktif, jadi stok bahan tidak berkurang dan nilainya 0.</p> : null}
        </section>
        {bolehBatal ? (
          <section className="kartu" aria-labelledby="j-batal">
            <h2 id="j-batal">Batalkan waste</h2>
            <FormBatalWaste aksi={batalWasteAksi.bind(null, w.id)} />
          </section>
        ) : null}
      </div>
      <section className="kartu tanpa-isi" aria-labelledby="j-bahan">
        <h2 id="j-bahan" className="kartu-judul-dalam">
          Bahan yang keluar
        </h2>
        {w.gerak.length ? (
          <table className="tabel">
            <thead>
              <tr>
                <th scope="col">Bahan</th>
                <th scope="col">Qty</th>
                <th scope="col">Gerak</th>
                {nilai ? <th scope="col">Nilai</th> : null}
              </tr>
            </thead>
            <tbody>
              {w.gerak.map((g) => (
                <tr key={g.id}>
                  <td data-label="Bahan">
                    {punyaIzin(p.izin, 'stok.saldo', 'L') ? <Link href={`/stok/kartu?produk=${g.productId}&lokasi=${g.locationId}`}>{g.product.name}</Link> : g.product.name}
                  </td>
                  <td data-label="Qty">
                    {Number(g.qty).toLocaleString('id-ID')} {g.product.baseUnit.symbol}
                  </td>
                  <td data-label="Gerak">{g.isReversal ? 'Kembali (batal)' : 'Keluar'}</td>
                  {nilai ? <td data-label="Nilai">{rupiah(g.value)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="redup kartu-judul-dalam jarak-bawah">Tidak ada bahan yang keluar.</p>
        )}
      </section>
    </>
  )
}
