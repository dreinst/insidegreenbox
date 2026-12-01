// Uji klik pilihan tambahan (add-on) menu (KONTRAK 11 butir 171 sampai 177), di 1440 dan 390 px, ditambah potret 768 px:
// Owner membuat grup "Susu" (wajib, bawaan Fresh Milk tanpa tambahan, Cashew +5.000 dengan resep) di halaman Menu lewat
// klik, termasuk jalur galat isian; Kasir masuk PIN, membuka shift, mengetuk menu sehingga dialog pilihan terbuka dengan
// bawaan tercentang, memilih Cashew, menambah qty menjadi 2, menambah baris Fresh Milk lalu menghapusnya, mencoba menu
// lain yang grup wajibnya belum dipilih (ditolak di dialog), lalu membayar tunai; struk, Rekap Penjualan Menu, gerak stok
// bahan Cashew, dan jurnal HPP diperiksa; Owner mem-void dan bahan Cashew kembali. Dijalankan oleh tests/e2e/jalankan.sh
// sebelum klik.mjs, atau langsung: BASE_URL=... E2E_DATABASE_URL=... node tests/e2e/pilihan.mjs
// Basis data harus sudah berisi seed, seed:contoh, impor:menu, seed-kasir-uji, dan impor:stok. Potret ke
// tests/potret/010/, ringkasan ke tests/hasil/e2e-pilihan.json.
import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3241'
const DB_URL = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL
const POTRET = new URL('../potret/010/', import.meta.url).pathname
const HASIL = new URL('../hasil/', import.meta.url).pathname
mkdirSync(POTRET, { recursive: true })
mkdirSync(HASIL, { recursive: true })

const OWNER = { u: process.env.SEED_OWNER_USERNAME, p: process.env.SEED_OWNER_PASSWORD }
const tanda = Date.now().toString(36).slice(-5).toUpperCase()

const hasil = []
const cek = (nama, lulus, rincian = '') => {
  hasil.push({ nama, lulus: !!lulus, rincian })
  console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${nama}${rincian ? `  (${rincian})` : ''}`)
}

const sql = new pg.Client({ connectionString: DB_URL })
await sql.connect()
const satu = async (q, v = []) => (await sql.query(q, v)).rows[0]
const semua = async (q, v = []) => (await sql.query(q, v)).rows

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
  await page.goto(`${BASE}${jalur}`)
  await page.waitForLoadState('networkidle')
}
const potret = (page, nama, penuh = true) => page.screenshot({ path: `${POTRET}${nama}.png`, fullPage: penuh })
const luapan = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
const tombol = (teks) => `button[type=submit]:text-is("${teks}")`
async function kirimKe(page, teks, pola) {
  await Promise.all([page.waitForURL(pola, { timeout: 60000 }), page.click(tombol(teks))])
  await page.waitForLoadState('networkidle')
}
async function kirim(page, teks) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), page.click(tombol(teks))])
  await page.waitForFunction(() => !document.querySelector('button[aria-busy="true"]'), null, { timeout: 60000 })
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
// Tambah pilihan lewat klik. Pengalihannya kembali ke ?pesan=dibuat yang sama, jadi yang ditunggu adalah baris tabel.
async function tambahPilihanKlik(page, nBaris) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), page.click(tombol('Tambah pilihan'))])
  await page.waitForFunction((n) => document.querySelectorAll('section[aria-labelledby="j-daftar-pilihan"] tbody tr').length >= n, nBaris, { timeout: 60000 })
  await page.waitForLoadState('networkidle')
}
const ubin = (n) => `.lk-ubin button:has(b:text-is("${n}"))`
const dialog = '.lk-dialog[open]'

// --- Akun kasir berPIN dibuat langsung (sama dengan uji klik lain). Resep, menu, grup, dan pilihan dibuat Owner lewat
// klik di bawah, tanpa SQL. SQL hanya dipakai untuk membaca hasil. ---
const peranKasir = (await satu("select id from role where code='kasir'")).id
const outlet = (await satu("select id from location where active and kind='outlet' order by id limit 1")).id
const PIN = String(randomInt(100000, 999999))
const KASIR = { nama: `Kasir Pilihan ${tanda}`, pin: PIN }
KASIR.id = (
  await satu("insert into app_user (role_id, name, username, password_hash, pin_hash, updated_at) values ($1, $2, $3, $4, $5, now()) returning id", [
    peranKasir,
    KASIR.nama,
    `pilihan_${tanda.toLowerCase()}`,
    await bcrypt.hash(`sandi-${tanda}`, 4),
    await bcrypt.hash(PIN, 4),
  ])
).id
const bahan = await semua('select b.product_id id, p.name from stock_balance b join product p on p.id = b.product_id where b.location_id = $1 and b.qty >= 1000 and b.value > 0 order by b.product_id limit 3', [outlet])
const [dasar, cashew, fresh] = bahan
const kategori = (await satu('select code from menu_category where active order by sort, code limit 1')).code
cek('data uji: kasir berPIN dan tiga bahan bersaldo di outlet', KASIR.id && bahan.length === 3, `bahan ${bahan.map((b) => b.name).join(', ')}`)

const qtyBahan = async (id) => Number((await satu('select qty::float8 q from stock_balance where product_id=$1 and location_id=$2', [id, outlet])).q)
const idDari = (url) => Number(new URL(url).pathname.split('/').filter(Boolean).pop())

const O = await konteks(1440, 900)
const o = O.page
await masukSandi(o, OWNER)

// Resep pilihan lewat Resep dan BOM (KONTRAK 11 butir 178): nama, lalu satu bahan per porsi.
async function buatResepPilihan(nama, produk, w) {
  await buka(o, '/resep/baru?jenis=pilihan')
  await potret(o, `resep-pilihan-baru-${w}`)
  await o.fill('#k-name', nama)
  await kirimKe(o, 'Buat resep pilihan', /\/resep\/\d+\?pesan=dibuat/)
  const id = idDari(o.url())
  await o.selectOption('#k-productId', String(produk))
  await o.fill('#k-qty', '150')
  await kirimKe(o, 'Simpan bahan', /pesan=bahan/)
  return id
}
// Menu lewat Menu dan Harga, lalu resep menunya lewat Resep dan BOM.
async function buatMenu(nama, harga, produk) {
  await buka(o, '/menu/baru')
  await o.fill('#k-name', nama)
  await o.selectOption('#k-category', kategori)
  await o.fill('#k-price', String(harga))
  await kirimKe(o, 'Simpan menu', /\/menu\/\d+\?pesan=dibuat/)
  const id = idDari(o.url())
  if (produk) {
    await buka(o, `/resep/baru?jenis=menu&menu=${id}`)
    await kirimKe(o, 'Buat resep', /\/resep\/\d+\?pesan=dibuat/)
    await o.selectOption('#k-productId', String(produk))
    await o.fill('#k-qty', '5')
    await kirimKe(o, 'Simpan bahan', /pesan=bahan/)
  }
  return { id, name: nama }
}

await o.setViewportSize({ width: 1440, height: 900 })
const resepCashew = await buatResepPilihan(`Susu Cashew ${tanda}`, cashew.id, 1440)
const rc = await satu('select code, kind, product_id, (select count(*)::int from menu_item m where m.bom_id = b.id) menu from bom b where id=$1', [resepCashew])
cek('resep pilihan Cashew dibuat lewat klik: jenis pilihan, kode RP, tanpa menu dan produk hasil', rc.kind === 'pilihan' && /^RP-\d{4}-\d{4}$/.test(rc.code) && rc.product_id === null && rc.menu === 0, JSON.stringify(rc))
const isiResep = await teks(o)
cek('rincian resep pilihan: jenis Resep pilihan, belum dipasang, bahan 150', isiResep.includes('Resep pilihan') && isiResep.includes('Belum dipasang ke pilihan mana pun') && isiResep.includes(cashew.name))
await potret(o, 'resep-pilihan-rincian-1440')
await o.setViewportSize({ width: 390, height: 844 })
const resepFresh = await buatResepPilihan(`Fresh Milk ${tanda}`, fresh.id, 390)
await potret(o, 'resep-pilihan-rincian-390')
await buka(o, '/resep?jenis=pilihan')
const daftarResep = await teks(o)
const jenisBaris = await o.locator('td[data-label="Jenis"]').allTextContents()
cek('daftar resep tersaring jenis Resep pilihan memuat kedua resep', daftarResep.includes(`Susu Cashew ${tanda}`) && daftarResep.includes(`Fresh Milk ${tanda}`) && jenisBaris.length >= 2 && jenisBaris.every((x) => x.trim() === 'Resep pilihan'), jenisBaris.join(', '))
cek('390px daftar resep: tanpa luapan', (await luapan(o)) <= 1)
await potret(o, 'resep-daftar-pilihan-390')
await o.setViewportSize({ width: 1440, height: 900 })
await buka(o, '/resep?jenis=pilihan')
await potret(o, 'resep-daftar-pilihan-1440')

const MENU = {}
for (const w of [1440, 390]) MENU[w] = await buatMenu(`Iced White ${w} ${tanda}`, 38000, dasar.id)
// Menu pembanding dengan grup wajib tanpa bawaan, untuk uji penolakan di dialog kasir.
const pembanding = await buatMenu(`Teh Topping ${tanda}`, 20000, null)
await buka(o, `/menu/${pembanding.id}`)
await o.fill('#k-grup-name', 'Topping')
await o.selectOption('#k-grup-maxSelect', '2')
await o.check('#k-grup-required')
await kirimKe(o, 'Tambah grup', /\/menu\/\d+\/pilihan\/\d+\?pesan=dibuat/)
for (const [n, [nama, harga]] of [['Jeli', '3000'], ['Boba', '4000']].entries()) {
  await o.fill('#k-pilihan-name', nama)
  await o.fill('#k-pilihan-priceAdd', harga)
  await tambahPilihanKlik(o, n + 1)
}
const menuSiap = await semua('select m.id, m.price::int harga, b.kind from menu_item m left join bom b on b.id = m.bom_id where m.id = any($1::int[]) order by m.id', [[MENU[1440].id, MENU[390].id, pembanding.id]])
cek('menu dan resep menu dibuat lewat klik', menuSiap.length === 3 && menuSiap[0].kind === 'menu' && menuSiap[1].kind === 'menu' && menuSiap[2].kind === null && menuSiap[0].harga === 38000, JSON.stringify(menuSiap))

const K = await konteks(1440, 900)
const kp = K.page
await masukPin(kp, KASIR.nama, KASIR.pin)
await buka(kp, '/shift')
await kp.fill('#k-modal', '200000')
await kirimKe(kp, 'Buka shift', /\/shift\/\d+\?pesan=shift-buka/)

for (const [w, h] of [
  [1440, 900],
  [390, 844],
]) {
  const m = MENU[w]
  await o.setViewportSize({ width: w, height: h })
  await kp.setViewportSize({ width: w, height: h })

  // 1. Owner menambah grup Susu (wajib, pilih 1) dari bagian Pilihan di rincian menu.
  await buka(o, `/menu/${m.id}`)
  cek(`${w}px admin: bagian Pilihan tampil kosong`, (await o.textContent('#j-pilihan'))?.includes('Pilihan') && (await teks(o)).includes('Menu ini belum punya pilihan tambahan.'))
  await o.fill('#k-grup-name', 'Susu')
  await o.selectOption('#k-grup-maxSelect', '1')
  await o.check('#k-grup-required')
  await kirimKe(o, 'Tambah grup', /\/menu\/\d+\/pilihan\/\d+\?pesan=dibuat/)
  const grupId = Number(new URL(o.url()).pathname.split('/').pop())
  const g = await satu('select name, required, max_select, menu_item_id from menu_option_group where id=$1', [grupId])
  cek(`${w}px admin: grup Susu tersimpan wajib pilih 1`, g?.name === 'Susu' && g.required && g.max_select === 1 && g.menu_item_id === m.id, JSON.stringify(g))
  cek(`${w}px admin: pesan tersimpan tampil sesudah pengalihan`, (await teks(o)).includes('Data baru tersimpan.'))

  // 2. Jalur galat: tambahan harga bukan angka ditolak, pesan di bawah kolom, nama tetap terisi.
  await o.fill('#k-pilihan-name', 'Cashew')
  await o.fill('#k-pilihan-priceAdd', 'lima ribu')
  await kirim(o, 'Tambah pilihan')
  const galatHarga = await o.textContent('#k-pilihan-priceAdd-g').catch(() => '')
  cek(`${w}px admin: tambahan harga salah ditolak dengan pesan di bawah kolom`, galatHarga?.includes('Tambahan harga harus berupa rupiah bulat'), galatHarga)
  cek(`${w}px admin: nama pilihan terjaga sesudah galat`, (await o.inputValue('#k-pilihan-name')) === 'Cashew')
  await potret(o, `admin-pilihan-galat-${w}`)

  // 3. Fresh Milk bawaan tanpa tambahan dengan resep susu, lalu Cashew +5.000 dengan resep cashew.
  await o.fill('#k-pilihan-name', 'Fresh Milk')
  await o.fill('#k-pilihan-priceAdd', '0')
  await o.selectOption('#k-pilihan-bomId', String(resepFresh))
  await o.check('#k-pilihan-isDefault')
  await tambahPilihanKlik(o, 1)
  cek(`${w}px admin: formulir tambah pilihan kosong lagi sesudah tersimpan`, (await o.inputValue('#k-pilihan-name')) === '' && !(await o.isChecked('#k-pilihan-isDefault')))
  await o.fill('#k-pilihan-name', 'Cashew')
  await o.fill('#k-pilihan-priceAdd', '5.000')
  await o.selectOption('#k-pilihan-bomId', String(resepCashew))
  await tambahPilihanKlik(o, 2)
  const opsi = await semua('select id, name, price_add::int tambah, bom_id, is_default from menu_option where group_id=$1 order by sort, id', [grupId])
  cek(
    `${w}px admin: Fresh Milk bawaan 0 dan Cashew 5.000 tersimpan dengan resepnya`,
    opsi.length === 2 && opsi[0].name === 'Fresh Milk' && opsi[0].tambah === 0 && opsi[0].is_default && opsi[0].bom_id === resepFresh && opsi[1].name === 'Cashew' && opsi[1].tambah === 5000 && opsi[1].bom_id === resepCashew && !opsi[1].is_default,
    JSON.stringify(opsi),
  )
  const isiGrup = await teks(o)
  const resepDipakai = await o.locator('#k-pilihan-bomId option').allTextContents()
  cek(`${w}px admin: pilihan resep hanya resep pilihan dan resep menu`, resepDipakai.some((x) => x.includes(`Susu Cashew ${tanda}`) && x.includes('resep pilihan')) && resepDipakai.every((x) => x === 'Tanpa resep' || /resep (pilihan|menu)/.test(x)), resepDipakai.slice(0, 4).join(' | '))
  cek(`${w}px admin: daftar pilihan menampilkan tambahan dan resep`, isiGrup.includes('+Rp 5.000') && isiGrup.includes(`Susu Cashew ${tanda}`) && isiGrup.includes('Bawaan'))
  cek(`${w}px admin: halaman grup tanpa luapan`, (await luapan(o)) <= 1)
  await potret(o, `admin-grup-${w}`)
  // Ubah pilihan: kartu ubah memuat tombol status; Fresh Milk dinonaktifkan lalu diaktifkan lagi lewat klik.
  await Promise.all([o.waitForURL(/\?ubah=\d+/, { timeout: 30000 }), o.click(`a[aria-label="Ubah atau nonaktifkan Fresh Milk"]`)])
  await o.waitForLoadState('networkidle')
  cek(`${w}px admin: formulir ubah Fresh Milk terisi`, (await o.inputValue('#k-pilihan-name')) === 'Fresh Milk' && (await o.isChecked('#k-pilihan-isDefault')))
  await potret(o, `admin-ubah-pilihan-${w}`)
  await kirimKe(o, 'Nonaktifkan Fresh Milk', /pesan=nonaktif/)
  const mati = await satu('select active from menu_option where id=$1', [opsi[0].id])
  await Promise.all([o.waitForURL(/\?ubah=\d+/, { timeout: 30000 }), o.click(`a[aria-label="Ubah atau nonaktifkan Fresh Milk"]`)])
  await o.waitForLoadState('networkidle')
  await kirimKe(o, 'Aktifkan Fresh Milk', /pesan=aktif/)
  const hidup = await satu('select active from menu_option where id=$1', [opsi[0].id])
  cek(`${w}px admin: Fresh Milk nonaktif lalu aktif lagi lewat klik`, mati.active === false && hidup.active === true, JSON.stringify({ mati, hidup }))
  await buka(o, `/resep/${resepCashew}`)
  cek(`${w}px resep pilihan: rincian menyebut pilihan dan menu yang memakainya`, (await teks(o)).includes(`Cashew (${m.name}, grup Susu)`))
  await buka(o, `/menu/${m.id}`)
  const isiMenu = await o.textContent('section[aria-labelledby="j-pilihan"]')
  cek(`${w}px admin: bagian Pilihan menyebut grup, aturan, dan pilihan aktif`, isiMenu?.includes('Susu') && isiMenu.includes('wajib, pilih 1') && isiMenu.includes('Fresh Milk (bawaan) tanpa tambahan') && isiMenu.includes('Cashew +Rp 5.000'), isiMenu?.slice(0, 300))
  cek(`${w}px admin: rincian menu tanpa luapan`, (await luapan(o)) <= 1)
  await o.locator('#j-pilihan').scrollIntoViewIfNeeded()
  await potret(o, `admin-menu-pilihan-${w}`)
  const audit = Number((await satu("select count(*)::int n from audit_log where action='menu.pilihan' and doc_type='menu_item' and doc_id=$1", [String(m.id)])).n)
  cek(`${w}px admin: audit menu.pilihan tercatat untuk grup, dua pilihan, nonaktif, dan aktif`, audit === 5, `n=${audit}`)

  // 4. Kasir: ketuk menu membuka dialog dengan Fresh Milk tercentang.
  await buka(kp, '/kasir')
  await kp.click('button:text-is("Take away")')
  await kp.fill('input[type=search]', m.name)
  await kp.click(ubin(m.name))
  await kp.waitForSelector(dialog)
  const bawaan = await kp.isChecked(`${dialog} label:has-text("Fresh Milk") input`)
  cek(`${w}px kasir: dialog terbuka dengan pilihan bawaan Fresh Milk tercentang`, bawaan)
  cek(`${w}px kasir: tombol dialog menyebut harga Rp 38.000`, (await kp.textContent(`${dialog} button[type=submit]`))?.includes('Rp 38.000'))
  await kp.click(`${dialog} label:has-text("Cashew")`)
  cek(`${w}px kasir: memilih Cashew menaikkan harga menjadi Rp 43.000`, (await kp.textContent(`${dialog} button[type=submit]`))?.includes('Rp 43.000'))
  await potret(kp, `kasir-dialog-${w}`, false)
  await kp.click(`${dialog} button[type=submit]`)
  await kp.waitForSelector(dialog, { state: 'detached' })
  const barisCashew = kp.locator('.lk-baris li', { hasText: 'Cashew' })
  await barisCashew.locator('button[aria-label^="Tambah"]').click()
  // Menu sama dengan Fresh Milk menjadi baris lain, lalu dihapus lagi lewat tombol kurang.
  await kp.click(ubin(m.name))
  await kp.waitForSelector(dialog)
  await kp.click(`${dialog} button[type=submit]`)
  await kp.waitForSelector(dialog, { state: 'detached' })
  const jumlahBaris = await kp.locator('.lk-baris li').count()
  cek(`${w}px kasir: menu sama dengan pilihan berbeda menjadi dua baris`, jumlahBaris === 2, `baris=${jumlahBaris}`)
  await kp.locator('.lk-baris li', { hasText: 'Fresh Milk' }).locator('button[aria-label^="Kurangi"]').click()
  const ketCashew = await barisCashew.textContent()
  cek(
    `${w}px kasir: baris keranjang menampilkan Cashew, harga satuan Rp 43.000, qty 2, dan Rp 86.000`,
    ketCashew?.includes('Cashew · Rp 43.000 per porsi') && ketCashew.includes('Rp 86.000') && (await barisCashew.locator('output').textContent()) === '2',
    ketCashew,
  )
  cek(`${w}px kasir: subtotal Rp 86.000`, (await kp.textContent('.lk-jumlah-dl'))?.includes('Rp 86.000'))

  // 5. Menu dengan grup wajib tanpa bawaan tidak bisa masuk keranjang sebelum dipilih.
  await kp.fill('input[type=search]', pembanding.name)
  await kp.click(ubin(pembanding.name))
  await kp.waitForSelector(dialog)
  await kp.click(`${dialog} button[type=submit]`)
  const pesanWajib = await kp.textContent(`${dialog} [role=alert]`).catch(() => '')
  cek(`${w}px kasir: grup wajib kosong ditolak di dialog`, pesanWajib === `Pilih Topping untuk ${pembanding.name}.`, pesanWajib)
  await kp.click(`${dialog} button:text-is("Batal")`)
  await kp.waitForSelector(dialog, { state: 'detached' })
  cek(`${w}px kasir: keranjang tetap satu baris sesudah dialog dibatalkan`, (await kp.locator('.lk-baris li').count()) === 1)
  await kp.fill('input[type=search]', '')
  cek(`${w}px kasir: tanpa luapan`, (await luapan(kp)) <= 1)
  await kp.locator('#keranjang').scrollIntoViewIfNeeded()
  await potret(kp, `kasir-keranjang-${w}`)
  // Potret selayar di bagian keranjang, karena potret halaman penuh di 390 px sangat panjang.
  await potret(kp, `kasir-keranjang-layar-${w}`, false)

  // 6. Bayar tunai dengan Uang pas.
  const awal = { cashew: await qtyBahan(cashew.id), fresh: await qtyBahan(fresh.id), dasar: await qtyBahan(dasar.id) }
  await kp.locator('.lk-cepat button').first().click()
  const sebelum = Number((await satu('select coalesce(max(id),0) n from sale')).n)
  await Promise.all([kp.waitForURL((u) => Number(u.searchParams.get('selesai')) > sebelum, { timeout: 60000 }), kp.click('button.lk-tombol-bayar')])
  await kp.waitForLoadState('networkidle')
  const id = Number(new URL(kp.url()).searchParams.get('selesai'))
  const s = await satu('select no, sub::int sub, total::int total, hpp::int hpp, status from sale where id=$1', [id])
  // Baris hadiah promo (bila ada promo hadiah yang berlaku di basis data uji) tidak dihitung.
  const baris = await semua('select l.id, l.qty, l.price::int harga, l.hpp::int hpp from sale_line l where l.sale_id=$1 and not l.promo_gift', [id])
  const opsiJual = await semua('select o.sale_line_id, o.menu_option_id, o.name, o.price_add::int tambah from sale_line_option o join sale_line l on l.id = o.sale_line_id where l.sale_id=$1', [id])
  cek(`${w}px kasir: penjualan tersimpan sub Rp 86.000, satu baris qty 2 harga 43.000`, s.sub === 86000 && baris.length === 1 && baris[0].qty === 2 && baris[0].harga === 43000, JSON.stringify({ s, baris }))
  cek(`${w}px kasir: sale_line_option berisi salinan Cashew 5.000`, opsiJual.length === 1 && opsiJual[0].name === 'Cashew' && opsiJual[0].tambah === 5000 && opsiJual[0].menu_option_id === opsi[1].id && opsiJual[0].sale_line_id === baris[0].id, JSON.stringify(opsiJual))
  cek(`${w}px kasir: pesan selesai tampil di layar`, (await teks(kp)).includes(`Transaksi ${s.no} tersimpan`))
  const gerak = await semua("select product_id, qty::float8 qty, value::int nilai from stock_ledger where doc_type='sale' and doc_id=$1 and not is_reversal order by product_id", [id])
  const gCashew = gerak.find((x) => x.product_id === cashew.id)
  cek(`${w}px stok: bahan Cashew terpotong 300 (150 x 2), bahan dasar 10, Fresh Milk tidak`, gCashew?.qty === -300 && gerak.find((x) => x.product_id === dasar.id)?.qty === -10 && !gerak.some((x) => x.product_id === fresh.id), JSON.stringify(gerak))
  cek(`${w}px stok: saldo Cashew turun 300`, (await qtyBahan(cashew.id)) === awal.cashew - 300 && (await qtyBahan(fresh.id)) === awal.fresh)
  const j = await satu(
    "select sum(l.debit)::bigint d, sum(l.credit)::bigint k, sum(case when a.kind = 'HPP' then l.debit - l.credit else 0 end)::bigint hpp from journal j join journal_line l on l.journal_id = j.id join account a on a.id = l.account_id where j.source_type = 'sale' and j.source_id = $1 and j.reversal_of_id is null",
    [id],
  )
  cek(`${w}px jurnal: penjualan seimbang dan HPP sama dengan nilai bahan keluar`, j.d === j.k && Number(j.hpp) === s.hpp && s.hpp === -gerak.reduce((a, x) => a + x.nilai, 0) && s.hpp > 0, JSON.stringify({ ...j, hppJual: s.hpp }))

  // 7. Struk menampilkan pilihan di bawah nama menu.
  await buka(kp, `/struk/${id}`)
  const struk = await kp.textContent('.struk')
  cek(`${w}px struk: pilihan Cashew di bawah nama menu dan harga baris Rp 86.000`, struk?.includes(`2 x ${m.name}`) && struk.includes('+ Cashew (Rp 5.000)') && struk.includes('Rp 86.000'), struk?.slice(0, 300))
  cek(`${w}px struk: tanpa luapan`, (await luapan(kp)) <= 1)
  await potret(kp, `struk-${w}`)

  // 8. Rincian transaksi dan Rekap Penjualan Menu (Owner).
  await buka(o, `/transaksi/${id}`)
  const rinci = await teks(o)
  // textContent sel, karena di HP tabel menjadi kartu dan innerText memecah barisnya.
  const selHpp = await o.locator('section[aria-labelledby="j-hpp"] td[data-label="Baris"]').first().textContent()
  cek(`${w}px rincian transaksi: pilihan tampil di struk dan baris HPP`, rinci.includes('+ Cashew (Rp 5.000)') && selHpp?.includes(`${m.name} · Cashew`), selHpp)
  await potret(o, `transaksi-${w}`)
  await buka(o, `/laporan/menu?q=${encodeURIComponent(m.name)}`)
  const rekap = await teks(o)
  cek(`${w}px rekap menu: menu induk Rp 86.000 dengan keterangan Pilihan: Cashew 2`, rekap.includes(m.name) && rekap.includes('Pilihan: Cashew 2') && rekap.includes('Rp 86.000'))
  cek(`${w}px rekap menu: tanpa luapan`, (await luapan(o)) <= 1)
  await potret(o, `rekap-menu-${w}`)

  // 9. Owner mem-void: bahan Cashew kembali dan jurnal balik seimbang.
  await buka(o, `/transaksi/${id}`)
  await o.fill('#k-alasan', 'Salah pilih susu')
  await Promise.all([o.waitForURL(/\?pesan=void/, { timeout: 60000 }), o.click('button:text-is("Void transaksi")')])
  const v = await satu('select status from sale where id=$1', [id])
  const balik = await semua("select product_id, qty::float8 qty from stock_ledger where doc_type='sale' and doc_id=$1 and is_reversal order by product_id", [id])
  cek(`${w}px void: status Void dan bahan Cashew kembali 300`, v.status === 'Void' && balik.find((x) => x.product_id === cashew.id)?.qty === 300 && (await qtyBahan(cashew.id)) === awal.cashew && (await qtyBahan(dasar.id)) === awal.dasar, JSON.stringify(balik))
  const jb = await satu("select sum(l.debit)::bigint d, sum(l.credit)::bigint k from journal j join journal_line l on l.journal_id = j.id where j.source_type = 'sale' and j.source_id = $1 and j.reversal_of_id is not null", [id])
  cek(`${w}px void: jurnal balik seimbang`, jb.d !== null && jb.d === jb.k, JSON.stringify(jb))
}

// 10. Potret 768 px untuk halaman bertabel dan tombol berderet: grup pilihan, rincian menu, dialog, dan keranjang.
await o.setViewportSize({ width: 768, height: 1024 })
await kp.setViewportSize({ width: 768, height: 1024 })
const g390 = await satu('select id from menu_option_group where menu_item_id=$1', [MENU[390].id])
await buka(o, `/menu/${MENU[390].id}/pilihan/${g390.id}`)
cek('768px admin: halaman grup tanpa luapan', (await luapan(o)) <= 1)
await potret(o, 'admin-grup-768')
await buka(o, `/menu/${MENU[390].id}`)
await o.locator('#j-pilihan').scrollIntoViewIfNeeded()
await potret(o, 'admin-menu-pilihan-768')
await buka(kp, '/kasir')
await kp.fill('input[type=search]', MENU[390].name)
await kp.click(ubin(MENU[390].name))
await kp.waitForSelector(dialog)
await potret(kp, 'kasir-dialog-768', false)
await kp.click(`${dialog} button[type=submit]`)
await kp.waitForSelector(dialog, { state: 'detached' })
cek('768px kasir: tanpa luapan', (await luapan(kp)) <= 1)
await potret(kp, 'kasir-keranjang-768')

cek('owner: tanpa galat konsol', O.galat.length === 0, O.galat.join(' | ').slice(0, 300))
cek('kasir: tanpa galat konsol', K.galat.length === 0, K.galat.join(' | ').slice(0, 300))
await O.ctx.close()
await K.ctx.close()
await browser.close()
await sql.end()
const gagal = hasil.filter((x) => !x.lulus)
writeFileSync(`${HASIL}e2e-pilihan.json`, JSON.stringify({ waktu: new Date().toISOString(), lulus: hasil.length - gagal.length, gagal: gagal.length, hasil }, null, 2))
console.log(`\n${hasil.length - gagal.length} lulus, ${gagal.length} gagal`)
process.exit(gagal.length ? 1 : 0)
