// Uji klik saldo awal hari pindah (tugas 013, KONTRAK 11 butir 180 sampai 184): harga awal dari CSV lewat skrip harga:awal,
// opname saldo awal (izin, lokasi yang sudah bergerak, tanpa kolom alasan, produk tanpa harga ditolak, setujui, posting,
// batal, perbaiki harga yang salah lewat harga_manual, ulang), opname biasa di lokasi yang sama, jual menu beresep dengan
// HPP dari harga yang sudah diperbaiki, dan kas awal lewat jurnal memorial tanpa dan dengan rekening (Posisi Kas, Buku
// Besar, Rekonsiliasi Bank, Neraca). Semua data karangan.
// Bila Outlet belum punya gerak stok (basis data bersih seperti hari pindah), opname saldo awal dibuat langsung di Outlet.
// Di rangkaian jalankan.sh Outlet sudah bergerak, jadi opname dibuat di lokasi baru, lalu bahannya dipindah ke Outlet.
// Dijalankan oleh tests/e2e/jalankan.sh sebelum klik.mjs, atau langsung:
// BASE_URL=... E2E_DATABASE_URL=... node tests/e2e/saldo-awal.mjs. Potret ke tests/potret/013/.
import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3241'
const DB_URL = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL
const POTRET = new URL('../potret/013/', import.meta.url).pathname
const HASIL = new URL('../hasil/', import.meta.url).pathname
const AKAR = new URL('../../', import.meta.url).pathname
mkdirSync(POTRET, { recursive: true })
mkdirSync(HASIL, { recursive: true })

const OWNER = { u: process.env.SEED_OWNER_USERNAME, p: process.env.SEED_OWNER_PASSWORD }
const ADMIN = { u: process.env.SEED_ADMIN_USERNAME, p: process.env.SEED_ADMIN_PASSWORD }
const tanda = Date.now().toString(36).slice(-5).toUpperCase()

const hasil = []
const cek = (nama, lulus, rincian = '') => {
  hasil.push({ nama, lulus: !!lulus, rincian })
  console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${nama}${rincian ? `  (${rincian})` : ''}`)
}
const sql = new pg.Client({ connectionString: DB_URL })
await sql.connect()
const semua = async (q, v = []) => (await sql.query(q, v)).rows
const satu = async (q, v = []) => (await semua(q, v))[0]

const browser = await chromium.launch({ headless: true })
async function konteks() {
  const ip = `10.${randomInt(1, 250)}.${randomInt(1, 250)}.${randomInt(1, 250)}`
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'x-forwarded-for': ip }, locale: 'id-ID' })
  const page = await ctx.newPage()
  const galat = []
  page.on('console', (m) => m.type() === 'error' && galat.push(m.text()))
  page.on('pageerror', (e) => galat.push(String(e)))
  page.on('dialog', (d) => d.accept())
  return { ctx, page, galat }
}
const buka = async (page, jalur) => {
  await page.goto(`${BASE}${jalur}`)
  await page.waitForLoadState('networkidle')
}
const tombol = (t) => `button[type=submit]:text-is("${t}")`
async function kirimKe(page, t, pola) {
  await Promise.all([page.waitForURL(pola, { timeout: 60000 }), page.click(tombol(t))])
  await page.waitForLoadState('networkidle')
}
async function kirim(page, t) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), page.click(tombol(t))])
  await page.waitForFunction(() => !document.querySelector('button[aria-busy="true"]'), null, { timeout: 60000 })
  await page.waitForLoadState('networkidle')
}
const teks = async (page) => (await page.locator('main').innerText()).replace(/ /g, ' ')
const pesanGalat = async (page) => ((await page.locator('.pesan.galat').first().textContent({ timeout: 10000 }).catch(() => '')) ?? '').trim()
const idDari = (page) => Number(new URL(page.url()).pathname.split('/').filter(Boolean).pop())
const rp = (n) => `Rp ${Number(n).toLocaleString('id-ID')}`
async function masukSandi(page, akun) {
  await page.goto(`${BASE}/masuk`)
  await page.fill('#k-username', akun.u)
  await page.fill('#k-password', akun.p)
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 30000 }), page.click('button[type=submit]')])
}
// Potret halaman yang sedang terbuka di tiga lebar tanpa memuat ulang, jadi isian dan pesan galatnya ikut terlihat.
async function potret3(page, nama) {
  const luapan = []
  for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h })
    // Laci menu bergeser keluar saat layar mengecil. Tunggu transisinya selesai supaya tidak menutupi isi di potret.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 10000 })
    luapan.push(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    await page.screenshot({ path: `${POTRET}${nama}-${w}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  cek(`potret ${nama}: tanpa luapan di 1440, 768, dan 390 px`, luapan.every((x) => x <= 1), luapan.join(', '))
}
// Debit dikurangi kredit per kode akun untuk jurnal satu dokumen. balik: jurnal pembatalannya.
async function jurnal(jenis, id, balik = false) {
  const r = await semua(
    `select a.code, a.kind::text kind, sum(l.debit - l.credit)::float8 n, sum(l.debit)::float8 d, sum(l.credit)::float8 k from journal j
     join journal_line l on l.journal_id = j.id join account a on a.id = l.account_id
     where j.source_type = $1 and j.source_id = $2 and (j.reversal_of_id is not null) = $3 group by 1, 2 order by 1`,
    [jenis, id, balik],
  )
  return { baris: r, per: Object.fromEntries(r.map((x) => [x.code, x.n])), seimbang: r.length > 0 && r.reduce((n, x) => n + x.d - x.k, 0) === 0 }
}
const akunKunci = async (kunci) => (await satu('select a.code from account_mapping m join account a on a.id = m.account_id where m.key = $1', [kunci])).code
const PERSEDIAAN = await akunKunci('persediaan')
const SALDO_AWAL = await akunKunci('saldo_awal')
const SELISIH = await akunKunci('selisih_persediaan')

const outlet = await satu("select id, name from location where active and kind = 'outlet' order by id limit 1")
const outletBersih = (await satu('select count(*)::int n from stock_ledger where location_id = $1', [outlet.id])).n === 0
console.log(`Jalur: ${outletBersih ? 'Outlet bersih, opname saldo awal langsung di Outlet' : 'Outlet sudah bergerak, opname saldo awal di lokasi baru'}`)

const O = await konteks()
const o = O.page
await masukSandi(o, OWNER)

// --- 1. Produk, lokasi, dan harga awal ---
const P = {}
for (const [kunci, nama] of [['kopi', 'Kopi Karangan'], ['gula', 'Gula Karangan'], ['teh', 'Teh Karangan']]) {
  await buka(o, '/produk/baru')
  await o.fill('#k-code', `SA-${kunci}-${tanda}`.toUpperCase())
  await o.fill('#k-name', `${nama} ${tanda}`)
  await o.selectOption('#k-baseUnitId', { label: 'gram (g)' })
  await kirimKe(o, 'Simpan produk', /\/produk\/\d+\?pesan=/)
  P[kunci] = { id: idDari(o), kode: `SA-${kunci}-${tanda}`.toUpperCase(), nama: `${nama} ${tanda}` }
}
let lokasi = outlet
if (!outletBersih) {
  await buka(o, '/lokasi/baru')
  await o.fill('#k-code', `SA${tanda}`)
  await o.fill('#k-name', `Gudang ${tanda}`)
  await o.selectOption('#k-kind', 'gudang')
  await kirimKe(o, 'Simpan lokasi', /pesan=/)
  lokasi = await satu('select id, name from location where name = $1', [`Gudang ${tanda}`])
}
const folder = mkdtempSync(join(tmpdir(), 'saldo-awal-'))
const berkas = join(folder, 'harga.csv')
const hargaAwal = (isi, ...opsi) => {
  const kepala = 'kode,produk,jenis,satuan_dasar,nilai_stok_esb,harga_beli_nov,harga_oktober,biaya_resep_esb,harga_usulan,harga_manual,sumber,catatan'
  writeFileSync(berkas, [kepala, ...Object.entries(isi).map(([k, h]) => `${P[k].kode},${P[k].nama},bahan,gram,,,,,${[].concat(h)[0]},${[].concat(h)[1] ?? ''},karangan,`)].join('\n'))
  return execFileSync('npx', ['tsx', 'scripts/harga-awal.ts', '--baca', berkas, ...opsi], { cwd: AKAR, env: { ...process.env, DATABASE_URL: DB_URL }, encoding: 'utf8' })
}
const hargaDb = async () => (await semua('select last_cost::float8 h from product where id = any($1::int[]) order by id', [[P.kopi.id, P.gula.id, P.teh.id]])).map((x) => x.h).join(', ')
// Harga kopi sengaja salah (10 kali lipat). Sesudah opname dibatalkan, harganya diperbaiki lewat harga_manual.
const rencana = hargaAwal({ kopi: '502.5000', gula: '12.0000', teh: '' })
cek('harga awal: mode baca menyebut 2 perubahan tanpa menulis', rencana.includes('Harga berubah: 2') && (await hargaDb()) === '0, 0, 0')
hargaAwal({ kopi: '502.5000', gula: '12.0000', teh: '' }, '--terapkan')
cek('harga awal: diterapkan, sel kosong tetap 0', (await hargaDb()) === '502.5, 12, 0', await hargaDb())

// --- 2. Izin dan lokasi ---
const A = await konteks()
await masukSandi(A.page, ADMIN)
await buka(A.page, '/opname/baru')
cek('admin: pilihan Opname saldo awal tidak tampil', (await A.page.locator('#k-isOpening').count()) === 0)
const jumlahOpname = async () => (await satu('select count(*)::int n from stock_opname')).n
const opnameSebelum = await jumlahOpname()
await A.page.evaluate(() => {
  const i = document.createElement('input')
  Object.assign(i, { type: 'hidden', name: 'isOpening', value: 'on' })
  document.querySelector('form:has(#k-locationId)').append(i)
})
await kirim(A.page, 'Buat lembar hitung')
cek('admin: kiriman isOpening paksa ditolak server', (await pesanGalat(A.page)).includes('tidak punya izin') && (await jumlahOpname()) === opnameSebelum, await pesanGalat(A.page))
await A.ctx.close()

async function buatSaldoAwal(idLokasi) {
  await buka(o, '/opname/baru')
  await o.selectOption('#k-locationId', String(idLokasi))
  await o.check('#k-isOpening')
  await o.fill('#k-note', `Hari pindah ${tanda}`)
}
async function cobaDiLokasiBergerak(idLokasi, nama) {
  await buatSaldoAwal(idLokasi)
  const n = await jumlahOpname()
  await kirim(o, 'Buat lembar hitung')
  const g = (await o.textContent('#k-locationId-g').catch(() => '')) ?? ''
  cek(`${nama}: ditolak di bawah kolom Lokasi, isian terjaga`, g.includes('sudah punya gerak stok') && (await o.isChecked('#k-isOpening')) && (await o.inputValue('#k-note')) === `Hari pindah ${tanda}` && (await jumlahOpname()) === n, g)
}
if (!outletBersih) {
  await cobaDiLokasiBergerak(outlet.id, 'lokasi yang sudah bergerak')
  await potret3(o, 'form-ditolak')
}

// --- 3. Hitung, tolak tanpa harga, isi harga, posting ---
const isiHitungan = async (id, isi) => {
  const baris = new Map((await semua('select id, product_id from stock_opname_line where stock_opname_id = $1', [id])).map((b) => [b.product_id, b.id]))
  for (const [k, qty] of Object.entries(isi)) await o.fill(`#k-hitung_${baris.get(P[k].id)}`, qty)
  return baris
}
const opname = (id) => satu('select no, status::text status, is_opening, location_id from stock_opname where id = $1', [id])
const saldo = async (k, idLokasi = lokasi.id) => {
  const b = await satu('select qty::float8 qty, value::float8 nilai from stock_balance where product_id = $1 and location_id = $2', [P[k].id, idLokasi])
  return b ? `${b.qty}/${b.nilai}` : '0/0'
}

await buatSaldoAwal(lokasi.id)
await potret3(o, 'form')
await kirimKe(o, 'Buat lembar hitung', /\/opname\/\d+\?pesan=dibuat/)
const id1 = idDari(o)
cek('opname saldo awal dibuat', (await opname(id1)).is_opening === true && (await teks(o)).includes('Opname saldo awal'))
cek('rincian: tanpa kolom dan pilihan alasan', (await o.locator('select[name^="alasan_"]').count()) === 0 && !(await teks(o)).includes('Alasan selisih'))
await isiHitungan(id1, { kopi: '1.000', gula: '500,5', teh: '3' })
await kirim(o, 'Simpan hitungan')
await potret3(o, 'rincian-draf')
await kirim(o, 'Ajukan untuk disetujui')
cek('diajukan tanpa alasan', (await opname(id1)).status === 'Diajukan')
await kirim(o, 'Setujui dan posting')
const tolak = await pesanGalat(o)
cek('posting ditolak karena Teh belum berharga', tolak.startsWith('1 produk') && tolak.includes(P.teh.nama) && !tolak.includes(P.kopi.nama), tolak)
cek('sesudah ditolak: status tetap Diajukan, tanpa gerak dan jurnal', (await opname(id1)).status === 'Diajukan' && (await satu("select count(*)::int n from stock_ledger where doc_type = 'stock_opname' and doc_id = $1", [id1])).n === 0 && (await jurnal('stock_opname', id1)).baris.length === 0)
await potret3(o, 'rincian-ditolak')

const isiTeh = hargaAwal({ kopi: '502.5000', gula: '12.0000', teh: '20.0000' }, '--terapkan')
cek('harga awal: hanya Teh yang diisi pada jalan berikutnya', isiTeh.includes('Harga berubah: 1 ') && isiTeh.includes('Harga sudah sama: 2') && (await hargaDb()) === '502.5, 12, 20', await hargaDb())
await kirimKe(o, 'Setujui dan posting', /pesan=posting/)
cek('posting berhasil sesudah harga diisi', (await opname(id1)).status === 'Diposting')
// 1.000 x 502,5 = 502.500; 500,5 x 12 = 6.006; 3 x 20 = 60. Jumlah 508.566.
cek('stok bernilai benar', `${await saldo('kopi')} ${await saldo('gula')} ${await saldo('teh')}` === '1000/502500 500.5/6006 3/60', `${await saldo('kopi')} ${await saldo('gula')} ${await saldo('teh')}`)
const alasanBaris = await semua('select distinct r.code from stock_opname_line l left join stock_reason r on r.id = l.reason_id where l.stock_opname_id = $1 and l.counted_qty <> l.system_qty', [id1])
cek('semua baris berselisih beralasan saldo_awal', alasanBaris.length === 1 && alasanBaris[0].code === 'saldo_awal', JSON.stringify(alasanBaris))
const j1 = await jurnal('stock_opname', id1)
cek('jurnal: debit Persediaan, kredit Ekuitas Saldo Awal, tanpa selisih persediaan', j1.seimbang && j1.baris.length === 2 && j1.per[PERSEDIAAN] === 508566 && j1.per[SALDO_AWAL] === -508566 && !(SELISIH in j1.per), JSON.stringify(j1.per))
cek('rincian terposting menyebut alasan Saldo awal', (await o.locator('td[data-label="Alasan"]:text-is("Saldo awal")').count()) === 3)
await potret3(o, 'rincian-diposting')
await cobaDiLokasiBergerak(lokasi.id, 'opname saldo awal kedua di lokasi yang sama')
await buka(o, '/opname')
cek('daftar menandai opname saldo awal', (await o.locator('td[data-label="Nomor"]', { hasText: (await opname(id1)).no }).textContent())?.includes('Saldo awal'))
await potret3(o, 'daftar')

// --- 4. Batalkan, perbaiki harga, lalu ulangi ---
const perbaikan = { kopi: ['502.5000', '50,25'], gula: '12.0000', teh: '20.0000' }
// Koma desimal di harga_manual dikutip, seperti hasil simpan aplikasi lembar kerja.
perbaikan.kopi[1] = `"${perbaikan.kopi[1]}"`
const masihBerlaku = hargaAwal(perbaikan, '--terapkan')
cek('harga awal: produk dengan opname saldo awal yang masih berlaku dilewati', masihBerlaku.includes('Dilewati karena sudah punya gerak stok: 3') && masihBerlaku.includes('Diterapkan: 0 perubahan') && (await hargaDb()) === '502.5, 12, 20', await hargaDb())
await buka(o, `/opname/${id1}`)
await o.click('summary:text-is("Batalkan dokumen yang sudah Diposting")')
await o.fill('#k-alasan', 'Hitungan kopi salah')
await kirimKe(o, 'Batalkan dengan gerak balik', /pesan=batal_posting/)
const jb = await jurnal('stock_opname', id1, true)
cek('batal: stok kembali 0 dan jurnal balik seimbang', `${await saldo('kopi')} ${await saldo('gula')} ${await saldo('teh')}` === '0/0 0/0 0/0' && jb.seimbang && jb.per[PERSEDIAAN] === -508566 && jb.per[SALDO_AWAL] === 508566, JSON.stringify(jb.per))
const rataSisa = await semua('select avg_cost::float8 n from stock_balance where location_id = $1 and product_id = any($2::int[])', [lokasi.id, [P.kopi.id, P.gula.id, P.teh.id]])
cek('batal: harga rata-rata opname yang batal tidak tersisa', rataSisa.length === 3 && rataSisa.every((x) => x.n === 0), JSON.stringify(rataSisa))
const diperbaiki = hargaAwal(perbaikan, '--terapkan')
cek('harga awal: sesudah batal, harga kopi diperbaiki lewat harga_manual', diperbaiki.includes('Harga berubah: 1 (0 diisi pertama kali, 1 diganti)') && (await hargaDb()) === '50.25, 12, 20', await hargaDb())
await buatSaldoAwal(lokasi.id)
await kirimKe(o, 'Buat lembar hitung', /\/opname\/\d+\?pesan=dibuat/)
const id2 = idDari(o)
const baris2 = await isiHitungan(id2, { kopi: '900', gula: '500,5', teh: '3' })
// Alasan yang dikirim paksa diabaikan.
const rusak = (await satu("select id from stock_reason where name = 'Rusak'")).id
await o.evaluate(
  ([nama, nilai]) => {
    const i = document.createElement('input')
    Object.assign(i, { type: 'hidden', name: nama, value: nilai })
    document.querySelector('form:has(.tabel-hitung)').append(i)
  },
  [`alasan_${baris2.get(P.kopi.id)}`, String(rusak)],
)
await kirim(o, 'Simpan hitungan')
cek('ulang: alasan kiriman paksa diabaikan', (await satu('select reason_id, counted_qty::float8 q from stock_opname_line where id = $1', [baris2.get(P.kopi.id)])).reason_id === null)
await kirim(o, 'Ajukan untuk disetujui')
await kirimKe(o, 'Setujui dan posting', /pesan=posting/)
const j2 = await jurnal('stock_opname', id2)
// 900 x 50,25 = 45.225; jumlah 51.291.
cek('ulang: terposting, stok dan jurnal memakai hitungan dan harga baru', (await saldo('kopi')) === '900/45225' && j2.seimbang && j2.baris.length === 2 && j2.per[PERSEDIAAN] === 51291 && j2.per[SALDO_AWAL] === -51291, `${await saldo('kopi')} ${JSON.stringify(j2.per)}`)
const bersih = await satu(
  `select coalesce(sum(l.debit - l.credit) filter (where a.code = $3), 0)::float8 persediaan, coalesce(sum(l.debit - l.credit) filter (where a.code = $4), 0)::float8 ekuitas,
          coalesce(sum(l.debit - l.credit) filter (where a.code = $5), 0)::float8 selisih
   from journal j join journal_line l on l.journal_id = j.id join account a on a.id = l.account_id where j.source_type = 'stock_opname' and j.source_id in ($1, $2)`,
  [id1, id2, PERSEDIAAN, SALDO_AWAL, SELISIH],
)
cek('saldo bersih kedua opname: Persediaan = Ekuitas Saldo Awal, selisih persediaan 0', bersih.persediaan === 51291 && bersih.ekuitas === -51291 && bersih.selisih === 0, JSON.stringify(bersih))

// --- 5. Opname biasa di lokasi yang sama tetap seperti sebelumnya ---
await buka(o, '/opname/baru')
await o.selectOption('#k-locationId', String(lokasi.id))
await kirimKe(o, 'Buat lembar hitung', /\/opname\/\d+\?pesan=dibuat/)
const id3 = idDari(o)
const baris3 = await isiHitungan(id3, { gula: '500' })
const pilih = `#k-alasan_${baris3.get(P.gula.id)}`
cek('opname biasa: kolom alasan ada tanpa pilihan Saldo awal', (await opname(id3)).is_opening === false && !(await o.locator(`${pilih} option`).allTextContents()).includes('Saldo awal'))
const idSaldoAwal = (await satu("select id from stock_reason where code = 'saldo_awal'")).id
await o.evaluate(
  ([s, nilai]) => {
    const e = document.querySelector(s)
    e.add(new Option('Saldo awal', nilai))
    e.value = nilai
  },
  [pilih, String(idSaldoAwal)],
)
await kirim(o, 'Simpan hitungan')
const tolakAlasan = await pesanGalat(o)
cek('opname biasa: alasan saldo_awal kiriman paksa ditolak', tolakAlasan.includes('tidak berlaku untuk opname') && (await satu('select reason_id from stock_opname_line where id = $1', [baris3.get(P.gula.id)])).reason_id === null, tolakAlasan)
await buka(o, `/opname/${id3}`)
await isiHitungan(id3, { gula: '500' })
await kirim(o, 'Simpan hitungan')
await kirim(o, 'Ajukan untuk disetujui')
cek('opname biasa: alasan tetap wajib', (await pesanGalat(o)).includes('Alasan wajib diisi') && (await opname(id3)).status === 'Draft')
await buka(o, `/opname/${id3}`)
await o.selectOption(pilih, { label: 'Selisih hitung' })
await kirim(o, 'Simpan hitungan')
await kirim(o, 'Ajukan untuk disetujui')
await kirimKe(o, 'Setujui dan posting', /pesan=posting/)
const j3 = await jurnal('stock_opname', id3)
cek('opname biasa: selisih -0,5 gula masuk akun selisih persediaan', j3.seimbang && j3.per[PERSEDIAAN] === -6 && j3.per[SELISIH] === 6 && !(SALDO_AWAL in j3.per), JSON.stringify(j3.per))

// --- 6. Jual menu beresep dengan bahan dari saldo awal ---
if (!outletBersih) {
  await buka(o, '/pindah-stok/baru')
  await o.selectOption('#k-fromLocationId', String(lokasi.id))
  await o.selectOption('#k-toLocationId', String(outlet.id))
  await kirimKe(o, 'Buat draf', /\/pindah-stok\/\d+\?pesan=draf/)
  await o.selectOption('#k-productId', { label: `${P.kopi.nama} (g)` })
  await o.fill('#k-qty', '100')
  await kirim(o, 'Tambah baris')
  await kirim(o, 'Posting')
  cek('kopi dipindah ke Outlet dengan nilai saldo awalnya', (await saldo('kopi', outlet.id)) === '100/5025', await saldo('kopi', outlet.id))
}
const kategori = (await satu('select code from menu_category where active order by sort, code limit 1')).code
const namaMenu = `Kopi Seduh ${tanda}`
await buka(o, '/menu/baru')
await o.fill('#k-name', namaMenu)
await o.selectOption('#k-category', kategori)
await o.fill('#k-price', '20000')
await kirimKe(o, 'Simpan menu', /\/menu\/\d+\?pesan=dibuat/)
await buka(o, `/resep/baru?jenis=menu&menu=${idDari(o)}`)
await kirimKe(o, 'Buat resep', /\/resep\/\d+\?pesan=dibuat/)
await o.selectOption('#k-productId', String(P.kopi.id))
await o.fill('#k-qty', '20')
await kirimKe(o, 'Simpan bahan', /pesan=bahan/)

// Akun kasir berPIN dibuat langsung, sama dengan uji klik lain.
const PIN = String(randomInt(100000, 999999))
const KASIR = `Kasir Saldo ${tanda}`
await sql.query("insert into app_user (role_id, name, username, password_hash, pin_hash, updated_at) select id, $1, $2, $3, $4, now() from role where code = 'kasir'", [
  KASIR,
  `saldo_${tanda.toLowerCase()}`,
  await bcrypt.hash(`sandi-${tanda}`, 4),
  await bcrypt.hash(PIN, 4),
])
const akunKas = async () => Object.fromEntries((await semua("select a.code, coalesce(sum(l.debit - l.credit), 0)::float8 n from account a left join (journal_line l join journal j on j.id = l.journal_id and j.posted_at is not null) on l.account_id = a.id where a.code in ('1-1100', '1-1200', '1-1310') group by 1")).map((x) => [x.code, x.n]))
const K = await konteks()
const kp = K.page
await kp.goto(`${BASE}/masuk?cara=pin`)
await kp.selectOption('#k-userId', { label: KASIR })
await kp.fill('#k-pin', PIN)
await Promise.all([kp.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 30000 }), kp.click('button[type=submit]')])
const jurnalSebelumShift = (await satu('select count(*)::int n from journal')).n
const kasSebelumShift = await akunKas()
await buka(kp, '/shift')
await kp.fill('#k-modal', '200000')
await kirimKe(kp, 'Buka shift', /\/shift\/\d+\?pesan=shift-buka/)
const kasSesudahShift = await akunKas()
cek('modal laci Rp 200.000: buka shift tanpa jurnal, saldo kas di buku tidak berubah (butir 77)', (await satu('select count(*)::int n from journal')).n === jurnalSebelumShift && JSON.stringify(kasSesudahShift) === JSON.stringify(kasSebelumShift), JSON.stringify(kasSesudahShift))
await buka(kp, '/kasir')
await kp.click('button:text-is("Take away")')
await kp.fill('input[type=search]', namaMenu)
await kp.click(`.lk-ubin button:has(b:text-is("${namaMenu}"))`)
await kp.locator('.lk-cepat button').first().click()
const jualSebelum = Number((await satu('select coalesce(max(id), 0) n from sale')).n)
await Promise.all([kp.waitForURL((u) => Number(u.searchParams.get('selesai')) > jualSebelum, { timeout: 60000 }), kp.click('button.lk-tombol-bayar')])
const idJual = Number(new URL(kp.url()).searchParams.get('selesai'))
const jual = await satu('select no, hpp::float8 hpp from sale where id = $1', [idJual])
const jj = await jurnal('sale', idJual)
const hppJurnal = jj.baris.filter((x) => x.kind === 'HPP').reduce((n, x) => n + x.n, 0)
const gerakKopi = await satu("select qty::float8 qty, value::float8 nilai, location_id from stock_ledger where doc_type = 'sale' and doc_id = $1 and product_id = $2", [idJual, P.kopi.id])
// 20 x 50,25 = 1.005.
cek('jual menu beresep: HPP dari harga yang sudah diperbaiki, jurnal seimbang', jj.seimbang && jual.hpp >= 1005 && jual.hpp < 10050 && hppJurnal === jual.hpp && gerakKopi.qty === -20 && gerakKopi.nilai === -1005 && gerakKopi.location_id === outlet.id, JSON.stringify({ jual, hppJurnal, gerakKopi }))

const sesudahJual = hargaAwal({ kopi: '99.0000', gula: '12.0000', teh: '20.0000' }, '--terapkan')
cek('harga awal: sesudah ada gerak lain, harga kopi tidak bisa diubah lagi', sesudahJual.includes('Diterapkan: 0 perubahan') && (await hargaDb()) === '50.25, 12, 20', await hargaDb())

// --- 7. Kas awal lewat jurnal memorial, tanpa rekening ---
const label = async (kode) => `${kode} ${(await satu('select name from account where code = $1', [kode])).name}`
const kasSebelum = await akunKas()
await buka(o, '/jurnal/baru')
await o.fill('#k-memo', `Saldo awal kas dan bank ${tanda}`)
await kirimKe(o, 'Buat draf', /\/jurnal\/\d+\?pesan=draf/)
const idMemorial = idDari(o)
const adaRekening = (await satu('select count(*)::int n from bank_account where active')).n > 0
cek(`memorial: pilihan rekening ${adaRekening ? 'tampil dan dikosongkan' : 'tidak tampil karena belum ada rekening'}`, (await o.locator('#k-bankAccountId').count()) === (adaRekening ? 1 : 0))
for (const [n, [kode, debit, kredit]] of [['1-1200', '2.000.000', ''], ['1-1310', '5.000.000', ''], [SALDO_AWAL, '', '7.000.000']].entries()) {
  await o.selectOption('#k-accountId', { label: await label(kode) })
  if (debit) await o.fill('#k-debit', debit)
  if (kredit) await o.fill('#k-kredit', kredit)
  await kirim(o, 'Tambah baris')
  await o.waitForFunction((x) => document.querySelectorAll('td[data-label="Keterangan"]').length >= x, n + 1, { timeout: 30000 })
}
await kirimKe(o, 'Ajukan untuk disetujui', /pesan=ajukan/)
await kirimKe(o, 'Setujui dan posting', /pesan=posting/)
const jm = await satu('select no, status::text status, posted_at is not null berlaku from journal where id = $1', [idMemorial])
const kasSesudah = await akunKas()
cek(
  'memorial kas awal terposting: Kas Besar +2.000.000, Bank Usaha +5.000.000, Kas Laci tetap',
  jm.status === 'Diposting' && jm.berlaku && kasSesudah['1-1200'] - kasSebelum['1-1200'] === 2000000 && kasSesudah['1-1310'] - kasSebelum['1-1310'] === 5000000 && kasSesudah['1-1100'] === kasSebelum['1-1100'],
  JSON.stringify({ kasSebelum, kasSesudah }),
)
cek('memorial tanpa rekening: semua baris tanpa bank_account_id', (await semua('select 1 from journal_line where journal_id = $1 and bank_account_id is not null', [idMemorial])).length === 0)
await potret3(o, 'memorial-kas')

await buka(o, '/posisi-kas')
const posisi = await teks(o)
const danaPosisi = await semua(
  `select a.code, l.bank_account_id rek, sum(l.debit - l.credit)::float8 n from journal_line l join journal j on j.id = l.journal_id and j.posted_at is not null
   join account a on a.id = l.account_id where a.is_cash_bank group by 1, 2 order by 1, 2`,
)
cek('posisi kas: saldo tiap dana dan jumlahnya sama dengan jurnal', danaPosisi.every((d) => posisi.includes(d.n < 0 ? `-${rp(-d.n)}` : rp(d.n))) && posisi.includes(rp(danaPosisi.reduce((n, d) => n + d.n, 0))), JSON.stringify(danaPosisi))
await potret3(o, 'posisi-kas')
for (const kode of ['1-1200', '1-1310', SALDO_AWAL]) {
  await buka(o, `/buku-besar?akun=${(await satu('select id from account where code = $1', [kode])).id}`)
  cek(`buku besar ${kode}: memuat ${jm.no}`, (await teks(o)).includes(jm.no))
}
await buka(o, '/laporan-keuangan/neraca')
const neraca = await teks(o)
cek('neraca: seimbang dan persediaan cocok dengan kartu stok', ((await o.textContent('.lk-status')) ?? '').startsWith('Seimbang') && neraca.includes('Cocok'), (await o.textContent('.lk-status')) ?? '')
const kasNeraca = await satu("select coalesce(sum(l.debit - l.credit), 0)::float8 n from journal_line l join journal j on j.id = l.journal_id and j.posted_at is not null join account a on a.id = l.account_id where a.code = $1", [SALDO_AWAL])
cek('neraca: memuat saldo Kas Besar, Bank Usaha, dan Ekuitas Saldo Awal', [kasSesudah['1-1200'], kasSesudah['1-1310'], -kasNeraca.n].every((n) => neraca.includes(Math.abs(n).toLocaleString('id-ID'))), JSON.stringify({ kas: kasSesudah, ekuitas: -kasNeraca.n }))
await potret3(o, 'neraca')

// --- 8. Saldo awal bank dengan rekening: satu baris dengan transaksi berikutnya, dikenali Rekonsiliasi Bank ---
const hariIni = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date())
const norek = `99${randomInt(10000000, 99999999)}`
await buka(o, '/rekening/baru')
await o.fill('#k-bankName', 'Bank Karangan')
await o.fill('#k-accountNo', norek)
await o.fill('#k-holderName', `Toko ${tanda}`)
await kirimKe(o, 'Simpan rekening', /\/rekening\/\d+/)
const rek = (await satu('select id from bank_account where account_no = $1', [norek])).id
const namaRek = `Bank Karangan ${norek} a.n. Toko ${tanda}`
await buka(o, '/jurnal/baru')
await o.fill('#k-memo', `Saldo awal rekening ${tanda}`)
await kirimKe(o, 'Buat draf', /\/jurnal\/\d+\?pesan=draf/)
const idMemorialRek = idDari(o)
await o.selectOption('#k-accountId', { label: await label('1-1200') })
await o.fill('#k-debit', '3.000.000')
await o.selectOption('#k-bankAccountId', String(rek))
await kirim(o, 'Tambah baris')
const galatRek = (await o.textContent('#k-bankAccountId-g').catch(() => '')) ?? ''
cek(
  'memorial: rekening di akun yang salah ditolak di bawah kolomnya, isian terjaga',
  galatRek.includes('memakai akun 1-1310') && (await o.inputValue('#k-bankAccountId')) === String(rek) && (await o.inputValue('#k-debit')) === '3.000.000' && (await satu('select count(*)::int n from journal_line where journal_id = $1', [idMemorialRek])).n === 0,
  galatRek,
)
await potret3(o, 'memorial-rekening-galat')
await o.selectOption('#k-accountId', { label: await label('1-1310') })
await kirim(o, 'Tambah baris')
await o.locator('td[data-label="Keterangan"]', { hasText: namaRek }).waitFor({ timeout: 30000 })
await o.selectOption('#k-accountId', { label: await label(SALDO_AWAL) })
await o.fill('#k-debit', '')
await o.fill('#k-kredit', '3.000.000')
await o.selectOption('#k-bankAccountId', '')
await kirim(o, 'Tambah baris')
await o.waitForFunction(() => document.querySelectorAll('td[data-label="Keterangan"]').length >= 2, null, { timeout: 30000 })
await potret3(o, 'memorial-rekening-draf')
await kirimKe(o, 'Ajukan untuk disetujui', /pesan=ajukan/)
await kirimKe(o, 'Setujui dan posting', /pesan=posting/)
const barisRek = await semua('select a.code, l.bank_account_id rek from journal_line l join account a on a.id = l.account_id where l.journal_id = $1 order by l.id', [idMemorialRek])
cek('memorial dengan rekening: tersimpan di baris bank saja dan tampil di rincian', JSON.stringify(barisRek) === JSON.stringify([{ code: '1-1310', rek }, { code: SALDO_AWAL, rek: null }]) && (await teks(o)).includes(`Rekening ${namaRek}`), JSON.stringify(barisRek))

await buka(o, '/kas/baru?jenis=keluar')
await o.selectOption('#k-sumber', String(rek))
await o.fill('#k-partyName', 'Toko Karangan')
await kirimKe(o, 'Buat draf', /\/kas\/\d+\?pesan=draf/)
await o.selectOption('#k-accountId', String((await satu("select id from account where code = '6-1600'")).id))
await o.fill('#k-amount', '650.000')
for (const t of ['Tambah baris', 'Ajukan untuk disetujui', 'Setujui', 'Posting']) await kirim(o, t)
await buka(o, '/posisi-kas')
const barisPosisi = (await o.locator('tr', { hasText: norek }).allTextContents()).map((x) => x.replace(/\u00a0/g, ' '))
cek('posisi kas: saldo awal dan kas keluar satu baris rekening, saldo Rp 2.350.000', barisPosisi.length === 1 && barisPosisi[0].includes('Rp 3.000.000') && barisPosisi[0].includes('Rp 650.000') && barisPosisi[0].includes('Rp 2.350.000'), barisPosisi.join(' | '))
await potret3(o, 'posisi-kas-rekening')

const akunBank = (await satu("select account_id id from account_mapping where key = 'bank'")).id
// Baris bank tanpa rekening (saldo awal langkah 7) ikut dibaca semua rekening yang memakai akun itu.
const bukuTanpaRek = (await satu('select coalesce(sum(l.debit - l.credit), 0)::float8 n from journal_line l join journal j on j.id = l.journal_id and j.posted_at is not null where l.account_id = $1 and l.bank_account_id is null', [akunBank])).n
const dmy = `${hariIni.slice(8, 10)}/${hariIni.slice(5, 7)}/${hariIni.slice(0, 4)}`
const mutasi = ['Tanggal,Keterangan,Referensi,Debit,Kredit,Saldo', `${dmy},SALDO PINDAH BUKU,,,"3.000.000","3.000.000"`, `${dmy},TRSF TOKO KARANGAN,,"650.000",,"2.350.000"`].join('\r\n')
await buka(o, `/rekonsiliasi/impor?format=umum&rekening=${rek}`)
await o.setInputFiles('#k-berkas', { name: `mutasi-${tanda}.csv`, mimeType: 'text/csv', buffer: Buffer.from(mutasi, 'utf8') })
await kirimKe(o, 'Impor mutasi', /\/rekonsiliasi\?pesan=impor/)
await buka(o, `/rekonsiliasi/baru?rekening=${rek}`)
await o.fill('#k-periodFrom', hariIni)
await o.fill('#k-periodTo', hariIni)
await o.fill('#k-stmtOpening', '0')
await kirimKe(o, 'Buat rekonsiliasi', /\/rekonsiliasi\/\d+\?pesan=draf/)
const idRk = idDari(o)
await Promise.all([o.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), o.click('button[type=submit]:has-text("Terapkan")')])
await o.waitForLoadState('networkidle')
const cocok = await semua('select j.source_type jenis from bank_reconcile_match m join bank_statement_line s on s.id = m.bank_statement_line_id join journal_line l on l.id = m.journal_line_id join journal j on j.id = l.journal_id where s.bank_reconcile_id = $1 and l.bank_account_id = $2 order by 1', [idRk, rek])
cek('rekonsiliasi: saldo awal memorial dan kas keluar rekening itu cocok dengan mutasi', JSON.stringify(cocok.map((x) => x.jenis)) === JSON.stringify(['cash_transaction', 'memorial']), JSON.stringify({ cocok, bukuTanpaRek }))
await buka(o, '/laporan-keuangan/neraca')
cek('neraca: tetap seimbang sesudah memorial dengan rekening', ((await o.textContent('.lk-status')) ?? '').startsWith('Seimbang'), (await o.textContent('.lk-status')) ?? '')

cek('owner: tanpa galat konsol', O.galat.length === 0, O.galat.join(' | ').slice(0, 300))
cek('kasir: tanpa galat konsol', K.galat.length === 0, K.galat.join(' | ').slice(0, 300))
rmSync(folder, { recursive: true, force: true })
await browser.close()
await sql.end()
const gagal = hasil.filter((x) => !x.lulus)
writeFileSync(`${HASIL}e2e-saldo-awal.json`, JSON.stringify({ waktu: new Date().toISOString(), outletBersih, lulus: hasil.length - gagal.length, gagal: gagal.length, hasil }, null, 2))
console.log(`\nRingkasan saldo awal: ${hasil.length - gagal.length} lulus, ${gagal.length} gagal`)
process.exit(gagal.length ? 1 : 0)
