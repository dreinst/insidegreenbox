-- Template kerja staf tahap 1 (KONTRAK 11 butir 166): serah terima shift, padanan Form Serah Terima Shift Kasir. Satu
-- baris per serah terima: shift asal yang ditutup, shift penerima yang dibuka, kas dihitung, uang yang diserahkan
-- (modal shift penerima), dan uang yang disisihkan untuk setoran. Penerima dikonfirmasi dengan PIN-nya.
CREATE TABLE "shift_handover" (
    "id" SERIAL NOT NULL,
    "from_shift_id" INTEGER NOT NULL,
    "to_shift_id" INTEGER NOT NULL,
    "counted_cash" BIGINT NOT NULL,
    "handed_cash" BIGINT NOT NULL,
    "kept_cash" BIGINT NOT NULL,
    "giver_id" INTEGER NOT NULL,
    "receiver_id" INTEGER NOT NULL,
    "confirmed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_handover_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shift_handover_uang_sah" CHECK ("handed_cash" >= 0 AND "kept_cash" >= 0 AND "counted_cash" = "handed_cash" + "kept_cash"),
    CONSTRAINT "shift_handover_beda_shift" CHECK ("from_shift_id" <> "to_shift_id")
);

CREATE UNIQUE INDEX "shift_handover_from_shift_id_key" ON "shift_handover"("from_shift_id");
CREATE UNIQUE INDEX "shift_handover_to_shift_id_key" ON "shift_handover"("to_shift_id");

ALTER TABLE "shift_handover" ADD CONSTRAINT "shift_handover_from_shift_id_fkey" FOREIGN KEY ("from_shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_handover" ADD CONSTRAINT "shift_handover_to_shift_id_fkey" FOREIGN KEY ("to_shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
