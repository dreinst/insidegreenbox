import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LencanaAlasan, LencanaShift, selisihTeks } from '@/components/kasir-umum'
import { KepalaHalaman, PesanFlash } from '@/components/umum'
import { db } from '@/lib/db'
import { rupiah } from '@/lib/hitung-kasir'
import { wajibIzin } from '@/lib/izin'
import { punyaIzin } from '@/lib/izin-inti'
import { daftarPenerimaShift } from '@/lib/pin'
import { ambilShift, daftarPengambilan, lihatSemuaKasir, pilihanPengambil, rekapMetode } from '@/lib/shift'
import { formatWaktu } from '@/lib/waktu'
import { alasanShiftAksi, kasLaciAksi, setujuiShiftAksi, tutupShiftAksi } from '../aksi'
import { FormAlasan, FormKas, FormSetujui, FormTutup } from '../form'
import '@/app/(admin)/master.css'
import '@/components/kasir.css'

export const metadata: Metadata = { title: 'Shift' }

export default async function RincianShift({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pesan?: string }> }) {
  const p = await wajibIzin('kasir.shift', 'L')
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const [s, { pesan }] = await Promise.all([ambilShift(db, p, id), searchParams])
  if (!s) notFound()
  const buka = s.status === 'Buka'
  // Hitung buta: rekap uang dan kas seharusnya baru tampil sesudah shift ditutup (RANCANGAN 6.1).
  const rekap = buka ? null : await rekapMetode(db, id)
  const [jumlahJual, namaPenutup] = await Promise.all([
    db.sale.count({ where: { shiftId: id, status: 'Selesai' } }),
    s.closedBy ? db.appUser.findUnique({ where: { id: s.closedBy }, select: { name: true } }) : null,
  ])
  const bolehUbah = buka && punyaIzin(p.izin, 'kasir.shift', 'U')
  // Pengambilan uang laci yang harus kembali (KONTRAK 11 butir 165): di shift yang berjalan semua yang belum kembali di
  // laci lokasi ini (bisa dikembalikan di sini), di shift tertutup pengambilan shift itu beserta statusnya.
  const [pengambilan, pengguna, penerima] = await Promise.all([
    daftarPengambilan(db, buka ? { locationId: s.locationId, terbuka: true } : { shiftId: id }),
    bolehUbah ? pilihanPengambil(db) : [],
    // Kasir penerima serah terima (KONTRAK 11 butir 166): berPIN, boleh buka shift dan memakai layar kasir.
    bolehUbah ? daftarPenerimaShift(db, s.userId) : [],
  ])
  const serahKe = s.handoverOut
  const serahDari = s.handoverIn
  const belumKembali = pengambilan.filter((m) => m.sisa > 0)
  const pilihanKembali = belumKembali.map((m) => ({ id: m.id, sisa: m.sisa, label: `#${m.id} ${m.takenByName || 'tanpa nama'}, sisa ${rupiah(m.sisa)} (shift #${m.shiftId})` }))
  const slip = (m: { kind: string; mustReturn: boolean; takenByName: string; returnOfId: number | null }) => m.mustReturn || m.returnOfId !== null || (m.kind === 'keluar' && m.takenByName !== '')
  const bolehSetuju = s.status === 'PerluPersetujuan' && punyaIzin(p.izin, 'kasir.shift', 'S')
  // tahap 6C: alasan selisih diisi kasir pemilik shift atau Owner dan Admin (ambilShift sudah membatasi siapa yang melihat).
  const bolehAlasan = s.reasonMissing && punyaIzin(p.izin, 'kasir.shift', 'U')
  const selisih = Number(s.cashDiff ?? 0)
  const lembar = (s.denominationsJson ?? null) as Record<string, number> | null
  const masuk = s.shiftCashMoves.filter((m) => m.kind === 'masuk').reduce((a, m) => a + Number(m.amount), 0)
  const keluar = s.shiftCashMoves.filter((m) => m.kind === 'keluar').reduce((a, m) => a + Number(m.amount), 0)

  return (
    <>
      <KepalaHalaman judul={`Shift #${s.id}`} keterangan={`${s.user.name} · ${s.location.name}`} jejak={{ href: '/shift', label: 'Shift' }}>
        <LencanaShift status={s.status} />
        {s.reasonMissing ? <LencanaAlasan /> : null}
      </KepalaHalaman>
      <PesanFlash kode={pesan} />
      {s.status === 'PerluPersetujuan' ? (
        <p className="pesan peringatan" role="status">
          Kas {Number(s.cashDiff ?? 0) < 0 ? 'kurang' : 'lebih'} {rupiah(Math.abs(Number(s.cashDiff ?? 0)))}, melewati batas {s.diffLimit === null ? 'yang berlaku' : rupiah(s.diffLimit)}. Shift ini ditutup sebelum aturan alasan selisih berlaku dan masih menunggu persetujuan Owner.
        </p>
      ) : null}

      {s.reasonMissing ? (
        <section className="kartu sorot" aria-labelledby="j-alasan">
          <h2 id="j-alasan">Alasan selisih belum diisi</h2>
          <p>
            Kas dihitung {selisih < 0 ? 'kurang' : 'lebih'} <b className="teks-merah">{rupiah(Math.abs(selisih))}</b> dari kas seharusnya {rupiah(s.expectedCash ?? 0)}.{' '}
            {s.userId === p.id ? 'Kamu belum bisa membuka shift baru sampai alasannya diisi.' : `${s.user.name} belum bisa membuka shift baru sampai alasannya diisi.`}
          </p>
          {bolehAlasan ? <FormAlasan aksi={alasanShiftAksi.bind(null, s.id)} /> : null}
        </section>
      ) : null}

      <div className="kisi rata-atas">
        <section className="kartu" aria-labelledby="j-data">
          <h2 id="j-data">Data shift</h2>
          <dl className="rincian">
            <dt>Kasir</dt>
            <dd>{s.user.name}</dd>
            <dt>Dibuka</dt>
            <dd>{formatWaktu(s.openedAt)}</dd>
            <dt>Modal awal</dt>
            <dd>
              {rupiah(s.openCash)}
              {serahDari ? (
                <>
                  {' · '}diterima dari{' '}
                  {serahDari.fromShift.userId === p.id || lihatSemuaKasir(p) ? <Link href={`/shift/${serahDari.fromShift.id}`}>shift #{serahDari.fromShift.id}</Link> : `shift #${serahDari.fromShift.id}`} {serahDari.fromShift.user.name}
                </>
              ) : null}
            </dd>
            <dt>Transaksi selesai</dt>
            <dd>
              {jumlahJual}
              {punyaIzin(p.izin, 'kasir.transaksi', 'L') ? (
                <>
                  {' · '}
                  <Link href={`/transaksi?shift=${s.id}`}>Lihat transaksi</Link>
                </>
              ) : null}
            </dd>
            <dt>Ditutup</dt>
            <dd>{s.closedAt ? `${formatWaktu(s.closedAt)}${namaPenutup ? ` oleh ${namaPenutup.name}` : ''}` : 'Belum'}</dd>
          </dl>
        </section>

        {!buka ? (
          <section className="kartu" aria-labelledby="j-kas">
            <h2 id="j-kas">Hitung kas</h2>
            <dl className="rincian angka">
              <dt>Modal awal</dt>
              <dd>{rupiah(s.openCash)}</dd>
              <dt>Penjualan tunai</dt>
              <dd>{rupiah(Number(s.expectedCash ?? 0) - Number(s.openCash) - masuk + keluar)}</dd>
              <dt>Kas masuk laci</dt>
              <dd>{rupiah(masuk)}</dd>
              <dt>Kas keluar laci</dt>
              <dd>-{rupiah(keluar)}</dd>
              <dt className="tebal">Kas seharusnya</dt>
              <dd className="tebal">{rupiah(s.expectedCash ?? 0)}</dd>
              <dt className="tebal">Kas dihitung</dt>
              <dd className="tebal">{rupiah(s.countedCash ?? 0)}</dd>
              <dt>Selisih</dt>
              <dd className={Number(s.cashDiff ?? 0) === 0 ? '' : 'teks-merah tebal'}>{selisihTeks(s.cashDiff)}</dd>
              {s.diffLimit !== null ? (
                <>
                  <dt>Batas tanpa persetujuan</dt>
                  <dd>{rupiah(s.diffLimit)}</dd>
                </>
              ) : null}
            </dl>
            {lembar && Object.keys(lembar).length ? (
              <p className="redup kecil">
                Pecahan:{' '}
                {Object.entries(lembar)
                  .sort((a, b) => Number(b[0]) - Number(a[0]))
                  .map(([nilai, n]) => `${n} x ${rupiah(Number(nilai))}`)
                  .join(', ')}
              </p>
            ) : null}
            {s.note ? (
              <p className="pecah">
                <b>{Number(s.cashDiff ?? 0) !== 0 ? 'Alasan selisih' : 'Catatan kasir'}:</b> {s.note}
              </p>
            ) : null}
            {s.approvedAt ? (
              <p>
                <b>Disetujui</b> {s.approver?.name} pada {formatWaktu(s.approvedAt)}: {s.approvalNote}
              </p>
            ) : null}
          </section>
        ) : null}

        {rekap ? (
          <section className="kartu" aria-labelledby="j-rekap">
            <h2 id="j-rekap">Rekap per metode bayar</h2>
            {rekap.metode.length ? (
              <ul className="daftar-angka">
                {rekap.metode.map((m) => (
                  <li key={m.nama}>
                    <span>
                      {m.nama} <small className="redup">({m.n} pembayaran)</small>
                    </span>
                    <b>{rupiah(m.total)}</b>
                  </li>
                ))}
                {rekap.pembulatan ? (
                  <li>
                    <span>
                      Pembulatan tunai <small className="redup">(termasuk di tunai)</small>
                    </span>
                    <b className="nowrap">{`${rekap.pembulatan > 0 ? '+' : '-'}${rupiah(Math.abs(rekap.pembulatan))}`}</b>
                  </li>
                ) : null}
                <li>
                  <span className="tebal">Omzet ({rekap.selesai} transaksi)</span>
                  <b>{rupiah(rekap.omzet)}</b>
                </li>
              </ul>
            ) : (
              <p className="redup">Tidak ada penjualan di shift ini.</p>
            )}
            {rekap.void ? <p className="redup kecil">{rekap.void} transaksi void tidak dihitung.</p> : null}
          </section>
        ) : null}

        {serahKe ? (
          <section className="kartu" aria-labelledby="j-serah">
            <h2 id="j-serah">Serah terima</h2>
            <dl className="rincian angka">
              <dt>Diserahkan ke</dt>
              <dd>
                {serahKe.toShift.userId === p.id || lihatSemuaKasir(p) ? <Link href={`/shift/${serahKe.toShift.id}`}>shift #{serahKe.toShift.id}</Link> : `shift #${serahKe.toShift.id}`} {serahKe.toShift.user.name}
              </dd>
              <dt>Dikonfirmasi</dt>
              <dd>{formatWaktu(serahKe.confirmedAt)} dengan PIN penerima</dd>
              <dt>Kas dihitung</dt>
              <dd>{rupiah(serahKe.countedCash)}</dd>
              <dt className="tebal">Diserahkan ke laci</dt>
              <dd className="tebal">{rupiah(serahKe.handedCash)}</dd>
              <dt>Disisihkan untuk setoran</dt>
              <dd>{rupiah(serahKe.keptCash)}</dd>
            </dl>
            <p className="redup kecil">Uang yang diserahkan menjadi modal awal shift penerima.</p>
          </section>
        ) : null}

        {bolehSetuju ? (
          <section className="kartu" aria-labelledby="j-setuju">
            <h2 id="j-setuju">Setujui selisih</h2>
            <p className="redup">Shift lama ini ditutup sebelum aturan alasan selisih. Sesudah disetujui, statusnya Ditutup.</p>
            <FormSetujui aksi={setujuiShiftAksi.bind(null, s.id)} />
          </section>
        ) : null}
      </div>

      {pengambilan.length ? (
        <section className={`kartu tanpa-isi${belumKembali.length ? ' sorot' : ''}`} aria-labelledby="j-ambil">
          <h2 id="j-ambil" className="kartu-judul-dalam">
            {buka ? 'Uang laci yang belum dikembalikan' : 'Pengambilan uang laci di shift ini'}
          </h2>
          <p className="redup kartu-judul-dalam">
            {buka
              ? `${belumKembali.length} pengambilan di laci ${s.location.name} senilai ${rupiah(belumKembali.reduce((n, m) => n + m.sisa, 0))} belum kembali. Pengembaliannya dicatat lewat Kas masuk dengan memilih pengambilannya.`
              : belumKembali.length
                ? `${belumKembali.length} pengambilan belum kembali senilai ${rupiah(belumKembali.reduce((n, m) => n + m.sisa, 0))}.`
                : 'Semua sudah dikembalikan.'}
          </p>
          <table className="tabel">
            <thead>
              <tr>
                <th scope="col">No</th>
                <th scope="col">Waktu ambil</th>
                <th scope="col">Pengambil</th>
                <th scope="col">Keperluan</th>
                <th scope="col">Diambil</th>
                <th scope="col">Sudah kembali</th>
                <th scope="col">Sisa</th>
              </tr>
            </thead>
            <tbody>
              {pengambilan.map((m) => (
                <tr key={m.id}>
                  <td data-label="No">
                    <Link href={`/slip-laci/${m.id}`}>#{m.id}</Link>
                    {m.shiftId !== s.id ? <small className="redup"> shift #{m.shiftId}</small> : null}
                  </td>
                  <td data-label="Waktu ambil">{formatWaktu(m.at)}</td>
                  <td data-label="Pengambil">{m.takenByName || '-'}</td>
                  <td data-label="Keperluan" className="pecah">
                    {m.reason}
                  </td>
                  <td data-label="Diambil">{rupiah(m.amount)}</td>
                  <td data-label="Sudah kembali">{rupiah(m.kembali)}</td>
                  <td data-label="Sisa" className={m.sisa > 0 ? 'teks-merah tebal' : undefined}>
                    {m.sisa > 0 ? rupiah(m.sisa) : 'Lunas'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {bolehUbah ? (
        <div className="kisi rata-atas">
          <section className="kartu" aria-labelledby="j-laci">
            <h2 id="j-laci">Kas masuk dan keluar laci</h2>
            <FormKas aksi={kasLaciAksi.bind(null, s.id)} pengguna={pengguna} terbuka={pilihanKembali} />
          </section>
          <section className="kartu" aria-labelledby="j-tutup">
            <h2 id="j-tutup">Tutup shift</h2>
            {belumKembali.length ? (
              <p className="pesan peringatan" role="status">
                Masih ada {belumKembali.length} pengambilan uang laci senilai {rupiah(belumKembali.reduce((n, m) => n + m.sisa, 0))} yang belum kembali. Uang itu tidak ada di laci saat dihitung; catat pengembaliannya dulu bila uangnya sudah kembali.
              </p>
            ) : null}
            <FormTutup aksi={tutupShiftAksi.bind(null, s.id)} penerima={penerima} />
          </section>
        </div>
      ) : null}

      <section className="kartu tanpa-isi" aria-labelledby="j-gerak">
        <h2 id="j-gerak" className="kartu-judul-dalam">
          Catatan kas laci
        </h2>
        {s.shiftCashMoves.length ? (
          <table className="tabel">
            <thead>
              <tr>
                <th scope="col">Waktu</th>
                <th scope="col">Jenis</th>
                <th scope="col">Jumlah</th>
                <th scope="col">Alasan</th>
                <th scope="col">Pengambil</th>
                <th scope="col">Slip</th>
              </tr>
            </thead>
            <tbody>
              {s.shiftCashMoves.map((m) => (
                <tr key={m.id}>
                  <td data-label="Waktu">{formatWaktu(m.at)}</td>
                  <td data-label="Jenis">{m.returnOfId ? 'Pengembalian' : m.mustReturn ? 'Ambil, harus kembali' : m.kind === 'masuk' ? 'Kas masuk' : 'Kas keluar'}</td>
                  <td data-label="Jumlah">{rupiah(m.amount)}</td>
                  <td data-label="Alasan" className="pecah">
                    {m.reason}
                  </td>
                  <td data-label="Pengambil">{m.takenByName || (m.returnOfId ? `ambil #${m.returnOfId}` : '-')}</td>
                  <td data-label="Slip">{slip(m) ? <Link href={`/slip-laci/${m.id}`}>Cetak slip #{m.id}</Link> : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="redup kartu-judul-dalam jarak-bawah">Belum ada kas masuk atau keluar laci.</p>
        )}
      </section>
    </>
  )
}
