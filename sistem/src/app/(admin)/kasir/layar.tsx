'use client'
// Layar kasir (tahap 3B). Keranjang hidup di state klien, jadi tetap utuh saat aksi mengembalikan galat.
// Angka di layar hanya pratinjau; harga, potongan, pajak, service, dan pembagian bayar dihitung ulang di server.
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { PesanHasil, TombolKirim } from '@/components/form'
import { HASIL_AWAL, type HasilAksi } from '@/lib/aksi'
import {
  bagiBayar,
  hargaDenganPilihan,
  hitungKeranjang,
  jumlahBayarLayar,
  kenaPotonganMember,
  labelPotonganMember,
  labelPromo,
  periksaPilihan,
  pilihanBawaan,
  rupiah,
  sisaTunaiBulat,
  TANPA_POTONGAN,
  type GrupKasir,
  type JenisBaris,
  type PilihanKasir,
  type PromoKasir,
} from '@/lib/hitung-kasir'
import type { HasilCariMember } from './aksi'

type Kategori = { code: string; name: string }
// grup: pilihan tambahan aktif menu ini (KONTRAK 11 butir 175). Menu yang punya grup membuka dialog pilihan saat diketuk.
type Menu = { id: number; name: string; category: string; price: number; grup: GrupKasir[] }
type Paket = { id: number; name: string; price: number; normalPrice: number; minuman: string }
type Metode = { id: number; name: string; tunai: boolean }
// Ubin dan baris keranjang dikenali lewat kunci "menu:<id>" atau "paket:<id>" (admin lama: kind + id).
type Ubin = { kunci: string; jenis: JenisBaris; id: number; name: string; sub: string; price: number; normal?: number; kelompok: string; grup: GrupKasir[] }
// Kunci baris keranjang = kunci ubin ditambah id pilihan berurutan, jadi menu sama dengan pilihan berbeda menjadi baris berbeda.
type Baris = { kunci: string; jenis: JenisBaris; id: number; qty: number; catatan: string; pilihan: PilihanKasir[] }
// otomatis: jumlahnya belum diketik kasir, jadi mengikuti total terbaru (lihat jumlahBayarLayar). Mengetik membuatnya manual.
type Bayar = { kunci: number; metodeId: number; jumlah: string; otomatis: boolean }
type Member = Extract<HasilCariMember, { ok: true }>['member']

// Kelompok paket di pilihan kategori. Diawali tanda yang tidak mungkin ada di kode kategori.
const KELOMPOK_PAKET = '*paket'

type Prop = {
  kategori: Kategori[]
  menu: Menu[]
  paket: Paket[]
  metode: Metode[]
  biaya: { pajak: number; service: number }
  // Promo yang berlaku hari ini (KONTRAK 11 butir 160). Server menghitung ulang saat simpan.
  promo: PromoKasir[]
  aksi: (sebelum: HasilAksi, fd: FormData) => Promise<HasilAksi>
  cariMember: (wa: string) => Promise<HasilCariMember>
}

const angka = (s: string) => Number(s.replace(/\D/g, '')) || 0
const adaPotongan = (m: Member) => m.persen > 0 || m.nominal > 0
const ribuan = (n: number) => (n ? n.toLocaleString('id-ID') : '')

export function LayarKasir({ kategori: semuaKategori, menu, paket, metode, biaya, promo, aksi, cariMember }: Prop) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  const [mode, setMode] = useState<'dinein' | 'takeaway'>('dinein')
  const [meja, setMeja] = useState('')
  const [kategori, setKategori] = useState('semua')
  const [cari, setCari] = useState('')
  const [keranjang, setKeranjang] = useState<Baris[]>([])
  const [wa, setWa] = useState('')
  const [member, setMember] = useState<Member | null>(null)
  const [pesanMember, setPesanMember] = useState('')
  const [mencari, mulaiCari] = useTransition()
  const tunai = metode.find((m) => m.tunai)
  // Baris pembayaran pertama: tunai kosong menunggu uang diterima; non tunai (bila tak ada metode tunai) langsung mengikuti total.
  const barisBayarAwal = (kunci: number): Bayar => {
    const m = tunai ?? metode[0]
    return { kunci, metodeId: m?.id ?? 0, jumlah: '', otomatis: !m?.tunai }
  }
  const [bayar, setBayar] = useState<Bayar[]>([barisBayarAwal(1)])

  // Bilah total di HP hanya tampil selama panel pesanan belum terlihat, supaya tidak menutupi tombol bayar.
  const panel = useRef<HTMLElement>(null)
  const [panelTampak, setPanelTampak] = useState(false)
  useEffect(() => {
    const el = panel.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const o = new IntersectionObserver(([e]) => setPanelTampak(e.isIntersecting))
    o.observe(el)
    return () => o.disconnect()
  }, [])

  // Paket tampil lebih dulu seperti Early set di admin lama, lalu menu menurut urutan kategori dari server.
  const ubin = useMemo(() => {
    const namaKategori = new Map(semuaKategori.map((k) => [k.code, k.name]))
    return [
      ...paket.map((p): Ubin => ({ kunci: `paket:${p.id}`, jenis: 'paket', id: p.id, name: `Paket ${p.name}`, sub: `+ ${p.minuman}`, price: p.price, normal: p.normalPrice, kelompok: KELOMPOK_PAKET, grup: [] })),
      ...menu.map((m): Ubin => ({ kunci: `menu:${m.id}`, jenis: 'menu', id: m.id, name: m.name, sub: namaKategori.get(m.category) ?? m.category, price: m.price, kelompok: m.category, grup: m.grup })),
    ]
  }, [semuaKategori, menu, paket])
  const perKunci = useMemo(() => new Map(ubin.map((u) => [u.kunci, u])), [ubin])
  // Hanya kategori yang punya menu aktif yang dijadikan pilihan.
  const daftarKategori = useMemo(() => semuaKategori.filter((k) => menu.some((m) => m.category === k.code)), [semuaKategori, menu])
  const ubinBaris = (b: Baris) => perKunci.get(`${b.jenis}:${b.id}`)
  // Harga satuan baris sesudah tambahan harga pilihan, sama dengan hitungan server (KONTRAK 11 butir 173).
  const hargaBaris = (b: Baris) => hargaDenganPilihan(ubinBaris(b)?.price ?? 0, b.pilihan)
  const [dialog, setDialog] = useState<Ubin | null>(null)
  const t = hitungKeranjang(
    keranjang.map((b) => ({ harga: hargaBaris(b), qty: b.qty, jenis: b.jenis })),
    member ?? TANPA_POTONGAN,
    biaya,
    promo,
  )
  const jumlahBayar = jumlahBayarLayar(
    t.total,
    bayar.map((b) => ({ tunai: !!metode.find((x) => x.id === b.metodeId)?.tunai, otomatis: b.otomatis, jumlah: angka(b.jumlah) })),
  )
  const masukanBayar = bayar.map((b, i) => {
    const m = metode.find((x) => x.id === b.metodeId)
    return { metodeId: b.metodeId, jumlah: jumlahBayar[i], tunai: !!m?.tunai, nama: m?.name }
  })
  const adaBarisTunai = masukanBayar.some((b) => b.tunai)
  const bagi = keranjang.length ? bagiBayar(t.total, masukanBayar) : null
  const nonTunai = masukanBayar.filter((b) => !b.tunai).reduce((a, b) => a + b.jumlah, 0)
  // Bagian tunai dibulatkan ke Rp 500 (KONTRAK 11 butir 155). Sisa di bawah Rp 250 menjadi 0 dan ditolak bagiBayar,
  // jadi pembulatannya tidak ditampilkan.
  const tunaiBulat = sisaTunaiBulat(t.total, nonTunai, adaBarisTunai)
  const sisaTunai = tunaiBulat.bulat
  const pembulatan = tunaiBulat.bulat > 0 ? tunaiBulat.pembulatan : 0
  const totalBayar = t.total + pembulatan
  const jumlahItem = keranjang.reduce((a, b) => a + b.qty, 0)

  const kata = cari.trim().toLowerCase()
  const tampil = ubin.filter((u) => (kategori === 'semua' || u.kelompok === kategori) && u.name.toLowerCase().includes(kata))
  const galatMeja = !hasil.ok ? hasil.galat?.meja : undefined

  const masukkan = (u: Ubin, pilihan: PilihanKasir[]) => {
    const kunci = pilihan.length ? `${u.kunci}:${pilihan.map((p) => p.id).join('-')}` : u.kunci
    setKeranjang((k) => (k.some((b) => b.kunci === kunci) ? k.map((b) => (b.kunci === kunci ? { ...b, qty: Math.min(999, b.qty + 1) } : b)) : [...k, { kunci, jenis: u.jenis, id: u.id, qty: 1, catatan: '', pilihan }]))
  }
  // Menu yang punya grup pilihan aktif membuka dialog dulu; lainnya langsung masuk keranjang.
  const tambah = (u: Ubin) => (u.grup.length ? setDialog(u) : masukkan(u, []))
  const ubahQty = (kunci: string, d: number) => setKeranjang((k) => k.map((b) => (b.kunci === kunci ? { ...b, qty: Math.min(999, b.qty + d) } : b)).filter((b) => b.qty > 0))
  const ubahCatatan = (kunci: string, v: string) => setKeranjang((k) => k.map((b) => (b.kunci === kunci ? { ...b, catatan: v } : b)))
  const ubahBayar = (kunci: number, ubah: Partial<Bayar>) => setBayar((s) => s.map((b) => (b.kunci === kunci ? { ...b, ...ubah } : b)))
  const kosongkan = () => {
    setKeranjang([])
    setMeja('')
    setMember(null)
    setWa('')
    setPesanMember('')
    setBayar([barisBayarAwal(Date.now())])
  }
  const cariWa = () =>
    mulaiCari(async () => {
      const r = await cariMember(wa)
      if (r.ok) {
        setMember(r.member)
        setPesanMember('')
      } else {
        setMember(null)
        setPesanMember(r.pesan)
      }
    })

  // Pilihan cepat uang tunai: uang pas, kelipatan 50 ribu dan 100 ribu berikutnya.
  const cepat = [...new Set([sisaTunai, Math.ceil(sisaTunai / 50000) * 50000, Math.ceil(sisaTunai / 100000) * 100000])].filter((n) => n >= sisaTunai && n > 0)
  const data = JSON.stringify({
    mode,
    meja: mode === 'dinein' ? meja.trim() : '',
    memberId: member?.id ?? null,
    baris: keranjang.map((b) => (b.jenis === 'paket' ? { menuSetId: b.id, qty: b.qty, catatan: b.catatan } : { menuItemId: b.id, qty: b.qty, catatan: b.catatan, pilihan: b.pilihan.map((p) => p.id) })),
    bayar: masukanBayar.map((b) => ({ metodeId: b.metodeId, jumlah: b.jumlah })),
    totalLayar: t.total,
    promoLayar: t.promo?.id ?? null,
  })

  return (
    <>
      <div className="layar-kasir">
        <section className="lk-menu" aria-label="Pilih menu">
          <div className="lk-alat">
            <div className="pil" role="group" aria-label="Mode penjualan">
              <button type="button" className={mode === 'dinein' ? 'aktif' : ''} aria-pressed={mode === 'dinein'} onClick={() => setMode('dinein')}>
                Dine in
              </button>
              <button type="button" className={mode === 'takeaway' ? 'aktif' : ''} aria-pressed={mode === 'takeaway'} onClick={() => setMode('takeaway')}>
                Take away
              </button>
            </div>
            {mode === 'dinein' ? (
              <label className={`lk-meja${galatMeja ? ' salah' : ''}`}>
                <span>Meja</span>
                <input id="k-meja" value={meja} onChange={(e) => setMeja(e.target.value)} maxLength={10} inputMode="text" placeholder="No." aria-invalid={galatMeja ? true : undefined} />
              </label>
            ) : null}
            <label className="lk-cari">
              <span className="sr">Cari menu</span>
              <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari menu" />
            </label>
          </div>
          <div className="pil gulir" role="group" aria-label="Kategori menu">
            {[{ code: 'semua', name: 'Semua' }, ...(paket.length ? [{ code: KELOMPOK_PAKET, name: 'Paket set' }] : []), ...daftarKategori].map((k) => (
              <button key={k.code} type="button" className={kategori === k.code ? 'aktif' : ''} aria-pressed={kategori === k.code} onClick={() => setKategori(k.code)}>
                {k.name}
              </button>
            ))}
          </div>
          {tampil.length ? (
            <ul className="lk-ubin">
              {tampil.map((m) => {
                const n = keranjang.reduce((a, b) => a + (b.jenis === m.jenis && b.id === m.id ? b.qty : 0), 0)
                return (
                  <li key={m.kunci}>
                    <button
                      type="button"
                      className={m.jenis === 'paket' ? 'paket' : undefined}
                      onClick={() => tambah(m)}
                      aria-haspopup={m.grup.length ? 'dialog' : undefined}
                      aria-label={`Tambah ${m.name}${m.jenis === 'paket' ? ` ${m.sub}` : ''}, ${rupiah(m.price)}${m.grup.length ? ', ada pilihan' : ''}${n ? `, sudah ${n}` : ''}`}
                    >
                      <b>{m.name}</b>
                      <small>
                        {m.sub}
                        {m.grup.length ? ' · ada pilihan' : ''}
                      </small>
                      <span className="lk-harga">
                        {rupiah(m.price)}
                        {m.normal && m.normal > m.price ? <s>{rupiah(m.normal)}</s> : null}
                      </span>
                      {n ? (
                        <span className="lk-jumlah" aria-hidden="true">
                          {n}
                        </span>
                      ) : null}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="kosong">{ubin.length ? 'Tidak ada menu yang cocok.' : 'Belum ada menu aktif. Minta Owner atau Admin mengisi menu.'}</p>
          )}
        </section>

        <aside className="lk-keranjang kartu" id="keranjang" aria-labelledby="j-pesanan" tabIndex={-1} ref={panel}>
          <h2 id="j-pesanan">Pesanan {mode === 'dinein' ? (meja.trim() ? `meja ${meja.trim()}` : 'dine in') : 'take away'}</h2>
          <form action={kirim} className="form" noValidate>
            <PesanHasil hasil={hasil} />
            {galatMeja ? <p className="galat-kolom kecil">{galatMeja}</p> : null}
            {keranjang.length ? (
              <ul className="lk-baris">
                {keranjang.map((b) => {
                  const m = ubinBaris(b)
                  const namaPilihan = b.pilihan.map((p) => p.nama).join(', ')
                  // Nama di label tombol memuat pilihannya, supaya dua baris menu sama bisa dibedakan.
                  const nama = `${m?.name ?? ''}${namaPilihan ? ` ${namaPilihan}` : ''}`
                  return (
                    <li key={b.kunci}>
                      <div className="lk-baris-atas">
                        <b>{m?.name ?? 'Menu tidak aktif'}</b>
                        <span>{rupiah(hargaBaris(b) * b.qty)}</span>
                      </div>
                      {b.pilihan.length ? (
                        <small className="lk-baris-ket lk-baris-pilihan">
                          {namaPilihan} · {rupiah(hargaBaris(b))} per porsi
                        </small>
                      ) : null}
                      {m && !kenaPotonganMember(b.jenis) ? (
                        <small className="lk-baris-ket">
                          {m.sub}
                          {t.discPromo ? ', tanpa potongan promo' : member && adaPotongan(member) ? ', tanpa potongan member' : ''}
                        </small>
                      ) : null}
                      <div className="lk-baris-bawah">
                        <span className="langkah">
                          <button type="button" onClick={() => ubahQty(b.kunci, -1)} aria-label={`Kurangi ${nama}`}>
                            −
                          </button>
                          <output aria-label={`Jumlah ${nama}`}>{b.qty}</output>
                          <button type="button" onClick={() => ubahQty(b.kunci, 1)} aria-label={`Tambah ${nama}`}>
                            +
                          </button>
                        </span>
                        <input className="lk-catatan" value={b.catatan} onChange={(e) => ubahCatatan(b.kunci, e.target.value)} maxLength={80} placeholder="Catatan" aria-label={`Catatan ${nama}`} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="redup">Belum ada item. Ketuk menu untuk menambah.</p>
            )}
            {t.hadiah ? (
              <p className="lk-hadiah">
                <b>Hadiah: {t.hadiah.nama}</b>
                <span>gratis</span>
              </p>
            ) : null}
            {promo.length ? (
              <div className="lk-promo" aria-live="polite">
                {t.promo ? (
                  <p>
                    Promo <b>{labelPromo(t.promo)}</b> dipakai otomatis{t.promo.syarat ? `. Syarat: ${t.promo.syarat.trim().replace(/[.\s]+$/, '')}` : ''}.
                  </p>
                ) : (
                  <p>
                    Promo hari ini:{' '}
                    {promo
                      .map((x) => `${labelPromo(x)}${x.minBelanja ? ` (belanja min ${rupiah(x.minBelanja)})` : ''}`)
                      .join(', ')}
                    .
                  </p>
                )}
                {t.alasan ? <p className="redup">{t.alasan}</p> : null}
              </div>
            ) : null}

            <div className="lk-member">
              {member ? (
                <p className="lk-member-pilih">
                  <span>
                    <b>{member.name}</b>
                    <small>
                      {member.tingkat || 'Member'}, {adaPotongan(member) ? `potongan ${labelPotonganMember(member)}${member.minBelanja ? `, belanja minimum ${rupiah(member.minBelanja)}` : ''}` : 'tanpa potongan'}
                    </small>
                  </span>
                  <button type="button" className="btn kecil sekunder" onClick={() => setMember(null)}>
                    Lepas
                  </button>
                </p>
              ) : (
                <div className="lk-baris-cari">
                  <label htmlFor="k-wa" className="sr">
                    Nomor WhatsApp member
                  </label>
                  <input
                    id="k-wa"
                    type="tel"
                    inputMode="tel"
                    value={wa}
                    onChange={(e) => setWa(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        cariWa()
                      }
                    }}
                    placeholder="WhatsApp member (opsional)"
                    maxLength={30}
                  />
                  <button type="button" className="btn kecil sekunder" disabled={wa.replace(/\D/g, '').length < 5 || mencari} onClick={cariWa}>
                    {mencari ? 'Mencari...' : 'Cari'}
                  </button>
                </div>
              )}
              {pesanMember ? (
                <p className="galat-kolom kecil" role="alert">
                  {pesanMember}
                </p>
              ) : null}
            </div>

            <dl className="lk-jumlah-dl">
              <div>
                <dt>Subtotal</dt>
                <dd>{rupiah(t.sub)}</dd>
              </div>
              {t.discPromo > 0 && t.promo ? (
                <div>
                  <dt>Potongan promo {labelPromo(t.promo)}</dt>
                  <dd>-{rupiah(t.discPromo)}</dd>
                </div>
              ) : t.disc > 0 ? (
                <div>
                  <dt>Potongan member {member ? labelPotonganMember(member) : ''}</dt>
                  <dd>-{rupiah(t.disc)}</dd>
                </div>
              ) : null}
              {biaya.service > 0 ? (
                <div>
                  <dt>Service {biaya.service.toLocaleString('id-ID')}%</dt>
                  <dd>{rupiah(t.svc)}</dd>
                </div>
              ) : null}
              {biaya.pajak > 0 ? (
                <div>
                  <dt>Pajak {biaya.pajak.toLocaleString('id-ID')}%</dt>
                  <dd>{rupiah(t.tax)}</dd>
                </div>
              ) : null}
              <div className={pembulatan ? undefined : 'lk-total'}>
                <dt>Total</dt>
                <dd>{rupiah(t.total)}</dd>
              </div>
              {pembulatan ? (
                <>
                  <div>
                    <dt>Pembulatan tunai</dt>
                    <dd>
                      {pembulatan > 0 ? '+' : '-'}
                      {rupiah(Math.abs(pembulatan))}
                    </dd>
                  </div>
                  <div className="lk-total">
                    <dt>Total bayar</dt>
                    <dd>{rupiah(totalBayar)}</dd>
                  </div>
                </>
              ) : null}
            </dl>

            <fieldset className="lk-bayar">
              <legend>Pembayaran</legend>
              {bayar.map((b, i) => {
                const m = metode.find((x) => x.id === b.metodeId)
                return (
                  <div key={b.kunci} className="lk-bayar-baris">
                    <div className="lk-bayar-isi">
                      <label className="sr" htmlFor={`k-metode-${i}`}>
                        Metode bayar {i + 1}
                      </label>
                      <select
                        id={`k-metode-${i}`}
                        value={b.metodeId}
                        onChange={(e) => {
                          const baru = metode.find((x) => x.id === Number(e.target.value))
                          // Non tunai yang dipilih pada baris kosong atau baris otomatis langsung mengikuti total. Jumlah yang
                          // sudah diketik kasir dibiarkan. Pindah ke tunai mengosongkan baris otomatis, karena uang diterima
                          // selalu diisi kasir.
                          const ikut = b.otomatis || !angka(b.jumlah)
                          ubahBayar(b.kunci, baru?.tunai ? { metodeId: Number(e.target.value), otomatis: false, jumlah: b.otomatis ? '' : b.jumlah } : { metodeId: Number(e.target.value), otomatis: ikut, jumlah: ikut ? '' : b.jumlah })
                        }}
                      >
                        {metode.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                      <label className="sr" htmlFor={`k-jumlah-${i}`}>
                        {m?.tunai ? 'Uang diterima' : `Jumlah ${m?.name ?? ''}`}
                      </label>
                      <span className="kolom-awalan">
                        <span aria-hidden="true">Rp</span>
                        <input
                          id={`k-jumlah-${i}`}
                          inputMode="numeric"
                          autoComplete="off"
                          value={b.otomatis ? ribuan(jumlahBayar[i]) : b.jumlah}
                          maxLength={15}
                          onChange={(e) => ubahBayar(b.kunci, { jumlah: ribuan(angka(e.target.value)), otomatis: false })}
                          placeholder={m?.tunai ? 'Uang diterima' : 'Jumlah'}
                        />
                      </span>
                      {bayar.length > 1 ? (
                        <button type="button" className="lk-hapus" onClick={() => setBayar((s) => s.filter((x) => x.kunci !== b.kunci))} aria-label={`Hapus pembayaran ${m?.name ?? i + 1}`}>
                          ×
                        </button>
                      ) : null}
                    </div>
                    {m?.tunai && cepat.length ? (
                      <div className="lk-cepat">
                        {cepat.map((n) => (
                          // Uang pas tetap mengikuti total bila pesanan ditambah; nominal lain dianggap diketik kasir.
                          <button key={n} type="button" className="btn kecil sekunder" onClick={() => ubahBayar(b.kunci, n === sisaTunai ? { jumlah: '', otomatis: true } : { jumlah: ribuan(n), otomatis: false })}>
                            {n === sisaTunai ? 'Uang pas' : ribuan(n)}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {!m?.tunai && !b.otomatis && !adaBarisTunai && keranjang.length > 0 && jumlahBayar[i] !== Math.max(0, t.total - (nonTunai - jumlahBayar[i])) ? (
                      <div className="lk-cepat">
                        <button type="button" className="btn kecil sekunder" onClick={() => ubahBayar(b.kunci, { jumlah: '', otomatis: true })}>
                          Samakan dengan total
                        </button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
              {bayar.length < metode.length ? (
                <button
                  type="button"
                  className="tautan-tombol"
                  onClick={() => {
                    const dipakai = new Set(bayar.map((b) => b.metodeId))
                    const lain = metode.find((m) => !dipakai.has(m.id))
                    if (lain) setBayar((s) => [...s, { kunci: Date.now(), metodeId: lain.id, jumlah: '', otomatis: !lain.tunai }])
                  }}
                >
                  + Tambah metode bayar
                </button>
              ) : null}
            </fieldset>

            {bagi ? (
              bagi.ok ? (
                <p className="lk-kembali" role="status">
                  Kembalian <b>{rupiah(bagi.kembalian)}</b>
                </p>
              ) : (
                <p className={masukanBayar.some((b) => b.jumlah > 0) ? 'lk-selisih' : 'redup kecil'} role="status">
                  {bagi.pesan}
                </p>
              )
            ) : null}

            <input type="hidden" name="data" value={data} />
            <div className="tombol-baris">
              <TombolKirim kelas="btn lebar lk-tombol-bayar">Bayar {keranjang.length ? rupiah(totalBayar) : ''}</TombolKirim>
              {keranjang.length ? (
                <button type="button" className="tautan-tombol" onClick={kosongkan}>
                  Kosongkan pesanan
                </button>
              ) : null}
            </div>
          </form>
        </aside>
      </div>
      {dialog ? (
        <DialogPilihan
          key={dialog.kunci}
          menu={dialog}
          tutup={() => setDialog(null)}
          tambah={(pilihan) => {
            masukkan(dialog, pilihan)
            setDialog(null)
          }}
        />
      ) : null}
      {keranjang.length && !panelTampak ? (
        <div className="lk-bar-hp">
          <span>
            {jumlahItem} item · <b>{rupiah(totalBayar)}</b>
          </span>
          <a href="#keranjang" className="btn kecil">
            Ke pembayaran
          </a>
        </div>
      ) : null}
    </>
  )
}

// Dialog pilihan tambahan (KONTRAK 11 butir 175). Pilihan bawaan sudah tercentang; grup wajib harus dipilih sebelum menu
// masuk keranjang. Pemeriksaannya memakai periksaPilihan yang sama dengan server.
function DialogPilihan({ menu, tutup, tambah }: { menu: Ubin; tutup: () => void; tambah: (pilihan: PilihanKasir[]) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [dipilih, setDipilih] = useState<number[]>(() => pilihanBawaan(menu.grup))
  const [pesan, setPesan] = useState('')
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  const semua = menu.grup.flatMap((g) => g.pilihan)
  const harga = hargaDenganPilihan(
    menu.price,
    semua.filter((p) => dipilih.includes(p.id)),
  )
  const pilih = (g: GrupKasir, id: number | null, nyala: boolean) => {
    setPesan('')
    setDipilih((d) => {
      const diGrup = new Set(g.pilihan.map((p) => p.id))
      if (g.maks === 1) return [...d.filter((x) => !diGrup.has(x)), ...(nyala && id !== null ? [id] : [])]
      return nyala && id !== null ? [...d, id] : d.filter((x) => x !== id)
    })
  }
  const kirim = () => {
    const r = periksaPilihan(menu.name, menu.grup, dipilih)
    if (!r.ok) setPesan(r.pesan)
    else tambah(r.pilihan)
  }
  return (
    <dialog
      ref={ref}
      className="lk-dialog"
      aria-labelledby="j-dialog-pilihan"
      onCancel={(e) => {
        e.preventDefault()
        tutup()
      }}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          kirim()
        }}
      >
        <div className="lk-dialog-kepala">
          <h2 id="j-dialog-pilihan">{menu.name}</h2>
          <span>{rupiah(menu.price)}</span>
        </div>
        {menu.grup.map((g) => {
          const isi = g.pilihan.filter((p) => dipilih.includes(p.id)).length
          return (
            <fieldset key={g.id} className="lk-grup">
              <legend>
                {g.nama} <small>{`${g.wajib ? 'wajib' : 'opsional'}, ${g.maks === 1 ? 'pilih 1' : `paling banyak ${g.maks}`}`}</small>
              </legend>
              {!g.wajib && g.maks === 1 ? (
                <label className={`lk-opsi${isi ? '' : ' aktif'}`}>
                  <input type="radio" name={`grup-${g.id}`} checked={!isi} onChange={() => pilih(g, null, false)} />
                  <span>Tanpa {g.nama.toLowerCase()}</span>
                  <span className="lk-opsi-harga" />
                </label>
              ) : null}
              {g.pilihan.map((p) => {
                const nyala = dipilih.includes(p.id)
                const penuh = g.maks > 1 && !nyala && isi >= g.maks
                return (
                  <label key={p.id} className={`lk-opsi${nyala ? ' aktif' : ''}`}>
                    <input type={g.maks === 1 ? 'radio' : 'checkbox'} name={`grup-${g.id}`} checked={nyala} disabled={penuh} onChange={(e) => pilih(g, p.id, e.target.checked)} />
                    <span>{p.nama}</span>
                    <span className="lk-opsi-harga">{p.tambah ? `+${rupiah(p.tambah)}` : ''}</span>
                  </label>
                )
              })}
            </fieldset>
          )
        })}
        {pesan ? (
          <p className="galat-kolom" role="alert">
            {pesan}
          </p>
        ) : null}
        <div className="lk-dialog-kaki">
          <button type="button" className="btn sekunder" onClick={tutup}>
            Batal
          </button>
          <button type="submit" className="btn">
            Tambah {rupiah(harga)}
          </button>
        </div>
      </form>
    </dialog>
  )
}
