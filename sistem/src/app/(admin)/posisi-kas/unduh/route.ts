// Unduh CSV Posisi Kas dan Bank per hari dengan saringan yang sama dengan halamannya. Izin sama: Lihat kas.posisi.
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { wajibIzin } from '@/lib/izin'
import { keCsv } from '@/lib/laporan-kolom'
import { posisiKas, tabelHarianPosisi } from '@/lib/posisi-kas'

export async function GET(req: NextRequest) {
  await wajibIzin('kas.posisi', 'L')
  const q = req.nextUrl.searchParams
  const d = await posisiKas(db, { dari: q.get('dari')?.slice(0, 10), sampai: q.get('sampai')?.slice(0, 10) })
  return new Response(keCsv(tabelHarianPosisi(d)), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="posisi-kas_${d.rentang.dari}_${d.rentang.sampai}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
