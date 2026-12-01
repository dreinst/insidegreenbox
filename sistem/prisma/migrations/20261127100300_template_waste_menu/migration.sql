-- Template kerja staf tahap 1 (KONTRAK 11 butir 167): waste menu, padanan tabel Menu Waste/Boros di Form Penjualan.
-- Satu baris per menu yang dibuang atau rusak. Bahan resep keluar lewat mesin stok (doc_type menu_waste) dan nilainya
-- dijurnal ke kunci pemetaan baru beban_waste. Langsung berlaku (Diposting) saat dicatat; pembatalan membalik stok dan
-- jurnal.
CREATE TABLE "menu_waste" (
    "id" SERIAL NOT NULL,
    "no" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "location_id" INTEGER NOT NULL,
    "shift_id" INTEGER,
    "menu_item_id" INTEGER NOT NULL,
    "menu_name" TEXT NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "reason" TEXT NOT NULL,
    "value" BIGINT NOT NULL DEFAULT 0,
    "no_recipe" BOOLEAN NOT NULL DEFAULT false,
    "status" "doc_status" NOT NULL DEFAULT 'Diposting',
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_by" INTEGER,
    "posted_at" TIMESTAMPTZ(6),
    "cancelled_by" INTEGER,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "reversal_journal_id" INTEGER,

    CONSTRAINT "menu_waste_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "menu_waste_qty_sah" CHECK ("qty" > 0),
    CONSTRAINT "menu_waste_nilai_sah" CHECK ("value" >= 0),
    CONSTRAINT "menu_waste_status_sah" CHECK ("status" IN ('Diposting', 'Batal'))
);

CREATE UNIQUE INDEX "menu_waste_no_key" ON "menu_waste"("no");
CREATE INDEX "menu_waste_date_idx" ON "menu_waste"("date");
CREATE INDEX "menu_waste_menu_item_id_idx" ON "menu_waste"("menu_item_id");

ALTER TABLE "menu_waste" ADD CONSTRAINT "menu_waste_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "menu_waste" ADD CONSTRAINT "menu_waste_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "menu_waste" ADD CONSTRAINT "menu_waste_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Akun bawaan dan kunci pemetaan beban waste. Owner bisa memetakannya ke akun HPP atau beban lain.
INSERT INTO "account" ("code", "name", "kind", "is_cash_bank", "is_postable", "parent_id")
SELECT '6-1800', 'Beban Waste Menu', 'Beban'::"account_kind", false, true, (SELECT a.id FROM "account" a WHERE a.code = '6-1000')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "account_mapping" ("key", "account_id", "updated_at")
SELECT 'beban_waste', a."id", now() FROM "account" a WHERE a."code" = '6-1800'
ON CONFLICT ("key") DO NOTHING;

-- Menu Waste Menu (stok.waste): Owner dan Superadmin Lihat, Tambah, Posting (batal); Admin sama; Kasir Lihat dan
-- Tambah (staf bar dan kitchen masuk dengan PIN sebagai Kasir); Finance tanpa akses. Seed juga mengisinya.
INSERT INTO "role_permission" ("role_id", "menu_code", "can_view", "can_create", "can_post", "updated_at")
SELECT "id", 'stok.waste', true, true, true, now() FROM "role" WHERE "code" IN ('owner', 'superadmin', 'admin')
ON CONFLICT ("role_id", "menu_code") DO NOTHING;
INSERT INTO "role_permission" ("role_id", "menu_code", "can_view", "can_create", "can_post", "updated_at")
SELECT "id", 'stok.waste', true, true, false, now() FROM "role" WHERE "code" = 'kasir'
ON CONFLICT ("role_id", "menu_code") DO NOTHING;
INSERT INTO "role_permission" ("role_id", "menu_code", "can_view", "can_create", "can_post", "updated_at")
SELECT "id", 'stok.waste', false, false, false, now() FROM "role" WHERE "code" = 'finance'
ON CONFLICT ("role_id", "menu_code") DO NOTHING;

-- Alasan penyesuaian bawaan "Pecah" untuk barang pecah (gelas, piring) yang tercatat sebagai produk stok.
INSERT INTO "stock_reason" ("name", "applies_to")
SELECT 'Pecah', 'sesuai' WHERE NOT EXISTS (SELECT 1 FROM "stock_reason" WHERE lower("name") = 'pecah');
