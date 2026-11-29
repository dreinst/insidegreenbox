import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FormMaster, FormStatusMaster } from '@/components/form-master'
import { PesanMaster } from '@/components/master'
import { KepalaHalaman, Lencana } from '@/components/umum'
import { db } from '@/lib/db'
import { wajibIzin } from '@/lib/izin'
import { punyaIzin } from '@/lib/izin-inti'
import { formatRupiah } from '@/lib/master'
import { JENIS_RESEP_PILIHAN, aturanGrup, teksTambahan } from '@/lib/pilihan'
import { statusGrupAksi, statusPilihanAksi, tambahPilihanAksi, ubahGrupAksi, ubahPilihanAksi } from '../../../aksi'
import { medanGrup, medanPilihan } from '../../../medan'

export const metadata: Metadata = { title: 'Pilihan menu' }

// Satu grup pilihan tambahan menu (KONTRAK 11 butir 172): ubah grup, aktif dan nonaktif, daftar pilihan, serta tambah atau
// ubah pilihan. ?ubah=<id pilihan> mengganti formulir tambah dengan formulir ubah pilihan itu.
export default async function GrupPilihan({ params, searchParams }: { params: Promise<{ id: string; grup: string }>; searchParams: Promise<{ pesan?: string; ubah?: string }> }) {
  const p = await wajibIzin('menu.menu', 'L')
  const { id: teksId, grup: teksGrup } = await params
  const id = Number(teksId)
  const grupId = Number(teksGrup)
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(grupId) || grupId <= 0) notFound()
  const [g, { pesan, ubah }] = await Promise.all([
    db.menuOptionGroup.findUnique({
      where: { id: grupId },
      include: {
        menuItem: { select: { id: true, name: true, price: true } },
        options: { orderBy: [{ sort: 'asc' }, { id: 'asc' }], include: { bom: { select: { id: true, code: true, name: true, active: true } } } },
      },
    }),
    searchParams,
  ])
  if (!g || g.menuItemId !== id) notFound()
  const bolehUbah = punyaIzin(p.izin, 'menu.menu', 'U')
  const diubah = g.options.find((o) => o.id === Number(ubah))
  // Resep yang bisa dipakai pilihan: resep pilihan dan resep menu yang aktif (resep pilihan lebih dulu), ditambah resep
  // yang sedang dipakai pilihan yang diubah walau sudah nonaktif. BOM assembly tidak ikut.
  const resep = bolehUbah
    ? await db.bom.findMany({
        where: { kind: { in: JENIS_RESEP_PILIHAN }, OR: [{ active: true }, ...(diubah?.bomId ? [{ id: diubah.bomId }] : [])] },
        orderBy: [{ kind: 'desc' }, { name: 'asc' }],
        take: 1000,
        select: { id: true, code: true, name: true, kind: true, active: true, menuItems: { select: { name: true }, take: 1 } },
      })
    : []
  const pilihanResep = resep.map((b) => ({
    nilai: String(b.id),
    label: `${b.name} (${b.code})${b.kind === 'pilihan' ? ', resep pilihan' : b.menuItems.length ? `, resep menu ${b.menuItems[0].name}` : ', resep menu'}${b.active ? '' : ', nonaktif'}`,
  }))
  const dasar = `/menu/${id}/pilihan/${grupId}`
  return (
    <>
      <KepalaHalaman judul={`Grup ${g.name}`} keterangan={`${g.menuItem.name} · ${formatRupiah(g.menuItem.price)} · ${aturanGrup(g)}`} jejak={{ href: `/menu/${id}`, label: g.menuItem.name }}>
        <Lencana aktif={g.active} />
      </KepalaHalaman>
      <PesanMaster kode={pesan} />

      <div className="kisi">
        <section className="kartu" aria-labelledby="j-grup">
          <h2 id="j-grup">Data grup</h2>
          {bolehUbah ? (
            <FormMaster aksi={ubahGrupAksi.bind(null, id, grupId)} medan={medanGrup({ name: g.name, required: g.required, maxSelect: String(g.maxSelect), sort: String(g.sort) })} tombol="Simpan grup" />
          ) : (
            <dl className="rincian">
              <dt>Nama</dt>
              <dd>{g.name}</dd>
              <dt>Aturan</dt>
              <dd>{aturanGrup(g)}</dd>
              <dt>Urutan</dt>
              <dd>{g.sort}</dd>
            </dl>
          )}
        </section>

        <section className="kartu" aria-labelledby="j-status-grup">
          <h2 id="j-status-grup">Status grup</h2>
          <p>
            <Lencana aktif={g.active} />
          </p>
          <p className="redup">Grup nonaktif tidak tampil di layar kasir. Penjualan lama tetap menyimpan nama pilihannya.</p>
          {bolehUbah ? (
            g.active ? (
              <FormStatusMaster aksi={statusGrupAksi.bind(null, id, grupId, false)} aktif label="Nonaktifkan grup" konfirmasi={`Nonaktifkan grup ${g.name}? Pilihannya tidak muncul lagi di kasir.`} />
            ) : (
              <FormStatusMaster aksi={statusGrupAksi.bind(null, id, grupId, true)} aktif={false} label="Aktifkan grup lagi" />
            )
          ) : null}
        </section>

        <section className="kartu lebar" aria-labelledby="j-daftar-pilihan">
          <h2 id="j-daftar-pilihan">Pilihan di grup ini</h2>
          {g.options.length ? (
            <table className="tabel">
              <thead>
                <tr>
                  <th scope="col">Pilihan</th>
                  <th scope="col" className="angka">
                    Tambahan
                  </th>
                  <th scope="col">Resep</th>
                  <th scope="col" className="angka">
                    Urutan
                  </th>
                  <th scope="col">Status</th>
                  {bolehUbah ? (
                    <th scope="col">
                      <span className="sr">Tindakan</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {g.options.map((o) => (
                  <tr key={o.id}>
                    <td data-label="Pilihan">
                      {/* Satu span supaya di HP (sel berbentuk kisi) lencana Bawaan tidak pindah ke kolom label. */}
                      <span>
                        <span className="tebal">{o.name}</span> {o.isDefault ? <span className="lencana kuning">Bawaan</span> : null}
                      </span>
                    </td>
                    <td data-label="Tambahan" className="angka">
                      {teksTambahan(o.priceAdd)}
                    </td>
                    <td data-label="Resep">
                      {o.bom ? (
                        <Link href={`/resep/${o.bom.id}`}>
                          {o.bom.name} ({o.bom.code}){o.bom.active ? '' : ', nonaktif'}
                        </Link>
                      ) : (
                        <span className="redup">Tanpa resep</span>
                      )}
                    </td>
                    <td data-label="Urutan" className="angka">
                      {o.sort}
                    </td>
                    <td data-label="Status">
                      <Lencana aktif={o.active} />
                    </td>
                    {bolehUbah ? (
                      <td className="sel-aksi">
                        <Link href={`${dasar}?ubah=${o.id}#j-form-pilihan`} aria-label={`Ubah atau nonaktifkan ${o.name}`}>
                          Ubah
                        </Link>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="kosong">Grup ini belum punya pilihan. Grup tanpa pilihan aktif tidak tampil di kasir.</p>
          )}
        </section>

        {bolehUbah ? (
          <section className="kartu lebar" aria-labelledby="j-form-pilihan">
            <h2 id="j-form-pilihan">{diubah ? `Ubah pilihan ${diubah.name}` : 'Tambah pilihan'}</h2>
            {diubah ? (
              <>
                <FormMaster
                  key={`ubah-${diubah.id}`}
                  aksi={ubahPilihanAksi.bind(null, id, grupId, diubah.id)}
                  medan={medanPilihan(pilihanResep, { name: diubah.name, priceAdd: String(diubah.priceAdd), bomId: diubah.bomId ? String(diubah.bomId) : '', isDefault: diubah.isDefault, sort: String(diubah.sort) })}
                  tombol="Simpan pilihan"
                />
                <h3 className="pilihan-sub">Status pilihan</h3>
                <p>
                  <Lencana aktif={diubah.active} /> <span className="redup">Pilihan nonaktif tidak tampil di dialog kasir.</span>
                </p>
                {diubah.active ? (
                  <FormStatusMaster aksi={statusPilihanAksi.bind(null, id, grupId, diubah.id, false)} aktif label={`Nonaktifkan ${diubah.name}`} konfirmasi={`Nonaktifkan pilihan ${diubah.name}?`} />
                ) : (
                  <FormStatusMaster aksi={statusPilihanAksi.bind(null, id, grupId, diubah.id, true)} aktif={false} label={`Aktifkan ${diubah.name}`} />
                )}
                <p>
                  <Link href={dasar}>Batal ubah, kembali ke tambah pilihan</Link>
                </p>
              </>
            ) : (
              // Kunci ikut jumlah pilihan, jadi formulir kosong lagi sesudah pilihan baru tersimpan (pengalihannya ke alamat yang sama).
              <FormMaster key={`tambah-${g.options.length}`} aksi={tambahPilihanAksi.bind(null, id, grupId)} medan={medanPilihan(pilihanResep)} tombol="Tambah pilihan" />
            )}
            <p className="redup kecil">
              Resep pilihan berisi bahan yang ditambahkan pilihan itu, misalnya 150 ml susu cashew. Buat lewat <Link href="/resep/baru?jenis=pilihan">Resep dan BOM, Buat resep pilihan</Link>. Untuk mengganti susu, buat resep menu dasar tanpa susu dan beri pilihan bawaan bertambahan 0 yang membawa resep susu biasa.
            </p>
          </section>
        ) : null}
      </div>
    </>
  )
}
