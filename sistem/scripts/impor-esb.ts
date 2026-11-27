// Impor data master ESB (satuan, bahan, resep, menu, paket, pemasok) dari salinan JSON ke basis data (tugas 007,
// KONTRAK 11 butir 165). Folder salinan dibaca dari ESB_EKSPOR_DIR. Bawaannya mode baca: mencetak rencana tanpa
// menulis. Stok dan saldo tidak pernah diimpor (saldo awal dari opname fisik di hari pindah).
// Pakai: ESB_EKSPOR_DIR=<folder> npm run -s impor:esb [-- --terapkan] [-- --lembar-opname /tmp/opname.csv]
import 'dotenv/config'
import { bacaFolderEsb } from '../src/lib/impor-esb/baca'
import { cetakHasil, cetakRencana, tulisLembarOpname } from '../src/lib/impor-esb/cetak'
import { bacaKeadaan, susunRencana } from '../src/lib/impor-esb/rencana'
import { terapkanRencana } from '../src/lib/impor-esb/terapkan'
import { buatKlien } from '../src/lib/db'

const argumen = process.argv.slice(2)
const terapkan = argumen.includes('--terapkan')
const iLembar = argumen.indexOf('--lembar-opname')
const lembar = iLembar >= 0 ? argumen[iLembar + 1] : null
const dikenal = new Set(['--terapkan', '--lembar-opname', ...(lembar ? [lembar] : [])])
const asing = argumen.filter((a) => !dikenal.has(a))

async function main() {
  if (asing.length) throw new Error(`Argumen tidak dikenal: ${asing.join(' ')}. Pilihan: --terapkan, --lembar-opname <berkas.csv>.`)
  if (iLembar >= 0 && !lembar) throw new Error('--lembar-opname butuh path berkas CSV di /tmp.')
  const folder = process.env.ESB_EKSPOR_DIR
  if (!folder) throw new Error('ESB_EKSPOR_DIR belum diisi. Isi dengan folder salinan JSON ESB.')
  const data = bacaFolderEsb(folder)
  const db = buatKlien()
  try {
    const rencana = susunRencana(data, await bacaKeadaan(db))
    console.log(`Mode: ${terapkan ? 'tulis (--terapkan)' : 'baca (tidak menulis apa pun)'}`)
    console.log(cetakRencana(rencana))
    if (terapkan) {
      console.log('')
      console.log(cetakHasil(await terapkanRencana(db, rencana)))
    }
    if (lembar) {
      const h = tulisLembarOpname(data, lembar)
      console.log(`Lembar opname: ${h.jumlah} produk ditulis ke ${h.tujuan}. Stok tidak diubah.`)
    }
  } finally {
    await db.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
