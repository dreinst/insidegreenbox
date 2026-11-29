// Pembaca salinan JSON ESB (tugas 007, KONTRAK 11 butir 170). Mengubah berkas mentah dari folder ekspor menjadi
// data rapi tanpa menyentuh basis data. Laporan ESB (resep, posisi stok) bercampur baris kosong dan baris total, jadi
// yang dibaca hanya baris yang kolom pertamanya angka. Angka laporan memakai format Indonesia ("19.000", "500,00");
// angka dari API POS memakai titik desimal ("60000.0000").
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { bacaAngka, Desimal } from '../stok/angka'

export type SatuanProdukEsb = { nama: string; faktor: Desimal; dasar: boolean; beli: boolean; aktif: boolean }
export type ProdukEsb = { idEsb: string; nama: string; kategori: string; subkategori: string; aktif: boolean; bisaDibeli: boolean; satuan: SatuanProdukEsb[] }
export type BarisFormulaEsb = { bahan: string; satuan: string; qty: Desimal | null; qtyTeks: string }
export type FormulaEsb = { nama: string; tipe: string; produkHasil: string; satuanHasil: string; baris: BarisFormulaEsb[] }
export type HargaMenuEsb = { dineIn: bigint | null; takeaway: bigint | null; esbOrder: bigint | null }
export type MenuEsb = { idEsb: number; nama: string; kategori: string; kategoriDetail: string; aktif: boolean; resep: string | null; harga: HargaMenuEsb }
export type IsiPaketEsb = { nama: string; kategori: string; harga: bigint }
export type PaketEsb = { idEsb: number; isi: IsiPaketEsb[] }
export type PemasokEsb = { urut: number; nama: string; termin: number; alamat: string; kontak: string; telepon: string; aktif: boolean }
export type MetodeBayarEsb = { nama: string; aktif: boolean }
export type PosisiStokEsb = { nama: string; satuan: string; qty: Desimal }

export type DataEsb = {
  satuan: { nama: string; aktif: boolean }[]
  produk: ProdukEsb[]
  formula: FormulaEsb[]
  menu: MenuEsb[]
  paket: PaketEsb[]
  pemasok: PemasokEsb[]
  metodeBayar: MetodeBayarEsb[]
  posisiStok: PosisiStokEsb[]
}

type Mentah = Record<string, unknown>
type Tabel = { kolom?: string[]; baris?: unknown[][] }

const teks = (v: unknown) => (typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v).trim())
// Isian kosong ESB ditulis "-".
const isian = (v: unknown) => (teks(v) === '-' ? '' : teks(v))
const barisData = (t: Tabel) => (t.baris ?? []).filter((b) => Array.isArray(b) && /^\d+$/.test(teks(b[0])))

// Rupiah dari API POS ("60000.0000"). Pecahan rupiah dibulatkan; nilai 0 atau kosong menjadi null.
export function rupiahApi(v: unknown): bigint | null {
  const t = teks(v)
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const n = new Desimal(t).toDecimalPlaces(0, Desimal.ROUND_HALF_UP)
  return n.gt(0) ? BigInt(n.toFixed(0)) : null
}

// Rupiah format Indonesia ("10.000"). Kosong atau bukan angka menjadi 0.
const rupiahId = (v: unknown) => {
  const n = bacaAngka(teks(v))
  return n && n.gt(0) ? BigInt(n.toDecimalPlaces(0, Desimal.ROUND_HALF_UP).toFixed(0)) : 0n
}

// produk.json: { baris: [{ id, daftar: [#, nama, kode, bom, kategori, subkategori, tipe, status, tautan], form, satuan }] }.
// Kolom tabel satuan: nama, faktor, satuan dasar, 4 kolom angka, flag Stock, Purchase, Base, Transfer, Sales, status.
export function uraikanProduk(j: Mentah): ProdukEsb[] {
  const baris = (j.baris ?? []) as { id: unknown; daftar: unknown[]; form?: Record<string, unknown>; satuan?: unknown[][] }[]
  return baris.map((b) => {
    const form = b.form ?? {}
    const aktifForm = form['MsProductForm[flagActive]']
    return {
      idEsb: teks(b.id),
      nama: teks(b.daftar[1]),
      kategori: teks(b.daftar[4]),
      subkategori: teks(b.daftar[5]),
      // Halaman detail yang tidak tersalin tidak punya form; status diambil dari daftar.
      aktif: aktifForm === undefined ? teks(b.daftar[7]) === 'Active' : teks(aktifForm) === '1',
      bisaDibeli: teks(form['MsProductForm[flagPurchase]'] ?? 'Yes') === 'Yes',
      satuan: (b.satuan ?? []).map((s) => ({
        nama: teks(s[0]),
        faktor: bacaAngka(teks(s[1])) ?? new Desimal(0),
        dasar: teks(s[9]) === 'ya',
        beli: teks(s[8]) === 'ya',
        aktif: teks(s[12]) !== 'Inactive',
      })),
    }
  })
}

// resep-bom.json: kolom #, Formula Name, Formula Code, Formula Type, Applied To Menu, Finished Product Name,
// Finished Product Code, Finished Unit, BOM Cost Total, Notes, Material Product Name, Material Product Code,
// Material Unit, Material Qty, Material BOM Cost Total. Biaya ESB tidak dibaca (harga pokok tidak diimpor).
export function uraikanFormula(j: Tabel): FormulaEsb[] {
  const perNama = new Map<string, FormulaEsb>()
  for (const b of barisData(j)) {
    const nama = teks(b[1])
    if (!nama) continue
    const f = perNama.get(nama) ?? { nama, tipe: teks(b[3]), produkHasil: isian(b[5]), satuanHasil: isian(b[7]), baris: [] }
    perNama.set(nama, f)
    f.baris.push({ bahan: teks(b[10]), satuan: teks(b[12]), qty: bacaAngka(teks(b[13])), qtyTeks: teks(b[13]) })
  }
  return [...perNama.values()]
}

// menu-api.json: { result: { data: [{ menuID, menuName, menuCategoryDesc, menuCategoryDetailDesc, bomID, bomHead,
// multiplePrice: [{ menuTemplateName, price }] | null, flagActive }] } }.
export function uraikanMenu(j: Mentah): MenuEsb[] {
  const data = ((j.result as Mentah | undefined)?.data ?? []) as Mentah[]
  return data.map((m) => {
    const harga: HargaMenuEsb = { dineIn: null, takeaway: null, esbOrder: null }
    for (const p of ((m.multiplePrice as Mentah[] | null) ?? [])) {
      const mode = teks(p.menuTemplateName).toUpperCase()
      if (mode === 'DINE IN') harga.dineIn = rupiahApi(p.price)
      else if (mode === 'TAKEAWAY') harga.takeaway = rupiahApi(p.price)
      else if (mode === 'ESB ORDER') harga.esbOrder = rupiahApi(p.price)
    }
    const bom = (m.bomHead as Mentah | undefined) ?? {}
    return {
      idEsb: Number(m.menuID),
      nama: teks(m.menuName),
      kategori: teks(m.menuCategoryDesc),
      kategoriDetail: teks(m.menuCategoryDetailDesc),
      aktif: Number(m.flagActive) === 1,
      resep: Number(m.bomID) > 0 && teks(bom.bomName) ? teks(bom.bomName) : null,
      harga,
    }
  })
}

// paket.json: [{ id, tabel: [[[judul kolom], [Menu Name, Short Name, Category, Category Detail, Package Price, Default], ...]] }].
export function uraikanPaket(j: unknown[]): PaketEsb[] {
  return (j as { id: unknown; tabel?: unknown[][][] }[]).map((p) => ({
    idEsb: Number(p.id),
    isi: (p.tabel?.[0] ?? [])
      .slice(1)
      .filter((b) => teks(b[0]))
      .map((b) => ({ nama: teks(b[0]), kategori: teks(b[2]), harga: rupiahId(b[4]) })),
  }))
}

// pemasok.json: kolom Supplier Name, Supplier Code, Credit Terms (Days), Address, Contact Person, Cell Phone,
// Category, Status. Nomor urut mengikuti urutan baris di berkas.
export function uraikanPemasok(j: Tabel): PemasokEsb[] {
  return (j.baris ?? [])
    .filter((b) => Array.isArray(b) && teks(b[0]))
    .map((b, i) => ({
      urut: i + 1,
      nama: teks(b[0]),
      termin: /^\d+$/.test(teks(b[2])) ? Number(teks(b[2])) : 0,
      alamat: isian(b[3]),
      kontak: isian(b[4]),
      telepon: isian(b[5]),
      aktif: teks(b[7]) !== 'Not Active',
    }))
}

// posisi-stok.json: kolom #, Product Name, Product Code, Unit, Category, Sub Category, lalu qty per lokasi.
// Qty pembanding adalah jumlah semua kolom lokasi.
export function uraikanPosisiStok(j: Tabel): PosisiStokEsb[] {
  return barisData(j).map((b) => ({
    nama: teks(b[1]),
    satuan: teks(b[3]),
    qty: b.slice(6).reduce<Desimal>((n, v) => n.add(bacaAngka(teks(v)) ?? 0), new Desimal(0)),
  }))
}

export function uraikanSatuan(j: Tabel) {
  return (j.baris ?? []).filter((b) => Array.isArray(b) && teks(b[0])).map((b) => ({ nama: teks(b[0]), aktif: teks(b[3]) !== 'Not Active' }))
}

export function uraikanMetodeBayar(j: Mentah): MetodeBayarEsb[] {
  const data = ((j.result as Mentah | undefined)?.data ?? []) as Mentah[]
  return data.map((m) => ({ nama: teks(m.paymentMethodName), aktif: Number(m.flagActive) === 1 }))
}

export const BERKAS_ESB = {
  satuan: 'satuan.json',
  produk: 'produk.json',
  formula: 'resep-bom.json',
  menu: 'menu-api.json',
  paket: 'paket.json',
  pemasok: 'pemasok.json',
  metodeBayar: 'metode-bayar-api.json',
  posisiStok: 'posisi-stok.json',
} as const

export function uraikanSemua(m: Record<keyof typeof BERKAS_ESB, unknown>): DataEsb {
  return {
    satuan: uraikanSatuan(m.satuan as Tabel),
    produk: uraikanProduk(m.produk as Mentah),
    formula: uraikanFormula(m.formula as Tabel),
    menu: uraikanMenu(m.menu as Mentah),
    paket: uraikanPaket(m.paket as unknown[]),
    pemasok: uraikanPemasok(m.pemasok as Tabel),
    metodeBayar: uraikanMetodeBayar(m.metodeBayar as Mentah),
    posisiStok: uraikanPosisiStok(m.posisiStok as Tabel),
  }
}

// Membaca semua berkas dari folder ekspor. Berkas yang hilang menghentikan impor dengan pesan yang menyebut namanya.
export function bacaFolderEsb(folder: string): DataEsb {
  const mentah = {} as Record<keyof typeof BERKAS_ESB, unknown>
  for (const [kunci, berkas] of Object.entries(BERKAS_ESB) as [keyof typeof BERKAS_ESB, string][]) {
    try {
      mentah[kunci] = JSON.parse(readFileSync(join(folder, berkas), 'utf8'))
    } catch (e) {
      throw new Error(`Berkas ${berkas} tidak bisa dibaca dari ESB_EKSPOR_DIR: ${e instanceof Error ? e.message : e}`)
    }
  }
  return uraikanSemua(mentah)
}
