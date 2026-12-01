'use server'
// Aksi server Waste Menu (KONTRAK 11 butir 169).
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { HasilAksi } from '@/lib/aksi'
import { db } from '@/lib/db'
import { jalankanAksi } from '@/lib/izin'
import { konteksPermintaan } from '@/lib/sesi'
import { batalWaste, catatWaste } from '@/lib/stok/waste'

const data = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith('$')))

export async function catatWasteAksi(sebelum: HasilAksi, fd: FormData) {
  return jalankanAksi(sebelum, fd, 'stok.waste', 'T', async (p) => {
    const w = await catatWaste(db, await konteksPermintaan(p), p, data(fd))
    revalidatePath('/waste')
    redirect(`/waste/${w.id}?pesan=waste-catat`)
  })
}

export async function batalWasteAksi(id: number, sebelum: HasilAksi, fd: FormData) {
  return jalankanAksi(sebelum, fd, 'stok.waste', 'P', async (p) => {
    await batalWaste(db, await konteksPermintaan(p), p, id, data(fd))
    revalidatePath('/waste')
    redirect(`/waste/${id}?pesan=waste-batal`)
  })
}
