// Rencana impor master ESB (tugas 007, KONTRAK 11 butir 170). susunRencana adalah fungsi murni: dari data ESB dan
// keadaan basis data saat ini ia menghitung apa yang baru, diperbarui, dilewati, dan gagal per jenis data, tanpa
// menulis apa pun. Mode baca mencetak rencana ini; mode tulis (terapkan.ts) menjalankannya. Karena rencana dihitung
// dari keadaan terbaru, jalan kedua sesudah diterapkan menghasilkan 0 baru dan 0 diperbarui.
import type { Db } from '../db'
import { Desimal } from '../stok/angka'
import type { DataEsb, FormulaEsb, MenuEsb, ProdukEsb } from './baca'

// ===== Kunci pencocokan =====

// Satuan: tanpa peduli huruf besar dan spasi ("batch@1200ml" sama dengan "batch @1200ML").
export const kunciSatuan = (s: string) => s.toLowerCase().replace(/\s+/g, '')
// Padanan satuan ESB dan satuan sistem (aturan 1 sesudah putaran 1): GR = gram, ML = mililiter, KG = kilogram,
// LITER = liter, PCS = pcs, tanpa peduli huruf besar. Padanan lain tidak ditebak.
export const PADANAN_SATUAN: Record<string, string> = { gr: 'gram', ml: 'mililiter', kg: 'kilogram', liter: 'liter', pcs: 'pcs' }
export const kanonSatuan = (s: string) => PADANAN_SATUAN[kunciSatuan(s)] ?? kunciSatuan(s)

// Peta satuan sistem: dicari menurut nama persis (tanpa huruf besar dan spasi) dulu, lalu menurut padanan. Bila dua
// satuan berpadanan sama (misalnya `GR` dan `gram` sudah sama-sama ada), yang dicatat lebih dulu yang dipakai.
export function petaSatuan<T>(daftar: { name: string; nilai: T }[]) {
  const persis = new Map<string, T>()
  const kanon = new Map<string, T>()
  const tambah = (name: string, nilai: T) => {
    if (!persis.has(kunciSatuan(name))) persis.set(kunciSatuan(name), nilai)
    if (!kanon.has(kanonSatuan(name))) kanon.set(kanonSatuan(name), nilai)
  }
  for (const d of daftar) tambah(d.name, d.nilai)
  return { cari: (name: string) => persis.get(kunciSatuan(name)) ?? kanon.get(kanonSatuan(name)), tambah }
}
// Produk, kategori, resep, paket, pemasok: tanpa peduli huruf besar, spasi ganda dirapatkan.
export const kunciNama = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
// Menu: tanpa peduli huruf besar, spasi, dan tanda baca ("Beef-Sando" sama dengan "beef sando").
export const kunciMenu = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
// Kode kategori menu baru dari nama detail kategori ESB.
export const kodeKategoriMenu = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'esb'
export const kodeProdukEsb = (idEsb: string) => `ESB-${idEsb.padStart(3, '0')}`
export const kodePemasokEsb = (urut: number) => `SUP-ESB-${String(urut).padStart(3, '0')}`

export const JENIS_PRODUK_ESB: Record<string, 'bahan' | 'setengah_jadi'> = { 'RAW MATERIAL': 'bahan', WIP: 'setengah_jadi' }
export const HARGA_MAKS = 10_000_000n
export const BATAS_BAHAN_RESEP = 60

// Padanan nama metode bayar ESB ke metode bayar sistem. Hanya dipakai untuk daftar di laporan, tidak menulis apa pun.
export const PADANAN_METODE: Record<string, string> = { cash: 'tunai', 'qris mandiri': 'qris', 'edc mandiri': 'debit mandiri' }

// ===== Keadaan basis data =====

export type Keadaan = {
  satuan: { id: number; name: string }[]
  kategoriProduk: { id: number; name: string }[]
  produk: { id: number; code: string; name: string; satuanDasar: string }[]
  resep: { id: number; code: string; name: string; kind: string }[]
  kategoriMenu: { code: string; name: string }[]
  menu: { id: number; name: string; price: bigint; category: string; bomId: number | null; bomName: string | null; active: boolean }[]
  paket: { name: string }[]
  pemasok: { code: string; name: string }[]
  metodeBayar: { name: string }[]
}

export async function bacaKeadaan(db: Db): Promise<Keadaan> {
  const [satuan, kategoriProduk, produk, resep, kategoriMenu, menu, paket, pemasok, metodeBayar] = await Promise.all([
    db.unit.findMany({ select: { id: true, name: true }, orderBy: { id: 'asc' } }),
    db.productCategory.findMany({ select: { id: true, name: true }, orderBy: { id: 'asc' } }),
    db.product.findMany({ select: { id: true, code: true, name: true, baseUnit: { select: { name: true } } }, orderBy: { id: 'asc' } }),
    db.bom.findMany({ select: { id: true, code: true, name: true, kind: true }, orderBy: { id: 'asc' } }),
    db.menuCategory.findMany({ select: { code: true, name: true }, orderBy: { id: 'asc' } }),
    db.menuItem.findMany({ select: { id: true, name: true, price: true, category: true, bomId: true, active: true, bom: { select: { name: true } } }, orderBy: { id: 'asc' } }),
    db.menuSet.findMany({ select: { name: true } }),
    db.supplier.findMany({ select: { code: true, name: true } }),
    db.paymentMethod.findMany({ select: { name: true } }),
  ])
  return {
    satuan,
    kategoriProduk,
    produk: produk.map((p) => ({ id: p.id, code: p.code, name: p.name, satuanDasar: p.baseUnit.name })),
    resep,
    kategoriMenu,
    menu: menu.map((m) => ({ id: m.id, name: m.name, price: m.price, category: m.category, bomId: m.bomId, bomName: m.bom?.name ?? null, active: m.active })),
    paket,
    pemasok,
    metodeBayar,
  }
}

// ===== Bentuk rencana =====

export type Lewat = { nama: string; alasan: string }
export type SatuanBaru = { name: string; symbol: string; active: boolean }
export type KonversiBaru = { satuan: string; faktor: Desimal; beli: boolean; bawaan: boolean }
export type ProdukBaru = { code: string; name: string; kind: string; kategori: string; satuanDasar: string; purchasable: boolean; active: boolean; konversi: KonversiBaru[] }
export type BarisResepBaru = { produk: string; qty: Desimal }
export type ResepBaru = { name: string; kind: 'menu' | 'assembly'; produkHasil: string | null; outputQty: Desimal; baris: BarisResepBaru[] }
export type MenuBaru = { name: string; kategori: string; price: bigint; active: boolean; resep: string | null }
export type MenuUbah = { id: number; name: string; hargaLama: bigint; hargaBaru: bigint; resepLama: string | null; resepBaru: string | null }
export type PaketBaru = { name: string; utama: string; minuman: string; normalPrice: bigint; price: bigint; active: boolean }
export type PemasokBaru = { code: string; name: string; creditDays: number; address: string; contact: string; phone: string; active: boolean }

export type Rencana = {
  sumber: { satuan: number; bahan: number; formula: number; barisFormula: number; menu: number; menuAktif: number; paket: number; paketDuaIsi: number; pemasok: number }
  satuan: { baru: SatuanBaru[]; dilewati: Lewat[] }
  kategoriProduk: { baru: { name: string; kind: string }[]; dilewati: Lewat[] }
  produk: { baru: ProdukBaru[]; dilewati: Lewat[]; gagal: Lewat[]; konversiNonaktif: number }
  resep: { baru: ResepBaru[]; dilewati: Lewat[]; gagal: Lewat[] }
  kategoriMenu: { baru: { code: string; name: string }[]; dilewati: Lewat[] }
  menu: { baru: MenuBaru[]; diperbarui: MenuUbah[]; dilewati: Lewat[]; gagal: Lewat[] }
  paket: { baru: PaketBaru[]; dilewati: Lewat[]; gagal: Lewat[] }
  pemasok: { baru: PemasokBaru[]; dilewati: Lewat[] }
  catatan: {
    menuLamaTanpaEsb: string[]
    hargaBeda: { nama: string; dineIn: bigint | null; takeaway: bigint | null; esbOrder: bigint | null }[]
    metodeTanpaPadanan: string[]
    pilihanSusu: string[]
    resepTanpaMenu: string[]
  }
}

// ===== Penyusun =====

// Satuan dasar dan faktor satuan sebuah produk ESB. Null bila tabel satuannya kosong atau tidak punya satuan dasar.
export function satuanDasarEsb(p: ProdukEsb) {
  const dasar = p.satuan.filter((s) => s.dasar)
  return dasar.length === 1 ? dasar[0].nama : null
}
export const faktorEsb = (p: ProdukEsb, satuan: string) => p.satuan.find((s) => kunciSatuan(s.nama) === kunciSatuan(satuan))?.faktor ?? null

// Pencocokan produk ESB ke produk sistem: kode ESB dulu, lalu nama (dipakai juga oleh harga-awal.ts).
export function pencocokProduk<T extends { code: string; name: string }>(produk: T[]) {
  const perKode = new Map(produk.map((p) => [p.code, p]))
  const perNama = new Map(produk.map((p) => [kunciNama(p.name), p]))
  return (p: ProdukEsb) => {
    const adaKode = perKode.get(kodeProdukEsb(p.idEsb))
    return { adaKode, ada: adaKode ?? perNama.get(kunciNama(p.nama)) }
  }
}

// Produk yang bisa dipakai resep: nama produk sistem, satuan dasarnya, dan data ESB-nya. Kuncinya kunciNama nama ESB.
export type ProdukPakai = { nama: string; satuanDasar: string; esb: ProdukEsb }

// Qty bahan dalam satuan dasar ESB produk itu, 3 desimal. Null bila satuannya tidak ada di tabel satuan produk.
function qtyDasar(bahan: { esb: ProdukEsb }, satuanTeks: string, qty: Desimal) {
  const f = faktorEsb(bahan.esb, satuanTeks)
  return f && f.gt(0) ? qty.mul(f).toDecimalPlaces(3, Desimal.ROUND_HALF_UP) : null
}

// Paket ESB tidak menyimpan nama menu paketnya. Menu paket (kategori berisi kata "paket") dipasangkan dengan isi paket
// menurut jumlah kata yang sama di namanya. Pasangan hanya diterima bila skor tertinggi tunggal dan saling memilih.
function pasangkanPaket(menuPaket: MenuEsb[], paket: { idEsb: number; nama: string[] }[]) {
  const kata = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean))
  const skor = (m: MenuEsb, p: { nama: string[] }) => {
    const a = kata(m.nama)
    return [...kata(p.nama.join(' '))].filter((w) => a.has(w)).length
  }
  const terbaik = <T, U>(x: T, daftar: U[], f: (x: T, y: U) => number) => {
    const urut = daftar.map((y) => ({ y, s: f(x, y) })).sort((a, b) => b.s - a.s)
    return urut.length && urut[0].s > 0 && (urut.length === 1 || urut[0].s > urut[1].s) ? urut[0].y : null
  }
  const hasil = new Map<number, MenuEsb>()
  for (const p of paket) {
    const m = terbaik(p, menuPaket, (a, b) => skor(b, a))
    if (m && terbaik(m, paket, skor) === p) hasil.set(p.idEsb, m)
  }
  return hasil
}

export function susunRencana(data: DataEsb, k: Keadaan): Rencana {
  // --- Satuan ---
  const satuanAda = petaSatuan(k.satuan.map((s) => ({ name: s.name, nilai: s.name })))
  const satuanRencana = petaSatuan(k.satuan.map((s) => ({ name: s.name, nilai: s.name })))
  const namaSatuan = (s: string) => satuanRencana.cari(s) ?? s
  const satuan: Rencana['satuan'] = { baru: [], dilewati: [] }
  const calonSatuan = [...data.satuan.map((s) => ({ nama: s.nama, aktif: s.aktif })), ...data.produk.flatMap((p) => p.satuan.map((s) => ({ nama: s.nama, aktif: true })))]
  const sudahDicek = new Set<string>()
  for (const s of calonSatuan) {
    const kunci = kanonSatuan(s.nama)
    if (!kunci || sudahDicek.has(kunci)) continue
    sudahDicek.add(kunci)
    const ada = satuanAda.cari(s.nama)
    if (ada) satuan.dilewati.push({ nama: s.nama, alasan: ada === s.nama ? 'sudah ada' : `sudah ada sebagai ${ada}` })
    else {
      satuan.baru.push({ name: s.nama, symbol: s.nama, active: s.aktif })
      satuanRencana.tambah(s.nama, s.nama)
    }
  }

  // --- Kategori produk dan produk ---
  const kategoriAda = new Map(k.kategoriProduk.map((c) => [kunciNama(c.name), c.name]))
  const kategoriProduk: Rencana['kategoriProduk'] = { baru: [], dilewati: [] }
  const produk: Rencana['produk'] = { baru: [], dilewati: [], gagal: [], konversiNonaktif: 0 }
  const cocokkan = pencocokProduk(k.produk)
  const produkPakai = new Map<string, ProdukPakai>()
  const produkGagal = new Map<string, string>()
  for (const p of data.produk) {
    const kunci = kunciNama(p.nama)
    const dasar = satuanDasarEsb(p)
    if (!p.satuan.length) {
      produk.gagal.push({ nama: p.nama, alasan: 'tabel satuan kosong di ekspor (halaman detail produk tidak tersalin)' })
      produkGagal.set(kunci, 'tabel satuannya kosong di ekspor')
      continue
    }
    if (!dasar) {
      produk.gagal.push({ nama: p.nama, alasan: 'tidak ada tepat satu satuan berflag Base Unit' })
      produkGagal.set(kunci, 'satuan dasarnya tidak jelas')
      continue
    }
    const jenis = JENIS_PRODUK_ESB[p.kategori]
    if (!jenis) {
      produk.gagal.push({ nama: p.nama, alasan: `kategori ${p.kategori} bukan RAW MATERIAL atau WIP` })
      produkGagal.set(kunci, `kategorinya ${p.kategori}`)
      continue
    }
    const kode = kodeProdukEsb(p.idEsb)
    const { adaKode, ada } = cocokkan(p)
    if (ada) {
      produk.dilewati.push({ nama: p.nama, alasan: adaKode ? 'sudah diimpor' : `nama sudah dipakai produk ${ada.code}` })
      if (kanonSatuan(ada.satuanDasar) === kanonSatuan(dasar)) produkPakai.set(kunci, { nama: ada.name, satuanDasar: ada.satuanDasar, esb: p })
      else produkGagal.set(kunci, `produk ${ada.code} di sistem bersatuan dasar ${ada.satuanDasar}, di ESB ${dasar}`)
      continue
    }
    if (p.subkategori && !kategoriAda.has(kunciNama(p.subkategori))) {
      kategoriAda.set(kunciNama(p.subkategori), p.subkategori)
      kategoriProduk.baru.push({ name: p.subkategori, kind: p.subkategori.toUpperCase() === 'WIP' ? 'setengah_jadi' : 'bahan' })
    }
    const konversi: KonversiBaru[] = []
    for (const s of p.satuan) {
      if (s.dasar) continue
      if (!s.aktif) {
        produk.konversiNonaktif++
        continue
      }
      konversi.push({ satuan: namaSatuan(s.nama), faktor: s.faktor, beli: s.beli, bawaan: s.beli })
    }
    const nama = p.nama.slice(0, 80)
    produk.baru.push({
      code: kode,
      name: nama,
      kind: jenis,
      kategori: p.subkategori ? kategoriAda.get(kunciNama(p.subkategori))! : '',
      satuanDasar: namaSatuan(dasar),
      purchasable: p.bisaDibeli,
      active: p.aktif,
      konversi: konversi.filter((x) => x.faktor.gt(0)),
    })
    produkPakai.set(kunci, { nama, satuanDasar: namaSatuan(dasar), esb: p })
  }
  for (const c of new Set(data.produk.map((p) => p.subkategori).filter(Boolean))) {
    if (!kategoriProduk.baru.some((b) => kunciNama(b.name) === kunciNama(c))) kategoriProduk.dilewati.push({ nama: c, alasan: 'sudah ada' })
  }

  // --- Resep ---
  const resepAda = new Map(k.resep.map((r) => [kunciNama(r.name), r]))
  const resep: Rencana['resep'] = { baru: [], dilewati: [], gagal: [] }
  const resepPakai = new Set<string>()
  for (const f of data.formula) {
    const kunci = kunciNama(f.nama)
    const ada = resepAda.get(kunci)
    if (ada) {
      resep.dilewati.push({ nama: f.nama, alasan: `sudah ada (${ada.code})` })
      resepPakai.add(kunci)
      continue
    }
    const hasil = susunResep(f, produkPakai, produkGagal)
    if ('alasan' in hasil) resep.gagal.push({ nama: f.nama, alasan: hasil.alasan })
    else {
      resep.baru.push(hasil)
      resepPakai.add(kunci)
    }
  }

  // --- Menu dan kategori menu ---
  const menuPaket = data.menu.filter((m) => /paket/i.test(m.kategori) || /paket/i.test(m.kategoriDetail))
  const paketDuaIsi = data.paket.filter((p) => p.isi.length === 2)
  const pasangan = pasangkanPaket(menuPaket, paketDuaIsi.map((p) => ({ idEsb: p.idEsb, nama: p.isi.map((i) => i.nama) })))
  const idMenuPaket = new Set([...pasangan.values()].map((m) => m.idEsb))

  const menuAda = new Map<string, Keadaan['menu']>()
  for (const m of k.menu) menuAda.set(kunciMenu(m.name), [...(menuAda.get(kunciMenu(m.name)) ?? []), m])
  const kategoriMenuAda = new Map<string, string>()
  for (const c of k.kategoriMenu) {
    kategoriMenuAda.set(kunciNama(c.name), c.code)
    kategoriMenuAda.set(`kode:${c.code}`, c.code)
  }
  const kategoriMenu: Rencana['kategoriMenu'] = { baru: [], dilewati: [] }
  const menu: Rencana['menu'] = { baru: [], diperbarui: [], dilewati: [], gagal: [] }
  // Nama menu sistem untuk tiap menu ESB yang berhasil dipetakan (dipakai paket), beserta harga DINE IN-nya.
  const menuPeta = new Map<string, { nama: string; harga: bigint }>()
  const dipakai = new Set<number>()
  const sudahEsb = new Set<string>()
  const namaResep = (r: string | null) => (r && resepPakai.has(kunciNama(r)) ? (resepAda.get(kunciNama(r))?.name ?? resep.baru.find((b) => kunciNama(b.name) === kunciNama(r))!.name) : null)
  for (const m of data.menu) {
    const kunci = kunciMenu(m.nama)
    if (idMenuPaket.has(m.idEsb)) {
      menu.dilewati.push({ nama: m.nama, alasan: 'menu paket, diimpor sebagai paket set' })
      continue
    }
    if (sudahEsb.has(kunci)) {
      menu.gagal.push({ nama: m.nama, alasan: 'nama sama dengan menu ESB lain' })
      continue
    }
    sudahEsb.add(kunci)
    const cocok = menuAda.get(kunci) ?? []
    const harga = m.harga.dineIn
    const resepBaru = namaResep(m.resep)
    const catatanResep = m.resep && !resepBaru ? `, resep ${m.resep} gagal diimpor` : ''
    if (cocok.length > 1) {
      menu.gagal.push({ nama: m.nama, alasan: `${cocok.length} menu sistem bernama sama` })
      continue
    }
    if (cocok.length === 1) {
      const lama = cocok[0]
      dipakai.add(lama.id)
      if (harga === null) {
        menu.dilewati.push({ nama: m.nama, alasan: 'tanpa harga DINE IN di ESB, harga lama tetap' })
        menuPeta.set(kunci, { nama: lama.name, harga: lama.price })
        continue
      }
      if (harga > HARGA_MAKS) {
        menu.gagal.push({ nama: m.nama, alasan: `harga DINE IN ${harga} melebihi batas` })
        continue
      }
      menuPeta.set(kunci, { nama: lama.name, harga })
      const ubahResep = resepBaru !== null && kunciNama(lama.bomName ?? '') !== kunciNama(resepBaru)
      if (lama.price === harga && !ubahResep) menu.dilewati.push({ nama: m.nama, alasan: `sudah sama dengan menu ${lama.name}${catatanResep}` })
      else menu.diperbarui.push({ id: lama.id, name: lama.name, hargaLama: lama.price, hargaBaru: harga, resepLama: lama.bomName, resepBaru: ubahResep ? resepBaru : lama.bomName })
      continue
    }
    if (harga === null) {
      menu.gagal.push({ nama: m.nama, alasan: 'tanpa harga DINE IN di ESB (harga menu wajib lebih dari 0)' })
      continue
    }
    if (harga > HARGA_MAKS) {
      menu.gagal.push({ nama: m.nama, alasan: `harga DINE IN ${harga} melebihi batas` })
      continue
    }
    const detail = m.kategoriDetail || m.kategori || 'ESB'
    let kode = kategoriMenuAda.get(kunciNama(detail))
    if (!kode) {
      kode = kodeKategoriMenu(detail)
      for (let i = 2; kategoriMenuAda.has(`kode:${kode}`); i++) kode = `${kodeKategoriMenu(detail).slice(0, 36)}-${i}`
      kategoriMenuAda.set(kunciNama(detail), kode)
      kategoriMenuAda.set(`kode:${kode}`, kode)
      kategoriMenu.baru.push({ code: kode, name: detail.slice(0, 40) })
    }
    menu.baru.push({ name: m.nama.slice(0, 80), kategori: kode, price: harga, active: m.aktif, resep: resepBaru })
    menuPeta.set(kunci, { nama: m.nama.slice(0, 80), harga })
  }
  for (const c of new Set(data.menu.filter((m) => !idMenuPaket.has(m.idEsb)).map((m) => m.kategoriDetail).filter(Boolean))) {
    if (!kategoriMenu.baru.some((b) => kunciNama(b.name) === kunciNama(c))) kategoriMenu.dilewati.push({ nama: c, alasan: 'sudah ada atau tidak dipakai menu baru' })
  }

  // --- Paket ---
  const paketAda = new Set(k.paket.map((p) => kunciNama(p.name)))
  const paket: Rencana['paket'] = { baru: [], dilewati: [], gagal: [] }
  const pilihanSusu: string[] = []
  for (const p of data.paket) {
    const isi = p.isi.map((i) => i.nama).join(', ')
    if (p.isi.length !== 2) {
      paket.dilewati.push({ nama: `paket ESB ${p.idEsb}`, alasan: `${p.isi.length} pilihan isi (${isi}), bukan paket satu makanan dan satu minuman` })
      pilihanSusu.push(`paket ESB ${p.idEsb}: ${isi}`)
      continue
    }
    const utama = p.isi.find((i) => i.kategori.toUpperCase() === 'FOOD')
    const minum = p.isi.find((i) => i.kategori.toUpperCase() === 'BEVERAGE')
    const mp = pasangan.get(p.idEsb)
    if (!utama || !minum) {
      paket.gagal.push({ nama: `paket ESB ${p.idEsb} (${isi})`, alasan: 'isinya bukan satu FOOD dan satu BEVERAGE' })
      continue
    }
    if (!mp) {
      paket.gagal.push({ nama: `paket ESB ${p.idEsb} (${isi})`, alasan: 'menu paketnya tidak bisa dipastikan dari menu-api.json' })
      continue
    }
    const u = menuPeta.get(kunciMenu(utama.nama))
    const d = menuPeta.get(kunciMenu(minum.nama))
    if (!u || !d) {
      paket.gagal.push({ nama: mp.nama, alasan: `menu ${!u ? utama.nama : minum.nama} tidak berhasil diimpor` })
      continue
    }
    if (paketAda.has(kunciNama(mp.nama))) {
      paket.dilewati.push({ nama: mp.nama, alasan: 'sudah ada' })
      continue
    }
    const harga = mp.harga.dineIn
    const normal = u.harga + d.harga
    if (harga === null || harga >= normal) {
      paket.gagal.push({ nama: mp.nama, alasan: harga === null ? 'tanpa harga DINE IN' : `harga paket ${harga} tidak lebih murah dari harga normal ${normal}` })
      continue
    }
    paket.baru.push({ name: mp.nama.slice(0, 80), utama: u.nama, minuman: d.nama, normalPrice: normal, price: harga, active: mp.aktif })
  }

  // --- Pemasok ---
  const pemasokAdaNama = new Map(k.pemasok.map((s) => [kunciNama(s.name), s.code]))
  const pemasokAdaKode = new Set(k.pemasok.map((s) => s.code))
  const pemasok: Rencana['pemasok'] = { baru: [], dilewati: [] }
  for (const s of data.pemasok) {
    const kode = kodePemasokEsb(s.urut)
    const adaNama = pemasokAdaNama.get(kunciNama(s.nama))
    if (adaNama) {
      pemasok.dilewati.push({ nama: `${kode}`, alasan: `nama sudah dipakai pemasok ${adaNama}` })
      continue
    }
    if (pemasokAdaKode.has(kode)) {
      pemasok.dilewati.push({ nama: kode, alasan: 'kode sudah dipakai pemasok lain' })
      continue
    }
    pemasokAdaNama.set(kunciNama(s.nama), kode)
    pemasok.baru.push({ code: kode, name: s.nama.slice(0, 120), creditDays: s.termin, address: s.alamat, contact: s.kontak, phone: s.telepon, active: s.aktif })
  }

  // --- Catatan untuk laporan ---
  const metodeAda = new Set(k.metodeBayar.map((m) => kunciNama(m.name)))
  const menuDipakaiResep = new Set(data.menu.map((m) => m.resep && kunciNama(m.resep)).filter(Boolean))
  const catatan: Rencana['catatan'] = {
    menuLamaTanpaEsb: k.menu.filter((m) => !dipakai.has(m.id)).map((m) => m.name),
    hargaBeda: data.menu
      .filter((m) => [m.harga.takeaway, m.harga.esbOrder].some((h) => h !== null && h !== m.harga.dineIn))
      .map((m) => ({ nama: m.nama, dineIn: m.harga.dineIn, takeaway: m.harga.takeaway, esbOrder: m.harga.esbOrder })),
    metodeTanpaPadanan: data.metodeBayar.filter((m) => !metodeAda.has(PADANAN_METODE[kunciNama(m.nama)] ?? kunciNama(m.nama))).map((m) => `${m.nama}${m.aktif ? '' : ' (nonaktif di ESB)'}`),
    pilihanSusu,
    resepTanpaMenu: data.formula.filter((f) => f.tipe === 'Menu' && !menuDipakaiResep.has(kunciNama(f.nama))).map((f) => f.nama),
  }

  return {
    sumber: {
      satuan: data.satuan.length,
      bahan: data.produk.length,
      formula: data.formula.filter((f) => f.baris.length).length,
      barisFormula: data.formula.reduce((n, f) => n + f.baris.length, 0),
      menu: data.menu.length,
      menuAktif: data.menu.filter((m) => m.aktif).length,
      paket: data.paket.length,
      paketDuaIsi: paketDuaIsi.length,
      pemasok: data.pemasok.length,
    },
    satuan,
    kategoriProduk,
    produk,
    resep,
    kategoriMenu,
    menu,
    paket,
    pemasok,
    catatan,
  }
}

export function susunResep(f: FormulaEsb, produkPakai: Map<string, ProdukPakai>, produkGagal: Map<string, string>): ResepBaru | { alasan: string } {
  const kind = f.tipe === 'Menu' ? 'menu' : f.tipe === 'Assembly' ? 'assembly' : null
  if (!kind) return { alasan: `tipe ${f.tipe} tidak didukung` }
  if (!f.baris.length) return { alasan: 'tanpa baris bahan' }
  let produkHasil: string | null = null
  let outputQty = new Desimal(1)
  if (kind === 'assembly') {
    const h = produkPakai.get(kunciNama(f.produkHasil))
    if (!h) return { alasan: `produk hasil ${f.produkHasil || '(kosong)'} ${produkGagal.has(kunciNama(f.produkHasil)) ? `tidak bisa dipakai: ${produkGagal.get(kunciNama(f.produkHasil))}` : 'tidak ditemukan'}` }
    const q = qtyDasar(h, f.satuanHasil, new Desimal(1))
    if (!q || q.lte(0)) return { alasan: `satuan hasil ${f.satuanHasil || '(kosong)'} tidak ada di tabel satuan ${f.produkHasil}` }
    produkHasil = h.nama
    outputQty = q
  }
  const perProduk = new Map<string, Desimal>()
  const kurang: string[] = []
  for (const b of f.baris) {
    const p = produkPakai.get(kunciNama(b.bahan))
    if (!p) {
      const g = produkGagal.get(kunciNama(b.bahan))
      kurang.push(g ? `${b.bahan} (${g})` : `${b.bahan} (tidak ditemukan)`)
      continue
    }
    if (!b.qty || b.qty.lte(0)) {
      kurang.push(`${b.bahan} (qty ${b.qtyTeks || 'kosong'} tidak sah)`)
      continue
    }
    const q = qtyDasar(p, b.satuan, b.qty)
    if (!q || q.lte(0)) {
      kurang.push(`${b.bahan} (satuan ${b.satuan} tidak ada di tabel satuannya)`)
      continue
    }
    if (produkHasil && p.nama === produkHasil) return { alasan: `produk hasil ${produkHasil} menjadi bahannya sendiri` }
    perProduk.set(p.nama, (perProduk.get(p.nama) ?? new Desimal(0)).add(q))
  }
  if (kurang.length) return { alasan: `bahan bermasalah: ${kurang.join('; ')}` }
  if (perProduk.size > BATAS_BAHAN_RESEP) return { alasan: `${perProduk.size} bahan, melebihi batas ${BATAS_BAHAN_RESEP}` }
  return { name: f.nama, kind, produkHasil, outputQty, baris: [...perProduk].map(([produk, qty]) => ({ produk, qty })) }
}
