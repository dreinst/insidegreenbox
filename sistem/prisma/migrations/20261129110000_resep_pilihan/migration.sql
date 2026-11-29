-- Resep pilihan tambahan menu (KONTRAK 11 butir 178, audit tugas 010 putaran 1): bom.kind boleh 'pilihan', yaitu resep
-- tanpa menu dan tanpa produk hasil yang dipasang ke menu_option. CHECK lama dari migrasi tahap 4B diganti; DROP memakai
-- IF EXISTS supaya rilis tanpa langkah manual.
ALTER TABLE "bom" DROP CONSTRAINT IF EXISTS "bom_kind_sah";
ALTER TABLE "bom" ADD CONSTRAINT "bom_kind_sah" CHECK ("kind" IN ('menu', 'assembly', 'pilihan'));
