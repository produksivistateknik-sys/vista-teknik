import { PANEL_TYPES, ALL_PROSES, BUSBAR_KOMPONEN, KOMPONEN_PROSES_MAP, DIVISI_PROSES_MAP } from '../constants/panelTypes'
import { GLOBAL_PROSES_RELEVAN_SET, GLOBAL_PROSES_RELEVAN_HAS_MAPPING, GLOBAL_LIVE_PANEL_TYPES } from './globalState'
import { daftarBusbarAktif, prosesDikecualikan, busbarSemuaDitandai, kodeDikecualikan, semuaKodeRelevanDitandai, PROSES_MEKANIK_TANDA, type PetaDikecualikan } from './kodeDikecualikan'

export const getBusbarKomponen=(tipe:string):string[]=>{
  return BUSBAR_KOMPONEN[tipe]||BUSBAR_KOMPONEN["FS"];
};

// ================= JENIS PANEL "BUSBAR" (17 Okt 2026, permintaan user) =================
// Jenis panel yang pekerjaannya HANYA proses BUSBAR: tanpa proses mekanik (tidak ada mapping
// bom_proses_relevan), tanpa QC TEST/PACKING/NAMEPLATE/YELLOWMARK. Tahap busbar HANYA 2 tahap FABRIKASI/PLATING
// utk semua komponen (keputusan user 20 Okt 2026; 19 Okt 3 tahap tanpa HEATSHRINK, 17 Okt 4 tahap spt jenis lain) -
// aturannya di vista-pekerja getUrutanTahapBusbar + trigger DB panels_validate_busbar_cap_progress (migration
// 20261020010000); admin membaca tahap yg ada di data. SATU sumber aturan di aplikasi admin; aplikasi operator punya cermin yang SAMA
// (vista-pekerja lib/panelHelpers.tsx TIPE_PANEL_BUSBAR_SAJA) - kalau diubah, ubah keduanya.
export const TIPE_PANEL_BUSBAR_SAJA=new Set<string>(["BUSBAR"]);

// ================= PASANG KOMPONEN: komponen milik Wiring Control =================
// Komponen yang Pasang Komponen-nya dikerjakan Wiring Control (progres di checklist[kode].pasangKomponenTahap.WIRING),
// dicocokkan lewat NAMA (kode beda per jenis panel). Box Control & Pintu di semua jenis; (20 Okt 2026, permintaan
// user) OU_FS juga Groundplate Control & Pintu Dalam - nama sama di jenis lain (mis. "Pintu Dalam" di WM) TIDAK ikut.
// SATU sumber di admin; cermin vista-pekerja lib/panelHelpers.tsx isKomponenTahapPasang - kalau diubah, ubah keduanya.
export const PASANG_KOMPONEN_TAHAP_KOMPONEN_NAMA=["Box Control","Pintu"];
export const PASANG_KOMPONEN_TAHAP_PER_TIPE:Record<string,string[]>={OU_FS:["Groundplate Control","Pintu Dalam"]};
export function isKomponenTahapPasang(tipe:string|null|undefined,nama:string):boolean{
  return PASANG_KOMPONEN_TAHAP_KOMPONEN_NAMA.includes(nama)||!!(tipe&&PASANG_KOMPONEN_TAHAP_PER_TIPE[tipe]?.includes(nama));
}
// Penanda per panel QC TEST/PACKING + NAMEPLATE/YELLOWMARK (17 Okt 2026) TIDAK berlaku utk jenis busbar-saja.
const PENANDA_TIDAK_BERLAKU_BUSBAR_SAJA=["QC TEST","PACKING","NAMEPLATE","YELLOWMARK"];
export function prosesBerlakuUntukTipe(tipe:string|undefined|null, proses:string):boolean{
  if(tipe&&TIPE_PANEL_BUSBAR_SAJA.has(tipe)&&PENANDA_TIDAK_BERLAKU_BUSBAR_SAJA.includes(proses))return false;
  return true;
}

// ================= BUSBAR: satu sumber baca progress =================
// Model busbar per-tahap (FABRIKASI/PLATING/HEATSHRINK/PASANG) yang dipakai Vista Pekerja
// nyimpen progress ke panels.checklist[<komponenBusbar>] (LINE/NETRAL/GROUND/H-BUS/INCOMING/
// OUTGOING/COUPLER) - BUKAN lagi ke kolom panels.busbar_progress (kolom itu berhenti diisi
// sejak pindah model per-tahap ~Sep 2026, sekarang selalu {} / nol di semua panel). Dulu
// DetailProgress "KOMPONEN BUSBAR" + calcPanelProgress masih baca busbar_progress -> tampil
// 0% walau kerjaan busbar udah 100% (Raw Schedule benar karena udah baca checklist). Semua
// sisi baca WAJIB lewat 2 helper ini (1 sumber logika, sama persis dgn getProgressAsOfDate
// yang dipakai Raw Schedule). busbar_progress dipertahankan cuma sebagai fallback panel lama.
export function komponenBusbarPunyaData(cl:any):boolean{
  if(!cl) return false;
  return (Array.isArray(cl.history?.BUSBAR)&&cl.history.BUSBAR.length>0)
    || (cl.progressByDate?.BUSBAR&&Object.keys(cl.progressByDate.BUSBAR).length>0)
    || ((cl.progress?.BUSBAR||0)>0);
}
export function getBusbarProgress(panel:any, komponen:string):number{
  const fromChecklist=getBestProgress(panel?.checklist?.[komponen],"BUSBAR");
  if(fromChecklist>0) return fromChecklist;
  const legacy=Number((panel?.busbar_progress||{})[komponen]);
  if(legacy>0) return legacy;
  return 0;
}
// Daftar komponen busbar yang relevan buat panel ini: gabungan yang pernah dijadwalkan di
// raw_schedule.busbar_schedule (kalau rawData dikasih) + yang punya data progress di
// checklist + key legacy busbar_progress.
// BUG FIX (30 Sep 2026, CAPACITOR BANK/LVMDP WO 066 CLS-FONTAINE) - key legacy DULU ikut cuma
// karena key-nya ada, walau nilainya 0. Vista Pekerja nulis busbar_progress[komp]=0 buat tiap
// komponen di task saat simpan, jadi komponen yang pernah dijadwal lalu dihapus dari jadwal
// (tanpa pernah dikerjakan) nyangkut selamanya sbg baris "TO DO" hantu di Task Monitoring/
// Detail Progres DAN narik rata-rata % BUSBAR panel (mis. 57% padahal semua yg dibutuhkan 100%).
// Sekarang legacy WAJIB >0, sama syaratnya dgn checklist (komponenBusbarPunyaData).
export function getPanelBusbarKomponen(...arg:Parameters<typeof getPanelBusbarKomponenMentah>):string[]{
  // (23 Des 2026, tahap 2 / A1) kode bertanda tidak dipakai/tidak diperlukan (panel_komponen_status) DIKURANGI dari daftar -
  // lib/kodeDikecualikan ('*' = seluruh BUSBAR -> []). Tanpa tanda = daftar identik dgn sebelumnya (array yang sama).
  return daftarBusbarAktif(getPanelBusbarKomponenMentah(...arg),arg[0]?.id);
}
// Daftar yang SAMA tanpa saringan tanda (A1.1) - HANYA utk tampilan yang menampilkan kode bertanda sebagai abu-abu
// "tidak diperlukan" (pivot Raw Schedule). Perhitungan progres/beban WAJIB memakai getPanelBusbarKomponen.
export function getPanelBusbarKomponenMentah(panel:any, rawData?:any[]):string[]{
  const master=getBusbarKomponen(panel?.tipe);
  const scheduled=(rawData||[])
    .filter((r:any)=>r.proses==="BUSBAR"&&Number(r.panel_id||r.panelId)===Number(panel?.id))
    .flatMap((r:any)=>Object.values(r.busbar_schedule||{}).flat() as string[]);
  const fromChecklist=master.filter((k:string)=>komponenBusbarPunyaData(panel?.checklist?.[k]));
  const legacyMap=panel?.busbar_progress||{};
  const fromLegacy=Object.keys(legacyMap).filter((k:string)=>Number(legacyMap[k])>0);
  return [...new Set([...scheduled,...fromChecklist,...fromLegacy])];
}

// Label tahap kerja busbar (ditulis Vista Pekerja ke checklist[kode].busbarTahap). BUKAN semua
// komponen busbar punya keempatnya - sample live 10 Sep 2026: 29/40 punya FABRIKASI+PLATING+
// HEATSHRINK+PASANG, 11/40 cuma FABRIKASI+PLATING+PASANG (tanpa HEATSHRINK) - tergantung jenis
// komponennya. getBusbarTahapBreakdown() di bawah SENGAJA iterasi dinamis dari key yang ada,
// jangan hardcode 4 tahap di pemanggil.
export const BUSBAR_TAHAP_LABEL: Record<string,string> = {
  FABRIKASI:"Fabrikasi", PLATING:"Plating", HEATSHRINK:"Heat-Shrink", PASANG:"Pasang"
};
// Urutan alur kerja asli (bukan urutan key JSON - Object.keys busbarTahap urutannya gak
// terjamin ngikutin alur kerja, tergantung urutan Vista Pekerja nulis field-nya).
export const BUSBAR_TAHAP_URUTAN=["FABRIKASI","PLATING","HEATSHRINK","PASANG"];
// Breakdown progress per tahap busbar buat satu komponen (cl = checklist[kodeBusbar]) - dipakai
// buat tooltip di RencanaHarian & TaskMonitoring, ngelengkapin progress.BUSBAR (angka tunggal,
// hasil rata-rata ke-4/3 tahap ini) dengan rinciannya. Diurutkan sesuai BUSBAR_TAHAP_URUTAN (tahap
// tak-dikenal ditaruh di akhir, tetap dipertahankan - jangan sampai hilang cuma karena beda nama).
// null kalau busbarTahap belum pernah ditulis sama sekali (komponen lama/belum disentuh) -
// pemanggil fallback ke tampilan polos. "tahapAktif" (kalau suatu saat Vista Pekerja ngirim lagi -
// saat ini SELALU absen di data live) sengaja di-exclude, itu bukan nama tahap.
export function getBusbarTahapBreakdown(cl:any): {key:string; label:string; pct:number}[] | null {
  const bt=cl?.busbarTahap;
  if(!bt) return null;
  const entries=Object.entries(bt).filter(([k])=>k!=="tahapAktif");
  if(!entries.length) return null;
  const urutan=(k:string)=>{const i=BUSBAR_TAHAP_URUTAN.indexOf(k);return i===-1?BUSBAR_TAHAP_URUTAN.length:i;};
  return entries
    .sort(([ka],[kb])=>urutan(ka)-urutan(kb))
    .map(([k,v]:[string,any])=>({key:k, label:BUSBAR_TAHAP_LABEL[k]||k, pct:Number(v?.progress)||0}));
}
// String siap-pakai buat title="" tooltip: "Fabrikasi 100% · Plating 100% · Heat-Shrink 75% · Pasang 0%"
export function formatBusbarTahapTooltip(cl:any): string|undefined {
  const bd=getBusbarTahapBreakdown(cl);
  if(!bd) return undefined;
  return bd.map(x=>`${x.label} ${Math.round(x.pct)}%`).join(" · ");
}
// Tahap yang SEDANG berjalan (0% < progress < 100%) - buat kolom "Proses" di Rencana Harian &
// badge Task Monitoring. PENTING: model busbar SENGAJA gak ada "tahap aktif tunggal" - operator
// bebas kerjakan tahap manapun bersamaan begitu tahap sebelumnya >=25% (lihat OperatorView.tsx
// vista-pekerja, computeBusbarTahapStatus) - BISA lebih dari satu tahap in-progress bareng.
// Kosong kalau belum ada progress sama sekali ATAU semua tahap udah 100% (overall Selesai) -
// dua kondisi itu sengaja gak ditampilkan (gak ada "tahap yang sedang berjalan").
export function getBusbarTahapAktif(cl:any): {key:string; label:string; pct:number}[] {
  return (getBusbarTahapBreakdown(cl)||[]).filter(t=>t.pct>0 && t.pct<100);
}
// "Pasang (75%)" atau "Plating (60%), Heat-Shrink (30%)" kalau kebetulan >1 tahap paralel. "" kalau kosong.
export function formatBusbarTahapAktif(cl:any): string {
  return getBusbarTahapAktif(cl).map(t=>`${t.label} (${Math.round(t.pct)}%)`).join(", ");
}

// ================= WIRING CONTROL/POWER: kapasitas orang-per-hari-kerja berbasis bobot =================
// REVISI TOTAL (12 Agu 2026) - ganti model lama (token __wiring_{orang}org_{bobot}, satu angka
// TETAP per tim/WP dipilih manual planner) yang terbukti beberapa kali salah baca kapasitas
// (lihat bug double-count di fcsService.ts sebelum revisi ini - token itu sendiri ikut kehitung
// sebagai "kode" terpisah di beberapa fungsi). Model baru: PER KOMPONEN (bukan per tim), bobot
// disimpan di kolom raw_schedule.bobot_komponen (Record<kode,bobot>, level ROW - satu kali isi,
// otomatis berlaku di semua tanggal komponen itu dijadwalkan, gak perlu "dibawa" manual tiap
// pindah tanggal). Kebutuhan orang per hari TURUN seiring hari kerja AKTUAL (bukan hari kalender)
// - lihat kebutuhanOrangWiring() & hariKeNFromMap() (fcsService.ts) buat detail penuh.
// Array = kebutuhan orang tiap hari kerja aktual ke-1,2,3,... Elemen TERAKHIR dipakai berulang
// buat hari kelebihan (semua tier kebetulan berakhir di 0.5, jadi "kelebihan durasi standar =
// 0.5 orang terus sampai selesai" otomatis kepenuhi lewat clamping index, gak perlu logic terpisah).
export const WIRING_BOBOT_TABLE: Record<string, number[]> = {
  EASY: [0.5],
  MEDIUM: [1, 0.5],
  HARD: [1, 1, 0.5],
  VERY_HARD: [1, 1, 1, 0.5],
};
export const WIRING_BOBOT_LIST = ["EASY", "MEDIUM", "HARD", "VERY_HARD"] as const;
export const WIRING_BOBOT_LABEL: Record<string, string> = { EASY: "Easy", MEDIUM: "Medium", HARD: "Hard", VERY_HARD: "Very Hard" };
export const WIRING_BOBOT_COLOR: Record<string, string> = { EASY: "#16a34a", MEDIUM: "#d97706", HARD: "#dc2626", VERY_HARD: "#7c3aed" };
// Kode yang belum sempat diisi bobotnya (raw_schedule.bobot_komponen belum ada entrinya) default
// MEDIUM - biar gak ada komponen yang "hilang" dari perhitungan kapasitas cuma karena belum
// sempat diisi planner (fallback aman, bisa dikoreksi belakangan tanpa memblokir jadwal).
export function kebutuhanOrangWiring(bobot: string | null | undefined, hariKeN: number): number {
  const table = WIRING_BOBOT_TABLE[bobot || "MEDIUM"] || WIRING_BOBOT_TABLE.MEDIUM;
  const idx = Math.min(Math.max(hariKeN, 1) - 1, table.length - 1);
  return table[Math.max(0, idx)];
}

// QC TEST/PACKING itu proses whole-panel (penanda), bukan proses per-komponen - jangan
// digantungkan ke mapping bom_proses_relevan/KOMPONEN_PROSES_MAP per kode komponen. Kalau
// digantungkan ke situ, komponen/tipe_panel baru yang belum di-setup lewat wizard proses-relevan
// bakal diam-diam gak pernah dapet baris QC TEST/PACKING (ini persis bug yang kejadian di
// proyek Magonia Lombok - gak nongol sama sekali, baik baris kosong maupun terjadwal).
// NAMEPLATE/YELLOWMARK gabung ke daftar ini juga - sama-sama penanda whole-panel, BUKAN
// per-komponen. Progress aktualnya tetap di panels.nameplate_progress/yellowmark_progress
// (lihat NameplateView di Vista Pekerja) - baris raw_schedule ini murni buat jadwal/visibility
// di Rencana Harian, jangan digantungkan ke panels.checklist sama sekali.
export const PROSES_TANPA_MAPPING_KOMPONEN=["QC TEST","PACKING","NAMEPLATE","YELLOWMARK"];

export const isKomponenRelevant=(kode:string, tipeOrProses:string, prosesMaybe?:string):boolean=>{
  // BUSBAR bukan proses per-komponen-mekanikal - progress-nya 100% di pseudo-komponen
  // (LINE/NETRAL/GROUND/dst) via panels.checklist, lihat getBusbarProgress. Dulu mapping
  // KOMPONEN_PROSES_MAP & bom_proses_relevan nandain Groundplate/Dudukan "relevan" ke BUSBAR
  // (peninggalan model lama) - bikin badge "BUSBAR 0%" hantu di Detail Progres/Task Monitoring
  // + baris menit-per-pcs mubazir di Master Data. Guard ini pastikan BUSBAR SELALU false buat
  // komponen mekanikal apapun, gak peduli isi bom_proses_relevan (sumber data itu susah
  // dibersihin - RLS/trigger). Semua caller isKomponenRelevant lewatin kode BOM mekanikal,
  // gak pernah pseudo-komponen busbar.
  const prosesCek=prosesMaybe===undefined?tipeOrProses:prosesMaybe;
  if(prosesCek==="BUSBAR") return false;
  if(prosesMaybe===undefined){
    const proses=tipeOrProses;
    if(PROSES_TANPA_MAPPING_KOMPONEN.includes(proses)) return true;
    const relevanProses=KOMPONEN_PROSES_MAP[kode];
    if(!relevanProses) return true;
    return relevanProses.includes(proses);
  }
  const tipe=tipeOrProses;
  const proses=prosesMaybe;
  // (17 Okt 2026) jenis BUSBAR (busbar saja): komponen BOM-nya TIDAK relevan ke proses apa pun (tanpa ini,
  // komponen tanpa mapping dianggap relevan ke SEMUA proses lewat fallback KOMPONEN_PROSES_MAP di bawah).
  if(TIPE_PANEL_BUSBAR_SAJA.has(tipe)) return false;
  if(PROSES_TANPA_MAPPING_KOMPONEN.includes(proses)) return true;
  const mapKey=kode+"|"+tipe;
  if(GLOBAL_PROSES_RELEVAN_HAS_MAPPING.has(mapKey)){
    return GLOBAL_PROSES_RELEVAN_SET.has(kode+"|"+tipe+"|"+proses);
  }
  const relevanProses=KOMPONEN_PROSES_MAP[kode];
  if(!relevanProses) return true;
  return relevanProses.includes(proses);
};

export function getRelevantProsesForKode(kode:string,tipe:string):string[]{
  if(TIPE_PANEL_BUSBAR_SAJA.has(tipe)) return []; // (17 Okt 2026) lihat isKomponenRelevant
  const mapKey=kode+"|"+tipe;
  const base=(GLOBAL_PROSES_RELEVAN_HAS_MAPPING.has(mapKey)
    ? ALL_PROSES.filter((pr:string)=>GLOBAL_PROSES_RELEVAN_SET.has(kode+"|"+tipe+"|"+pr))
    : (KOMPONEN_PROSES_MAP[kode]||[]))
    .filter((pr:string)=>pr!=="BUSBAR"); // BUSBAR bukan proses komponen mekanikal - lihat isKomponenRelevant
  return [...new Set([...base,...PROSES_TANPA_MAPPING_KOMPONEN])];
}

export function getEffCfgGlobal(tipe:string){
  return (GLOBAL_LIVE_PANEL_TYPES?.[tipe]?.wps?.length>0)?GLOBAL_LIVE_PANEL_TYPES[tipe]:(PANEL_TYPES as any)[tipe];
}

export type ProsesStatus="NOT YET"|"TO DO"|"IN PROGRESS"|"DONE";
// Ambang progress proses SEBELUMNYA (dalam rantai ALL_PROSES) supaya komponen ini dianggap
// "siap dikerjakan" (TO DO) - di bawah ini masih NOT YET. 6 Agu 2026: single source of truth
// status kesiapan komponen, dipakai TaskMonitoring.tsx DAN Rencana Harian - jangan duplikasi
// logic gating di tempat lain, panggil fungsi ini.
export const PROSES_STATUS_GATE_PCT=25;
// POTONG (index pertama di ALL_PROSES) dan BUSBAR (proses paralel/independen, gak masuk rantai
// estafet WP) sengaja gak digating proses sebelumnya - selalu TO DO begitu progress masih 0.
// BUG FIX (6 Agu 2026): "proses sebelumnya" TIDAK BOLEH diambil lewat ALL_PROSES[idx-1] mentah -
// BUSBAR duduk di antara PASANG KOMPONEN dan WIRING CONTROL di array, jadi index-1 buat WIRING
// CONTROL nunjuk ke BUSBAR (yang progress-nya SELALU 0 buat kode non-busbar, terverifikasi di
// data live - WM.4/FS.4 dst dengan WIRING CONTROL 50-100% semua punya BUSBAR=0). Akibatnya WIRING
// CONTROL/WIRING POWER permanen kebaca NOT YET walau progress asli udah jalan. Fix: lompatin
// BUSBAR pas nyari proses sebelumnya - WIRING CONTROL gating ke PASANG KOMPONEN, WIRING POWER
// gating ke WIRING CONTROL, persis sesuai definisi yang diminta.
// BUG FIX #2 (6 Agu 2026): gate NOT YET dulu dicek SEBELUM cek progress komponen ini sendiri -
// akibatnya komponen yang progress-nya SUDAH JALAN (mis. PAINTING 57%) tetap kebaca NOT YET
// cuma gara-gara proses sebelumnya (RENDAM) di data 0% (kejadian nyata: FS.20 panel 287, urutan
// riil di lapangan gak selalu ngikutin rantai linear ALL_PROSES persis). Kartu jadi ke-lock total
// (pointerEvents:none) walau kerjaannya beneran udah berjalan - operator gak bisa lanjut sama
// sekali. Fix: kalau progress proses INI SENDIRI udah >0, itu bukti nyata kerjaan udah mulai -
// gak mungkin lagi NOT YET apapun kondisi proses sebelumnya. Gate NOT YET cuma relevan pas
// progress proses ini masih benar-benar 0 (belum pernah disentuh sama sekali).
// BUG FIX (7 Agu 2026): "proses sebelumnya" dulu diambil mentah dari ALL_PROSES[idx-1] (cuma
// BUSBAR yang di-skip khusus) - gak peduli proses itu RELEVAN atau enggak buat kode ini. Kalau
// ada proses gak-relevan yang duduk tepat sebelum proses yang dicek (mis. FINISHING buat
// Groundplate/CAPACITOR BANK-2 - gak pernah kesentuh, progress permanen 0), proses sesudahnya
// (RENDAM) ke-gate ke situ padahal proses relevan terakhir sebelumnya (BENDING) udah DONE.
// Fix: terima daftar proses RELEVAN buat kode ini (dari getRelevantProsesForKode, sumber sama
// yang udah dipakai buat nampilin "-" di kolom gak-relevan) - gating chain-nya difilter ke situ
// dulu (urutan tetap ngikutin ALL_PROSES), BUSBAR-skip tetap jalan di atasnya sebagai jaga-jaga.
// relevantProses opsional - kalau gak dikasih, fallback ke ALL_PROSES penuh (perilaku lama).
// UNBLOCK QC TEST (7 Agu 2026): QC TEST sengaja dikeluarin dari gating juga - selalu TO DO
// begitu progress masih 0, gak nunggu WIRING POWER/CONTROL nyampe 25% dulu kayak proses lain.
// PACKING TETAP kena gating normal (gak diubah) - masih ngecek progress QC TEST via chain di
// bawah, jadi PACKING baru TO DO kalau QC TEST komponen itu udah >=25%.
// Proses relevan sebelum `proses` dalam rantai status (BUSBAR dilompati); null = tidak digating. Dipakai computeProsesStatus &
// alasanNotYet supaya aturannya satu.
export function prosesGerbangStatus(proses:string,relevantProses?:string[]):string|null{
  const chain=(relevantProses&&relevantProses.length>0)?ALL_PROSES.filter(p=>relevantProses.includes(p)):ALL_PROSES;
  const prosesIdx=chain.indexOf(proses);
  if(prosesIdx<=0)return null;
  let prevIdx=prosesIdx-1;
  while(prevIdx>=0&&chain[prevIdx]==="BUSBAR")prevIdx--;
  if(prevIdx<0)return null;
  return chain[prevIdx];
}
export function computeProsesStatus(progressMap:Record<string,number>|undefined|null,proses:string,relevantProses?:string[]):ProsesStatus{
  const progress=progressMap?.[proses]||0;
  if(progress>=100)return "DONE";
  if(progress>0)return "IN PROGRESS";
  if(proses==="BUSBAR"||proses==="QC TEST")return "TO DO";
  // WIRING CONTROL/WIRING POWER (7 Agu 2026): sengaja gak nunggu PASANG KOMPONEN kayak chain
  // normal - gate langsung ke progress RAKIT (skip PASANG KOMPONEN sepenuhnya), dan threshold-nya
  // "udah IN PROGRESS" (progress>0), BUKAN ambang 25% standar - biar wiring bisa mulai TO DO
  // begitu RAKIT mulai dikerjakan, gak perlu nunggu Pasang Komponen selesai/jalan dulu.
  // BUG FIX (20 Sep 2026, ditemukan lewat riset skema Fase 2 - kasus nyata WM.3/Pintu box
  // polyester WM_POLY) - gate ke RAKIT di atas cuma valid kalau RAKIT genuinely relevan buat
  // kode ini. Komponen beli-jadi (Pintu/Box polyester dkk) SENGAJA gak punya baris RAKIT di
  // bom_proses_relevan - progressMap["RAKIT"] PERMANEN 0 bukan krn belum dikerjakan tapi krn
  // emang gak ada kerjaan RAKIT-nya, jadi gate ">0" gak akan PERNAH kebuka -> macet "NOT YET"
  // selamanya walau WIRING CONTROL-nya sendiri genuinely siap dikerjakan. Sekarang shortcut ini
  // CUMA jalan kalau RAKIT ada di daftar relevantProses (atau relevantProses gak dikasih sama
  // sekali - fallback ke perilaku lama) - kalau RAKIT gak relevan, jatuh ke chain generik di
  // bawah yang SUDAH relevantProses-aware dan benar (WIRING CONTROL jadi proses pertama di
  // chain-nya sendiri -> langsung TO DO, gak nunggu apa pun).
  if(proses==="WIRING CONTROL"||proses==="WIRING POWER"){
    if(!relevantProses||relevantProses.includes("RAKIT")){
      return(progressMap?.["RAKIT"]||0)>0?"TO DO":"NOT YET";
    }
  }
  const prosesSebelumnya=prosesGerbangStatus(proses,relevantProses);
  if(!prosesSebelumnya)return "TO DO";
  const progressSebelumnya=progressMap?.[prosesSebelumnya]||0;
  if(progressSebelumnya<PROSES_STATUS_GATE_PCT)return "NOT YET";
  return "TO DO";
}

// Alasan singkat status NOT YET utk ditampilkan (6 Nov 2026); status lain -> null. Admin & operator memakai fungsi yang sama
// (dijaga npm run cek:cermin).
export function alasanNotYet(progressMap:Record<string,number>|undefined|null,proses:string,relevantProses?:string[]):string|null{
  if(computeProsesStatus(progressMap,proses,relevantProses)!=="NOT YET")return null;
  if((proses==="WIRING CONTROL"||proses==="WIRING POWER")&&(!relevantProses||relevantProses.includes("RAKIT")))return "Tunggu RAKIT mulai dikerjakan";
  const sebelum=prosesGerbangStatus(proses,relevantProses);
  if(!sebelum)return null;
  return `Tunggu ${sebelum} minimal ${PROSES_STATUS_GATE_PCT}% (sekarang ${Math.round(progressMap?.[sebelum]||0)}%)`;
}

// (T2/T2b, 30 Des 2026) Status proses tidak macet NOT YET karena proses mekanik (POTONG..RAKIT, PROSES_MEKANIK_TANDA) yang
// ditandai admin "tidak diperlukan / tidak dipakai" utk kode ini. DUA fungsi, dipakai BERSAMA oleh setiap pemanggil
// computeProsesStatus / alasanNotYet (keduanya tidak diubah): petaStatusDenganTanda (peta) + relevanStatusDenganTanda (daftar).
// Aturan menurut prosesDihitung (proses yang statusnya dihitung):
//  - proses KUNCI trigger (POTONG..RAKIT): pendahulu bertanda DIBUANG dari daftar gerbang -> gerbang = pendahulu relevan
//    terdekat yang tidak bertanda (= v_awal trigger panels_validate_urutan_progres migrasi 20261230010000 & getUrutanCap
//    vista-pekerja); tidak ada pendahulu tersisa = tanpa gerbang. Peta TIDAK diubah.
//  - proses lain (PASANG KOMPONEN, WIRING CONTROL/POWER = mode 'peringatan'; atau prosesDihitung tidak diberikan): proses
//    mekanik bertanda DIANGGAP 100 di peta (pintasan WIRING -> RAKIT tetap). Daftar TIDAK diubah.
//  - prosesDihitung sendiri tidak pernah diubah (proses bertanda dihitung dari progres aslinya, bukan DONE palsu).
// BUKAN utk progres / persen tampilan. Tidak menghitung relevansi sendiri (relevantProses dari pemanggil). Tanpa tanda ->
// mengembalikan peta / daftar YANG SAMA (referensi sama) -> status identik dgn sebelum T2. Admin & operator memakai fungsi
// yang sama (dijaga npm run cek:cermin).
export function petaStatusDenganTanda(progressMap:Record<string,number>|undefined|null,panelId:unknown,kode:string,petaTanda:PetaDikecualikan,prosesDihitung?:string):Record<string,number>|undefined|null{
  if(prosesDihitung!==undefined&&PROSES_MEKANIK_TANDA.includes(prosesDihitung))return progressMap;
  let hasil:Record<string,number>|undefined|null=progressMap;
  for(const p of PROSES_MEKANIK_TANDA){
    if(p===prosesDihitung||!kodeDikecualikan(panelId,p,kode,petaTanda))continue;
    const salin:Record<string,number>=hasil===progressMap?{...(progressMap||{})}:(hasil as Record<string,number>);
    salin[p]=100;
    hasil=salin;
  }
  return hasil;
}
export function relevanStatusDenganTanda(relevantProses:string[]|undefined,panelId:unknown,kode:string,petaTanda:PetaDikecualikan,prosesDihitung:string):string[]|undefined{
  if(!PROSES_MEKANIK_TANDA.includes(prosesDihitung))return relevantProses;
  const buang=PROSES_MEKANIK_TANDA.filter(p=>p!==prosesDihitung&&kodeDikecualikan(panelId,p,kode,petaTanda));
  if(buang.length===0)return relevantProses;
  const dasar=(relevantProses&&relevantProses.length>0)?relevantProses:ALL_PROSES;
  const hasil=dasar.filter(p=>!buang.includes(p));
  return hasil.length>0?hasil:[prosesDihitung];
}

// QC TEST & PACKING = PENANDA PER PANEL (6 Okt 2026, bug Task Monitoring vs Detail Progres) -
// status aslinya cuma ada di level panel: panels.qc_checklist._global.status & panels.packing_done
// (ditulis QCChecklistTab Vista Pekerja). checklist[kode].progress["QC TEST"/"PACKING"] TIDAK
// PERNAH diisi (0 entri di data live) - jangan hitung status 2 proses ini per komponen lewat
// computeProsesStatus. Gating PACKING = sama persis tombol Packing di QCChecklistTab (terkunci
// sampai QC complete). Satu sumber utk Task Monitoring & Detail Progres.
export function statusPenandaPanel(panel:any,proses:"QC TEST"|"PACKING"):ProsesStatus{
  const qc=panel?.qc_checklist?._global?.status||"to_do";
  if(proses==="QC TEST")return qc==="complete"?"DONE":qc==="in_progress"?"IN PROGRESS":"TO DO";
  if(panel?.packing_done)return "DONE";
  return qc==="complete"?"TO DO":"NOT YET";
}

export function initChecklist(tipe, qty=1, customPanelTypes?){
  const cfg=(customPanelTypes&&customPanelTypes[tipe])?customPanelTypes[tipe]:PANEL_TYPES[tipe]; if(!cfg) return {};
  const c={};
  const qtyAwal=qty>1?0:qty;
  cfg.wps.forEach(w=>w.items.forEach(it=>{
    c[it.kode]={ qty:qtyAwal, qtyProses:{}, progress: ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{}),
      progressByDate: ALL_PROSES.reduce((a,p)=>({...a,[p]:{}}),{}),
      stepDates: ALL_PROSES.reduce((a,p)=>({...a,[p]:{}}),{}) };
  }));
  return c;
}

// SESUAIKAN CHECKLIST KE TIPE PANEL (1 Okt 2026, bug "WM.2" nyasar di kartu Vista Pekerja) -
// dulu ganti tipe panel yang SUDAH ADA (Manajemen WO / WO Digital) nyimpen checklist lama apa
// adanya: key tipe lama (mis. WM.1-WM.12 waktu WM_MS -> FS) tetap qty>0, ikut dianggap komponen
// relevan lewat fallback KOMPONEN_PROSES_MAP, dan tampil sebagai kartu bernama kode mentah
// (nama gak ketemu utk tipe baru). Dipanggil di titik simpan workOrderService (1 helper, dipakai
// semua jalur simpan panel). Aturan:
// - key kode BOM tipe LAIN yang KOSONG (gak pernah dikerjakan) -> dibuang.
// - key kode BOM tipe lain yang SUDAH ADA kerjaan -> TIDAK dihapus (riwayat aman), qty-nya di-0
//   (keluar dari semua daftar yang nyaring qty>0).
// - kode BOM tipe baru yang belum ada -> ditambah (entry kosong, qty 0 - admin isi sendiri).
// - key selain kode BOM (pseudo-komponen BUSBAR LINE/NETRAL/dst, "MARKED") TIDAK disentuh.
// kodePerTipe = Record<tipe_panel, Set<kode_komponen>> dari bom_master. Kalau tipe baru gak punya
// daftar kode (BOM gagal dibaca / tipe tak dikenal) -> checklist dikembalikan UTUH (gak pernah
// buang apapun berdasarkan data yang gak lengkap).
export function checklistEntryPunyaKerja(cl:any):boolean{
  if(!cl)return false;
  const adaAngka=(o:any)=>Object.values(o||{}).some((v:any)=>(Number(v)||0)>0);
  const adaIsiTanggal=(o:any)=>Object.values(o||{}).some((v:any)=>v&&typeof v==="object"&&Object.keys(v).length>0);
  return adaAngka(cl.progress)||adaAngka(cl.qtyProses)||adaIsiTanggal(cl.progressByDate)||adaIsiTanggal(cl.qtyProsesByDate)
    ||Object.values(cl.history||{}).some((v:any)=>Array.isArray(v)&&v.length>0)
    ||(Array.isArray(cl.fotoPemasangan)&&cl.fotoPemasangan.length>0)
    ||!!cl.pasangKomponenTahap||!!cl.busbarTahap;
}
export function sesuaikanChecklistKeTipe(checklist:any,tipeBaru:string,kodePerTipe:Record<string,Set<string>>)
  :{checklist:any;dibuang:string[];dinolkan:string[];ditambah:string[]}{
  const kodeTipeBaru=kodePerTipe[tipeBaru];
  if(!kodeTipeBaru||kodeTipeBaru.size===0)return{checklist,dibuang:[],dinolkan:[],ditambah:[]};
  const semuaKodeBom=new Set<string>();
  Object.values(kodePerTipe).forEach(s=>s.forEach(k=>semuaKodeBom.add(k)));
  const hasil:any={...(checklist||{})};
  const dibuang:string[]=[],dinolkan:string[]=[],ditambah:string[]=[];
  Object.keys(hasil).forEach(kode=>{
    if(!semuaKodeBom.has(kode)||kodeTipeBaru.has(kode))return;
    if(checklistEntryPunyaKerja(hasil[kode])){
      if((hasil[kode]?.qty||0)!==0){hasil[kode]={...hasil[kode],qty:0};dinolkan.push(kode);}
    } else {
      delete hasil[kode];dibuang.push(kode);
    }
  });
  // qty:0 (BUKAN qty awal pola initChecklist) - ganti tipe gak boleh tiba-tiba bikin semua komponen
  // tipe baru "dibutuhkan"; admin isi qty-nya sendiri di grid. Pola sama propagateKodeBaruKePanel
  // (KapasitasPekerjaanTab.tsx) yang juga nambah kode baru ke panel existing dgn qty:0.
  kodeTipeBaru.forEach(kode=>{
    if(hasil[kode])return;
    hasil[kode]={qty:0,qtyProses:{},
      progress:ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{}),
      progressByDate:ALL_PROSES.reduce((a,p)=>({...a,[p]:{}}),{}),
      stepDates:ALL_PROSES.reduce((a,p)=>({...a,[p]:{}}),{})};
    ditambah.push(kode);
  });
  return{checklist:hasil,dibuang,dinolkan,ditambah};
}

export function naturalKodeSortGlobal(a,b){
  const parse=(k)=>{
    const m=String(k).match(/^(.*?)(\d+)$/);
    return m?{prefix:m[1],num:parseInt(m[2],10)}:{prefix:k,num:0};
  };
  const pa=parse(a),pb=parse(b);
  if(pa.prefix!==pb.prefix)return pa.prefix.localeCompare(pb.prefix);
  return pa.num-pb.num;
}

export function buildPanelTypesFromBom(bomList,panelTypeMetaList,panelWpMetaList){
  const byTipe={};
  (bomList||[]).forEach(b=>{
    if(!byTipe[b.tipe_panel])byTipe[b.tipe_panel]={};
    if(!byTipe[b.tipe_panel][b.wp])byTipe[b.tipe_panel][b.wp]=[];
    byTipe[b.tipe_panel][b.wp].push({kode:b.kode_komponen,nama:b.nama_komponen,urutan:b.urutan});
  });
  const result={};
  Object.entries(byTipe).forEach(([tipe,wpMap])=>{
    const metaTipe=(panelTypeMetaList||[]).find((m:any)=>m.tipe_panel===tipe);
    const label=metaTipe?.label||tipe;
    const wpMetas=(panelWpMetaList||[]).filter((m:any)=>m.tipe_panel===tipe).slice().sort((a:any,b:any)=>String(a.wp).localeCompare(String(b.wp)));
    if(wpMetas.length===0)return;
    const wps=wpMetas.map((wpMeta:any)=>{
      const items=(wpMap[wpMeta.wp]||[]).slice().sort((a,b)=>{
        const ua=Number(a.urutan)||0,ub=Number(b.urutan)||0;
        if(ua!==ub)return ua-ub;
        return naturalKodeSortGlobal(a.kode,b.kode);
      }).map(it=>({kode:it.kode,nama:it.nama}));
      return{wp:wpMeta.wp,color:wpMeta.color,range:wpMeta.range_label,items};
    });
    result[tipe]={label,wps};
  });
  return result;
}

// Ambil progress per tanggal tertentu
export function getProgressOnDate(cl, proses, date){
  // cek progressByDate dulu (struktur baru)
  const byDate=cl?.progressByDate?.[proses];
  if(byDate&&byDate[date]!==undefined) return byDate[date];
  // fallback ke progress lama (struktur lama)
  return cl?.progress?.[proses]||0;
}

// Ambil progress terbaru (tanggal terbaru yang ada datanya)
export function getLatestProgress(cl, proses){
  const byDate=cl?.progressByDate?.[proses];
  if(byDate&&Object.keys(byDate).length>0){
    const dates=Object.keys(byDate).sort();
    return byDate[dates[dates.length-1]];
  }
  return cl?.progress?.[proses]||0;
}

// Ambil progress dari history (sumber paling akurat dari Vista Pekerja)
export function getProgressFromHistory(cl:any, proses:string):number{
  const hist=cl?.history?.[proses];
  if(hist&&hist.length>0){
    // ambil entry terbaru berdasarkan tanggal + ts
    const sorted=[...hist].sort((a:any,b:any)=>{
      const tA=a.ts||a.tanggal||"";
      const tB=b.ts||b.tanggal||"";
      return tB.localeCompare(tA);
    });
    return sorted[0].pct||0;
  }
  return -1; // -1 berarti tidak ada data history
}

// Progress KOMPONEN ini PERSIS di tanggal `tanggal` - snapshot PERMANEN per hari, beda dari
// getProgressOnDate/getLatestProgress/getBestProgress di atas yang semuanya condong ke nilai
// TERBARU/keseluruhan. Prioritas: 1) entry persis di progressByDate[proses][tanggal] kalau ada,
// 2) kalau gak ada - checkpoint history TERAKHIR yang tanggalnya <= tanggal yang diminta (carry-
// forward nilai terakhir yang diketahui, bukan langsung 0), 3) kalau belum pernah disentuh
// sampai tanggal itu - 0.
// Qty yang SUDAH DIKERJAKAN persis di tanggal `tanggal` - pasangan qty dari getProgressAsOfDate
// (progress% dan qty jalan bareng, sumbernya sama-sama snapshot per-hari). Gak ada "history" qty
// terpisah kayak progress punya, jadi fallback-nya carry-forward dari tanggal qtyProsesByDate
// TERAKHIR yang <= tanggal yang diminta (bukan langsung 0) - biar kartu di tanggal jejak (lama)
// beku selamanya di angka waktu itu, sementara kartu di tanggal live ikut update begitu ada
// checkpoint baru.
// Proses yang progresnya dicatat per unit (qtyProses). Proses lain memakai persen langsung atau penanda satu panel, jadi
// qty-nya TIDAK boleh ditampilkan. Dipindah dari RencanaHarian.tsx (5 Nov 2026) supaya tab Aktivitas Panel memakai daftar
// yang sama (CLAUDE.md B.1); penjelasan & bukti data ada di komentar kolom QTY RencanaHarian.tsx.
export const PROSES_QTY_GRANULAR=["POTONG","BENDING","STEL","FINISHING","RENDAM","PAINTING","RAKIT"];
export function getQtyProsesAsOfDate(cl:any, proses:string, tanggal:string):number{
  const byDate=cl?.qtyProsesByDate?.[proses];
  if(byDate&&byDate[tanggal]!==undefined) return byDate[tanggal];
  const datesSebelum=Object.keys(byDate||{}).filter((d:string)=>d<=tanggal).sort();
  if(datesSebelum.length>0)return byDate[datesSebelum[datesSebelum.length-1]];
  return 0;
}

// BUG FIX (7 Sep 2026): carry-forward dulu CUMA baca `history`, gak pernah baca `progressByDate`
// buat tanggal SEBELUM tanggal yang diminta - kalau komponen gak punya history sama sekali (cuma
// progressByDate yang keisi, kejadian nyata: FINNS RESORT/CAPACITOR BANK/FS.13, progressByDate
// {08-31:12.5, 09-01:62.5} history kosong) dan tanggal yang diminta gak exact-match apapun di
// progressByDate (mis. lihat hari ini padahal terakhir disentuh beberapa hari lalu), fungsi jatuh
// ke history kosong terus return 0 - kolom "Status" kelihatan "Belum Dikerjakan" padahal "Status
// Pipeline" (getBestProgressMap, baca progressByDate juga) udah benar nunjukin ada progress.
// Sekarang carry-forward dari KEDUA sumber (progressByDate & history), ambil yang tanggalnya
// paling baru di antara keduanya yang <= tanggal diminta - pola sama kayak getQtyProsesAsOfDate.
export function getProgressAsOfDate(cl:any, proses:string, tanggal:string):number{
  const byDate=cl?.progressByDate?.[proses];
  if(byDate&&byDate[tanggal]!==undefined) return byDate[tanggal];
  const hist=(cl?.history?.[proses]||[]).filter((h:any)=>h.tanggal<=tanggal);
  const histTerakhir=hist.length>0?hist.reduce((a:any,b:any)=>a.tanggal>b.tanggal?a:b):null;
  const tglByDateSebelum=Object.keys(byDate||{}).filter((d:string)=>d<=tanggal).sort();
  const byDateTerakhir=tglByDateSebelum.length>0?{tanggal:tglByDateSebelum[tglByDateSebelum.length-1],pct:byDate[tglByDateSebelum[tglByDateSebelum.length-1]]}:null;
  if(histTerakhir&&byDateTerakhir)return histTerakhir.tanggal>=byDateTerakhir.tanggal?histTerakhir.pct:byDateTerakhir.pct;
  return (histTerakhir||byDateTerakhir)?.pct??0;
}

// BUG FIX (14 Sep 2026, insiden BUSBAR CAPACITOR BANK/WO 011 - Task Monitoring nampilin 50%/75%
// padahal operator udah selesai 100%) - dulu prioritas MUTLAK history > progressByDate > progress
// (asumsi "history paling akurat", dipasang 7 Agu buat fix arah SEBALIKNYA - lihat komentar
// getBestProgressMap di bawah, kasus AFIF/FS.4 waktu itu `progress` yang basi). Asumsi itu salah
// buat BUSBAR: OperatorView.tsx (Vista Pekerja) punya 2 jalur simpan TERPISAH -
// updatePctManualBusbarTahap (jalan OTOMATIS tiap klik step %, nulis busbarTahap/progress/
// progressByDate, TIDAK PERNAH nyentuh history) vs simpanProgressTahapBusbar (tombol "Simpan
// Progress" OPSIONAL, SATU-SATUNYA yang nulis history). Kalau operator cuma klik "Simpan" sekali
// di awal (nyangkut low%) lalu lanjut klik step % sampai 100% tanpa klik Simpan lagi, history jadi
// snapshot BEKU sementara progress/progressByDate yang sebenarnya udah 100% - prioritas mutlak di
// atas bikin history basi ini yang dipercaya, bukan yang benar.
// FIX: ambil nilai TERBESAR di antara ketiga sumber, bukan prioritas cascade. Aman buat KEDUA arah
// bug (history basi-rendah kasus ini, MAUPUN progress basi-rendah kasus AFIF/FS.4 lama) karena
// progress secara desain gak pernah turun di pemakaian normal (BUSBAR malah ada trigger DB yang
// maksa monoton naik per-tahap, lihat panels_validate_busbar_cap_progress) - gak perlu tau sumber
// mana yang "lebih akurat", yang terbesar sudah pasti yang paling baru/benar.
export function getBestProgress(cl:any, proses:string):number{
  const fromHist=getProgressFromHistory(cl,proses); // -1 kalau history kosong/gak ada
  const fromDate=getLatestProgress(cl,proses); // sudah fallback sendiri ke cl.progress kalau progressByDate kosong
  return Math.max(fromHist,fromDate);
}

// BUG FIX (7 Agu 2026): "Status" (kolom lama, getProgressAsOfDate) vs "Status Pipeline"
// (computeProsesStatus, dulu baca cl.progress mentah) bisa nunjukin hasil KONTRADIKTIF buat
// komponen yang sama - kejadian nyata: AFIF/FS.4 Groundplate/POTONG/CAPACITOR BANK-2 nunjukin
// "Selesai" (progressByDate+history sama-sama 100%) tapi "In Progress" (cl.progress.POTONG
// masih 13%, dari updateQtyProses yang nge-debounce write-nya - race sama updatePctManual/lock
// yang nulis progressByDate+history duluan bisa bikin field progress[proses] SENDIRIAN nyangkut
// nilai lama, gak ikut update). BUKAN ghost timer (fcs_timer_kerja komponen ini semua udah
// selesai==NOT NULL, terverifikasi). Fix: computeProsesStatus jangan baca cl.progress mentah -
// bangun progressMap dari getBestProgress (history>progressByDate>progress, SUMBER SAMA yang
// dipercaya kolom "Status" & calcPanelProgress) buat SEMUA proses (bukan cuma yang dicek -
// gating chain-nya juga butuh baca progress proses SEBELUMNYA dengan sumber yang sama).
export function getBestProgressMap(cl:any):Record<string,number>{
  const map:Record<string,number>={};
  ALL_PROSES.forEach(pr=>{map[pr]=getBestProgress(cl,pr);});
  return map;
}

export function calcPanelProgress(panel, rawData?:any[]): Record<string, number> {
  const cfg=getEffCfgGlobal(panel.tipe);
  if(!cfg||!panel.checklist) return ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{} as Record<string, number>);
  const active=cfg.wps.flatMap(w=>w.items).filter(it=>(panel.checklist[it.kode]?.qty||0)>0);
  if(!active.length) return ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{} as Record<string, number>);
  const prog: Record<string, number> = {};
  ALL_PROSES.forEach(pr=>{
    // BUSBAR: proses pseudo-komponen, BUKAN per-komponen-mekanikal. Rata-rata dari progress
    // tiap komponen busbar (LINE/NETRAL/GROUND/dst) - dibaca lewat helper getBusbarProgress
    // (checklist per-tahap > busbar_progress legacy). Kalau `rawData` dikasih, komponen yang
    // dijadwalkan tapi belum disentuh ikut sebagai 0% (konsisten dgn section "KOMPONEN BUSBAR"
    // di DetailProgress). Tanpa rawData -> cuma komponen yang punya data. Panel tanpa data
    // busbar sama sekali -> 0 (tetap ikut rata-rata panelOverall sebagai 1 dari 13 proses).
    if(pr==="BUSBAR"){
      const komps=getPanelBusbarKomponen(panel,rawData);
      const bvals=komps.map((k:string)=>getBusbarProgress(panel,k));
      prog[pr]=bvals.length>0?Math.round(bvals.reduce((a,b)=>a+b,0)/bvals.length):0;
      return;
    }
    // BUG FIX (14 Sep 2026, insiden badge "85%" padahal semua kolom di Detail Progres 100% -
    // panel FISIOTERAPI/WO 073 AMERTHA) - QC TEST & PACKING, SAMA PERSIS BUSBAR di atas, BUKAN
    // proses per-komponen-mekanikal (PROSES_TANPA_MAPPING_KOMPONEN nandain isKomponenRelevant
    // SELALU true buat keduanya - "seluruh panel", bukan spesifik komponen tertentu). Status
    // SEBENARNYA disimpan TERPISAH dari checklist[kode].progress (yang gak pernah ditulis buat
    // 2 proses ini): QC di panels.qc_checklist._global.status (LaporanQCView/QCChecklistTab),
    // PACKING di panels.packing_done (boolean). DetailProgress.tsx sendiri udah baca sumber yang
    // BENAR ini buat kolom QC/PACKING di tabelnya - calcPanelProgress (dipakai panelOverall buat
    // badge ringkasan) dulu SALAH masih coba rata-ratakan checklist[kode].progress yang kosong,
    // bikin 2 dari 13 proses SELALU ke-0% phantom walau QC/Packing beneran udah selesai - narik
    // rata-rata panelOverall turun drastis (11x100+2x0)/13=~85% padahal semua proses lain 100%.
    // 7 Okt 2026 - lewat statusPenandaPanel (satu sumber dgn Task Monitoring/Detail Progres).
    if(pr==="QC TEST"||pr==="PACKING"){
      prog[pr]=statusPenandaPanel(panel,pr)==="DONE"?100:0;
      return;
    }
    // Cuma komponen yang beneran relevan ke proses ini yang ikut dirata-rata - komponen yang
    // gak relevan (mis. gak pernah lewat RENDAM) sebelumnya ikut kehitung "0%" palsu di rata-rata,
    // bikin persentase gak pernah bisa nyampe 100% walau semua proses yang beneran relevan udah
    // selesai. Fallback ke `active` penuh kalau ternyata gak ada satupun komponen aktif yang
    // relevan ke proses ini (kasus langka) - biar gak divide-by-zero/NaN.
    const relevantActive=active.filter(it=>isKomponenRelevant(it.kode,panel.tipe,pr));
    // (A3a, 29 Des 2026) kode bertanda "tidak diperlukan" (per kode / '*', lib/kodeDikecualikan) dibuang dari penyebut. SEMUA
    // komponen relevan bertanda -> proses tidak berlaku (isProsesApplicableForPanel), nilai 0 TANPA fallback ke `active` penuh
    // (fallback = 0% palsu dari komponen yang tidak relevan). Tanpa tanda: relevantDipakai === relevantActive (identik lama).
    const relevantDipakai=relevantActive.filter(it=>!kodeDikecualikan(panel.id,pr,it.kode));
    if(relevantActive.length>0&&relevantDipakai.length===0){prog[pr]=0;return;}
    const itemsForCalc=relevantDipakai.length>0?relevantDipakai:active;
    const vals=itemsForCalc.map(it=>getBestProgress(panel.checklist[it.kode],pr));
    prog[pr]=Math.round(vals.reduce((a,b)=>a+b,0)/vals.length);
  });
  return prog;
}
// BUG FIX (25 Sep 2026, badge "85%" WO 016 BALI TENNIS COURT - 4 panel WM_POLY semua proses
// relevan 100%, tapi STEL & FINISHING ikut dihitung 0%): calcPanelProgress SUDAH benar exclude
// komponen yang gak relevan dari rata-rata PER-PROSES (relevantActive di atas), tapi kalau
// SATU PANEL ini kebetulan gak punya SATUPUN komponen aktif yang relevan ke suatu proses (misal
// WM_POLY yang gak include WM.4/WM.9 - satu-satunya kode yg mapped ke STEL/FINISHING di
// bom_proses_relevan), calcPanelProgress fallback ke `active` penuh (biar gak divide-by-zero)
// dan proses itu jadi 0% PALSU - phantom value ini lolos ikut ke rata-rata OVERALL (panelOverall/
// woOverall MASIH pakai Object.values() mentah atas SEMUA 13 ALL_PROSES tanpa exclude). Root
// cause-nya BUKAN di calcPanelProgress (kolom per-proses di UI sudah benar tampil abu-abu/N-A),
// tapi di sini - OVERALL wajib exclude proses yang genuinely gak applicable ke panel ini, bukan
// menghitungnya sebagai 0%.
export function isProsesApplicableForPanel(panel:any, proses:string):boolean{
  if(!prosesBerlakuUntukTipe(panel?.tipe,proses))return false; // (17 Okt 2026) jenis BUSBAR: tanpa QC/PACKING
  // (A1.1, 23 Des 2026) proses bertanda "tidak diperlukan" SELURUHNYA (kode '*', panel_komponen_status) -> tidak berlaku (bukan 0%).
  // BUSBAR juga tidak berlaku bila SETIAP kode master jenis panelnya bertanda (BUKAN "daftar kosong" - panel tanpa data busbar
  // tetap dihitung seperti sebelumnya). Tanpa tanda = perilaku lama persis. Semua pemakai progres (overall, Summary N/A,
  // cek-sebelum-arsip, snapshot arsip, laporan Outstanding BUSBAR) ikut lewat fungsi ini.
  if(prosesDikecualikan(panel?.id,proses))return false;
  if(proses==="BUSBAR"&&busbarSemuaDitandai(panel?.id,getBusbarKomponen(panel?.tipe)))return false;
  // BUSBAR whole-panel, selalu applicable - KECUALI (23 Okt 2026, Opsi 1 keputusan user, kasus #549 FINNS RESORT FUSE BOX
  // 90% padahal semua tuntas): panel SUDAH TUNTAS (QC TEST & PACKING DONE) dan TIDAK punya komponen busbar sama sekali
  // (tanpa data progres/legacy - getPanelBusbarKomponen tanpa rawData, supaya hasil sama di semua halaman) -> BUSBAR 0%
  // tidak ikut pembagi overall. Panel yang masih dikerjakan tetap menghitung BUSBAR (pekerjaan tertunda). Hanya perhitungan
  // live; panels_archived.progress_snapshot (ditulis sekali saat arsip) tidak dihitung ulang.
  if(proses==="BUSBAR")return !(statusPenandaPanel(panel,"QC TEST")==="DONE"&&statusPenandaPanel(panel,"PACKING")==="DONE"&&getPanelBusbarKomponen(panel).length===0);
  // QC TEST/PACKING whole-panel, selalu applicable (kecuali jenis busbar-saja di atas)
  if(proses==="QC TEST"||proses==="PACKING")return true;
  const cfg=getEffCfgGlobal(panel.tipe);
  if(!cfg||!panel.checklist)return false;
  const active=cfg.wps.flatMap(w=>w.items).filter(it=>(panel.checklist[it.kode]?.qty||0)>0);
  if(!active.length)return false;
  // (A3a, 29 Des 2026) SEMUA komponen relevan-aktif bertanda "tidak diperlukan" (per kode / '*') -> proses tidak berlaku,
  // pola sama dgn busbarSemuaDitandai di atas. Tanpa tanda = active.some(relevan) persis seperti sebelumnya.
  const relevan=active.filter(it=>isKomponenRelevant(it.kode,panel.tipe,proses)).map(it=>it.kode);
  if(!relevan.length)return false;
  return !semuaKodeRelevanDitandai(panel?.id,proses,relevan);
}
export function panelOverall(p, rawData?:any[]){
  const prog=calcPanelProgress(p,rawData);
  const v=Object.entries(prog).filter(([pr])=>isProsesApplicableForPanel(p,pr)).map(([,val])=>val);
  if(!v.length) return 0;
  const sum=v.reduce((acc,n)=>acc+n,0);
  return Math.round(sum/v.length);
}
export function woOverall(wo){
  const vals=(wo.panels??[]).flatMap(p=>{
    const prog=calcPanelProgress(p);
    return Object.entries(prog).filter(([pr])=>isProsesApplicableForPanel(p,pr)).map(([,val])=>val);
  });
  if(!vals.length) return 0;
  const sum=vals.reduce((acc,n)=>acc+n,0);
  return Math.round(sum/vals.length);
}

// ================= Fase 8+ (21 Sep 2026): varian ccp-aware =================
// Cermin calcPanelProgress/panelOverall/woOverall di atas - BUSBAR/QC TEST/PACKING TETAP baca
// sumber asli (belum ada baris gabungan BUSBAR di component_process_progress, QC/PACKING bukan
// bagian domain manapun yang di-dual-write - lihat FASE4/FASE5 design doc), cuma cabang generik
// (proses biasa/Pasang Komponen/WIRING) yang sumbernya digeser ke `ccpMap` (kalau barisnya ADA -
// checklist tetap fallback). Dikonsolidasi ke sini (bukan diduplikasi lagi per consumer) mulai
// consumer ke-3 (Dashboard/SummaryProgress) - CLAUDE.md B.1. `ccpMap` di-fetch consumer sendiri
// lewat fetchCcpMapForPanels() (lib/componentProcessProgress.ts), function di sini TETAP pure
// (gak nyentuh supabase sendiri).

// SATU aturan "ccp vs checklist" per sel (panel|kode|proses) - dikonsolidasi 25 Sep 2026 dari 4
// salinan identik (calcPanelProgressCcpAware, TaskMonitoring, DetailProgress, RencanaHarian),
// CLAUDE.md B.1. `truthVal` = nilai checklist dari sumber yang dipakai caller (sengaja parameter,
// bukan dihitung di sini - DetailProgress baca cl.progress/qtyProses, yang lain getBestProgress;
// menyamakan sumber itu perubahan perilaku terpisah, bukan bagian konsolidasi ini). Aturan:
// - BUSBAR: SELALU truthVal - ccpMap nyimpen BUSBAR per-TAHAP (beberapa baris per kode) yang
//   di-collapse ke 1 key tanpa order by, gak deterministik (fix 22 Sep 2026).
// - baris ccp gak ada -> truthVal (checklist tetap fallback).
// - BUG FIX (23 Sep 2026, temuan "scan ulang" - LVMDP/F3B.7/RENDAM+PAINTING: ccp nyangkut 100%
//   padahal checklist 50%, dual-write vista-pekerja gagal sinkron): ccp yang bilang "Done" (>=100)
//   padahal checklist belum, JANGAN dipercaya - checklist menang. Arah sebaliknya (ccp lebih
//   rendah) TETAP pakai ccp (realtime) - beda kelas masalah (ccp basi-rendah / belum ada baris).
export function getCcpAwareValue(ccpMap:Record<string,number>, panelId:number|string, kode:string, proses:string, truthVal:number):number{
  if(proses==="BUSBAR")return truthVal;
  const key=`${panelId}|${kode}|${proses}`;
  if(!(key in ccpMap))return truthVal;
  const ccpVal=ccpMap[key];
  return(ccpVal>=100&&truthVal<100)?truthVal:ccpVal;
}

// Peta progress per proses utk computeProsesStatus: getBestProgressMap + aturan ccp per sel lewat getCcpAwareValue.
// Dipindah apa adanya dari RencanaHarian.tsx (5 Nov 2026) supaya tab Aktivitas Panel memakai perhitungan yang sama
// (CLAUDE.md B.1). Penjelasan fix 22 & 23 Sep 2026 ada di komentar getCcpAwareValue.
export function getCcpAwarePipelineProgressMap(ccpMap:Record<string,number>, panelId:number|string, kode:string, cl:any):Record<string,number>{
  const base=getBestProgressMap(cl);
  const merged:Record<string,number>={};
  ALL_PROSES.forEach((pr:string)=>{merged[pr]=getCcpAwareValue(ccpMap,panelId,kode,pr,base[pr]);});
  return merged;
}

export function calcPanelProgressCcpAware(panel:any, rawData:any[]|undefined, ccpMap:Record<string,number>): Record<string, number> {
  const cfg=getEffCfgGlobal(panel.tipe);
  if(!cfg||!panel.checklist) return ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{} as Record<string, number>);
  const active=cfg.wps.flatMap(w=>w.items).filter(it=>(panel.checklist[it.kode]?.qty||0)>0);
  if(!active.length) return ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{} as Record<string, number>);
  const prog: Record<string, number> = {};
  ALL_PROSES.forEach(pr=>{
    if(pr==="BUSBAR"){
      const komps=getPanelBusbarKomponen(panel,rawData);
      const bvals=komps.map((k:string)=>getBusbarProgress(panel,k));
      prog[pr]=bvals.length>0?Math.round(bvals.reduce((a,b)=>a+b,0)/bvals.length):0;
      return;
    }
    if(pr==="QC TEST"||pr==="PACKING"){ prog[pr]=statusPenandaPanel(panel,pr)==="DONE"?100:0; return; } // satu sumber, lihat statusPenandaPanel
    const relevantActive=active.filter(it=>isKomponenRelevant(it.kode,panel.tipe,pr));
    // (A3a) sama dgn calcPanelProgress: kode bertanda dibuang dari penyebut; semua bertanda -> tidak berlaku, tanpa fallback.
    const relevantDipakai=relevantActive.filter(it=>!kodeDikecualikan(panel.id,pr,it.kode));
    if(relevantActive.length>0&&relevantDipakai.length===0){prog[pr]=0;return;}
    const itemsForCalc=relevantDipakai.length>0?relevantDipakai:active;
    // Badge % panel/WO di ManajemenWO/SummaryProgress/Dashboard/Task Monitoring pakai fungsi ini -
    // aturan ccp-vs-checklist lewat getCcpAwareValue biar gak ke-inflate ccp basi-tinggi.
    const vals=itemsForCalc.map(it=>getCcpAwareValue(ccpMap,panel.id,it.kode,pr,getBestProgress(panel.checklist[it.kode],pr)));
    prog[pr]=Math.round(vals.reduce((a,b)=>a+b,0)/vals.length);
  });
  return prog;
}
// Sama fix-nya seperti panelOverall/woOverall di atas - exclude proses yang gak applicable ke
// panel ini (bukan cuma gak relevan per-komponen), lihat isProsesApplicableForPanel.
export function panelOverallCcpAware(p:any, rawData:any[]|undefined, ccpMap:Record<string,number>){
  const prog=calcPanelProgressCcpAware(p,rawData,ccpMap);
  const v=Object.entries(prog).filter(([pr])=>isProsesApplicableForPanel(p,pr)).map(([,val])=>val);
  if(!v.length) return 0;
  const sum=v.reduce((acc,n)=>acc+n,0);
  return Math.round(sum/v.length);
}
export function woOverallCcpAware(wo:any, ccpMap:Record<string,number>){
  const vals=(wo.panels??[]).flatMap((p:any)=>{
    const prog=calcPanelProgressCcpAware(p,undefined,ccpMap);
    return Object.entries(prog).filter(([pr])=>isProsesApplicableForPanel(p,pr)).map(([,val])=>val);
  });
  if(!vals.length) return 0;
  const sum=vals.reduce((acc,n)=>acc+n,0);
  return Math.round(sum/vals.length);
}

// compute progress % for a WP (all komponen in WP across all proses for that divisi)
export const wpProgress=(panelData,wp,proses)=>{
  if(!panelData)return 0;
  const cfg=getEffCfgGlobal(panelData.tipe);
  const wpDef=cfg?.wps.find(w=>w.wp===wp);
  if(!wpDef)return 0;
  const items=wpDef.items;
  if(!items.length)return 0;
  const total=items.length;
  const done=items.filter(it=>{
    const cl=panelData.checklist[it.kode];
    if(!cl||cl.qty===0)return false;
    const divisiProses=DIVISI_PROSES_MAP[proses]||[proses];
    return divisiProses.every(pr=>getLatestProgress(cl,pr)>=100);
  }).length;
  return Math.round((done/total)*100);
};
