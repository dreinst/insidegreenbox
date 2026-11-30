-- Potongan member rupiah per transaksi (tugas 015, KONTRAK 11 butir 185 sampai 187). Data tingkat tidak diubah: tingkat
-- lama mendapat discount_amount 0 dan min_subtotal 0, jadi hitungannya tetap. Aman bila dijalankan ulang.
ALTER TABLE "member_tier" ADD COLUMN IF NOT EXISTS "discount_amount" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "member_tier" ADD COLUMN IF NOT EXISTS "min_subtotal" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "member_tier" DROP CONSTRAINT IF EXISTS "member_tier_potongan_sah";
ALTER TABLE "member_tier" ADD CONSTRAINT "member_tier_potongan_sah"
  CHECK ("discount_amount" >= 0 AND "min_subtotal" >= 0 AND ("discount_pct" = 0 OR "discount_amount" = 0));

ALTER TABLE "sale" ADD COLUMN IF NOT EXISTS "member_disc" BIGINT NOT NULL DEFAULT 0;
-- Penjualan lama. Sejak kolom disc pertama kali diisi (d3acbe0), potongan hanya berasal dari persen member. Sejak promo
-- ada (dd81ba7), tiap penjualan memakai potongan member atau promo, tidak keduanya, dan bagian promonya disimpan di
-- promo_disc. Tidak ada jenis potongan lain, jadi sisa disc sesudah promo_disc pasti potongan member. Rumusnya sama dengan
-- baris Potongan Penjualan di jurnal (butir 160).
UPDATE "sale" SET "member_disc" = "disc" - "promo_disc" WHERE "member_disc" = 0 AND "disc" > "promo_disc";
ALTER TABLE "sale" DROP CONSTRAINT IF EXISTS "sale_potongan_member_sah";
ALTER TABLE "sale" ADD CONSTRAINT "sale_potongan_member_sah" CHECK ("member_disc" >= 0 AND "member_disc" <= "disc" - "promo_disc");
