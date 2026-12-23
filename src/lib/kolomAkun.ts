// Kolom akun yang boleh dibaca klien (Keamanan S1). Kolom `password` (hash) SENGAJA tidak ada:
// setelah berkas DB S1 dijalankan, anon/authenticated hanya punya SELECT per-kolom tanpa password,
// sehingga select('*') / insert().select() / update().select() tanpa daftar kolom akan DITOLAK.
// Satu sumber untuk semua layar yang membaca tabel admins / operator_users (CLAUDE.md B.1).
export const KOLOM_ADMIN = 'id,nama,username,avatar,is_active,last_login,created_at,divisi'
export const KOLOM_OPERATOR = 'id,nama,username,divisi,is_active,last_login,created_at'
// Tabel pekerja juga punya kolom password (tidak dipakai aplikasi) - tidak ikut dibaca.
export const KOLOM_PEKERJA = 'id,nama,divisi,username,created_at,deleted_at,deleted_by,updated_by'

// Saring satu baris (mis. payload realtime postgres_changes yang membawa SEMUA kolom, termasuk password)
// ke daftar kolom yang diizinkan di atas.
export const saringKolom = (baris: Record<string, unknown> | null | undefined, kolom: string): Record<string, unknown> => {
  const hasil: Record<string, unknown> = {}
  if (!baris) return hasil
  for (const k of kolom.split(',')) if (k in baris) hasil[k] = baris[k]
  return hasil
}
