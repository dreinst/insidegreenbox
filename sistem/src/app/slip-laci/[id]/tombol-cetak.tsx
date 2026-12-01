'use client'

export function TombolCetakSlip() {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      Cetak slip
    </button>
  )
}
