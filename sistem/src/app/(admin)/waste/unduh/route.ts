// Unduh CSV laporan waste dengan saringan yang sama dengan halamannya. Izin sama: Lihat stok.waste; kolom nilai hanya
// untuk pemegang saklar stok.lihat_nilai.
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { wajibIzin } from '@/lib/izin'
import { saklarNyala } from '@/lib/izin-inti'
import { keCsv } from '@/lib/laporan-kolom'
import { laporanWaste, tabelWaste } from '@/lib/stok/waste'

export async function GET(req: NextRequest) {
  const p = await wajibIzin('stok.waste', 'L')
  const q = req.nextUrl.searchParams
  const d = await laporanWaste(db, { dari: q.get('dari')?.slice(0, 10), sampai: q.get('sampai')?.slice(0, 10), kelompok: q.get('kelompok')?.slice(0, 10) })
  return new Response(keCsv(tabelWaste(d, { nilai: saklarNyala(p, 'stok.lihat_nilai') })), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="waste-${d.kelompok}_${d.rentang.dari}_${d.rentang.sampai}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
