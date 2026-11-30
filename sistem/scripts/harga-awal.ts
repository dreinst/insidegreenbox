// Harga pokok awal produk (tugas 013, KONTRAK 11 butir 180 dan 181). Harga tidak dicetak, hanya ditulis ke CSV.
// Susun : ESB_EKSPOR_DIR=<folder> npm run -s harga:awal -- --susun <baru.csv>     (basis data hanya dibaca)
// Susun ulang dengan harga_manual yang sudah diisi: tambahkan --isi <lama.csv>    (WIP dihitung ulang)
// Baca  : npm run -s harga:awal -- --baca <berkas.csv>                            (rencana, tanpa menulis)
// Tulis : npm run -s harga:awal -- --baca <berkas.csv> --terapkan                 (mengisi product.last_cost)
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { buatKlien } from '../src/lib/db'
import { bacaDataHarga } from '../src/lib/impor-esb/baca'
import { bacaHargaManual, bacaProdukSistem, bacaResepSistem, cetakRencanaHarga, cetakSusun, rencanaHarga, susunHargaAwal, terapkanHarga, tulisCsvHarga } from '../src/lib/impor-esb/harga-awal'

const CARA = 'Pilihan: --susun <baru.csv> [--isi <lama.csv>], atau --baca <berkas.csv> [--terapkan].'

async function main() {
  const [mode, berkas, ...sisa] = process.argv.slice(2)
  const terapkan = mode === '--baca' && sisa.length === 1 && sisa[0] === '--terapkan'
  const isi = mode === '--susun' && sisa.length === 2 && sisa[0] === '--isi' && !sisa[1].startsWith('--') ? sisa[1] : null
  if (!['--susun', '--baca'].includes(mode) || !berkas || berkas.startsWith('--') || (sisa.length && !terapkan && !isi)) throw new Error(`Argumen tidak dikenal. ${CARA}`)
  const db = buatKlien()
  try {
    if (mode === '--susun') {
      const folder = process.env.ESB_EKSPOR_DIR
      if (!folder) throw new Error('ESB_EKSPOR_DIR belum diisi. Isi dengan folder salinan JSON ESB.')
      const manual = isi ? await bacaHargaManual(db, readFileSync(isi, 'utf8')) : undefined
      const hasil = susunHargaAwal(bacaDataHarga(folder), await bacaProdukSistem(db), await bacaResepSistem(db), manual)
      console.log(cetakSusun(hasil, tulisCsvHarga(hasil.baris, berkas)))
      return
    }
    const teks = readFileSync(berkas, 'utf8')
    console.log(`Mode: ${terapkan ? 'tulis (--terapkan)' : 'baca (tidak menulis apa pun)'}`)
    const rencana = await rencanaHarga(db, teks)
    console.log(cetakRencanaHarga(rencana))
    if (rencana.galat.length) process.exitCode = 1
    else if (terapkan) console.log(`Diterapkan: ${(await terapkanHarga(db, teks)).ubah.length} perubahan.`)
  } finally {
    await db.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
