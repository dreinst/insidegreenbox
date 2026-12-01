'use client'
import { useActionState, useState } from 'react'
import { galatKolom, nilaiAwal, PesanHasil, TombolKirim } from '@/components/form'
import { KolomAngka, KolomPin, KolomTeks } from '@/components/kasir-form'
import { HASIL_AWAL, type HasilAksi } from '@/lib/aksi'
import { PECAHAN, rupiah } from '@/lib/hitung-kasir'

type Aksi = (sebelum: HasilAksi, fd: FormData) => Promise<HasilAksi>

export function FormBuka({ aksi }: { aksi: Aksi }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return (
    <form action={kirim} key={hasil.n} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <div className="kisi-form">
        <KolomAngka nama="modal" label="Modal awal laci" hasil={hasil} awal="200000" wajib bantuan="Uang yang ada di laci saat shift dimulai." />
      </div>
      <div className="tombol-baris">
        <TombolKirim>Buka shift</TombolKirim>
      </div>
    </form>
  )
}

// Pengambilan yang bisa dikembalikan di laci ini (KONTRAK 11 butir 167).
export type PilihanKembali = { id: number; label: string; sisa: number }

export function FormKas({ aksi, pengguna, terbuka }: { aksi: Aksi; pengguna: { id: number; name: string }[]; terbuka: PilihanKembali[] }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return <IsiKas key={hasil.n} hasil={hasil} kirim={kirim} pengguna={pengguna} terbuka={terbuka} />
}

function IsiKas({ hasil, kirim, pengguna, terbuka }: { hasil: HasilAksi; kirim: (fd: FormData) => void; pengguna: { id: number; name: string }[]; terbuka: PilihanKembali[] }) {
  const galat = galatKolom(hasil, 'jenis')
  const [jenis, setJenis] = useState(nilaiAwal(hasil, 'jenis', 'keluar'))
  const [pengambil, setPengambil] = useState(nilaiAwal(hasil, 'diambilOleh', ''))
  const [kembaliDari, setKembaliDari] = useState(nilaiAwal(hasil, 'kembaliDari', ''))
  const galatPengambil = galatKolom(hasil, 'diambilOleh')
  const galatKembali = galatKolom(hasil, 'kembaliDari')
  const keluar = jenis === 'keluar'
  return (
    <form action={kirim} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <fieldset className={`pilih-jenis${galat ? ' salah' : ''}`}>
        <legend>Jenis</legend>
        <label>
          <input type="radio" name="jenis" value="keluar" checked={keluar} onChange={() => setJenis('keluar')} /> Kas keluar atau ambil uang
        </label>
        <label>
          <input type="radio" name="jenis" value="masuk" checked={!keluar} onChange={() => setJenis('masuk')} /> Kas masuk atau pengembalian
        </label>
        {galat ? <small className="galat-kolom">{galat}</small> : null}
      </fieldset>
      <div className="kisi-form jarak-atas">
        <KolomAngka nama="jumlah" label="Jumlah" hasil={hasil} wajib />
        {keluar ? (
          <div className={`kolom${galatPengambil ? ' salah' : ''}`}>
            <label htmlFor="k-diambilOleh">Diambil oleh (boleh kosong)</label>
            <select id="k-diambilOleh" name="diambilOleh" value={pengambil} onChange={(e) => setPengambil(e.target.value)} aria-invalid={galatPengambil ? true : undefined} aria-describedby={galatPengambil ? 'g-diambilOleh' : 'b-diambilOleh'}>
              <option value="">Tidak disebut</option>
              {pengguna.map((u) => (
                <option key={u.id} value={`u:${u.id}`}>
                  {u.name}
                </option>
              ))}
              <option value="lain">Nama lain</option>
            </select>
            {galatPengambil ? (
              <small id="g-diambilOleh" className="galat-kolom">
                {galatPengambil}
              </small>
            ) : (
              <small id="b-diambilOleh">Isi bila uang diambil orang lain, misalnya untuk belanja mendadak.</small>
            )}
          </div>
        ) : terbuka.length ? (
          <div className={`kolom${galatKembali ? ' salah' : ''}`}>
            <label htmlFor="k-kembaliDari">Pengembalian dari (boleh kosong)</label>
            <select id="k-kembaliDari" name="kembaliDari" value={kembaliDari} onChange={(e) => setKembaliDari(e.target.value)} aria-invalid={galatKembali ? true : undefined} aria-describedby={galatKembali ? 'g-kembaliDari' : 'b-kembaliDari'}>
              <option value="">Bukan pengembalian</option>
              {terbuka.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.label}
                </option>
              ))}
            </select>
            {galatKembali ? (
              <small id="g-kembaliDari" className="galat-kolom">
                {galatKembali}
              </small>
            ) : (
              <small id="b-kembaliDari">Pilih pengambilan yang uangnya dikembalikan ke laci.</small>
            )}
          </div>
        ) : null}
        {keluar && pengambil === 'lain' ? <KolomTeks nama="namaPengambil" label="Nama pengambil" hasil={hasil} wajib maxLength={80} /> : null}
        <KolomTeks
          nama="alasan"
          label={keluar ? 'Keperluan' : kembaliDari ? 'Alasan (boleh kosong)' : 'Alasan'}
          hasil={hasil}
          wajib={keluar || !kembaliDari}
          maxLength={120}
          bantuan={keluar ? 'Contoh: beli es batu, belanja pasar, pinjam sementara.' : kembaliDari ? 'Kosong berarti "Pengembalian" dengan nama pengambil.' : 'Contoh: tambah uang receh dari kas besar.'}
        />
      </div>
      {keluar ? (
        <div className="kolom centang">
          <label className="centang-baris">
            <input type="checkbox" name="harusKembali" defaultChecked={nilaiAwal(hasil, 'harusKembali', '') === 'on'} /> Uang ini harus dikembalikan ke laci
          </label>
        </div>
      ) : null}
      <div className="tombol-baris">
        <TombolKirim kelas="btn sekunder">Catat kas laci</TombolKirim>
      </div>
    </form>
  )
}

export function FormTutup({ aksi, penerima = [] }: { aksi: Aksi; penerima?: { id: number; name: string }[] }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return <IsiTutup key={hasil.n} hasil={hasil} kirim={kirim} penerima={penerima} />
}

function IsiTutup({ hasil, kirim, penerima }: { hasil: HasilAksi; kirim: (fd: FormData) => void; penerima: { id: number; name: string }[] }) {
  const awal = Object.fromEntries(PECAHAN.map((p) => [p, Number(nilaiAwal(hasil, `pecahan_${p}`, '').replace(/\D/g, '')) || 0]))
  const [lembar, setLembar] = useState<Record<number, number>>(awal)
  // Serah terima ke kasir berikutnya (KONTRAK 11 butir 168).
  const [serah, setSerah] = useState(nilaiAwal(hasil, 'serah', '') === 'on')
  const galatPenerima = galatKolom(hasil, 'penerimaId')
  const total = PECAHAN.reduce((a, p) => a + p * (lembar[p] ?? 0), 0)
  const pakaiPecahan = total > 0
  return (
    <form action={kirim} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <p className="redup">Hitung uang di laci lalu isi jumlahnya. Kas seharusnya baru tampil sesudah shift ditutup.</p>
      <div className="kisi-form">
        <KolomAngka nama="kasDihitung" label="Kas dihitung" hasil={hasil} bantuan={pakaiPecahan ? 'Diabaikan karena hitung pecahan diisi.' : 'Atau isi hitung per pecahan di bawah.'} />
      </div>
      <details className="pecahan" open={pakaiPecahan || undefined}>
        <summary>Hitung per pecahan</summary>
        <div className="pecahan-kisi">
          {PECAHAN.map((p) => (
            <label key={p} className="pecahan-baris">
              <span>{rupiah(p)}</span>
              <input
                name={`pecahan_${p}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                defaultValue={awal[p] ? String(awal[p]) : ''}
                aria-label={`Jumlah lembar atau keping ${rupiah(p)}`}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/\D/g, '')) || 0
                  setLembar((l) => ({ ...l, [p]: n }))
                }}
              />
            </label>
          ))}
        </div>
        <p className="pecahan-total" role="status">
          Total pecahan <b>{rupiah(total)}</b>
        </p>
      </details>
      <div className="kisi-form jarak-atas">
        <KolomTeks
          nama="catatan"
          label="Alasan bila uang kurang atau lebih (boleh kosong)"
          hasil={hasil}
          maxLength={200}
          bantuan="Tulis bila kamu sudah tahu sebabnya, minimal 3 huruf. Selisih baru tampil sesudah shift ditutup."
        />
      </div>
      {penerima.length ? (
        <fieldset className="serah-terima jarak-atas">
          <legend>Serah terima</legend>
          <div className="kolom centang">
            <label className="centang-baris">
              <input type="checkbox" name="serah" checked={serah} onChange={(e) => setSerah(e.target.checked)} /> Kasir berikutnya langsung melanjutkan di laci ini
            </label>
          </div>
          {serah ? (
            <div className="kisi-form">
              <div className={`kolom${galatPenerima ? ' salah' : ''}`}>
                <label htmlFor="k-penerimaId">Kasir penerima</label>
                <select id="k-penerimaId" name="penerimaId" defaultValue={nilaiAwal(hasil, 'penerimaId', '')} required aria-invalid={galatPenerima ? true : undefined} aria-describedby={galatPenerima ? 'g-penerimaId' : undefined}>
                  <option value="">Pilih kasir</option>
                  {penerima.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                {galatPenerima ? (
                  <small id="g-penerimaId" className="galat-kolom">
                    {galatPenerima}
                  </small>
                ) : null}
              </div>
              <KolomAngka nama="diserahkan" label="Uang diserahkan ke laci (boleh kosong)" hasil={hasil} bantuan="Kosong berarti semua kas dihitung diserahkan dan menjadi modal awal shift penerima. Sisanya disisihkan untuk setoran." />
              <KolomPin nama="pinPenerima" label="PIN kasir penerima" hasil={hasil} wajib bantuan="Diketik oleh kasir penerima sebagai tanda terima." />
            </div>
          ) : null}
        </fieldset>
      ) : null}
      <div className="tombol-baris">
        <TombolKirim konfirmasi={serah ? 'Tutup shift dan serahkan laci ke kasir penerima sekarang?' : 'Tutup shift sekarang? Sesudah ditutup tidak ada penjualan lagi di shift ini.'}>{serah ? 'Tutup dan serahkan' : 'Tutup shift'}</TombolKirim>
      </div>
    </form>
  )
}

// tahap 6C: alasan selisih sesudah shift ditutup.
export function FormAlasan({ aksi }: { aksi: Aksi }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return (
    <form action={kirim} key={hasil.n} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <KolomTeks nama="alasan" label="Alasan selisih" hasil={hasil} wajib maxLength={200} bantuan="Minimal 3 huruf. Contoh: kembalian pelanggan salah hitung." />
      <div className="tombol-baris">
        <TombolKirim>Simpan alasan</TombolKirim>
      </div>
    </form>
  )
}

export function FormSetujui({ aksi }: { aksi: Aksi }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return (
    <form action={kirim} key={hasil.n} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <KolomTeks nama="catatan" label="Catatan persetujuan" hasil={hasil} wajib maxLength={200} bantuan="Contoh: selisih sudah dibicarakan dan dipotong dari gaji." />
      <div className="tombol-baris">
        <TombolKirim>Setujui selisih</TombolKirim>
      </div>
    </form>
  )
}
