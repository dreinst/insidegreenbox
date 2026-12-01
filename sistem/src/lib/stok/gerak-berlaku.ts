// Gerak stok yang masih berlaku untuk saldo awal (KONTRAK 11 butir 182). Semua gerak dihitung, kecuali gerak opname saldo
// awal yang sudah Batal beserta gerak baliknya. Gerak dokumen lain tetap dihitung walau dokumennya sudah dibatalkan.
// Dipakai opname saldo awal (per lokasi) dan harga:awal (semua lokasi). Tanpa impor Next.
import type { DbAtauTx } from '../db'

// Id produk yang punya gerak berlaku, di satu lokasi atau di semua lokasi.
export async function produkBergerak(tx: DbAtauTx, locationId: number | null = null) {
  const r = await tx.$queryRaw<{ product_id: number }[]>`
    SELECT DISTINCT g.product_id FROM stock_ledger g
    WHERE (${locationId}::int IS NULL OR g.location_id = ${locationId}::int)
      AND NOT EXISTS (SELECT 1 FROM stock_opname o WHERE g.doc_type = 'stock_opname' AND o.id = g.doc_id AND o.is_opening AND o.status = 'Batal')`
  return new Set(r.map((x) => x.product_id))
}
