# Catatan backlog (belum dikerjakan)

## Database > Kapasitas Pekerjaan > Process Time (dicatat 30 Des 2026, saat fitur Export Excel)

Ditemukan bug-detector, sengaja **tidak** diperbaiki di branch `export-process-time` (di luar lingkup ekspor):

1. **Simpan menit/pcs tidak memeriksa error** - `src/components/KapasitasPekerjaanTab.tsx`, input Menit/Pcs (onBlur & onPaste):
   `supabase.from("fcs_process_time").update(...).then(() => setProcessList(...))` tidak membaca `{ error }`. UPDATE yang
   gagal tetap mengganti nilai di layar (dan di Excel bila diekspor sebelum muat ulang), padahal DB tidak berubah. INSERT
   hanya diam bila gagal (tanpa pesan). Melanggar CLAUDE.md A.2 (dilarang silent fail).
2. **Hapus process time tidak memeriksa error** - fungsi `deleteProcess` di berkas yang sama:
   `await supabase.from("fcs_process_time").delete().eq("id", id)` tanpa cek `error`; baris tetap dibuang dari layar walau
   DELETE ditolak. (Pola sama: `deleteOverride` utk `fcs_kapasitas_override`.)

Saran perbaikan: cek `error` -> `console.error` + pesan ke user, state lokal hanya diubah bila berhasil.
