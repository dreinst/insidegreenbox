import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'
import { rupiah } from '@/lib/hitung-kasir'
import { wajibIzin } from '@/lib/izin'
import { ambilSlipLaci } from '@/lib/shift'
import { formatWaktu } from '@/lib/waktu'
import { TombolCetakSlip } from './tombol-cetak'
import '@/components/kasir.css'

export const metadata: Metadata = { title: 'Slip uang laci' }

// Slip cetak pengambilan atau pengembalian uang laci (KONTRAK 11 butir 167), padanan Form Pengambilan Uang Kas.
// Di luar kerangka admin seperti struk, supaya yang tercetak hanya slipnya beserta kotak tanda tangan.
export default async function SlipLaci({ params }: { params: Promise<{ id: string }> }) {
  const p = await wajibIzin('kasir.shift', 'L')
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const m = await ambilSlipLaci(db, p, id)
  if (!m) notFound()
  const kembali = m.returnOf !== null
  const judul = kembali ? 'Pengembalian Uang Laci' : m.kind === 'keluar' ? 'Pengambilan Uang Laci' : 'Kas Masuk Laci'
  return (
    <main className="halaman-struk">
      <div className="struk slip-laci">
        <p className="struk-judul">{judul}</p>
        <p className="struk-tengah">
          Slip #{m.id} · {m.shift.location.name}
        </p>
        <hr />
        <dl className="struk-dl">
          <div>
            <dt>Waktu</dt>
            <dd>{formatWaktu(m.at)}</dd>
          </div>
          <div>
            <dt>Shift</dt>
            <dd>
              #{m.shift.id} {m.shift.user.name}
            </dd>
          </div>
          <div>
            <dt>Dicatat oleh</dt>
            <dd>{m.pencatat ?? '-'}</dd>
          </div>
          <div>
            <dt>{kembali ? 'Dikembalikan oleh' : 'Nama'}</dt>
            <dd>{(kembali ? m.returnOf?.takenByName : m.takenByName) || '-'}</dd>
          </div>
          <div>
            <dt>{kembali ? 'Untuk pengambilan' : 'Keperluan'}</dt>
            <dd>{kembali ? `#${m.returnOf!.id}, ${formatWaktu(m.returnOf!.at)}, ${rupiah(m.returnOf!.amount)}` : m.reason}</dd>
          </div>
          <div>
            <dt>Jenis uang</dt>
            <dd>Tunai dari laci kasir</dd>
          </div>
        </dl>
        <hr />
        <div className="struk-total">
          <span>Jumlah</span>
          <b>{rupiah(m.amount)}</b>
        </div>
        {m.mustReturn ? <p className="struk-tengah">Harus dikembalikan. Sudah kembali {rupiah(m.sudahKembali)}, sisa {rupiah(Number(m.amount) - m.sudahKembali)}.</p> : null}
        {kembali && m.sisaAsal !== null ? <p className="struk-tengah">Sisa pengambilan sesudah pengembalian ini {rupiah(m.sisaAsal)}.</p> : null}
        <div className="slip-ttd">
          <div>
            <span>TTD Kasir</span>
          </div>
          <div>
            <span>{kembali ? 'TTD Kembali' : 'TTD Ambil'}</span>
          </div>
        </div>
      </div>
      <div className="struk-tombol">
        <TombolCetakSlip />
        <Link href={`/shift/${m.shift.id}`} className="btn sekunder">
          Kembali ke shift
        </Link>
      </div>
    </main>
  )
}
