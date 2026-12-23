// Kolom akun yang boleh dibaca klien (Keamanan S1). Kolom `password` (hash) SENGAJA tidak ada:
// setelah berkas DB S1 dijalankan, anon/authenticated hanya punya SELECT per-kolom tanpa password,
// sehingga select('*') / insert().select() / update().select() tanpa daftar kolom akan DITOLAK.
// Satu sumber untuk semua layar yang membaca tabel admins / operator_users (CLAUDE.md B.1).
export const KOLOM_ADMIN = 'id,nama,username,avatar,is_active,last_login,created_at,divisi'
export const KOLOM_OPERATOR = 'id,nama,username,divisi,is_active,last_login,created_at'
// Tabel pekerja juga punya kolom password (tidak dipakai aplikasi) - tidak ikut dibaca.
export const KOLOM_PEKERJA = 'id,nama,divisi,username,created_at,deleted_at,deleted_by,updated_by'
