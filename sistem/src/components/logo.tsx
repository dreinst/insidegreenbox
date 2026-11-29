import logoKotak from './logo-kotak.svg'

// Tanda Greenbox: logo kotak hijau resmi dari pemilik (berkas logo-kotak.svg di folder ini).
export function Logo({ kecil }: { kecil?: boolean }) {
  return (
    <span className={`logo${kecil ? ' kecil' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG statis, tidak perlu dioptimasi next/image */}
      <img className="logo-kotak" src={logoKotak.src} alt="" aria-hidden="true" />
      {/* KONTRAK 11 butir 162: tanpa sublabel peran; nama halaman ada di kaki sidebar. */}
      <span className="logo-teks">Greenbox</span>
    </span>
  )
}
