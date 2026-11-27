import { TabModul } from '@/components/tab-modul'

// Waste Menu (KONTRAK 11 butir 169): catat dan daftar, serta laporan per hari dan per menu. Izin tetap dicek di tiap halaman.
export default function LayoutWaste({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TabModul
        label="Waste menu"
        item={[
          { href: '/waste', label: 'Catat dan daftar' },
          { href: '/waste/laporan', label: 'Laporan' },
        ]}
      />
      {children}
    </>
  )
}
