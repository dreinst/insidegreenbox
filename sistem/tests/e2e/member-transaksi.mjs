// Uji klik potongan member rupiah per transaksi (KONTRAK 11 butir 185 sampai 191), di 1440 dan 390 px, ditambah potret
// 768 px: Owner membuat tingkat rupiah lewat klik, termasuk isian yang ditolak (kosong, minus, pecahan, terlalu besar, dan
// persen dikirim paksa bersama rupiah), mengubah nilainya, lalu mendaftarkan member. Kasir menjual dua menu (satu qty 2)
// ke member itu secara tunai; total layar yang dipalsukan ditolak. Struk, rincian, laporan per menu, dan jurnal diperiksa,
// lalu Owner mem-void dan jurnal baliknya diperiksa. Dijalankan oleh tests/e2e/jalankan.sh sebelum klik.mjs, atau langsung:
// BASE_URL=... E2E_DATABASE_URL=... node tests/e2e/member-transaksi.mjs
// Basis data harus sudah berisi seed, seed:contoh, impor:menu, dan seed-kasir-uji. Semua data karangan. Potret ke
// tests/potret/015/, ringkasan ke tests/hasil/e2e-member-transaksi.json.
import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3241'
const DB_URL = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL
const POTRET = new URL('../potret/015/', import.meta.url).pathname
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
const ubin = (n) => `.lk-ubin button:has(b:text-is("${n}"))`
const simpan = 'form.form button[type=submit]'
const rp = (n) => `Rp ${n.toLocaleString('id-ID')}`
const idDari = (url) => Number(new URL(url).pathname.split('/').filter(Boolean).pop())

// --- Data uji lewat SQL: akun kasir berPIN dan tiga menu karangan. Promo yang masih aktif dari uji lain dimatikan
// sementara supaya tidak mengalahkan potongan member, lalu dikembalikan di akhir. Tingkat dan member dibuat lewat klik. ---
const PIN = String(randomInt(100000, 999999))
const KASIR = { nama: `Kasir Member ${tanda}` }
await sql.query("insert into app_user (role_id, name, username, password_hash, pin_hash, updated_at) values ((select id from role where code='kasir'), $1, $2, $3, $4, now())", [
  KASIR.nama,
  `member_${tanda.toLowerCase()}`,
  await bcrypt.hash(`sandi-${tanda}`, 4),
  await bcrypt.hash(PIN, 4),
])
const kategori = (await satu('select code from menu_category where active order by sort, code limit 1')).code
const MENU = { a: `Kopi Karangan ${tanda}`, b: `Teh Karangan ${tanda}`, c: `Air Karangan ${tanda}` }
for (const [n, harga] of [[MENU.a, 28000], [MENU.b, 22000], [MENU.c, 900]]) {
  await sql.query('insert into menu_item (name, category, price, updated_at) values ($1, $2, $3, now())', [n, kategori, harga])
}
const promoAktif = (await semua('update promo set active=false where active returning id')).map((x) => x.id)
const biaya = await satu('select b.tax_pct::float8 pajak, b.service_pct::float8 service from location l join branch b on b.id = l.branch_id where l.active and l.kind=$1 order by l.id limit 1', ['outlet'])
// Hitungan mandiri (tidak memakai kode aplikasi): potongan 5.000 sekali, service dan pajak sesudahnya, tunai ke Rp 500.
const SUB = 28000 + 2 * 22000
const NET = SUB - 5000
const SVC = Math.round((NET * biaya.service) / 100)
const PAJAK = Math.round(((NET + SVC) * biaya.pajak) / 100)
const TOTAL = NET + SVC + PAJAK
const TUNAI = Math.floor((TOTAL + 250) / 500) * 500

const O = await konteks(1440, 900)
const K = await konteks(1440, 900)
const o = O.page
const kp = K.page
await masukSandi(o, OWNER)
await masukPin(kp, KASIR.nama, PIN)
await buka(kp, '/shift')
await kp.fill('#k-modal', '0')
await kirimKe(kp, 'Buka shift', /\/shift\/\d+\?pesan=shift-buka/)

const galatDi = (page, id) => page.locator(`#${id}-g`).textContent({ timeout: 5000 }).catch(() => '')
async function kirimForm(page) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), page.click(simpan)])
  await page.waitForFunction(() => !document.querySelector('button[aria-busy="true"]'), null, { timeout: 60000 })
  await page.waitForLoadState('networkidle')
}
async function potretLebar(page, nama, lebar = [1440, 768, 390]) {
  const semula = page.viewportSize()
  for (const w of lebar) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 })
    await page.waitForFunction((n) => window.innerWidth === n, w)
    // Laci menu bergeser saat lebar layar berubah. Potret diambil sesudah semua animasi yang berakhir selesai.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)))
    cek(`${w}px ${nama}: tanpa luapan`, (await luapan(page)) <= 1)
    await potret(page, `${nama}-${w}`)
  }
  await page.setViewportSize(semula)
}

for (const [urut, w] of [1440, 390].entries()) {
  await o.setViewportSize({ width: w, height: w === 390 ? 844 : 900 })
  await kp.setViewportSize({ width: w, height: w === 390 ? 844 : 900 })
  const kunjungan = 700 + urut * 10 + randomInt(0, 9)
  const tingkat = `Rupiah ${w} ${tanda}`

  // 1. Formulir tingkat: jenis persen adalah bawaan, memilih rupiah mengganti isian nilainya.
  await buka(o, '/member/tingkat/baru')
  cek(`${w}px tingkat: jenis bawaan Persen dengan isian persen`, (await o.inputValue('#k-discountKind')) === 'persen' && (await o.locator('#k-discountPct').count()) === 1 && (await o.locator('#k-discountAmount').count()) === 0)
  await o.fill('#k-name', tingkat)
  await o.fill('#k-minVisits', String(kunjungan))
  await o.selectOption('#k-discountKind', 'rupiah')
  cek(`${w}px tingkat: jenis Rupiah mengganti isian persen`, (await o.locator('#k-discountPct').count()) === 0 && (await o.locator('#k-discountAmount').count()) === 1)
  const tolak = [
    ['', '', 'k-discountAmount', 'Potongan rupiah wajib diisi.'],
    ['-5000', '', 'k-discountAmount', 'Potongan rupiah harus berupa rupiah bulat'],
    ['5000,5', '', 'k-discountAmount', 'Potongan rupiah harus berupa rupiah bulat'],
    ['99.999.999.999.999.999.999', '', 'k-discountAmount', 'Potongan rupiah paling besar Rp 10.000.000.'],
    ['5000', '-1', 'k-minSubtotal', 'Belanja minimum harus berupa rupiah bulat'],
    ['5000', '10.000.001', 'k-minSubtotal', 'Belanja minimum paling besar Rp 10.000.000.'],
  ]
  for (const [nilai, min, kolom, pesan] of tolak) {
    await o.fill('#k-discountAmount', nilai)
    await o.fill('#k-minSubtotal', min)
    await kirimForm(o)
    const g = await galatDi(o, kolom)
    cek(`${w}px tingkat: potongan "${nilai}" dan minimum "${min}" ditolak di kolomnya`, g.includes(pesan), g)
    cek(
      `${w}px tingkat: isian tetap terjaga sesudah "${nilai}"`,
      (await o.inputValue('#k-name')) === tingkat && (await o.inputValue('#k-discountKind')) === 'rupiah' && (await o.inputValue('#k-discountAmount')) === nilai && (await o.inputValue('#k-minSubtotal')) === min,
    )
  }
  await o.fill('#k-discountAmount', '-5000')
  await o.fill('#k-minSubtotal', '-1')
  await kirimForm(o)
  if (w === 1440) await potretLebar(o, 'tingkat-galat')
  // Persen dan rupiah dikirim sekaligus dengan menyisipkan isian yang tidak ditampilkan formulir.
  await o.fill('#k-discountAmount', '5000')
  await o.fill('#k-minSubtotal', '1.000')
  await o.evaluate(() => document.querySelector('form.form').addEventListener('formdata', (e) => e.formData.set('discountPct', '5'), { once: true }))
  await kirimForm(o)
  const ganda = await galatDi(o, 'k-discountKind')
  cek(`${w}px tingkat: persen dan rupiah sekaligus ditolak`, ganda.startsWith('Potongan persen harus kosong untuk jenis Rupiah per transaksi.'), ganda)
  cek(`${w}px tingkat: belum ada yang tersimpan`, !(await satu('select id from member_tier where name=$1', [tingkat])))
  if (w === 1440) await potret(o, 'tingkat-ganda-1440')
  await Promise.all([o.waitForURL(/\/member\/tingkat\/\d+\?pesan=dibuat/, { timeout: 60000 }), o.click(simpan)])
  await o.waitForLoadState('networkidle')
  const tid = idDari(o.url())
  const bacaTingkat = () => satu('select discount_pct::float8 pct, discount_amount::int rupiah, min_subtotal::int minimum, min_visits kunjungan, active from member_tier where id=$1', [tid])
  const t1 = await bacaTingkat()
  cek(`${w}px tingkat: tersimpan Rp 5.000 dan minimum Rp 1.000 tanpa persen`, t1.pct === 0 && t1.rupiah === 5000 && t1.minimum === 1000 && t1.kunjungan === kunjungan && t1.active, JSON.stringify(t1))
  cek(`${w}px tingkat: formulir ubah terisi jenis dan nilainya`, (await o.inputValue('#k-discountKind')) === 'rupiah' && (await o.inputValue('#k-discountAmount')) === '5.000' && (await o.inputValue('#k-minSubtotal')) === '1.000')
  const isiTingkat = await teks(o)
  cek(`${w}px tingkat: rincian menyebut Rp 5.000 per transaksi tanpa 0%`, isiTingkat.includes('Rp 5.000 per transaksi, belanja minimum Rp 1.000') && !isiTingkat.includes('0%'))
  if (w === 1440) await potretLebar(o, 'tingkat-rincian')

  // 2. Ubah nilai ke 6.000 lalu kembali ke 5.000. Audit memuat nilai lama dan baru.
  for (const [baru, lama] of [['6.000', 5000], ['5.000', 6000]]) {
    await o.fill('#k-discountAmount', baru)
    await Promise.all([o.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), o.click(simpan)])
    await o.waitForFunction((v) => document.querySelector('main').innerText.includes(`potongan Rp ${v} per transaksi`), baru, { timeout: 60000 })
    await o.waitForLoadState('networkidle')
    const a = await satu("select before_json b, after_json a from audit_log where action='tingkat.ubah' and doc_id=$1 order by id desc limit 1", [String(tid)])
    cek(`${w}px tingkat: audit ubah ${lama} menjadi ${baru}`, Number(a?.b.discountAmount) === lama && Number(a?.a.discountAmount) === Number(baru.replace('.', '')), JSON.stringify(a))
  }
  await buka(o, '/member/tingkat')
  const barisDaftar = (n) => o.locator('tbody tr', { hasText: n }).first()
  const teksBaris = await barisDaftar(tingkat).textContent()
  cek(`${w}px tingkat: daftar menampilkan rupiah untuk tingkat baru dan 5% untuk Guest Key`, teksBaris.includes('Rp 5.000 per transaksi') && !teksBaris.includes('%') && (await barisDaftar('Guest Key').textContent()).includes('5%'), teksBaris)
  if (w === 1440) await potretLebar(o, 'tingkat-daftar')

  // 3. Daftarkan member lewat klik.
  const wa = `0813${randomInt(1000, 9999)}${randomInt(1000, 9999)}`
  const member = `Member Karangan ${w} ${tanda}`
  await buka(o, '/member/baru')
  await o.fill('#k-name', member)
  await o.fill('#k-wa', wa)
  await o.fill('#k-visits', String(kunjungan))
  await o.fill('#k-alasanKunjungan', 'Data uji karangan')
  await Promise.all([o.waitForURL(/\/member\/\d+\?pesan=dibuat/, { timeout: 60000 }), o.click(simpan)])
  await o.waitForLoadState('networkidle')
  const mid = idDari(o.url())
  const isiMember = await teks(o)
  cek(`${w}px member: rincian menyebut tingkat dan Rp 5.000 per transaksi tanpa 0%`, isiMember.includes(tingkat) && isiMember.includes('Rp 5.000 per transaksi, belanja minimum Rp 1.000') && !isiMember.includes('0%'))
  if (w === 1440) await potretLebar(o, 'member-rincian')
  await buka(o, `/member?q=${encodeURIComponent(member)}`)
  cek(`${w}px member: daftar menampilkan Rp 5.000 per transaksi`, (await barisDaftar(member).textContent()).includes('Rp 5.000 per transaksi'))
  if (w === 1440) await potretLebar(o, 'member-daftar')

  // 4. Kasir: belanja di bawah minimum tidak dipotong, lalu dua menu (satu qty 2) dipotong sekali.
  await buka(kp, '/kasir')
  await kp.click('button:text-is("Take away")')
  await kp.fill('input[type=search]', tanda)
  await kp.click(ubin(MENU.c))
  await kp.fill('#k-wa', wa)
  await kp.click('.lk-baris-cari button')
  await kp.waitForSelector('.lk-member-pilih')
  const ketMember = await kp.textContent('.lk-member-pilih')
  cek(`${w}px kasir: member menyebut Rp 5.000 per transaksi dan belanja minimum`, ketMember.includes(`${tingkat}, potongan Rp 5.000 per transaksi, belanja minimum Rp 1.000`) && !ketMember.includes('0%'), ketMember)
  cek(`${w}px kasir: belanja Rp 900 tidak dipotong`, !(await kp.textContent('.lk-jumlah-dl')).includes('Potongan member'))
  await kp.locator('.lk-baris li', { hasText: MENU.c }).locator('button[aria-label^="Kurangi"]').click()
  await kp.click(ubin(MENU.a))
  await kp.click(ubin(MENU.b))
  await kp.click(ubin(MENU.b))
  const jumlah = await kp.textContent('.lk-jumlah-dl')
  cek(
    `${w}px kasir: potongan Rp 5.000 sekali untuk dua menu dengan qty 2`,
    jumlah.includes(`Subtotal${rp(SUB)}`) && jumlah.includes('Potongan member Rp 5.000 per transaksi-Rp 5.000') && jumlah.includes(`Total${rp(TOTAL)}`) && !jumlah.includes(' 0%'),
    jumlah,
  )
  if (w === 1440) {
    await potretLebar(kp, 'kasir')
    for (const lebar of [768, 390]) {
      await kp.setViewportSize({ width: lebar, height: 844 })
      await kp.locator('.lk-jumlah-dl').scrollIntoViewIfNeeded()
      await potret(kp, `kasir-jumlah-${lebar}`, false)
    }
    await kp.setViewportSize({ width: 1440, height: 900 })
  }

  // 5. Total layar dipalsukan menjadi potongan per qty (3 x Rp 5.000): ditolak dan keranjang tetap.
  await kp.locator('.lk-cepat button').first().click()
  const sebelum = Number((await satu('select coalesce(max(id),0) n from sale')).n)
  await kp.evaluate((beda) => {
    document.querySelector('input[name=data]').form.addEventListener(
      'formdata',
      (e) => {
        const d = JSON.parse(e.formData.get('data'))
        e.formData.set('data', JSON.stringify({ ...d, totalLayar: d.totalLayar - beda }))
      },
      { once: true },
    )
  }, 10000)
  await Promise.all([kp.waitForResponse((r) => r.request().method() === 'POST' && r.url().startsWith(BASE), { timeout: 60000 }), kp.click('button.lk-tombol-bayar')])
  await kp.waitForSelector('text=berubah sejak layar kasir dibuka', { timeout: 60000 })
  const pesanPalsu = await teks(kp)
  cek(
    `${w}px kasir: total layar palsu ditolak, tidak ada penjualan, keranjang tetap`,
    pesanPalsu.includes(`total sekarang ${rp(TOTAL)}, di layar ${rp(TOTAL - 10000)}`) && Number((await satu('select coalesce(max(id),0) n from sale')).n) === sebelum && (await kp.locator('.lk-baris li').count()) === 2,
  )
  if (w === 1440) await potret(kp, 'kasir-total-palsu-1440')

  // 6. Bayar tunai, lalu periksa basis data dan jurnal.
  await Promise.all([kp.waitForURL((u) => Number(u.searchParams.get('selesai')) > sebelum, { timeout: 60000 }), kp.click('button.lk-tombol-bayar')])
  await kp.waitForLoadState('networkidle')
  const id = Number(new URL(kp.url()).searchParams.get('selesai'))
  const s = await satu('select no, status, sub::int, disc::int, member_disc::int, promo_disc::int, member_pct::float8, svc::int, tax::int, total::int, rounding::int, member_id from sale where id=$1', [id])
  cek(
    `${w}px jual: select sale`,
    s.sub === SUB && s.disc === 5000 && s.member_disc === 5000 && s.promo_disc === 0 && s.member_pct === 0 && s.svc === SVC && s.tax === PAJAK && s.total === TOTAL && s.rounding === TUNAI - TOTAL && s.member_id === mid,
    JSON.stringify(s),
  )
  const jurnal = async (balik) =>
    semua(`select j.no, a.code, sum(l.debit)::int debit, sum(l.credit)::int kredit from journal j join journal_line l on l.journal_id=j.id join account a on a.id=l.account_id where j.source_type='sale' and j.source_id=$1 and j.reversal_of_id is ${balik ? 'not ' : ''}null group by 1, 2 order by 2`, [id])
  const seimbang = (b) => b.length > 0 && b.reduce((n, x) => n + x.debit - x.kredit, 0) === 0
  const maju = await jurnal(false)
  cek(`${w}px jurnal: seimbang dan Potongan Penjualan didebit 5.000`, seimbang(maju) && maju.find((x) => x.code === '4-3000')?.debit === 5000, JSON.stringify(maju))

  // 7. Struk, rincian transaksi, dan laporan per menu.
  await buka(kp, `/struk/${id}`)
  const struk = await kp.textContent('.struk')
  cek(`${w}px struk: potongan Rp 5.000 per transaksi tanpa 0%`, struk.includes('Potongan member Rp 5.000 per transaksi-Rp 5.000') && !/(^|\D)0%/.test(struk), struk.slice(0, 400))
  if (w === 1440) await potretLebar(kp, 'struk')
  await buka(o, `/transaksi/${id}`)
  const rinci = await o.locator('main').textContent()
  cek(`${w}px rincian: potongan Rp 5.000 per transaksi tanpa 0%`, rinci.includes('Potongan member Rp 5.000 per transaksi') && !/(^|\D)0%/.test(rinci))
  if (w === 1440) await potretLebar(o, 'rincian')
  await buka(o, `/laporan/menu?q=${tanda}`)
  const laporan = await o.locator('main').textContent()
  // 5.000 x 28.000 / 72.000 = 1.944 dan 5.000 x 44.000 / 72.000 = 3.056.
  cek(`${w}px laporan per menu: 1.944 + 3.056 = 5.000`, ['1.944', '3.056', 'Rp 5.000'].every((x) => laporan.includes(x)))
  if (w === 1440) await potretLebar(o, 'laporan-menu', [1440])

  // 8. Void oleh Owner: jurnal balik meniadakan jurnal penjualan per akun, dan potongan di laporan kembali 0.
  await buka(o, `/transaksi/${id}`)
  await o.fill('#k-alasan', 'Uji void potongan member')
  await Promise.all([o.waitForURL(/\?pesan=void/, { timeout: 60000 }), o.click('button:text-is("Void transaksi")')])
  await o.waitForLoadState('networkidle')
  const v = await satu('select status, disc::int, member_disc::int from sale where id=$1', [id])
  const balik = await jurnal(true)
  cek(
    `${w}px void: status Void, jurnal balik seimbang dan kebalikan tiap akun`,
    v.status === 'Void' && v.member_disc === 5000 && seimbang(balik) && balik.length === maju.length && balik.every((x) => maju.some((m) => m.code === x.code && m.debit === x.kredit && m.kredit === x.debit)),
    JSON.stringify({ v, balik }),
  )
  if (w === 1440) await potretLebar(o, 'rincian-void', [1440, 390])

  // 9. Tingkat dinonaktifkan lewat klik, jadi kasir tidak lagi memotong.
  await buka(o, `/member/tingkat/${tid}`)
  await Promise.all([o.waitForURL(/pesan=nonaktif/, { timeout: 60000 }), o.click('button:text-is("Nonaktifkan tingkat")')])
  await o.waitForLoadState('networkidle')
  await buka(kp, '/kasir')
  await kp.fill('#k-wa', wa)
  await kp.click('.lk-baris-cari button')
  await kp.waitForSelector('.lk-member-pilih')
  const sesudah = await kp.textContent('.lk-member-pilih')
  cek(`${w}px kasir: sesudah tingkat nonaktif, potongan rupiah tidak ditawarkan`, !sesudah.includes('per transaksi'), sesudah)
}

if (promoAktif.length) await sql.query('update promo set active=true where id = any($1)', [promoAktif])
await sql.query('update menu_item set active=false where name = any($1)', [Object.values(MENU)])
cek('owner: tanpa galat konsol', O.galat.length === 0, O.galat.join(' | ').slice(0, 300))
cek('kasir: tanpa galat konsol', K.galat.length === 0, K.galat.join(' | ').slice(0, 300))
await O.ctx.close()
await K.ctx.close()
await browser.close()
await sql.end()
const gagal = hasil.filter((x) => !x.lulus)
writeFileSync(`${HASIL}e2e-member-transaksi.json`, JSON.stringify({ waktu: new Date().toISOString(), lulus: hasil.length - gagal.length, gagal: gagal.length, hasil }, null, 2))
console.log(`\nRingkasan member per transaksi: ${hasil.length - gagal.length} lulus, ${gagal.length} gagal`)
process.exit(gagal.length ? 1 : 0)
