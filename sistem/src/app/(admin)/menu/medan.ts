import type { Medan } from '@/components/form-master'
import { urlFoto } from '@/lib/foto'

type Awal = { name?: string; category?: string; price?: string; description?: string; kcal?: string; featured?: boolean; image?: string | null }

export function medanMenu(kategori: { nilai: string; label: string }[], foto: string[], awal: Awal = {}): Medan[] {
  return [
    { jenis: 'teks', nama: 'name', label: 'Nama menu', awal: awal.name, wajib: true, maxLength: 80 },
    { jenis: 'pilih', nama: 'category', label: 'Kategori', awal: awal.category ?? '', pilihan: [{ nilai: '', label: 'Pilih kategori' }, ...kategori], wajib: true },
    { jenis: 'angka', nama: 'price', label: 'Harga (Rp)', awal: awal.price, wajib: true, placeholder: '38000', bantuan: 'Rupiah bulat, misalnya 38000 atau 38.000.' },
    { jenis: 'angka', nama: 'kcal', label: 'Kalori (kkal)', awal: awal.kcal, bantuan: 'Perkiraan kalori per porsi. Kosongkan bila tidak ada.' },
    { jenis: 'area', nama: 'description', label: 'Deskripsi atau catatan nutrisi', awal: awal.description, maxLength: 400, lebar: true },
    { jenis: 'foto', nama: 'foto', label: 'Foto', awal: awal.image ?? '', foto, urlAwal: urlFoto(awal.image), lebar: true },
    { jenis: 'centang', nama: 'featured', label: 'Tandai sebagai menu unggulan', awal: awal.featured ?? false },
  ]
}

export function medanPaket(menu: { nilai: string; label: string }[], foto: string[], awal: { name?: string; mainItemId?: string; drinkItemId?: string; normalPrice?: string; price?: string; image?: string | null } = {}): Medan[] {
  return [
    { jenis: 'teks', nama: 'name', label: 'Nama paket', awal: awal.name, wajib: true, maxLength: 80 },
    { jenis: 'pilih', nama: 'mainItemId', label: 'Menu utama', awal: awal.mainItemId ?? '', pilihan: [{ nilai: '', label: 'Pilih menu utama' }, ...menu], wajib: true },
    { jenis: 'pilih', nama: 'drinkItemId', label: 'Minuman', awal: awal.drinkItemId ?? '', pilihan: [{ nilai: '', label: 'Pilih minuman' }, ...menu], wajib: true },
    { jenis: 'angka', nama: 'normalPrice', label: 'Harga normal (Rp)', awal: awal.normalPrice, bantuan: 'Kosongkan untuk memakai jumlah harga menu utama dan minuman.' },
    { jenis: 'angka', nama: 'price', label: 'Harga paket (Rp)', awal: awal.price, wajib: true, placeholder: '40000', bantuan: 'Harus lebih murah dari harga normal.' },
    { jenis: 'foto', nama: 'foto', label: 'Foto paket', awal: awal.image ?? '', foto, urlAwal: urlFoto(awal.image), lebar: true },
  ]
}

// Pilihan tambahan menu (KONTRAK 11 butir 172). Id medan diberi awalan karena halamannya juga memuat formulir lain
// dengan nama medan yang sama (name, sort).
export function medanGrup(awal: { name?: string; required?: boolean; maxSelect?: string; sort?: string } = {}): Medan[] {
  return [
    { id: 'grup-name', jenis: 'teks', nama: 'name', label: 'Nama grup', awal: awal.name, wajib: true, maxLength: 40, placeholder: 'Susu' },
    {
      id: 'grup-maxSelect',
      jenis: 'pilih',
      nama: 'maxSelect',
      label: 'Paling banyak dipilih',
      awal: awal.maxSelect ?? '1',
      pilihan: ['1', '2', '3', '4', '5'].map((n) => ({ nilai: n, label: n === '1' ? '1 (pilih satu)' : `${n} pilihan` })),
      wajib: true,
    },
    { id: 'grup-sort', jenis: 'angka', nama: 'sort', label: 'Urutan', awal: awal.sort, bantuan: 'Angka kecil tampil lebih dulu di kasir. Kosongkan untuk urutan terakhir.' },
    { id: 'grup-required', jenis: 'centang', nama: 'required', label: 'Wajib dipilih sebelum menu masuk keranjang', awal: awal.required ?? false },
  ]
}

export function medanPilihan(resep: { nilai: string; label: string }[], awal: { name?: string; priceAdd?: string; bomId?: string; isDefault?: boolean; sort?: string } = {}): Medan[] {
  return [
    { id: 'pilihan-name', jenis: 'teks', nama: 'name', label: 'Nama pilihan', awal: awal.name, wajib: true, maxLength: 40, placeholder: 'Cashew' },
    { id: 'pilihan-priceAdd', jenis: 'angka', nama: 'priceAdd', label: 'Tambahan harga (Rp)', awal: awal.priceAdd, placeholder: '5000', bantuan: 'Rupiah bulat 0 sampai 1.000.000. Kosongkan atau 0 bila tanpa tambahan.' },
    { id: 'pilihan-bomId', jenis: 'pilih', nama: 'bomId', label: 'Resep pilihan', awal: awal.bomId ?? '', pilihan: [{ nilai: '', label: 'Tanpa resep' }, ...resep], bantuan: 'Bahan resep ini dipotong bersama resep menu saat dijual.', lebar: true },
    { id: 'pilihan-sort', jenis: 'angka', nama: 'sort', label: 'Urutan', awal: awal.sort, bantuan: 'Kosongkan untuk urutan terakhir.' },
    { id: 'pilihan-isDefault', jenis: 'centang', nama: 'isDefault', label: 'Pilihan bawaan (sudah tercentang di kasir)', awal: awal.isDefault ?? false },
  ]
}
