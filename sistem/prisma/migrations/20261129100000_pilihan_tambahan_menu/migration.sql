-- Pilihan tambahan (add-on) menu (KONTRAK 11 butir 171 sampai 177, keputusan pemilik 29 November 2026).
-- Grup pilihan milik satu menu (misalnya "Susu"), pilihan di dalamnya membawa tambahan harga dan resep opsional, dan
-- pilihan yang dipilih pada baris penjualan disalin nama dan tambahan harganya. Tabel baru saja, jadi IF NOT EXISTS
-- membuat rilis tanpa langkah manual. Kunci asing ditulis di dalam CREATE TABLE supaya ikut terlewati bila tabel sudah ada.
CREATE TABLE IF NOT EXISTS "menu_option_group" (
    "id" SERIAL NOT NULL,
    "menu_item_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "max_select" INTEGER NOT NULL DEFAULT 1,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" INTEGER,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "menu_option_group_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "menu_option_group_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "menu_option_group_maks_sah" CHECK ("max_select" BETWEEN 1 AND 5),
    CONSTRAINT "menu_option_group_urutan_sah" CHECK ("sort" BETWEEN 0 AND 9999)
);

CREATE TABLE IF NOT EXISTS "menu_option" (
    "id" SERIAL NOT NULL,
    "group_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price_add" BIGINT NOT NULL DEFAULT 0,
    "bom_id" INTEGER,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" INTEGER,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "menu_option_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "menu_option_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "menu_option_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "menu_option_bom_id_fkey" FOREIGN KEY ("bom_id") REFERENCES "bom"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "menu_option_tambahan_sah" CHECK ("price_add" BETWEEN 0 AND 1000000),
    CONSTRAINT "menu_option_urutan_sah" CHECK ("sort" BETWEEN 0 AND 9999)
);

CREATE TABLE IF NOT EXISTS "sale_line_option" (
    "id" SERIAL NOT NULL,
    "sale_line_id" INTEGER NOT NULL,
    "menu_option_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price_add" BIGINT NOT NULL,

    CONSTRAINT "sale_line_option_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sale_line_option_sale_line_id_fkey" FOREIGN KEY ("sale_line_id") REFERENCES "sale_line"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "sale_line_option_menu_option_id_fkey" FOREIGN KEY ("menu_option_id") REFERENCES "menu_option"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sale_line_option_tambahan_sah" CHECK ("price_add" BETWEEN 0 AND 1000000)
);

CREATE INDEX IF NOT EXISTS "menu_option_group_menu_item_id_idx" ON "menu_option_group"("menu_item_id");
CREATE INDEX IF NOT EXISTS "menu_option_group_id_idx" ON "menu_option"("group_id");
CREATE INDEX IF NOT EXISTS "sale_line_option_sale_line_id_idx" ON "sale_line_option"("sale_line_id");
