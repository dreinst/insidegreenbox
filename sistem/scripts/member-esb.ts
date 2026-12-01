// Menyiapkan tingkat member sesuai promo ESB (tugas 015, KONTRAK 11 butir 190).
// Baca  : npm run -s member:esb                 (menampilkan rencana, tanpa menulis)
// Tulis : npm run -s member:esb -- --terapkan   (satu transaksi dengan jejak audit; jalan kedua 0 perubahan)
import 'dotenv/config'
import { buatKlien } from '../src/lib/db'
import { rencanaMemberEsb, terapkanMemberEsb } from '../src/lib/member-esb'

async function main() {
  const argumen = process.argv.slice(2)
  const terapkan = argumen.length === 1 && argumen[0] === '--terapkan'
  if (argumen.length && !terapkan) throw new Error('Argumen tidak dikenal. Pilihan: tanpa argumen (baca), atau --terapkan.')
  const db = buatKlien()
  try {
    console.log(`Mode: ${terapkan ? 'tulis (--terapkan)' : 'baca (tidak menulis apa pun)'}`)
    if (terapkan) {
      const langkah = await terapkanMemberEsb(db)
      for (const l of langkah) console.log(`- ${l}`)
      console.log(`Diterapkan: ${langkah.length} perubahan.`)
      return
    }
    const { galat, langkah } = await rencanaMemberEsb(db)
    for (const g of galat) console.log(`Berhenti: ${g}`)
    for (const l of langkah) console.log(`- ${l.teks}`)
    if (galat.length) process.exitCode = 1
    else console.log(`Rencana: ${langkah.length} perubahan.`)
  } finally {
    await db.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
})
