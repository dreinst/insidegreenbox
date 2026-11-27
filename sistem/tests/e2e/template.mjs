// Uji klik template kerja staf tahap 1 (KONTRAK 11 butir 163 sampai 167), di 1440 dan 390 px: Kasir masuk PIN, buka
// shift, ambil uang laci yang harus kembali, kembalikan sebagian, cetak slip, catat waste menu (bahan berkurang, jurnal
// beban waste), tutup shift dengan serah terima (PIN penerima salah lalu benar), Kasir penerima melihat modalnya dan
// mengembalikan sisa pengambilan dari shift-nya; Owner membuka Rekap Penjualan per metode bayar dan Posisi Kas dan Bank
// beserta CSV-nya; akses Kasir ke Posisi Kas ditolak; dan semuanya tercatat di audit. Setiap halaman baru dan yang berubah
// dipotret. Dijalankan oleh tests/e2e/jalankan.sh sebelum klik.mjs, atau langsung:
// BASE_URL=... E2E_DATABASE_URL=... node tests/e2e/template.mjs
// Basis data harus sudah berisi seed, seed:contoh, impor:menu, seed-kasir-uji, dan impor:stok. Potret ke tests/potret/,
// ringkasan ke tests/hasil/e2e-template.json.
import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3241'
const DB_URL = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL
const POTRET = new URL('../potret/', import.meta.url).pathname
const HASIL = new URL('../hasil/', import.meta.url).pathname
mkdirSync(POTRET, { recursive: true })
mkdirSync(HASIL, { recursive: true })

const OWNER = { u: process.env.SEED_OWNER_USERNAME, p: process.env.SEED_OWNER_PASSWORD }
const tanda = Date.now().toString(36).slice(-5).toUpperCase()
const PIN_A = String(randomInt(100000, 999999))
const PIN_B = String(randomInt(100000, 999999))

const hasil = []
const cek = (nama, lulus, rincian = '') => {
  hasil.push({ nama, lulus: !!lulus, rincian })
  console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${nama}${rincian ? `  (${rincian})` : ''}`)
}

const sql = new pg.Client({ connectionString: DB_URL })
await sql.connect()
const satu = async (q, v = []) => (await sql.query(q, v)).rows[0]

const browser = await chromium.launch({ headless: true })
const ipAcak = () => `10.${randomInt(1, 250)}.${randomInt(1, 250)}.${randomInt(1, 250)}`
async function konteks(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: { 'x-forwarded-for': ipAcak() }, locale: 'id-ID' })
  const page = await ctx.newPage()
  const galat = []
  page.on('console', (m) => {
    if (m.type() === 'error') galat.push(m.text())
  })
  page.on('pageerror', (e) => galat.push(String(e)))
  page.on('dialog', (d) => d.accept())
  return { ctx, page, galat }
}
const buka = async (page, jalur) => {
  const r = await page.goto(`${BASE}${jalur}`)
  await page.waitForLoadState('networkidle')
  return r
}
const potret = (page, nama) => page.screenshot({ path: `${POTRET}tpl-${nama}.png`, fullPage: true })
const luapan = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const tombol = (teks) => `button[type=submit]:text-is("${teks}")`
async function kirim(page, teks) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), page.click(tombol(teks))])
  await page.waitForFunction(() => !document.querySelector('button[aria-busy="true"]'), null, { timeout: 60000 })
  await page.waitForLoadState('networkidle')
}
async function kirimKe(page, teks, pola) {
  await Promise.all([page.waitForURL(pola, { timeout: 60000 }), page.click(tombol(teks))])
  await page.waitForLoadState('networkidle')
}
const teks = (page) => page.locator('main').innerText()
async function masukSandi(page, akun) {
  await page.goto(`${BASE}/masuk`)
  await page.fill('#k-username', akun.u)
  await page.fill('#k-password', akun.p)
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 30000 }), page.click('button[type=submit]')])
}
async function masukPin(page, nama, pin) {
  await page.goto(`${BASE}/masuk?cara=pin`)
  await page.selectOption('#k-userId', { label: nama })
  await page.fill('#k-pin', pin)
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 30000 }), page.click('button[type=submit]')])
}
const idDari = (url) => Number(new URL(url).pathname.split('/').filter(Boolean).pop())
const angka = (t) => Number((t ?? '').replace(/[^\d-]/g, '') || 'NaN')

// --- Data uji: dua kasir berPIN dan satu menu beresep dengan bahan yang punya stok di lokasi outlet ---
const peranKasir = (await satu("select id from role where code='kasir'")).id
const outlet = (await satu("select id from location where active and kind='outlet' order by id limit 1")).id
const KASIR = { a: { nama: `Kasir Tpl A ${tanda}`, pin: PIN_A }, b: { nama: `Kasir Tpl B ${tanda}`, pin: PIN_B } }
for (const [k, x] of Object.entries(KASIR)) {
  const r = await satu(
    "insert into app_user (role_id, name, username, password_hash, pin_hash, updated_at) values ($1, $2, $3, $4, $5, now()) returning id",
    [peranKasir, x.nama, `tpl_${k}_${tanda.toLowerCase()}`, await bcrypt.hash(`sandi-${tanda}`, 4), await bcrypt.hash(x.pin, 4)],
  )
  x.id = r.id
}
const bahan = await satu('select b.product_id id, p.name from stock_balance b join product p on p.id = b.product_id where b.location_id = $1 and b.qty >= 1000 and b.value > 0 order by b.product_id limit 1', [outlet])
const kategori = (await satu('select code from menu_category where active order by sort, code limit 1')).code
const bom = await satu("insert into bom (code, name, kind, updated_at) values ($1, $2, 'menu', now()) returning id", [`TPL-${tanda}`, `Resep Waste ${tanda}`])
await sql.query('insert into bom_line (bom_id, product_id, qty) values ($1, $2, 5)', [bom.id, bahan.id])
const menuWaste = await satu('insert into menu_item (name, category, price, bom_id, updated_at) values ($1, $2, 20000, $3, now()) returning id', [`Teh Waste ${tanda}`, kategori, bom.id])
cek('data uji: dua kasir berPIN dan menu beresep siap', KASIR.a.id && KASIR.b.id && bahan?.id && menuWaste.id, `bahan ${bahan?.name}`)

const qtyBahan = async () => Number((await satu('select qty::float8 q from stock_balance where product_id=$1 and location_id=$2', [bahan.id, outlet])).q)
const halamanUbah = new Set()

for (const [w, h] of [
  [1440, 900],
  [390, 844],
]) {
  // 1. Kasir A masuk dengan PIN dan membuka shift.
  const A = await konteks(w, h)
  const a = A.page
  await masukPin(a, KASIR.a.nama, KASIR.a.pin)
  await buka(a, '/shift')
  await a.fill('#k-modal', '200000')
  await kirimKe(a, 'Buka shift', /\/shift\/\d+\?pesan=shift-buka/)
  const shiftA = idDari(a.url())

  // 2. Ambil uang laci yang harus kembali, dengan nama bebas.
  await a.check('input[name=jenis][value=keluar]')
  await a.fill('#k-jumlah', '30000')
  await a.selectOption('#k-diambilOleh', 'lain')
  await a.fill('#k-namaPengambil', `Pak Ujang ${w}`)
  await a.fill('#k-alasan', 'Belanja es batu mendadak')
  await a.check('input[name=harusKembali]')
  await kirimKe(a, 'Catat kas laci', /pesan=shift-kas/)
  const ambil = await satu('select id, must_return, taken_by_name, amount::int jumlah from shift_cash_move where shift_id=$1 order by id desc limit 1', [shiftA])
  cek(`${w}px ambil laci: tersimpan dengan pengambil dan penanda harus kembali`, ambil?.must_return && ambil.taken_by_name === `Pak Ujang ${w}` && ambil.jumlah === 30000)
  const isiAmbil = await teks(a)
  cek(`${w}px ambil laci: rincian shift menampilkan uang yang belum dikembalikan dan peringatan di Tutup shift`, isiAmbil.includes('Uang laci yang belum dikembalikan') && isiAmbil.includes('belum kembali. Uang itu tidak ada di laci'))
  cek(`${w}px ambil laci: kartu Hitung kas (kas seharusnya) tetap tersembunyi sebelum tutup`, (await a.locator('#j-kas').count()) === 0)
  await potret(a, `${w}-shift-ambil`)
  halamanUbah.add('/shift/[id]')

  // 3. Pengembalian sebagian lewat kas masuk.
  await a.check('input[name=jenis][value=masuk]')
  await a.selectOption('#k-kembaliDari', String(ambil.id))
  await a.fill('#k-jumlah', '10000')
  await a.fill('#k-alasan', '')
  await kirimKe(a, 'Catat kas laci', new RegExp(`gerak=(?!${ambil.id}\\b)\\d+`))
  const kembali = await satu('select id, return_of_id, reason from shift_cash_move where shift_id=$1 order by id desc limit 1', [shiftA])
  cek(`${w}px pengembalian: kas masuk merujuk pengambilan dan alasan terisi otomatis`, kembali.return_of_id === ambil.id && kembali.reason.startsWith('Pengembalian Pak Ujang'))
  cek(`${w}px pengembalian: sisa 20.000 tampil`, (await teks(a)).includes('Rp 20.000'))
  cek(`${w}px rincian shift: tanpa luapan`, (await luapan(a)) <= 1)

  // 4. Slip cetak pengambilan.
  await buka(a, `/slip-laci/${ambil.id}`)
  const slip = await teks(a)
  cek(`${w}px slip: judul, nama, jumlah, dan kotak tanda tangan`, slip.includes('Pengambilan Uang Laci') && slip.includes(`Pak Ujang ${w}`) && slip.includes('Rp 30.000') && slip.includes('TTD Ambil') && slip.includes('TTD Kasir'))
  await potret(a, `${w}-slip-laci`)

  // 5. Waste menu: bahan berkurang, nilai ke beban waste.
  const sebelum = await qtyBahan()
  await buka(a, '/waste')
  await potret(a, `${w}-waste-kosong`)
  await a.selectOption('#k-menuItemId', String(menuWaste.id))
  await a.fill('#k-qty', '2')
  await a.fill('#k-alasan', 'Basi lewat jam')
  await kirimKe(a, 'Catat waste', /\/waste\/\d+\?pesan=waste-catat/)
  const waste = await satu('select id, no, value::int nilai, shift_id from menu_waste where id=$1', [idDari(a.url())])
  const jurnalWaste = await satu("select count(*)::int n, sum(l.debit)::int d from journal j join journal_line l on l.journal_id=j.id join account a on a.id=l.account_id where j.source_type='menu_waste' and j.source_id=$1 and a.code='6-1800'", [waste.id])
  cek(`${w}px waste: bahan resep berkurang 10 dan tercatat di shift kasir`, Math.abs(sebelum - (await qtyBahan()) - 10) < 0.001 && waste.shift_id === shiftA, `sebelum ${sebelum}`)
  cek(`${w}px waste: nilai bahan dijurnal ke Beban Waste Menu`, waste.nilai > 0 && jurnalWaste.d === waste.nilai)
  cek(`${w}px waste: rincian memuat bahan yang keluar`, (await teks(a)).includes(bahan.name))
  await potret(a, `${w}-waste-rincian`)
  await buka(a, '/waste')
  cek(`${w}px waste: daftar memuat nomor baru`, (await teks(a)).includes(waste.no))
  cek(`${w}px waste: daftar tanpa luapan`, (await luapan(a)) <= 1)
  await potret(a, `${w}-waste-daftar`)
  await buka(a, '/waste/laporan?kelompok=menu')
  cek(`${w}px waste: laporan per menu memuat menu itu`, (await teks(a)).includes(`Teh Waste ${tanda}`))
  await potret(a, `${w}-waste-laporan`)
  halamanUbah.add('/waste').add('/waste/[id]').add('/waste/laporan')

  // 6. Tutup shift dengan serah terima ke Kasir B: PIN salah lalu benar.
  await buka(a, `/shift/${shiftA}`)
  await a.fill('#k-kasDihitung', '180000')
  await a.check('input[name=serah]')
  await a.selectOption('#k-penerimaId', String(KASIR.b.id))
  await a.fill('#k-diserahkan', '100000')
  await a.fill('#k-pinPenerima', PIN_B === '111111' ? '222222' : '111111')
  await potret(a, `${w}-tutup-serah`)
  await kirim(a, 'Tutup dan serahkan')
  const galatPin = (await a.locator('.galat-kolom').allTextContents()).join(' | ')
  cek(`${w}px serah terima: PIN penerima salah ditolak di kolomnya, shift tetap terbuka`, galatPin.includes('PIN kasir penerima salah') && (await satu('select status from shift where id=$1', [shiftA])).status === 'Buka', galatPin)
  cek(`${w}px serah terima: isian terjaga, PIN dikosongkan`, (await a.inputValue('#k-kasDihitung')) === '180000' && (await a.inputValue('#k-pinPenerima')) === '')
  await a.fill('#k-pinPenerima', PIN_B)
  await kirimKe(a, 'Tutup dan serahkan', /pesan=shift-serah/)
  const serah = await satu('select h.*, s.user_id, s.open_cash::int modal, s.location_id lok, f.location_id lok_asal, f.cash_diff::int selisih from shift_handover h join shift s on s.id=h.to_shift_id join shift f on f.id=h.from_shift_id where h.from_shift_id=$1', [shiftA])
  cek(`${w}px serah terima: shift penerima dibuka di laci yang sama dengan modal 100.000`, serah && serah.user_id === KASIR.b.id && serah.modal === 100000 && serah.lok === serah.lok_asal)
  cek(`${w}px serah terima: kas dihitung, diserahkan, disisihkan tercatat dan selisih 0`, Number(serah.counted_cash) === 180000 && Number(serah.kept_cash) === 80000 && serah.selisih === 0)
  const isiSerah = await teks(a)
  cek(`${w}px serah terima: rincian shift asal menampilkan kartu Serah terima`, isiSerah.includes('Diserahkan ke') && isiSerah.includes('Disisihkan untuk setoran'))
  await potret(a, `${w}-shift-diserahkan`)
  cek(`${w}px kasir A: tanpa galat konsol`, A.galat.length === 0, A.galat.join(' | ').slice(0, 300))

  // 7. Kasir B masuk dengan PIN, melihat modalnya, dan mengembalikan sisa pengambilan dari shift-nya.
  const B = await konteks(w, h)
  const b = B.page
  await masukPin(b, KASIR.b.nama, KASIR.b.pin)
  await buka(b, `/shift/${serah.to_shift_id}`)
  const isiB = await teks(b)
  cek(`${w}px kasir B: modal awal 100.000 diterima dari shift asal`, isiB.includes('Rp 100.000') && isiB.includes(`diterima dari shift #${shiftA}`))
  cek(`${w}px kasir B: pengambilan shift sebelumnya bisa dikembalikan di laci ini`, isiB.includes(`Pak Ujang ${w}`))
  await b.check('input[name=jenis][value=masuk]')
  await b.selectOption('#k-kembaliDari', String(ambil.id))
  await b.fill('#k-jumlah', '20000')
  await kirimKe(b, 'Catat kas laci', /pesan=shift-kas/)
  const sisa = await satu('select m.amount - coalesce(sum(r.amount),0) s from shift_cash_move m left join shift_cash_move r on r.return_of_id=m.id where m.id=$1 group by m.id', [ambil.id])
  cek(`${w}px kasir B: sisa pengambilan kembali 0`, Number(sisa.s) === 0)
  await potret(b, `${w}-shift-penerima`)
  await b.fill('#k-kasDihitung', '120000')
  await kirimKe(b, 'Tutup shift', /pesan=shift-tutup/)
  cek(`${w}px kasir B: tutup shift tanpa selisih`, Number((await satu('select cash_diff from shift where id=$1', [serah.to_shift_id])).cash_diff) === 0)
  // Akses: Kasir tidak membuka Posisi Kas dan Bank.
  const tolak = await buka(b, '/posisi-kas')
  cek(`${w}px akses: Kasir ditolak di Posisi Kas dan Bank`, tolak?.status() === 403 || (await teks(b)).includes('Akses ditolak'), String(tolak?.status()))
  cek(`${w}px kasir B: tanpa galat konsol`, B.galat.filter((g) => !g.includes('403')).length === 0, B.galat.join(' | ').slice(0, 300))
  await A.ctx.close()
  await B.ctx.close()

  // 8. Owner: Rekap Penjualan per metode bayar dan Posisi Kas dan Bank.
  const O = await konteks(w, h)
  const o = O.page
  await masukSandi(o, OWNER)
  await buka(o, '/laporan?kelompok=hari')
  const kepala = await o.locator('.lap-tabel thead th').allTextContents()
  const metode = (await sql.query('select name from payment_method where active order by id')).rows.map((r) => r.name)
  const iTotal = kepala.indexOf('Total diterima')
  cek(`${w}px rekap: kolom per metode bayar sesudah Total diterima`, iTotal >= 0 && metode.every((m, i) => kepala[iTotal + 1 + i] === m), kepala.join(','))
  const kaki = await o.locator('.lap-tabel tfoot td').allTextContents()
  const jumlahMetode = metode.reduce((n, _m, i) => n + angka(kaki[iTotal + 1 + i]), 0)
  cek(`${w}px rekap: jumlah kolom metode sama dengan Total diterima`, jumlahMetode === angka(kaki[iTotal]), `${jumlahMetode} lawan ${kaki[iTotal]}`)
  await potret(o, `${w}-rekap-metode`)
  halamanUbah.add('/laporan')
  const csvRekap = await (await o.request.get(`${BASE}/laporan/unduh?jenis=penjualan&kelompok=hari`)).text()
  cek(`${w}px rekap: CSV memuat kolom metode`, csvRekap.split('\r\n')[0].includes(`Total diterima,${metode.join(',')}`))

  await buka(o, '/posisi-kas')
  const isiPosisi = await teks(o)
  const kasLaci = await satu("select coalesce(sum(l.debit - l.credit),0)::bigint n from journal_line l join journal j on j.id=l.journal_id join account a on a.id=l.account_id where a.code='1-1100' and j.posted_at is not null")
  const barisLaci = await o.locator('.lap-tabel tbody tr', { hasText: 'Kas Laci' }).first().locator('td').allTextContents()
  cek(`${w}px posisi kas: Kas Laci dan Kas Besar tampil`, isiPosisi.includes('Kas Laci') && isiPosisi.includes('Kas Besar'))
  cek(`${w}px posisi kas: saldo akhir Kas Laci sama dengan buku besar`, angka(barisLaci.at(-1)) === Number(kasLaci.n), `${barisLaci.at(-1)} lawan ${kasLaci.n}`)
  cek(`${w}px posisi kas: tanpa luapan`, (await luapan(o)) <= 1)
  await potret(o, `${w}-posisi-kas`)
  const dari = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(Date.now() - 2 * 86_400_000))
  await buka(o, `/posisi-kas?dari=${dari}`)
  cek(`${w}px posisi kas: rentang tiga hari menampilkan tabel per hari`, (await teks(o)).includes('Per hari'))
  await potret(o, `${w}-posisi-kas-rentang`)
  const csvPosisi = await (await o.request.get(`${BASE}/posisi-kas/unduh?dari=${dari}`)).text()
  cek(`${w}px posisi kas: CSV per hari`, csvPosisi.replace('﻿', '').startsWith('Tanggal,Dana,Akun,Saldo awal,Masuk,Keluar,Saldo akhir'))
  halamanUbah.add('/posisi-kas')
  cek(`${w}px owner: tanpa galat konsol`, O.galat.length === 0, O.galat.join(' | ').slice(0, 300))
  await O.ctx.close()
}

// 9. Audit.
const audit = (await sql.query("select action, count(*)::int n from audit_log where action in ('shift.kas_kembali','shift.serah_terima','waste.catat') and at > now() - interval '1 hour' group by action")).rows
const per = Object.fromEntries(audit.map((r) => [r.action, r.n]))
cek('audit: pengembalian, serah terima, dan waste tercatat', per['shift.kas_kembali'] >= 4 && per['shift.serah_terima'] >= 2 && per['waste.catat'] >= 2, JSON.stringify(per))

await browser.close()
await sql.end()
const gagal = hasil.filter((x) => !x.lulus)
writeFileSync(`${HASIL}e2e-template.json`, JSON.stringify({ waktu: new Date().toISOString(), lulus: hasil.length - gagal.length, gagal: gagal.length, halaman: [...halamanUbah], hasil }, null, 2))
console.log(`\n${hasil.length - gagal.length} lulus, ${gagal.length} gagal`)
process.exit(gagal.length ? 1 : 0)
