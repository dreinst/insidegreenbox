-- Template kerja staf tahap 1 (KONTRAK 11 butir 164): menu Posisi Kas dan Bank (kas.posisi). Bawaannya sama dengan Buku
-- Besar: Owner, Superadmin, dan Finance Lihat; Admin dan Kasir tanpa akses. Seed juga mengisinya; baris ini supaya basis
-- data yang sudah berjalan langsung punya izinnya. Baris yang sudah ada tidak ditimpa.
INSERT INTO "role_permission" ("role_id", "menu_code", "can_view", "updated_at")
SELECT "id", 'kas.posisi', true, now() FROM "role" WHERE "code" IN ('owner', 'superadmin', 'finance')
ON CONFLICT ("role_id", "menu_code") DO NOTHING;
INSERT INTO "role_permission" ("role_id", "menu_code", "can_view", "updated_at")
SELECT "id", 'kas.posisi', false, now() FROM "role" WHERE "code" IN ('admin', 'kasir')
ON CONFLICT ("role_id", "menu_code") DO NOTHING;
