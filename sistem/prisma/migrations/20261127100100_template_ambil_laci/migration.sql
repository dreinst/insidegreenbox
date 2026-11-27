-- Template kerja staf tahap 1 (KONTRAK 11 butir 165): pengambilan uang laci, padanan slip Form Pengambilan Uang Kas.
-- Kas keluar laci mencatat pengambilnya (pengguna atau nama bebas) dan penanda harus dikembalikan; pengembalian adalah
-- kas masuk laci yang merujuk pengambilannya. Baris lama: tanpa pengambil, tidak harus kembali.
ALTER TABLE "shift_cash_move" ADD COLUMN "taken_by" INTEGER,
  ADD COLUMN "taken_by_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "must_return" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "return_of_id" INTEGER;

CREATE INDEX "shift_cash_move_return_of_id_idx" ON "shift_cash_move"("return_of_id");

ALTER TABLE "shift_cash_move" ADD CONSTRAINT "shift_cash_move_return_of_id_fkey" FOREIGN KEY ("return_of_id") REFERENCES "shift_cash_move"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hanya kas keluar yang bisa harus kembali, dan hanya kas masuk yang bisa menjadi pengembalian.
ALTER TABLE "shift_cash_move" ADD CONSTRAINT "shift_cash_move_ambil_sah" CHECK ((NOT "must_return" OR "kind" = 'keluar') AND ("return_of_id" IS NULL OR "kind" = 'masuk'));

-- Uang laci yang harus kembali tidak dibebankan: didebit ke Piutang Pengambilan Laci, lalu dikredit saat dikembalikan.
INSERT INTO "account" ("code", "name", "kind", "is_cash_bank", "is_postable", "parent_id")
SELECT '1-1900', 'Piutang Pengambilan Laci', 'Aset'::"account_kind", false, true, (SELECT a.id FROM "account" a WHERE a.code = '1-1000')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "account_mapping" ("key", "account_id", "updated_at")
SELECT 'laci_pinjam', a."id", now() FROM "account" a WHERE a."code" = '1-1900'
ON CONFLICT ("key") DO NOTHING;
