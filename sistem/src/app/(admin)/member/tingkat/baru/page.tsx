import type { Metadata } from 'next'
import { FormTingkat } from '@/components/form-master'
import { PesanMaster } from '@/components/master'
import { KepalaHalaman } from '@/components/umum'
import { wajibIzin } from '@/lib/izin'
import { tambahTingkatAksi } from '../../aksi'
import { isianTingkat } from '../../medan'

export const metadata: Metadata = { title: 'Tambah tingkat' }

export default async function TingkatBaru() {
  await wajibIzin('menu.tingkat', 'T')
  return (
    <>
      <KepalaHalaman judul="Tambah tingkat" keterangan="Sesudah disimpan, tingkat semua member dihitung ulang." jejak={{ href: '/member/tingkat', label: 'Tingkat' }} />
      <PesanMaster />
      <section className="kartu">
        <FormTingkat aksi={tambahTingkatAksi} awal={isianTingkat()} tombol="Simpan tingkat" />
      </section>
    </>
  )
}
