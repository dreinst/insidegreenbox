-- Opname saldo awal (KONTRAK 11 butir 182, tugas 013). Opname lama tetap opname biasa. IF NOT EXISTS supaya rilis
-- tanpa langkah manual.
ALTER TABLE "stock_opname" ADD COLUMN IF NOT EXISTS "is_opening" BOOLEAN NOT NULL DEFAULT false;
