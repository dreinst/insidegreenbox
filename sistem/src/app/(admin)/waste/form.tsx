'use client'
// Formulir Waste Menu (KONTRAK 11 butir 169): menu, jumlah porsi, alasan dengan saran, dan lokasi bahan.
import { useActionState } from 'react'
import { galatKolom, nilaiAwal, PesanHasil, TombolKirim } from '@/components/form'
import { KolomAngka, KolomTeks } from '@/components/kasir-form'
import { HASIL_AWAL, type HasilAksi } from '@/lib/aksi'

type Aksi = (sebelum: HasilAksi, fd: FormData) => Promise<HasilAksi>

function Pilih({ nama, label, hasil, pilihan, awal, kosong, bantuan }: { nama: string; label: string; hasil: HasilAksi; pilihan: { nilai: string; label: string }[]; awal?: string; kosong?: string; bantuan?: string }) {
  const galat = galatKolom(hasil, nama)
  const id = `k-${nama}`
  return (
    <div className={`kolom${galat ? ' salah' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} name={nama} defaultValue={nilaiAwal(hasil, nama, awal ?? '')} required aria-invalid={galat ? true : undefined} aria-describedby={galat ? `${id}-g` : bantuan ? `${id}-b` : undefined}>
        {kosong ? <option value="">{kosong}</option> : null}
        {pilihan.map((x) => (
          <option key={x.nilai} value={x.nilai}>
            {x.label}
          </option>
        ))}
      </select>
      {galat ? (
        <small id={`${id}-g`} className="galat-kolom">
          {galat}
        </small>
      ) : bantuan ? (
        <small id={`${id}-b`}>{bantuan}</small>
      ) : null}
    </div>
  )
}

export function FormWaste({ aksi, menu, lokasi, lokasiAwal, saran }: { aksi: Aksi; menu: { nilai: string; label: string }[]; lokasi: { nilai: string; label: string }[]; lokasiAwal: string; saran: string[] }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return (
    <form action={kirim} key={hasil.n} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <div className="kisi-form">
        <Pilih nama="menuItemId" label="Menu" hasil={hasil} pilihan={menu} kosong="Pilih menu" bantuan="Menu tanpa resep tetap tercatat, tetapi stok bahannya tidak berkurang." />
        <KolomAngka nama="qty" label="Jumlah porsi" hasil={hasil} awal="1" awalan="" wajib />
        <Pilih nama="lokasiId" label="Lokasi bahan" hasil={hasil} pilihan={lokasi} awal={lokasiAwal} bantuan="Bahan resep dikurangi dari lokasi ini." />
        <KolomTeks nama="alasan" label="Alasan" hasil={hasil} wajib maxLength={200} bantuan={`Contoh: ${saran.slice(0, 3).join(', ').toLowerCase()}.`} />
      </div>
      <div className="tombol-baris">
        <TombolKirim konfirmasi="Catat waste ini? Bahan resepnya langsung dikurangi dari stok.">Catat waste</TombolKirim>
      </div>
    </form>
  )
}

export function FormBatalWaste({ aksi }: { aksi: Aksi }) {
  const [hasil, kirim] = useActionState(aksi, HASIL_AWAL)
  return (
    <form action={kirim} key={hasil.n} className="form" noValidate>
      <PesanHasil hasil={hasil} />
      <KolomTeks nama="alasan" label="Alasan pembatalan" hasil={hasil} wajib maxLength={200} bantuan="Minimal 5 huruf. Bahan resep kembali ke stok dan jurnalnya dibalik." />
      <div className="tombol-baris">
        <TombolKirim kelas="btn bahaya" konfirmasi="Batalkan waste ini? Bahan kembali ke stok.">
          Batalkan waste
        </TombolKirim>
      </div>
    </form>
  )
}
