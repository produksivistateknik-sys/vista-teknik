import { useState, useMemo, useEffect, useRef } from 'react'
import { supabase, supabaseUrl, supabaseAnonKey } from '../lib/supabase'
import { formatBusbarTahapOperator, indeksTimer, kunciTimer } from '../lib/operatorProgres'
import { PANEL_TYPES, DIVISI_PROSES, DIVISI_CONFIG, ALL_PROSES, PROSES_COLOR, WP_COLOR, PRIORITAS_COLOR, PRIORITAS, PROSES_ORANG_RAW_GLOBAL } from '../constants/panelTypes'
import { TODAY, addDays, fmtShort, getDayLabel, fmtDateFull, getHariKerjaSekarang } from '../lib/dateHelpers'
import { daftarOperatorHarian, namaDariCheckpoint, LABEL_STATUS_OPERATOR, labelMenit } from '../lib/operatorHarian'
import { useTimerHariRencana } from '../hooks/useTimerHariRencana'
import { lengkapiPersenTerakhir } from "../lib/busbarHistori";
import { tanggalWibDari } from "../lib/tanggalWib";
import { getProgressAsOfDate, getQtyProsesAsOfDate, computeProsesStatus, alasanNotYet, petaStatusDenganTanda, relevanStatusDenganTanda, getRelevantProsesForKode, getCcpAwarePipelineProgressMap, PROSES_QTY_GRANULAR, formatBusbarTahapTooltip, BUSBAR_TAHAP_LABEL, BUSBAR_TAHAP_URUTAN, type ProsesStatus } from '../lib/panelHelpers'
import { useCcpMap } from '../lib/componentProcessProgress'
import { fetchWiringHariKerjaMap, hitungProyeksiWiring } from '../services/fcsService'
import { markRenharDirty } from '../lib/globalState'
import { releaseKomponenToRenhar, isiRenharDirilis } from '../services/renharService'
import { cekTimerBerjalan } from '../lib/timerBerjalan'
import { Card, Btn, Modal, Badge, Lbl } from './ui/Primitives'
import { selesaiSebelumTanggal } from '../lib/kodeJadwalAktif'
import { useJejakPengerjaan } from '../hooks/useJejakPengerjaan'
import { kunciJejak, susunJejak, menitGabungan, labelLama } from '../lib/jejakPengerjaan'
import { JejakPengerjaanSel } from './JejakPengerjaanSel'
import { ATRIBUT_MOBILE as M } from '../styles/responsif'
import { daftarBusbarAktif, saringEntriDikecualikan, kodeDikecualikan, petaDikecualikanGlobal } from '../lib/kodeDikecualikan'
import { useVersiDikecualikan } from '../hooks/useVersiDikecualikan'

// MODE MOBILE (12 Nov 2026, T3): SEMUA aturan diawali html[data-mobile="1"] -> desktop tidak berubah. Hanya tata letak:
// navigasi minggu & tombol 44px, baris chip proses/status digeser (pengisi 18% agar chip terakhir keluar dari area pudar),
// tabel jadi kartu per baris (urutan sel diatur lewat CSS; isi & aksi sel tidak berubah). Kepala tabel: hanya kolom yang
// punya ikon filter yang tampil (sebagai chip 44px) - judul kolom polos tidak memuat aksi. Nomor kolom: rhm-t11 = tabel
// proses (11 kolom), rhm-t9 = NAMEPLATE/YELLOWMARK (9 kolom) - ubah di sini bila urutan kolom berubah. Cabang render
// non-wiring (9 td, isWiringTask selalu true = kode mati) TIDAK cocok dgn peta t11 - sesuaikan bila cabang itu dihidupkan.
const CSS_RHM = `
${M} .rhm-nav{flex-wrap:wrap;gap:8px!important}
${M} .rhm-nav>button{min-height:44px;min-width:44px}
${M} .rhm-nav>span{flex:1 1 auto}
${M} .rhm-nav>button[title]{flex:1 1 100%;margin-left:0!important}
${M} .rhm-hari{gap:4px!important}
${M} .rhm-hari>*{min-height:44px;padding:6px 2px!important;min-width:0}
${M} .rhm-kepala>div:last-child{margin-left:0!important;width:100%}
${M} .rhm-kepala button{min-height:44px;flex:0 1 auto;margin-left:auto}
${M} .rhm-chip{flex-wrap:nowrap!important;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding:4px 2px;-webkit-mask-image:linear-gradient(to right,#000 82%,transparent);mask-image:linear-gradient(to right,#000 82%,transparent)}
${M} .rhm-chip::-webkit-scrollbar{display:none}
${M} .rhm-chip::after{content:"";flex:none;width:18%}
${M} .rhm-chip>*{flex:none}
${M} .rhm-chip button{min-height:44px;white-space:nowrap}
${M} .rhm-judul{flex-wrap:wrap;gap:4px;padding:8px 12px!important}
${M} .rhm-judul>div{flex-wrap:wrap;gap:6px!important}
${M} .rhm-bungkus{overflow:visible!important;border:0!important}
${M} .rhm-t,${M} .rhm-t thead,${M} .rhm-t tbody{display:block;width:100%!important}
${M} .rhm-t thead tr{display:flex;flex-wrap:nowrap;gap:6px;padding:8px 2px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-webkit-mask-image:linear-gradient(to right,#000 82%,transparent);mask-image:linear-gradient(to right,#000 82%,transparent)}
${M} .rhm-t thead tr::-webkit-scrollbar{display:none}
${M} .rhm-t thead tr::after{content:"";flex:none;width:18%}
${M} .rhm-t thead th{flex:none;white-space:nowrap}
${M} .rhm-t thead th{display:none}
${M} .rhm-t11 thead th:nth-child(2),${M} .rhm-t11 thead th:nth-child(3),${M} .rhm-t11 thead th:nth-child(6),${M} .rhm-t11 thead th:nth-child(9),${M} .rhm-t9 thead th:nth-child(2),${M} .rhm-t9 thead th:nth-child(3),${M} .rhm-t9 thead th:nth-child(8){display:flex;align-items:center;width:auto!important;min-height:44px;position:static!important;border-radius:8px;padding:0 4px 0 12px!important;border:0!important}
${M} .rhm-t thead th>span>span[role=button]{min-width:40px;min-height:44px;justify-content:center}
${M} .rhm-t tbody tr{display:flex;flex-wrap:wrap;align-items:center;border:1px solid var(--border-color,#e2e8f0);border-radius:10px;overflow:hidden;margin:0 0 10px;background:var(--card-bg,#fff)}
${M} .rhm-t tbody td{display:block;flex:1 1 auto;border:0!important;padding:6px 10px!important;text-align:left!important;min-width:0}
${M} .rhm-t tbody td[colspan]{flex:1 1 100%}
${M} .rhm-t tbody td button{min-height:44px}
${M} .rhm-t tbody td:nth-child(1){order:1;flex:0 0 auto}
${M} .rhm-t tbody td:nth-child(2){order:2;flex:1 1 0}
${M} .rhm-t tbody td:nth-child(3){order:3;flex:1 1 100%;font-size:14px;padding-top:0!important}
${M} .rhm-t tbody td:nth-child(6){order:4;flex:1 1 100%}
${M} .rhm-t tbody td:nth-child(4){order:5}
${M} .rhm-t tbody td:nth-child(5){order:6}
${M} .rhm-t11 tbody td:nth-child(7){order:7}
${M} .rhm-t11 tbody td:nth-child(7)::before{content:"Qty ";font-size:11px;color:var(--text-secondary,#64748b)}
${M} .rhm-t11 tbody td:nth-child(9){order:8}
${M} .rhm-t11 tbody td:nth-child(9)>div{justify-content:flex-start!important}
${M} .rhm-t11 tbody td:nth-child(9) button{min-width:44px;min-height:44px}
${M} .rhm-t11 tbody td:nth-child(10){order:9}
${M} .rhm-t11 tbody td:nth-child(10)::before{content:"Pipeline ";font-size:11px;color:var(--text-secondary,#64748b)}
${M} .rhm-t11 tbody td:nth-child(8){order:10;flex:1 1 100%}
${M} .rhm-t11 tbody td:nth-child(11){order:11;flex:1 1 100%}
${M} .rhm-t11 tbody td:nth-child(11) button{width:100%;min-height:44px}
${M} .rhm-t9 tbody td:nth-child(8){order:7}
${M} .rhm-t9 tbody td:nth-child(7){order:8;flex:1 1 100%}
${M} .rhm-t9 tbody td:nth-child(9){order:9;flex:1 1 100%}
${M} .rhm-t tbody td[colspan]:nth-child(1){flex:1 1 100%;min-width:0;white-space:normal}
${M} .rhm-t tbody td:empty{display:none}
${M} .rhm-t11 tbody td:nth-child(11){padding-top:14px!important}
${M} .rhm-t tbody td:nth-child(1){color:var(--text-secondary,#64748b)!important}
${M} .rhm-t tbody td span[style*="color: rgb(203, 213, 225)"],${M} .rhm-t tbody td span[style*="color: rgb(226, 232, 240)"],${M} .rhm-t tbody td span[style*="color: rgb(148, 163, 184)"]{color:var(--text-secondary,#64748b)!important}
${M} .rhm-t9 tbody td:nth-child(9)::before{content:"Diperbarui ";color:var(--text-secondary,#64748b)}
${M} .rhm-t11 tbody td:nth-child(8):not([colspan])::before,${M} .rhm-t9 tbody td:nth-child(7)::before{content:"Operator";display:block;font-size:11px;font-weight:600;color:var(--text-secondary,#64748b);margin-bottom:3px}
`

// Warna status pipeline (readiness per-komponen) - beda dari statusStyle di TaskMonitoring.tsx
// (itu urusan tampilan sendiri, sengaja gak diseragamkan warnanya, cuma computeProsesStatus()
// yang sumbernya sama).
const STATUS_PIPELINE_STYLE:Record<ProsesStatus,{bg:string,color:string,border:string}>={
  "NOT YET":{bg:"#f1f5f9",color:"#64748b",border:"#e2e8f0"},
  "TO DO":{bg:"#eff6ff",color:"#2563eb",border:"#bfdbfe"},
  "IN PROGRESS":{bg:"#fffbeb",color:"#d97706",border:"#fde68a"},
  "DONE":{bg:"#f0fdf4",color:"#16a34a",border:"#bbf7d0"},
};
// Kelas gaya Kaca biru (styles/gayaKacaBiru.ts, hanya berlaku saat Kaca gelap; Klasik tidak terpengaruh).
const KELAS_KACA_PIPELINE:Record<ProsesStatus,string>={"NOT YET":"belum","TO DO":"todo","IN PROGRESS":"proses","DONE":"selesai"};
const STATUS_PIPELINE_LABEL:Record<ProsesStatus,string>={
  "NOT YET":"Not Yet","TO DO":"To Do","IN PROGRESS":"In Progress","DONE":"Done",
};

// Jeda muat ulang realtime (8 Okt 2026, performa jam sibuk) - tiap start/stop/simpan timer operator
// di SELURUH pabrik memicu event fcs_timer_kerja; dulu 4 loader di halaman ini masing-masing muat
// ulang langsung di SETIAP event. Event beruntun dalam JEDA_REALTIME_MS digabung jadi 1 kali muat
// ulang (data tetap mutakhir, paling lambat ~1,5 dtk). Polling cadangan tetap berjalan seperti biasa.
const JEDA_REALTIME_MS=1500;
function jedaRealtime(fn:()=>void,ms=JEDA_REALTIME_MS){
  let t:ReturnType<typeof setTimeout>|null=null;
  return{
    panggil:()=>{if(t)clearTimeout(t);t=setTimeout(()=>{t=null;fn();},ms);},
    batal:()=>{if(t)clearTimeout(t);t=null;},
  };
}

// Pesan gagal simpan renhar yang jujur (8 Okt 2026) - error koneksi (fetch gagal, tanpa `code`) vs
// ditolak server (punya `code`, mis. RLS/constraint). Dulu toggleReleaseKomponen/Distribusi tanpa
// catch: gagal = error tak tertangani di console, bahkan toast "✅ berhasil" tetap muncul.
function pesanGagalRenhar(aksi:string,err:any):string{
  const kode=typeof err?.code==="string"?err.code.trim():"";
  const pesan=String(err?.message||err||"tidak ada pesan");
  return kode
    ?`Gagal ${aksi} - server menolak (kode ${kode}): ${pesan}`
    :`Gagal ${aksi} - koneksi lambat/putus. Coba klik lagi.\n(${pesan})`;
}

// Kolom QTY (17 Sep 2026, fitur baru) - proses yang progress-nya BENERAN dicatat granular
// per-unit (checklist[kode].qtyProses[proses] - operator NGETIK LANGSUNG "sudah X dari Y unit",
// bukan geser persentase, lihat updateQtyProses() vista-pekerja/OperatorView.tsx - progress%
// yang tersimpan justru DITURUNKAN dari angka ini, bukan sebaliknya). Dicek live 17 Sep 2026
// (26 panel, 431 kode berqty): POTONG/BENDING/STEL/FINISHING/RENDAM/PAINTING/RAKIT semua punya
// data qtyProses terisi (310/271/88/84/233/238/150 dari 431). PASANG KOMPONEN/QC TEST/PACKING/
// WIRING CONTROL/WIRING POWER/BUSBAR SEMUA 0/431 - qtyProses gak PERNAH ditulis buat proses2 itu
// (progress-nya klik-persentase langsung atau checklist whole-panel/tahap terpisah - bukan
// input qty per-unit) - kolom QTY tampil "—" buat proses2 itu, JANGAN dipaksakan hitung dari
// persen (bakal salah/menyesatkan, gak match cara operator app beneran nyatet progress-nya).
// Reuse getQtyProsesAsOfDate() - fungsi SAMA PERSIS yang dipakai RawSchedule.tsx (badge qty di
// cell modal) buat kasus yang identik, satu sumber logika (CLAUDE.md B.1).

// ── Filter kolom header (29 Sep 2026, view-only) - ikon filter di header Proyek/Nama Panel/
// Komponen/Status, pola SAMA dgn DatabaseGudangTab.tsx (vista-pekerja): checklist nilai per kolom,
// AND antar kolom. Cuma nyembunyiin baris saat render - "Rilis Semua" & hitungan "x/y dirilis"
// SENGAJA gak terpengaruh (keputusan user), sama kayak statusFilter pipeline yang sudah ada.
// Kategori kolom Status = 6 badge yang BENERAN tampil di sel Status (bukan teks mentah - teksnya
// memuat persen/menit yang berubah-ubah). Ditentukan SATU fungsi (kategoriStatusHarian di dalam
// komponen) yang dipakai render sel & filter sekaligus (CLAUDE.md B.1).
type KategoriStatusHarian="BELUM_DIRILIS"|"TIMER"|"SELESAI"|"SEDANG"|"BELUM"|"TIDAK_DIKERJAKAN";
const KATEGORI_STATUS_HARIAN:{key:KategoriStatusHarian;label:string}[]=[
  {key:"BELUM_DIRILIS",label:"Belum Dirilis"},
  {key:"TIMER",label:"🟡 Timer berjalan"},
  {key:"SELESAI",label:"✅ Selesai"},
  {key:"SEDANG",label:"🟡 Sedang Dikerjakan"},
  {key:"BELUM",label:"🔴 Belum Dikerjakan"},
  {key:"TIDAK_DIKERJAKAN",label:"⚪ Tidak Dikerjakan (0%)"},
];
type KolomFilterKey="proyek"|"panel"|"komponen"|"status";
type KolomFilterBuka={kolom:KolomFilterKey;x:number;y:number};
// Label header + ikon filter (menyala + badge jumlah kalau aktif). Popover-nya dirender SEKALI di
// komponen utama dgn position:fixed dari posisi ikon - tabel dibungkus overflowX:auto, popover
// absolute di dalamnya bakal kepotong di tabel yang barisnya sedikit.
function HeaderFilterIkon({label,kolom,jumlahAktif,terbuka,onBuka}:{
  label:string;kolom:KolomFilterKey;jumlahAktif:number;terbuka:boolean;onBuka:(v:KolomFilterBuka|null)=>void;
}){
  return(
    <span style={{display:"inline-flex",alignItems:"center",gap:5}}>
      {label}
      <span role="button" title={`Filter ${label}`}
        onClick={(e:any)=>{
          e.stopPropagation();
          if(terbuka){onBuka(null);return;}
          const r=e.currentTarget.getBoundingClientRect();
          onBuka({kolom,x:r.left,y:r.bottom+4});
        }}
        style={{cursor:"pointer",position:"relative",display:"inline-flex",alignItems:"center"}}>
        <i className="ti ti-filter" style={{fontSize:11,color:jumlahAktif>0?"#38bdf8":"#c7d2fe"}}/>
        {jumlahAktif>0&&<span style={{position:"absolute",top:-5,right:-7,background:"#38bdf8",color:"#0b1220",borderRadius:99,fontSize:8,fontWeight:800,padding:"0 3px",lineHeight:"12px"}}>{jumlahAktif}</span>}
      </span>
    </span>
  );
}

export function RencanaHarian({rawData,woData,renhar,setRenhar,pekerja,createRenhar,updateRenhar,removeRenhar,refetchRaw,withRenharQueue,logActivity,logAct,log,user,livePanelTypes}:any){
  const getEffCfg=(tipe:string)=>(livePanelTypes?.[tipe]?.wps?.length>0)?livePanelTypes[tipe]:(PANEL_TYPES as any)[tipe];
  const [selDate,setSelDate]=useState(TODAY);
  const [weekStart,setWeekStart]=useState(TODAY);
  const [selectedCells,setSelectedCells]=useState<{rawId:number,date:string}[]>([]);
  const [copiedCells,setCopiedCells]=useState<{rawId:number,date:string,entries:any[],busbar:string[]}[]>([]);
  const [lastSelected,setLastSelected]=useState<{rawId:number,date:string}|null>(null);
  const [ctxMenu,setCtxMenu]=useState<{x:number,y:number,rawId:number,date:string}|null>(null);
  const [selProses,setSelProses]=useState("ALL");
  const [statusFilter,setStatusFilter]=useState<"ALL"|ProsesStatus>("ALL");
  // Filter kolom header (29 Sep 2026) - lihat komentar HeaderFilterIkon/KATEGORI_STATUS_HARIAN di
  // atas. SENGAJA gak direset saat ganti tanggal (keputusan user: view-only, biar bisa mantau
  // proyek/panel yang sama lintas hari); reset manual lewat popover / "Reset semua".
  const KOLOM_FILTER_KOSONG:Record<KolomFilterKey,string[]>={proyek:[],panel:[],komponen:[],status:[]};
  const [kolomFilter,setKolomFilter]=useState<Record<KolomFilterKey,string[]>>(KOLOM_FILTER_KOSONG);
  const [kolomFilterBuka,setKolomFilterBuka]=useState<KolomFilterBuka|null>(null);
  const toggleKolomFilter=(k:KolomFilterKey,v:string)=>setKolomFilter(prev=>({...prev,[k]:prev[k].includes(v)?prev[k].filter(x=>x!==v):[...prev[k],v]}));
  const jumlahKolomFilterAktif=(Object.values(kolomFilter) as string[][]).filter(v=>v.length>0).length;
  // komponen null = baris yang gak punya komponen BOM (NAMEPLATE/YELLOWMARK) - gak lolos kalau
  // filter Komponen aktif (bukan komponen yang dipilih).
  const lolosKolomFilter=(v:{proyek:string;panel:string;komponen:string|null;status:KategoriStatusHarian})=>
    (kolomFilter.proyek.length===0||kolomFilter.proyek.includes(v.proyek))&&
    (kolomFilter.panel.length===0||kolomFilter.panel.includes(v.panel))&&
    (kolomFilter.komponen.length===0||(v.komponen!==null&&kolomFilter.komponen.includes(v.komponen)))&&
    (kolomFilter.status.length===0||kolomFilter.status.includes(v.status));
  // Accordion histori harian BUSBAR (kolom "Proses") - key `${rawId}_${kode}`, toggle per baris.
  const [expandedBusbarHistori,setExpandedBusbarHistori]=useState<Record<string,boolean>>({});
  const [assignModal,setAssignModal]=useState(null);
  const [selPekerja,setSelPekerja]=useState([]);
  // FIX (20 Sep 2026, retirement fcs_schedule Fase 1) - fcsCapData (baca fcs_schedule) dulu
  // di-set tapi gak pernah dibaca lagi di file ini, sama pola persis RawSchedule.tsx. Dihapus -
  // fcs_kapasitas_override (fcsKapasitas) TETAP dibaca, di luar lingkup task ini walau state-nya
  // sendiri juga kelihatan gak terpakai di file ini (tidak disentuh, beda tabel dari fcs_schedule).
  const [fcsKapasitas,setFcsKapasitas]=useState<any[]>([]);
  // Timer kolom Status & kolom Operator: SATU sumber + penyegaran tahan realtime-putus (hooks/useTimerHariRencana, 23 Okt 2026).
  const { timerAktifData, operatorHistoryData, hariIniStr } = useTimerHariRencana(supabase, selDate);

  // FASE 8 (21 Sep 2026) - component_process_progress, SCOPE SEMPIT SENGAJA: cuma dipakai buat
  // kolom "Status Pipeline" (computeProsesStatus - readiness TERKINI, sama konsep Task
  // Monitoring/Detail Progres). Kolom "Status" (getProgressAsOfDate) & "QTY" (getQtyProsesAsOfDate)
  // TIDAK disentuh sama sekali dan TIDAK BOLEH dipindah ke ccp - keduanya snapshot PERMANEN
  // per-tanggal ("progress persis di tanggal t.tanggal", lihat komentar di render row bawah),
  // sementara component_process_progress CUMA simpan state TERKINI (per desain sejak Fase 2 -
  // histori tanggal tetap di checklist.progressByDate/history, sengaja gak diduplikasi ke ccp).
  // File ini juga punya logika basi-vs-baru-hari-ini yang sudah 2x insiden nyata (CLAUDE.md B.3)
  // - JANGAN sentuh logika itu sama sekali di migrasi ini.
  // useCcpMap (lib/componentProcessProgress.ts) - fetch+subscribe REALTIME (AUDIT 21 Sep 2026,
  // dikonsolidasi bareng Detail Progres/Dashboard/SummaryProgress, CLAUDE.md B.1) - bukan fetch
  // sekali, halaman ini tetap mounted lama, tanpa realtime "Status Pipeline" basi begitu operator
  // nulis progress baru.
  const ccpPanelIds=[...new Set(woData.flatMap((wo:any)=>(wo.panels||[]).map((p:any)=>p.id)))] as number[];
  const ccpMap=useCcpMap(ccpPanelIds);

  useEffect(()=>{
    const fetchCap=async()=>{
      // FIX (3 Okt 2026, CLAUDE.md A.1/A.2) - tabel ini sudah 1078 baris; dulu tanpa .range() (cuma
      // 1000 pertama, kapasitas Oktober hilang) & error diabaikan.
      let k:any[]=[];
      for(let dari=0;;dari+=1000){
        const{data,error}=await supabase.from("fcs_kapasitas_override").select("tanggal,jenis_pekerjaan,kapasitas_menit,jumlah_orang,tipe_kapasitas").range(dari,dari+999);
        if(error){console.error("gagal ambil fcs_kapasitas_override:",error);return;}
        k=k.concat(data||[]);
        if(!data||data.length<1000)break;
      }
      setFcsKapasitas(k);
    };
    fetchCap();
    const ch=supabase.channel("realtime-fcs-cap-raw-rencana")
      .on("postgres_changes",{event:"*",schema:"public",table:"fcs_kapasitas_override"},fetchCap)
      .subscribe();
    return()=>{supabase.removeChannel(ch);};
  },[]);

  // Timer yang lagi aktif berjalan (belum di-Stop) - buat status "Sedang Dikerjakan" walau qty belum diisi
  // REFRESH CADANGAN (16 Sep 2026, dilaporkan user - timer WIRING CONTROL yang beneran aktif &
  // bertanggal benar tetap gak nongol di Renhar sampai di-refresh manual) - sebelumnya CUMA
  // andalin channel realtime di bawah buat tau ada timer mulai/stop, gak ada fallback kalau
  // koneksi realtime-nya diam-diam putus (umum kejadian: tab dibiarkan kebuka lama, laptop
  // sleep/wake, wifi putus-nyambung) - begitu putus, timerAktifData nyangkut beku selamanya
  // sampai ada yang sadar & reload manual. Polling ringan tiap 30 detik ditambahkan DI SAMPING
  // realtime (bukan gantiin) - independen dari sehat/enggaknya koneksi realtime, jaring pengaman
  // biar paling lama nunggu 30 detik buat otomatis kembali sinkron sendiri.

  // Tick ringan (17 Sep 2026) - KHUSUS pas ada timer aktif, badge durasi ("X menit") dipaksa
  // re-render tiap 5 detik biar keliatan nge-tick/jalan, bukan loncat tiap 30 detik polling
  // (kesannya "diam" walau timer beneran jalan). Gak dijalankan kalau gak ada timer aktif sama
  // sekali - hemat re-render pas gak relevan.
  const[,forceTimerTick]=useState(0);
  useEffect(()=>{
    if(timerAktifData.length===0)return;
    const iv=setInterval(()=>forceTimerTick(v=>v+1),5000);
    return()=>clearInterval(iv);
  },[timerAktifData.length>0]);

  // getTimerAktifAll (REVISI 17 Sep 2026, dilaporkan user - BUSBAR bisa punya >1 tahap jalan
  // BERSAMAAN buat kode yang sama, mis. HEATSHRINK & PASANG ditangani 2 operator beda di waktu
  // tumpang tindih - dicek live 29 kasus overlap nyata di histori fcs_timer_kerja). Dulu
  // getTimerAktif() pakai .find() - cuma ambil 1 baris pertama yang cocok, timer aktif ke-2 buat
  // kode yang sama JADI GAK KELIATAN SAMA SEKALI. Sekarang .filter() - balikin SEMUA timer aktif
  // yang cocok (proses non-BUSBAR gak punya konsep multi-tahap-bersamaan, array-nya ya paling
  // banter isi 1, perilaku efektif sama kayak sebelumnya).
  const getTimerAktifAll=(panelId:any,kode:string,proses:string)=>
    timerAktifData.filter((t:any)=>String(t.panel_id)===String(panelId)&&t.kode_komponen===kode&&t.proses===proses);
  // SATU sumber keputusan badge kolom Status (29 Sep 2026, CLAUDE.md B.1) - dipakai render sel
  // Status DAN filter kolom Status, biar yang difilter PERSIS yang kelihatan. Urutan cek SAMA
  // PERSIS logika sel sebelumnya (dipindah apa adanya, gak diubah): belum dirilis (bukan jejak) ->
  // timer aktif (cuma hari kerja sekarang) -> >=100 -> >0 -> jejak 0% -> belum dikerjakan.
  const kategoriStatusHarian=(t:any,kode:string,panelData:any,sudahRelease:boolean,digeserKeTanggal:string|null)=>{
    if(!sudahRelease&&!digeserKeTanggal)return{kategori:"BELUM_DIRILIS" as KategoriStatusHarian,pctKerja:0,timerAktifList:[] as any[]};
    // Snapshot PERMANEN progress persis di tanggal t.tanggal - bukan progress terkini/keseluruhan.
    const pctKerja=getProgressAsOfDate(panelData?.checklist?.[kode],t.proses,t.tanggal);
    const timerAktifList=t.tanggal===getHariKerjaSekarang()?getTimerAktifAll(t.panelId,kode,t.proses):[];
    const kategori:KategoriStatusHarian=timerAktifList.length>0?"TIMER":pctKerja>=100?"SELESAI":pctKerja>0?"SEDANG":digeserKeTanggal?"TIDAK_DIKERJAKAN":"BELUM";
    return{kategori,pctKerja,timerAktifList};
  };
  // Teks sel Komponen (kode - nama) - dipakai sel & opsi/nilai filter kolom Komponen.
  const labelKomponenHarian=(panelData:any,kode:string)=>{
    const item=panelData?getEffCfg(panelData.tipe)?.wps.flatMap((w:any)=>w.items).find((it:any)=>it.kode===kode):null;
    return item?.nama?`${kode} - ${item.nama}`:kode;
  };

  // WIRING CONTROL/POWER: "hari kerja ke-N" (dari histori fcs_timer_kerja) dipakai allTasks di
  // bawah buat tau kelanjutan hari kerja mana yang beneran "mendarat" di selDate - fungsi SAMA
  // PERSIS (hitungProyeksiWiring, fcsService.ts) yang dipakai Raw Schedule buat kalkulasi
  // kapasitas, satu sumber kebenaran, gak bisa "kesplit". Sama pola fetch kayak RawSchedule.tsx.
  const [wiringHariKerjaMap,setWiringHariKerjaMap]=useState<Record<string,string[]>>({});
  const wiringPanelIds=useMemo(()=>[...new Set(rawData.filter((r:any)=>PROSES_ORANG_RAW_GLOBAL.includes(r.proses)).map((r:any)=>Number(r.panel_id||r.panelId)))],[rawData]);
  useEffect(()=>{
    let cancelled=false;
    const load=async()=>{
      // try/catch (8 Okt 2026) - fetchWiringHariKerjaMap melempar error saat koneksi putus; dulu
      // jadi error tak tertangani. Gagal = pakai peta lama, coba lagi di event berikutnya.
      try{
        const map=await fetchWiringHariKerjaMap(wiringPanelIds as number[]);
        if(!cancelled)setWiringHariKerjaMap(map);
      }catch(err){
        console.error("[Rencana Harian] gagal muat hari kerja wiring (pakai data lama):",err);
      }
    };
    load();
    const tunda=jedaRealtime(load);
    const ch=supabase.channel("realtime-fcs-timer-kerja-rencana")
      .on("postgres_changes",{event:"*",schema:"public",table:"fcs_timer_kerja"},tunda.panggil)
      .subscribe();
    return()=>{cancelled=true;tunda.batal();supabase.removeChannel(ch);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[JSON.stringify(wiringPanelIds)]);

  // Operator PER TAHAP busbar (Fabrikasi/Plating/Heat-Shrink/Pasang) - buat kolom "Proses".
  // Sumber SAMA (fcs_timer_kerja) dgn operatorHistoryData di bawah, TAPI kolom `tahap` yang
  // sudah ada di tabel itu (dulu gak pernah dibaca - makanya kolom Operator lama nyampur semua
  // tahap jadi satu daftar) sekarang diikutkan + di-group per tahap. HISTORI PENUH (gak dibatasi
  // selDate) - tahap yang lagi "aktif" hari ini bisa aja terakhir dikerjakan di tanggal lain
  // (mis. Fabrikasi selesai kemarin, yang lagi jalan hari ini cuma Plating). Di-scope ke
  // busbarPanelIds (panel yang punya raw_schedule proses BUSBAR) - JANGAN full table scan,
  // fcs_timer_kerja tumbuh terus tiap hari.
  const busbarPanelIds=useMemo(()=>[...new Set(rawData.filter((r:any)=>r.proses==="BUSBAR").map((r:any)=>Number(r.panel_id||r.panelId)))],[rawData]);
  const [busbarTahapOperatorData,setBusbarTahapOperatorData]=useState<any[]>([]);
  useEffect(()=>{
    let cancelled=false;
    const fetchBusbarTahapOperator=async()=>{
      if(busbarPanelIds.length===0){setBusbarTahapOperatorData([]);return;}
      let all:any[]=[],from=0;
      while(true){
        const{data,error}:any=await supabase.from("fcs_timer_kerja")
          .select("panel_id,kode_komponen,tahap,pekerja_id,tanggal,durasi_menit,progress,mulai")
          .in("panel_id",busbarPanelIds as number[]).eq("proses","BUSBAR").not("tahap","is",null)
          .range(from,from+999);
        if(error)break;
        all=all.concat(data??[]);
        if(!data||data.length<1000)break;
        from+=1000;
      }
      if(!cancelled)setBusbarTahapOperatorData(all);
    };
    fetchBusbarTahapOperator();
    const tunda=jedaRealtime(fetchBusbarTahapOperator);
    const ch=supabase.channel("realtime-busbar-tahap-operator-rencana")
      .on("postgres_changes",{event:"*",schema:"public",table:"fcs_timer_kerja"},tunda.panggil)
      .subscribe();
    return()=>{cancelled=true;tunda.batal();supabase.removeChannel(ch);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[JSON.stringify(busbarPanelIds)]);
  // Breakdown HARIAN lengkap (semua tanggal, semua tahap termasuk yang udah 100%) - buat
  // accordion expand (trigger di kolom Status). Persen (kolom fcs_timer_kerja.progress,
  // ditambahkan supaya histori per-record bisa punya snapshot persen sendiri - lihat
  // investigasi "histori persen busbar"; TIDAK menggantikan checklist.busbarTahap.<TAHAP>.progress
  // yang tetap jadi sumber progress TERKINI/gabungan) diambil dari baris PALING BARU (mulai
  // terbesar) dalam grup tanggal+tahap yang sama, karena 1 hari bisa ada >1 sesi timer dengan
  // progress beda-beda. Data LAMA (sebelum kolom ini ada) progress-nya NULL - render WAJIB
  // sembunyikan "(%)" kalau null, jangan tampilkan "null%"/"0%" palsu. Durasi kerja
  // (durasi_menit, dijumlah per operator per tanggal+tahap - bisa >1 sesi timer di hari yang
  // sama) tetap dipakai apa adanya. Diurutkan tanggal LAMA ke BARU (kronologis, biar progres
  // kerja kebaca dari atas ke bawah kayak timeline) - FIX (11 Sep 2026): dulu tanggal TERBARU
  // dulu (descending), tapi tahap yang sama bisa dikerjakan ulang di beberapa tanggal beda
  // (FABRIKASI misalnya bisa nongol lagi tanggal jauh setelahnya) - kalau tanggal terbaru di
  // atas, urutan tahap keliatan acak (mis. Plating/Heat-Shrink/Pasang/Fabrikasi). Ascending
  // bikin urutan lebih match kronologi kerja beneran. Di tanggal yang sama, tahap tetap
  // diurutkan sesuai alur kerja (BUSBAR_TAHAP_URUTAN).
  const getBusbarHistoriHarian=(panelId:any,kode:string,busbarTahap:any):{tanggal:string;tahapKey:string;tahapLabel:string;operator:string[];jam:number;persen:number|null}[]=>{
    const rows=busbarTahapOperatorData.filter((t:any)=>String(t.panel_id)===String(panelId)&&t.kode_komponen===kode);
    if(rows.length===0)return[];
    const groups:Record<string,{ids:Set<number>;menit:number;persen:number|null;persenMulai:string}>={};
    rows.forEach((r:any)=>{
      const key=r.tanggal+"|"+r.tahap;
      if(!groups[key])groups[key]={ids:new Set(),menit:0,persen:null,persenMulai:""};
      groups[key].ids.add(r.pekerja_id);
      groups[key].menit+=Number(r.durasi_menit)||0;
      if(r.progress!=null&&String(r.mulai||"")>groups[key].persenMulai){
        groups[key].persen=Number(r.progress);
        groups[key].persenMulai=String(r.mulai||"");
      }
    });
    const urutanTahap=(t:string)=>{const i=BUSBAR_TAHAP_URUTAN.indexOf(t);return i===-1?BUSBAR_TAHAP_URUTAN.length:i;};
    return lengkapiPersenTerakhir(Object.entries(groups)
      .map(([key,v])=>{
        const[tanggal,tahapKey]=key.split("|");
        return{
          tanggal,tahapKey,
          tahapLabel:BUSBAR_TAHAP_LABEL[tahapKey]||tahapKey,
          operator:[...v.ids].map(id=>pekerja.find((p:any)=>p.id===id)?.nama).filter(Boolean),
          jam:Math.round((v.menit/60)*10)/10,
          persen:v.persen,
        };
      })
      .sort((a,b)=>a.tanggal!==b.tanggal?a.tanggal.localeCompare(b.tanggal):urutanTahap(a.tahapKey)-urutanTahap(b.tahapKey)),busbarTahap);
  };

  // Operator yang BENERAN ngerjain di selDate (bisa beda dari pekerja_per_komponen renhar, yang
  // cuma nyatet assignment planner - satu komponen bisa dikerjain operator BEDA di hari beda kalau
  // ganti shift/orang). Sumbernya fcs_timer_kerja (sama kayak fitur Review Potong/Tracking Pekerja),
  // di-scope ke selDate doang (bukan semua tanggal) biar query-nya ringan. Ambil SEMUA record (bukan
  // cuma yang lagi aktif kayak timerAktifData di atas) - histori tanggal lama juga butuh ini.
  // Tooltip BUSBAR per tahap + nama operator & menit (12 Okt 2026) - dari busbarTahapOperatorData yang SUDAH
  // dimuat utk kolom Operator (tanpa query tambahan), lewat helper bersama lib/operatorProgres.
  const idxTimerBusbar=useMemo(()=>indeksTimer(busbarTahapOperatorData.map((t:any)=>({...t,proses:"BUSBAR"}))),[busbarTahapOperatorData]);
  const namaPekerjaById=useMemo(()=>{const m=new Map((pekerja||[]).map((p:any)=>[String(p.id),p.nama]));return(id:any)=>m.get(String(id)) as string|undefined;},[pekerja]);
  const getOperatorNamesForKode=(panelId:any,kode:string,proses:string):string[]=>{
    const ids=[...new Set(operatorHistoryData.filter((t:any)=>String(t.panel_id)===String(panelId)&&t.kode_komponen===kode&&t.proses===proses).map((t:any)=>t.pekerja_id))];
    return ids.map((id:any)=>pekerja.find((p:any)=>p.id===id)?.nama).filter(Boolean);
  };

  // Fallback kalau BELUM ADA yang mulai timer di selDate buat komponen ini (kasus carry-over
  // yang belum dilanjutkan lagi hari ini) - biar kolom operator gak pernah keliatan kosong/gak
  // jelas padahal komponennya udah pernah dikerjain (cuma bukan hari ini). Sumbernya RPC
  // latest_operator_per_komponen (agregasi SQL: tanggal aktivitas TERAKHIR <= selDate per
  // panel+kode+proses, plus semua operator yang kerja di tanggal itu) - dihitung di server biar
  // gak perlu tarik ribuan baris fcs_timer_kerja ke browser. WAJIB paginasi .range() - RPC yang
  // balikin table kena cap 1000 baris juga sama kayak .select() biasa (udah kejadian sebelumnya
  // di renhar, jangan diulang di sini).
  const [fallbackOperatorData,setFallbackOperatorData]=useState<any[]>([]);
  useEffect(()=>{
    let cancelled=false;
    const fetchFallback=async()=>{
      let all:any[]=[],from=0;
      while(true){
        const{data,error}:any=await supabase.rpc("latest_operator_per_komponen",{as_of_date:selDate}).range(from,from+999);
        if(error||!data)break;
        all=all.concat(data);
        if(data.length<1000)break;
        from+=1000;
      }
      if(!cancelled)setFallbackOperatorData(all);
    };
    fetchFallback();
    // Targeted refresh (audit egress Agu 2026) - dulu SETIAP event fcs_timer_kerja di seluruh
    // pabrik nge-trigger fetchFallback() ulang (scan seluruh WO/panel via RPC). Sekarang re-query
    // RPC yang sama tapi di-filter (via PostgREST .eq(), didukung utk RPC yang return table) ke
    // kombinasi panel+kode+proses yang berubah aja, lalu merge ke hasil yang sudah ada.
    const refreshFallbackKey=async(panelId:any,kode:string,proses:string)=>{
      if(!panelId||!kode||!proses)return;
      const{data,error}:any=await supabase.rpc("latest_operator_per_komponen",{as_of_date:selDate})
        .eq("panel_id",panelId).eq("kode_komponen",kode).eq("proses",proses);
      if(error)return;
      if(cancelled)return;
      setFallbackOperatorData(prev=>{
        const rest=prev.filter((t:any)=>!(String(t.panel_id)===String(panelId)&&t.kode_komponen===kode&&t.proses===proses));
        return[...rest,...(data||[])];
      });
    };
    const ch=supabase.channel("realtime-fallback-operator-rencana")
      .on("postgres_changes",{event:"*",schema:"public",table:"fcs_timer_kerja"},(payload:any)=>{
        const row=payload.new||payload.old;
        if(row?.panel_id)refreshFallbackKey(row.panel_id,row.kode_komponen,row.proses);
        else fetchFallback();
      })
      .subscribe();
    return()=>{cancelled=true;supabase.removeChannel(ch);};
  },[selDate]);
  const getFallbackOperatorForKode=(panelId:any,kode:string,proses:string):{names:string[],tanggal:string|null}=>{
    const rows=fallbackOperatorData.filter((t:any)=>String(t.panel_id)===String(panelId)&&t.kode_komponen===kode&&t.proses===proses);
    if(rows.length===0)return{names:[],tanggal:null};
    const ids=[...new Set(rows.map((t:any)=>t.pekerja_id))];
    const names=ids.map((id:any)=>pekerja.find((p:any)=>p.id===id)?.nama).filter(Boolean);
    return{names,tanggal:rows[0].tanggal};
  };

  // Fallback TERAKHIR kalau fcs_timer_kerja gak punya baris SAMA SEKALI buat komponen ini
  // (progress dikunci lewat "Kunci Progress" di Vista Pekerja tanpa timer - proses non-WIRING/
  // non-BUSBAR memang gak wajib timer buat lock, lihat audit operator kosong) - progress_
  // checkpoint_log tetap nyimpen pekerja_nama (teks, bukan id) tiap kali dikunci, dipakai di sini
  // biar operator gak keliatan "Pilih sendiri di tablet" padahal sebenarnya sudah ada yang ngerjain.
  const [checkpointOperatorData,setCheckpointOperatorData]=useState<any[]>([]);
  useEffect(()=>{
    let cancelled=false;
    const fetchCheckpoint=async()=>{
      let all:any[]=[],from=0;
      while(true){
        const{data,error}:any=await supabase.from("progress_checkpoint_log").select("panel_id,kode_komponen,proses,pekerja_nama,tanggal").lte("tanggal",selDate).range(from,from+999);
        if(error||!data)break;
        all=all.concat(data);
        if(data.length<1000)break;
        from+=1000;
      }
      if(!cancelled)setCheckpointOperatorData(all);
    };
    fetchCheckpoint();
    // Targeted refresh (audit egress Agu 2026) - sama pola kayak refreshFallbackKey di atas,
    // cuma re-query kombinasi panel+kode+proses yang berubah, bukan seluruh histori checkpoint.
    const refreshCheckpointKey=async(panelId:any,kode:string,proses:string)=>{
      if(!panelId||!kode||!proses)return;
      const{data,error}=await supabase.from("progress_checkpoint_log")
        .select("panel_id,kode_komponen,proses,pekerja_nama,tanggal")
        .eq("panel_id",panelId).eq("kode_komponen",kode).eq("proses",proses).lte("tanggal",selDate);
      if(error||cancelled)return;
      setCheckpointOperatorData(prev=>{
        const rest=prev.filter((t:any)=>!(String(t.panel_id)===String(panelId)&&t.kode_komponen===kode&&t.proses===proses));
        return[...rest,...(data||[])];
      });
    };
    const ch=supabase.channel("realtime-checkpoint-operator-rencana")
      .on("postgres_changes",{event:"*",schema:"public",table:"progress_checkpoint_log"},(payload:any)=>{
        const row=payload.new||payload.old;
        if(row?.panel_id)refreshCheckpointKey(row.panel_id,row.kode_komponen,row.proses);
        else fetchCheckpoint();
      })
      .subscribe();
    return()=>{cancelled=true;supabase.removeChannel(ch);};
  },[selDate]);
  const getCheckpointOperatorForKode=(panelId:any,kode:string,proses:string):{names:string[],tanggal:string|null}=>{
    const rows=checkpointOperatorData.filter((t:any)=>String(t.panel_id)===String(panelId)&&t.kode_komponen===kode&&t.proses===proses);
    if(rows.length===0)return{names:[],tanggal:null};
    const terbaru=rows.slice().sort((a:any,b:any)=>b.tanggal.localeCompare(a.tanggal))[0];
    const names=[...new Set(rows.filter((r:any)=>r.tanggal===terbaru.tanggal).flatMap((r:any)=>String(r.pekerja_nama||"").split(",").map((n:string)=>n.trim()).filter(Boolean)))];
    return{names,tanggal:terbaru.tanggal};
  };

  // FALLBACK KHUSUS PASANG KOMPONEN (7 Sep 2026) - checklist.pasangKomponenTahap[*].lastOperator /
  // pasangKomponenLastOperator diisi lewat updatePctLive di KomponenPasangView.tsx (Vista Pekerja),
  // dipakai operator klik step progress LANGSUNG tanpa lewat "Simpan Progress" (yang baru nulis ke
  // progress_checkpoint_log). Komponen tahap (Box Control/Pintu) bisa dikerjakan WIRING & ASSEMBLING
  // oleh orang berbeda - ambil KEDUANYA (dedup) biar gak nyamarin salah satu.
  const getPasangKomponenLiveOperatorNames=(cl:any):string[]=>{
    if(!cl)return[];
    if(cl.pasangKomponenTahap){
      return[...new Set(Object.values(cl.pasangKomponenTahap).map((t:any)=>t?.lastOperator?.nama).filter(Boolean))] as string[];
    }
    return cl.pasangKomponenLastOperator?.nama?[cl.pasangKomponenLastOperator.nama]:[];
  };
  // FALLBACK TERAKHIR, APPROKSIMASI (7 Sep 2026) - fotoPemasangan.uploaded_by (upload foto terakhir)
  // dipakai CUMA kalau ke-5 sumber lain kosong total (data lama sebelum lastOperator ada). Ini BUKAN
  // identitas operator yang pasti - galeri foto 1 array dipakai BERSAMA WIRING & ASSEMBLING, jadi
  // uploader terakhir belum tentu yang ngerjain tahap yang lagi ditampilin. Ditandai beda di UI
  // (badge abu-abu + ikon kamera) biar planner gak salah kira ini data pasti.
  const getPasangKomponenFotoOperatorName=(cl:any):string|null=>{
    const foto=cl?.fotoPemasangan;
    if(!foto||foto.length===0)return null;
    const terbaru=[...foto].sort((a:any,b:any)=>String(b.uploaded_at||"").localeCompare(String(a.uploaded_at||"")))[0];
    return terbaru?.uploaded_by||null;
  };

  // Maksa re-render tiap detik SELAMA ada timer yang lagi jalan, biar label durasi "Sedang
  // Dikerjakan (X menit)" keliatan jalan live - sebelumnya beku, cuma keupdate kalau ada
  // perubahan lain di tabel fcs_timer_kerja (start/stop timer manapun). Interval cuma nyala
  // pas ada timer aktif buat hemat, gak jalan terus-terusan pas nganggur.
  const [,setTimerTick]=useState(0);
  useEffect(()=>{
    if(timerAktifData.length===0)return;
    const iv=setInterval(()=>setTimerTick(t=>t+1),1000);
    return ()=>clearInterval(iv);
  },[timerAktifData]);
  const days=useMemo(()=>Array.from({length:7},(_,i)=>addDays(weekStart,i)),[weekStart]);
  const isSunday=(d:string)=>new Date(d).getDay()===0;
  const allPanelsFlat=useMemo(()=>woData.flatMap((w:any)=>(w.panels||[]).map((p:any)=>({...p,_wo:w}))),[woData]);
  // WIRING CONTROL/POWER: kelanjutan hari kerja yang BELUM punya entri asli di row.schedule[selDate]
  // digabung LANGSUNG ke allTasks di sini (bukan array "proyeksi" terpisah lagi, lihat commit
  // sebelumnya) - operator yang ngerjain wiring emang beneran dialokasikan (dikonfirmasi lewat
  // fcs_timer_kerja), jadi diperlakukan IDENTIK proses lain: dapat tombol Rilis/Tarik asli
  // (toggleReleaseKomponen/createRenhar di bawah cuma nulis ke tabel renhar, SAMA SEKALI gak
  // nyentuh raw_schedule/kalkulasi kapasitas bobot) - tanpa label "proyeksi" apapun. "Real selalu
  // menang, gak boleh dobel-hitung": kode yang SUDAH ada entri asli di row.schedule[selDate]
  // di-skip (persis pola kodeRealHariIni di RawSchedule.tsx, Capacity Utilization card - dulu
  // pola dedup ini gak ikut kebawa pas logic proyeksi ini dipakai di Rencana Harian, jadi kode
  // yang udah real malah dobel tampil: sekali normal, sekali lagi sebagai "hantu" proyeksi).
  const versiDikecualikan=useVersiDikecualikan(); // (A1.1) pemicu hitung ulang saat tanda "tidak diperlukan" berubah
  const allTasks=useMemo(()=>{
    void versiDikecualikan; // pemicu hitung ulang (A1.1) - tanda dibaca lewat peta global (lib/kodeDikecualikan)
    const tasks=[];
    rawData.forEach(row=>{
      // NAMEPLATE/YELLOWMARK murni penanda whole-panel (komponen:["MARKED"], bukan kode BOM asli) -
      // jangan pernah masuk allTasks, supaya gak ikut kena distributeAll/Rilis Semua (yang bakal
      // bikin baris renhar palsu). Progress & tampilannya ditangani section terpisah di bawah,
      // baca raw_schedule langsung, gak lewat renhar sama sekali.
      if(row.proses==="NAMEPLATE"||row.proses==="YELLOWMARK")return;
      const panelIdRowUtama=row.panel_id||row.panelId;
      const panelDataUtama=allPanelsFlat.find((p:any)=>p.id===panelIdRowUtama);
      // (A1.2, 24 Des 2026) kode bertanda tidak diperlukan / seluruh proses '*' (WIRING/BUSBAR) bukan tugas - dibuang di sumber
      // entri, jadi juga tidak dihitung sbg "kode real hari ini" di proyeksi WIRING bawah. Tanpa tanda = entri yang sama persis.
      const entries=saringEntriDikecualikan(row.schedule?.[selDate]||[],panelIdRowUtama,row.proses);
      entries.forEach(e=>{
        // BUG FIX (14 Sep 2026, DIPERBAIKI LAGI 15 Sep 2026 - lihat komentar di bawah) - kode yang
        // progress-nya SUDAH 100% (Done) TETAP ikut nampil sebagai task aktif kalau
        // raw_schedule.schedule[selDate] masih literal menyimpannya (carriedOverFrom "basi" -
        // kode itu digeser SEBELUM selesai dikerjakan, lalu keburu diselesaikan operator DI HARI
        // YANG SAMA sebelum tanggal tujuannya tiba, tapi keputusan geser yang sudah tertulis gak
        // pernah direkonsiliasi ulang). auto-geser-harian sendiri SUDAH benar mengecualikan kode
        // 100% dari geseran BERIKUTNYA (Fase 1) - gap-nya cuma di sini, jalur tampilan utama gak
        // pernah ngecek progress sama sekali sebelum di-push ke allTasks. Kode yang sudah punya
        // digeserKe (jejak permanen) TETAP dikecualikan (gak pernah masuk allTasks sejak awal -
        // itu bukan tugas aktif).
        // REGRESI (15 Sep 2026, ditemukan user - Groundplate WM.1/WM.2 hilang total dari Renhar
        // POTONG hari ini) - filter progress<100 di atas ke-apply ke SEMUA entry di selDate, gak
        // cuma yang carriedOverFrom. Akibatnya komponen yang diselesaikan HARI INI JUGA (entry
        // asli, bukan sisa geseran - dicek live: WM.1/WM.2 createdAt hari ini, TANPA
        // carriedOverFrom/digeserKe) ikut ke-drop dari daftar, padahal seharusnya tetap tampil
        // dengan badge "Done" (STATUS_PIPELINE_STYLE, sudah ada di render row ~989, tinggal gak
        // di-drop lebih dulu di sini). Fix: exclude progress>=100 CUMA kalau entry ini beneran
        // sisa geseran (e.carriedOverFrom truthy) - itu target ASLI fix 14 Sep. Entry asli hari
        // ini TETAP lolos apapun progressnya.
        // REGRESI KE-2 (16 Sep 2026, ditemukan user - WM.9/WM.10 dkk RENDAM hilang total padahal
        // baru selesai dikerjakan HARI INI) - exclude progress>=100 di atas nembak SEMUA entry
        // carriedOverFrom yang progress-nya 100, tanpa bisa bedain "beneran basi (100% dari
        // SEBELUM hari ini, target asli fix 14 Sep)" vs "carry-over yang baru mendarat & DISELESAIKAN
        // HARI INI JUGA" - checklist.progress cuma nyimpen angka TERKINI, gak ada info kapan
        // nyampe 100. Dicek live: 6 panel (PP-LANTAI 15B/16B WM.9/WM.10, 4x panel BALI TENNIS
        // COURT WM.1/WM.2) punya sesi fcs_timer_kerja HARI INI + checklist.progressByDate.RENDAM
        // = {selDate:100} - beneran dikerjakan hari ini, TAPI ikut ke-drop sama exclude di atas.
        // Fix: checklist[kode].progressByDate[proses][selDate] adalah snapshot per-tanggal yang
        // SUDAH ada & konsisten ditulis di semua jalur simpan progress operator (OperatorView.tsx
        // & KomponenPasangView.tsx, vista-pekerja) - kalau ada snapshot 100 persis di selDate,
        // progress itu beneran dicapai HARI INI -> tetap tampil (Done). Kalau enggak (snapshot-nya
        // di tanggal lain/gak ada), beneran basi -> tetap disembunyikan, gak ada perubahan perilaku
        // utk kasus itu (verified live: WM.1/WM.2 panel PP-LANTAI 15B/16B, progressByDate.RENDAM
        // tercatat 2026-09-07, TETAP hilang seperti sebelumnya).
        // REGRESI KE-3 (21 Sep 2026, investigasi "Overcorrection") - exclude progress>=100 di atas
        // cuma cek snapshot progressByDate PERSIS di selDate, gak toleransi kasus race auto-geser:
        // keputusan cascade (digeserKe entry LAMA nunjuk ke selDate) ditulis pagi hari, TAPI
        // operator nyelesaiin kode itu SORE/MALAM hari yang SAMA - setelah cascade decision itu
        // tertulis. Entry di selDate masih nyimpen kode itu di komponen[] (gak masuk digeserKe
        // entry INI, cuma numpang lewat dari entry sebelumnya), tapi progressByDate snapshot-nya
        // ke-record di tanggal SEBELUM selDate (hari cascade-nya, bukan hari entry ini "mendarat")
        // - progressHariIni persis di selDate jadi 0, kode ini jatuh di celah antara 2 tanggal,
        // gak muncul di manapun. Dicek live: 164 kandidat historis, 17 di antaranya kasus nyata
        // (contoh: FS.1/CAPACITOR BANK/HOTEL JAMBOOLAND JEMBER, selesai 11 Sep tapi entry-nya
        // "mendarat" di 12 Sep krn kena cascade 10->11->12 - progressByDate cuma punya {"2026-09-
        // 11":100}, bukan "2026-09-12", jadi kehapus dari kedua tanggal).
        // Fix: cek RENTANG snapshot antara carriedOverFrom (eksklusif) sampai selDate (inklusif),
        // bukan cuma persis di selDate - kalau ADA snapshot 100 di rentang leg carry-over INI,
        // beneran selesai dalam leg ini -> tetap tampil. Snapshot dari SEBELUM carriedOverFrom
        // (leg lama yang sudah lewat) TETAP gak dihitung - kasus 14/15 Sep (beneran basi) gak
        // regresi. Diverifikasi: simulasi lama-vs-baru thd 3240 kode-entry live, 3223 identik,
        // 17 beda - SEMUA 17 ke arah benar (dulu hilang -> sekarang tampil), 0 regresi.
        const kodeAktif=(e.komponen||[]).filter((kode:string)=>{
          if(kode.startsWith("__wiring_"))return true; // token, bukan kode BOM - biarin lolos
          if(e.digeserKe?.[kode])return false; // sudah jejak - jangan tampil sebagai tugas aktif
          // (21 Okt 2026, insiden SISWOYO 547 FS.13 STEL) entry asli juga bisa berisi kode yang SUDAH selesai
          // SEBELUM selDate (rebalance Atur Kapasitas lama memindah kode 100% tanpa carriedOverFrom; jadwal
          // multi-hari yang selesai lebih cepat) -> dulu ikut terdistribusi & terbit ulang di HP operator.
          // Kode yang selesai TEPAT di selDate tetap tampil (Done) - helper bersama selesaiSebelumTanggal (B.3).
          if(!e.carriedOverFrom)return !selesaiSebelumTanggal(panelDataUtama?.checklist?.[kode],row.proses,selDate);
          const progress=panelDataUtama?.checklist?.[kode]?.progress?.[row.proses]||0;
          if(progress<100)return true;
          const byDate=panelDataUtama?.checklist?.[kode]?.progressByDate?.[row.proses]||{};
          return Object.entries(byDate).some(([tgl,pct])=>Number(pct)>=100&&tgl>e.carriedOverFrom!&&tgl<=selDate);
        });
        if(kodeAktif.length===0)return; // semua kode di entry ini sisa geseran yang udah Done - gak perlu jadi task
        tasks.push({
          rawId:row.id,woId:row.wo_id||row.woId,panelId:row.panel_id||row.panelId,
          proyek:row.proyek,panel:row.panel,proses:row.proses,
          prioritas:row.prioritas||"Sedang",
          wp:e.wp,komponen:kodeAktif,tanggal:selDate,
          carriedOverFrom:e.carriedOverFrom||null,
          digeserKe:e.digeserKe||null,
        });
      });
      // Tambah busbar tasks dari busbar_schedule
      if(row.proses==="BUSBAR"){
        // (23 Des 2026) kode bertanda tidak dipakai/tidak diperlukan tidak jadi tugas - lib/kodeDikecualikan (tanpa tanda = sama)
        const busbarItems=daftarBusbarAktif(row.busbar_schedule?.[selDate]||[],row.panel_id||row.panelId);
        if(busbarItems.length>0){
          // Cek apakah sudah ada dari renhar (hindari duplikat)
          const alreadyInSchedule=entries.some(e=>e.wp==="BUSBAR");
          if(!alreadyInSchedule){
            tasks.push({
              rawId:row.id,woId:row.wo_id||row.woId,panelId:row.panel_id||row.panelId,
              proyek:row.proyek,panel:row.panel,proses:row.proses,
              prioritas:row.prioritas||"Sedang",
              wp:"BUSBAR",komponen:busbarItems,tanggal:selDate,
              isBusbar:true,
            });
          }
        }
      }
      if(PROSES_ORANG_RAW_GLOBAL.includes(row.proses)){
        const panelIdRow=row.panel_id||row.panelId;
        const panelData=allPanelsFlat.find((p:any)=>p.id===panelIdRow);
        const kodeRealSelDate=new Set<string>(entries.flatMap((e:any)=>e.komponen||[]));
        // Kalau satu kode punya BEBERAPA entry asli (mis. dijadwal ulang manual tanpa lewat
        // pointer digeserKe, jadi entry lama gak ketandai "sudah pindah") - cuma entry PALING
        // BARU per kode yang boleh diproyeksikan maju. Tanpa ini, entry lama & baru bisa
        // dobel-proyeksi ke tanggal yang sama (kode yang sama muncul 2x).
        const latestLiveDateByKode:Record<string,string>={};
        Object.entries(row.schedule||{}).forEach(([ld,ents]:[string,any])=>{
          (ents||[]).forEach((e:any)=>(e.komponen||[]).forEach((kode:string)=>{
            if(kode.startsWith("__wiring_"))return;
            if(!latestLiveDateByKode[kode]||ld>latestLiveDateByKode[kode])latestLiveDateByKode[kode]=ld;
          }));
        });
        Object.entries(row.schedule||{}).forEach(([liveDate,liveEntries]:[string,any])=>{
          if(liveDate===selDate)return;
          (liveEntries||[]).forEach((e:any)=>{
            const kodeLanjut:string[]=[];
            (e.komponen||[]).forEach((kode:string)=>{
              if(kode.startsWith("__wiring_"))return;
              if(e.digeserKe?.[kode])return;
              if(kodeRealSelDate.has(kode))return;
              if(kodeDikecualikan(panelIdRow,row.proses,kode))return; // (A1.2) bertanda / '*' -> tanpa proyeksi lanjutan
              if(latestLiveDateByKode[kode]!==liveDate)return;
              const progress=panelData?.checklist?.[kode]?.progress?.[row.proses]||0;
              if(progress>=100)return;
              const bobot=row.bobot_komponen?.[kode];
              const mendarat=hitungProyeksiWiring(panelIdRow,kode,row.proses,e.wp,liveDate,bobot,wiringHariKerjaMap).some(p=>p.tanggal===selDate);
              if(mendarat)kodeLanjut.push(kode);
            });
            if(kodeLanjut.length>0){
              tasks.push({
                rawId:row.id,woId:row.wo_id||row.woId,panelId:panelIdRow,
                proyek:row.proyek,panel:row.panel,proses:row.proses,
                prioritas:row.prioritas||"Sedang",
                wp:e.wp,komponen:kodeLanjut,tanggal:selDate,
                carriedOverFrom:liveDate,digeserKe:null,
              });
            }
          });
        });
      }
    });
    return tasks;
  },[rawData,selDate,allPanelsFlat,wiringHariKerjaMap,versiDikecualikan]); // versiDikecualikan (A1.1): tanda "tidak diperlukan" berubah -> hitung ulang

  // Section terpisah, gak lewat renhar/allTasks sama sekali: baca raw_schedule langsung buat
  // NAMEPLATE/YELLOWMARK (penanda "dijadwalkan hari ini"), digabung sama progress LIVE dari
  // panels.nameplate_progress/yellowmark_progress (sistem yang sudah ada, lihat NameplateView
  // di Vista Pekerja) - biar planner tahu siapa lagi kerjakan apa tanpa perlu alur Rilis/Tarik.
  const npYmMarked=useMemo(()=>{
    const items:any[]=[];
    rawData.forEach((row:any)=>{
      if(row.proses!=="NAMEPLATE"&&row.proses!=="YELLOWMARK")return;
      const entries=row.schedule?.[selDate]||[];
      if(entries.length===0)return;
      const panel=allPanelsFlat.find((p:any)=>p.id===(row.panel_id||row.panelId));
      if(!panel)return;
      items.push({rawId:row.id,proses:row.proses,panel});
    });
    return items;
  },[rawData,selDate,allPanelsFlat]);
  const fmtRelatif=(iso:string)=>{
    if(!iso)return"";
    const menit=Math.floor((Date.now()-new Date(iso).getTime())/60000);
    if(menit<1)return"baru saja";
    if(menit<60)return`${menit} menit lalu`;
    const jam=Math.floor(menit/60);
    if(jam<24)return`${jam} jam lalu`;
    return`${Math.floor(jam/24)} hari lalu`;
  };

  // JEJAK PENGERJAAN (23 Okt 2026): riwayat per hari di bawah kolom Operator - SEMUA timer panel yang tampil (satu muat,
  // polling 5 mnt, hooks/useJejakPengerjaan) + checkpoint yang SUDAH dimuat (checkpointOperatorData, utk label "dicatat:").
  const panelIdsJejak=useMemo(()=>allTasks.map((t:any)=>t.panelId),[allTasks]);
  const idxJejakTimer=useJejakPengerjaan(supabase,panelIdsJejak);
  const idxJejakCp=useMemo(()=>{const m=new Map<string,any[]>();checkpointOperatorData.forEach((c:any)=>{const k=kunciJejak(c.panel_id,c.kode_komponen,c.proses);const a=m.get(k);if(a)a.push(c);else m.set(k,[c]);});return m;},[checkpointOperatorData]);

  const filteredTasks=selProses==="ALL"?allTasks:allTasks.filter(t=>t.proses===selProses);

  // Opsi filter kolom header (29 Sep 2026) - dari baris yang lagi ditampilkan (tanggal + tab proses
  // terpilih), BERTINGKAT: Nama Panel ikut menyempit ke Proyek yang dicentang, Komponen ikut Proyek
  // & Panel. Nilai yang SUDAH dicentang tapi gak ada di data tanggal ini tetap dimunculkan (filter
  // bertahan lintas tanggal - harus tetap bisa dilepas). Status = 6 kategori TETAP.
  const barisOpsiFilter=(()=>{
    const rows:{proyek:string;panel:string;komponen:string|null}[]=[];
    const semuaPanel=woData.flatMap((w:any)=>w.panels||[]);
    filteredTasks.forEach((t:any)=>{
      const panelData=semuaPanel.find((p:any)=>p.id===t.panelId);
      (t.komponen||[]).filter((k:string)=>!k.startsWith("__wiring_")).forEach((k:string)=>{
        rows.push({proyek:t.proyek||"",panel:t.panel||"",komponen:labelKomponenHarian(panelData,k)});
      });
    });
    npYmMarked.filter((t:any)=>selProses==="ALL"||t.proses===selProses).forEach((t:any)=>{
      rows.push({proyek:t.panel?._wo?.proyek||"",panel:t.panel?.nama||"",komponen:null});
    });
    return rows;
  })();
  const opsiKolomFilter=(k:KolomFilterKey):{value:string;label:string}[]=>{
    if(k==="status")return KATEGORI_STATUS_HARIAN.map(s=>({value:s.key,label:s.label}));
    const cocok=barisOpsiFilter.filter(r=>
      (k==="proyek"||kolomFilter.proyek.length===0||kolomFilter.proyek.includes(r.proyek))&&
      (k!=="komponen"||kolomFilter.panel.length===0||kolomFilter.panel.includes(r.panel)));
    const nilai=cocok.map(r=>r[k]).filter((v):v is string=>!!v);
    return [...new Set([...nilai,...kolomFilter[k]])].sort((a,b)=>a.localeCompare(b,"id",{numeric:true})).map(v=>({value:v,label:v}));
  };
  // Popover posisi fixed - tutup kalau halaman/tabel di-scroll (posisinya gak ikut gerak).
  // BUG FIX (29 Sep 2026, dilaporkan user) - listener capture di window ikut nangkep scroll DAFTAR
  // popover itu sendiri (daftar Komponen bisa ribuan px, wajib di-scroll) -> popover langsung
  // hilang pas mau milih. Scroll yang asalnya dari DALAM popover diabaikan.
  const popoverFilterRef=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    if(!kolomFilterBuka)return;
    const tutupKalauScrollLuar=(e:Event)=>{
      const el=popoverFilterRef.current;
      if(el&&e.target instanceof Node&&el.contains(e.target))return;
      setKolomFilterBuka(null);
    };
    const tutup=()=>setKolomFilterBuka(null);
    window.addEventListener("scroll",tutupKalauScrollLuar,{capture:true,passive:true});
    window.addEventListener("resize",tutup);
    return()=>{window.removeEventListener("scroll",tutupKalauScrollLuar,{capture:true});window.removeEventListener("resize",tutup);};
  },[kolomFilterBuka]);
  const ikonFilter=(label:string,k:KolomFilterKey)=>(
    <HeaderFilterIkon label={label} kolom={k} jumlahAktif={kolomFilter[k].length}
      terbuka={kolomFilterBuka?.kolom===k} onBuka={setKolomFilterBuka}/>
  );
  const byProses=useMemo(()=>{
    // Urutkan Tinggi->Sedang->Rendah (PRIORITAS di panelTypes.ts sudah dalam urutan itu, dipakai
    // sebagai rank - bukan alfabetis) SEBELUM dikelompokkan per proses, berlaku otomatis di semua
    // tab (BENDING/POTONG/dst pakai blok render yang sama, lihat ALL_PROSES.filter(byProses) di
    // bawah) dan tetap ikut kena filter status (statusFilter cuma nge-skip baris pas render, gak
    // pernah ngacak urutan tasks). Urutan sekunder (prioritas sama) TETAP urutan asal - tiebreak
    // pakai index eksplisit, gak ngandelin asumsi stabilitas Array.sort.
    const prioRank=(p:string)=>{const i=PRIORITAS.indexOf(p);return i===-1?PRIORITAS.length:i;};
    const sorted=filteredTasks
      .map((t,i)=>({t,i}))
      .sort((a,b)=>prioRank(a.t.prioritas)-prioRank(b.t.prioritas)||a.i-b.i)
      .map(x=>x.t);
    const map={};
    sorted.forEach(t=>{if(!map[t.proses])map[t.proses]=[];map[t.proses].push(t);});
    return map;
  },[filteredTasks]);
  const taskCountByDay=useMemo(()=>{
    const map={};
    // (A1.2) entri yang seluruh kodenya bertanda tidak diperlukan / '*' tidak dihitung (tanpa tanda = hitungan lama persis)
    void versiDikecualikan; // pemicu hitung ulang (A1.2) - tanda dibaca lewat peta global
    days.forEach(d=>{let count=0;rawData.forEach(row=>{const e=saringEntriDikecualikan(row.schedule?.[d]||[],row.panel_id||row.panelId,row.proses);count+=e.length;});map[d]=count;});
    return map;
  },[days,rawData,versiDikecualikan]);
  // String(...) di raw_id - Supabase Realtime kadang ngirim kolom integer/bigint sebagai STRING
  // di payload event (beda dari fetch normal yang balikin number) - kalau row ini kena update
  // via realtime, r.raw_id bisa jadi "123" padahal task.rawId tetap number 123, bikin === gagal
  // diam2 dan getRenharEntry balik undefined - PERSIS gejala "udah rilis di DB tapi kelihatan
  // Belum Dirilis di layar" tanpa data-nya beneran berubah.
  const getRenharEntry=(task)=>renhar.find(r=>String(r.raw_id||r.rawId)===String(task.rawId)&&r.wp===task.wp&&r.tanggal===task.tanggal);
  // withRenharQueue sekarang dibagi dari App.tsx (lihat komentar di sana) - Rencana Harian &
  // Raw Schedule pakai queue yang SAMA, bukan masing2 punya sendiri, biar tulisan lintas-tab
  // yang mounted bareng tetap terserialisasi.
  const openAssign=(task)=>{
    const divisi=Object.entries(DIVISI_PROSES).find(([,ps])=>ps.includes(task.proses))?.[0]||"mekanik";
    const existing=getRenharEntry(task);
    setSelPekerja(existing?.pekerja||[]);
    setAssignModal({task,divisi,existing:existing||null,isExisting:!!existing});
  };

  // Kunci per (raw_id+wp+tanggal+kode) selagi toggle-nya masih diproses - klik susulan yang
  // masuk SEBELUM request pertama kelar diabaikan, bukan diantre. Ini nutup 2 masalah:
  // 1. Klik ganda/cepat (dobel-tap) yang kena tombol yang BARU SAJA berubah label (Rilis <->
  //    Tarik) gara2 optimistic update instan - sebelumnya klik kedua ini kebaca sebagai
  //    "batalkan rilis yang barusan berhasil", padahal user cuma mau klik sekali.
  // 2. Keputusan ADD/REMOVE sekarang selalu dari `existing.komponen_released` yang di-fetch
  //    FRESH di dalam withRenharQueue - bukan dari status `sudahRelease` yang dibekukan pas
  //    render/klik terjadi (itu bisa basi kalau ada request lain yang lebih dulu selesai).
  // Investigasi lanjutan (cek activity_log) nemuin akar masalah SEBENARNYA: bukan bug data,
  // tapi klik BERULANG di tombol yang sama (2-3 detik berselang - di luar jangkauan lock di
  // atas yang cuma nahan klik dalam hitungan milidetik) - user gak yakin klik pertama masuk
  // (gak ada konfirmasi visual jelas) jadi klik lagi, dan klik ke-2/3 itu kena tombol yang
  // SUDAH berubah jadi "Tarik" - toggle-nya sendiri sudah benar tiap kali, tapi jumlah klik
  // ganjil bikin hasil akhir kebalikan dari klik pertama. Fix: toast konfirmasi instan tiap
  // berhasil (biar gak ada dorongan klik ulang) + konfirmasi wajib sebelum "Tarik" (aksi yang
  // lebih "mahal" kalau ke-klik gak sengaja) - "Rilis" tetap satu klik langsung, gak diperlambat.
  const [pendingRelease,setPendingRelease]=useState<Set<string>>(new Set());
  const [toast,setToast]=useState<string|null>(null);
  const toastTimerRef=useRef<any>(null);
  const showToast=(msg:string)=>{
    setToast(msg);
    if(toastTimerRef.current)clearTimeout(toastTimerRef.current);
    toastTimerRef.current=setTimeout(()=>setToast(null),2500);
  };

  // Auto-geser sekarang trigger MANUAL (cron dinonaktifkan) - tombol kecil di baris navigasi
  // tanggal (bukan banner) yang nge-cek lewat dry-run preview apa ada hari ketinggalan belum
  // "ditarik". Realtime listen ke auto_geser_runs juga - kalau admin lain di tab lain udah klik
  // duluan, tombol ini ikut ilang tanpa perlu refresh manual.
  const [catchupInfo,setCatchupInfo]=useState<{hariMulai:string,jumlahKomponenTotal:number}|null>(null);
  const [catchupLoading,setCatchupLoading]=useState(false);
  const cekCatchup=async()=>{
    try{
      const res=await fetch(supabaseUrl+"/functions/v1/auto-geser-harian?dryRun=1",{
        method:"POST",headers:{"Authorization":"Bearer "+supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify({dryRun:true}),
      });
      const d=await res.json();
      if(d?.success&&d.jumlahKomponenTotal>0){
        setCatchupInfo({hariMulai:d.hariMulai,jumlahKomponenTotal:d.jumlahKomponenTotal});
      } else {
        setCatchupInfo(null);
      }
    }catch{ /* gagal cek diam-diam - tombol cuma gak muncul, gak ganggu tampilan lain */ }
  };
  useEffect(()=>{
    cekCatchup();
    const ch=supabase.channel("realtime-auto-geser-runs-rencana")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"auto_geser_runs"},()=>cekCatchup())
      .subscribe();
    return()=>{supabase.removeChannel(ch);};
  },[]);
  const tarikKeHariIni=async()=>{
    if(catchupLoading)return;
    setCatchupLoading(true);
    try{
      const uname=user?.name||user?.nama||"Admin";
      const res=await fetch(supabaseUrl+"/functions/v1/auto-geser-harian",{
        method:"POST",headers:{"Authorization":"Bearer "+supabaseAnonKey,"Content-Type":"application/json"},body:JSON.stringify({triggeredBy:uname}),
      });
      const d=await res.json();
      if(d?.success){
        if(d.jumlahKomponenTotal>0){
          const bagianDidorong=d.komponenDidorongTotal>0?`, ↪️ ${d.komponenDidorongTotal} didorong ke tanggal lain (kapasitas penuh)`:"";
          showToast(`✅ ${d.komponenLangsungTotal} komponen berhasil ditarik${bagianDidorong}`);
        } else {
          showToast("✅ Sudah ditarik, gak ada yang perlu digeser");
        }
        // BUG FIX (5 Sep 2026) - overbookWarnings dari edge function (mis. kapasitas WIRING
        // belum dikonfigurasi buat hari target, jadi sejumlah unit SENGAJA gak ikut ditarik -
        // rule no-displacement biar gak keulang insiden "loncat jauh" versi lama auto-geser)
        // dulu cuma kebaca dari activity_log lewat query manual - gak pernah ditunjukkin ke
        // admin yang mengklik tombol ini, jadi toast sukses di atas bikin kesannya semua beres
        // padahal ada komponen yang ketinggalan tanpa disadari. Sekarang tampil eksplisit lewat
        // alert (bukan toast biasa yang keburu hilang 2.5 detik) - ini butuh tindakan manual
        // (isi kapasitas kerja), jadi gak boleh kelewat.
        if(d.overbookWarnings&&d.overbookWarnings.length>0){
          alert("⚠️ PERLU REVIEW MANUAL - sebagian komponen TIDAK ikut ditarik:\n\n"+d.overbookWarnings.join("\n\n"));
        }
        setCatchupInfo(null);
        await refetchRaw?.();
      } else {
        alert("Gagal tarik: "+(d?.error||"unknown error"));
      }
    }catch(err:any){
      alert("Gagal tarik: "+(err?.message||String(err)));
    }
    setCatchupLoading(false);
  };
  const toggleReleaseKomponen=async(task:any,kode:string,namaTampil:string,kemungkinanSudahRelease:boolean)=>{
    const key=`${task.rawId}_${task.wp}_${task.tanggal}_${kode}`;
    if(pendingRelease.has(key))return;
    // Konfirmasi cuma buat aksi "Tarik" (batalkan rilis) - dipakai heuristik dari status render
    // terakhir (bisa sedikit basi, gak masalah karena keputusan ADD/REMOVE final tetap dari data
    // fresh di bawah - ini cuma buat nentuin perlu nanya "yakin?" atau enggak).
    if(kemungkinanSudahRelease){
      if(!window.confirm(`Batalkan rilis "${namaTampil}"? Operator gak akan bisa lihat/kerjakan lagi sampai dirilis ulang.`))return;
      // (29 Okt 2026, keputusan user) Tarik kini benar-benar menghilangkan kartu dari HP -> DITOLAK selama timer kode
      // itu berjalan (kalau tidak, operator tidak bisa menghentikan timer dari kartunya). Gagal memeriksa = ditolak juga.
      const{temuan,error}=await cekTimerBerjalan([{panelId:task.panelId,proses:task.proses,tanggal:task.tanggal,kode:[kode]}],namaPekerjaById);
      if(error){console.error(`[Tarik ${kode} raw ${task.rawId}] gagal memeriksa timer:`,error);alert(`Tidak bisa memeriksa timer yang sedang berjalan (${error?.message||error}).

Tarik "${namaTampil}" dibatalkan - coba lagi.`);return;}
      if(temuan.length){alert(`Tarik "${namaTampil}" ditolak: sedang dikerjakan ${[...new Set(temuan.flatMap(t=>t.pekerja))].join(", ")} (timer berjalan).

Minta operator menekan Selesai dulu, lalu Tarik lagi.`);return;}
    }
    setPendingRelease(prev=>new Set(prev).add(key));
    try{
      const divisi=Object.entries(DIVISI_PROSES).find(([,ps])=>(ps as string[]).includes(task.proses))?.[0]||"mekanik";
      await withRenharQueue(task,async(existing)=>{
        if(existing){
          // IDEMPOTEN: tentukan hasil akhir dari NIAT klik (kemungkinanSudahRelease -> mau
          // Tarik; sebaliknya -> mau Rilis), BUKAN dari toggle buta berdasarkan fresh-fetch.
          // Kalau state lokal sempat basi (gak sinkron sama DB), klik Rilis SELALU berakhir
          // released, klik Tarik SELALU berakhir tidak-released - gak pernah kebalik lagi.
          const mauRilis=!kemungkinanSudahRelease;
          const{komponen:komponenBaru,komponen_released:releasedBaru}=releaseKomponenToRenhar(existing,[kode],mauRilis?"rilis":"tarik");
          // (8 Okt 2026) Hasil update dicek - dulu gagal pun tetap toast "✅ berhasil dirilis".
          const upd=await updateRenhar(existing.id,{komponen:komponenBaru,komponen_released:releasedBaru});
          if(!upd?.success)throw Object.assign(new Error(upd?.error||"Gagal menyimpan rencana harian"),{code:(upd as any)?.code});
          markRenharDirty(existing.id);
          setRenhar((prev:any)=>prev.some((r:any)=>r.id===existing.id)?prev.map((r:any)=>r.id===existing.id?{...r,komponen:komponenBaru,komponen_released:releasedBaru}:r):[...prev,{...existing,komponen:komponenBaru,komponen_released:releasedBaru}]);
          showToast(mauRilis?`✅ "${namaTampil}" berhasil dirilis`:`↩️ "${namaTampil}" dibatalkan rilisnya`);
        } else {
          const result=await createRenhar({
            raw_id:task.rawId,wo_id:task.woId,panel_id:task.panelId,
            proyek:task.proyek,panel:task.panel,proses:task.proses,
            // (29 Okt 2026) renhar baru hanya berisi kode yang dirilis - dulu semua kode WP ikut tampil di HP.
            prioritas:task.prioritas||"Sedang",wp:task.wp,...isiRenharDirilis([kode]),
            tanggal:task.tanggal,divisi,pekerja:[],
          });
          if(!(result?.success&&result.data))throw Object.assign(new Error(result?.error||"Gagal membuat renhar"),{code:(result as any)?.code});
          markRenharDirty(result.data.id);
          setRenhar((prev:any)=>prev.some((r:any)=>r.id===result.data.id)?prev:[...prev,result.data]);
          showToast(`✅ "${namaTampil}" berhasil dirilis`);
        }
      });
    } catch(err:any){
      // (8 Okt 2026) Dulu tanpa catch - gagal = error tak tertangani, user gak dikasih tahu.
      console.error(`[Rilis/Tarik ${kode} raw ${task.rawId} ${task.wp} ${task.tanggal}] gagal:`,err);
      alert(pesanGagalRenhar(kemungkinanSudahRelease?`batalkan rilis "${namaTampil}"`:`rilis "${namaTampil}"`,err));
    } finally {
      setPendingRelease(prev=>{const n=new Set(prev);n.delete(key);return n;});
    }
  };
  const confirmDistribute=async()=>{
    if(!assignModal)return;
    const{task,divisi}=assignModal;
    // (8 Okt 2026) Gagal -> pesan jujur, modal TETAP terbuka (pilihan operator gak hilang, bisa
    // langsung dicoba lagi), log aktivitas cuma ditulis kalau benar-benar tersimpan.
    try{
    await withRenharQueue(task,async(existing)=>{
      if(existing){
        const upd=await updateRenhar(existing.id,{pekerja:selPekerja});
        if(!upd?.success)throw Object.assign(new Error(upd?.error||"Gagal menyimpan rencana harian"),{code:(upd as any)?.code});
        markRenharDirty(existing.id);
        setRenhar(prev=>prev.some(r=>r.id===existing.id)?prev.map(r=>r.id===existing.id?{...r,pekerja:selPekerja}:r):[...prev,{...existing,pekerja:selPekerja}]);
      } else {
        const result=await createRenhar({
          raw_id:task.rawId,wo_id:task.woId,panel_id:task.panelId,
          proyek:task.proyek,panel:task.panel,proses:task.proses,
          // (29 Okt 2026) pilih operator sebelum rilis = rilis semua kode WP (tampil di HP spt dulu, kini tercatat dirilis).
          prioritas:task.prioritas||"Sedang",wp:task.wp,...isiRenharDirilis(task.komponen||[]),
          tanggal:task.tanggal,divisi,pekerja:selPekerja,
        });
        if(!(result?.success&&result.data))throw Object.assign(new Error(result?.error||"Gagal membuat renhar"),{code:(result as any)?.code});
        markRenharDirty(result.data.id);
        setRenhar(prev=>prev.some(r=>r.id===result.data.id)?prev:[...prev,result.data]);
      }
    });
    }catch(err:any){
      console.error(`[Distribusi raw ${task.rawId} ${task.wp} ${task.tanggal}] gagal:`,err);
      alert(pesanGagalRenhar(`distribusi operator ${task.proses} - ${task.panel}`,err));
      return;
    }
    if(log) await log("DISTRIBUSI RENHAR","Distribusi operator proses "+task.proses+" - "+task.panel+" ("+task.tanggal+")","renhar",{module:"rencana",action_type:"distribute",proyek:task.proyek||"",panel:task.panel||"",wo_number:task.woId?.toString()||"",halaman:"Rencana Harian"});
    setAssignModal(null);setSelPekerja([]);
  };
  // (8 Okt 2026) Dulu 1 task gagal = seluruh loop berhenti diam-diam (error tak tertangani, sisa
  // task gak dirilis, user gak tahu). Sekarang tiap task berdiri sendiri, ringkasan di akhir.
  const distributeAll=async()=>{
    const gagal:string[]=[];
    let sukses=0,sudahSebelumnya=0;
    for(const task of filteredTasks){
      const divisi=Object.entries(DIVISI_PROSES).find(([,ps])=>ps.includes(task.proses))?.[0]||"mekanik";
      const allKode=task.komponen||[];
      let tidakBerubah=false;
      try{
      await withRenharQueue(task,async(existing)=>{
        if(existing){
          const releasedLamaLen=(existing.komponen_released||[]).length;
          const komponenLamaLen=(existing.komponen||[]).length;
          const{komponen:komponenBaru,komponen_released:releasedBaru}=releaseKomponenToRenhar(existing,allKode,"rilis");
          if(releasedBaru.length===releasedLamaLen&&komponenBaru.length===komponenLamaLen){tidakBerubah=true;return;}
          const upd=await updateRenhar(existing.id,{komponen:komponenBaru,komponen_released:releasedBaru});
          if(!upd?.success)throw Object.assign(new Error(upd?.error||"Gagal menyimpan rencana harian"),{code:(upd as any)?.code});
          markRenharDirty(existing.id);
          setRenhar(prev=>prev.some(r=>r.id===existing.id)?prev.map(r=>r.id===existing.id?{...r,komponen:komponenBaru,komponen_released:releasedBaru}:r):[...prev,{...existing,komponen:komponenBaru,komponen_released:releasedBaru}]);
        } else {
          const result=await createRenhar({
            raw_id:task.rawId,wo_id:task.woId,panel_id:task.panelId,
            proyek:task.proyek,panel:task.panel,proses:task.proses,
            prioritas:task.prioritas||"Sedang",wp:task.wp,...isiRenharDirilis(allKode),
            tanggal:task.tanggal,divisi,pekerja:[],
          });
          if(!(result?.success&&result.data))throw Object.assign(new Error(result?.error||"Gagal membuat renhar"),{code:(result as any)?.code});
          markRenharDirty(result.data.id);
          setRenhar(prev=>prev.some(r=>r.id===result.data.id)?prev:[...prev,result.data]);
        }
      });
      if(tidakBerubah)sudahSebelumnya++;else sukses++;
      }catch(err:any){
        console.error(`[Rilis Semua raw ${task.rawId} ${task.wp} ${task.tanggal}] gagal:`,err);
        gagal.push(`${task.proses} - ${task.panel} ${task.wp} (${String(err?.message||err).slice(0,80)})`);
      }
    }
    if(gagal.length>0){
      alert(`Rilis Semua: ${sukses} berhasil dirilis, ${sudahSebelumnya} sudah dirilis sebelumnya, ${gagal.length} GAGAL (koneksi/server) - klik Rilis Semua lagi untuk mencoba ulang yang gagal:\n\n${gagal.slice(0,15).join("\n")}${gagal.length>15?`\n... dan ${gagal.length-15} lainnya`:""}`);
    }
  };
  const isDist=(task)=>!!getRenharEntry(task);
  const countKomponen=(list)=>list.reduce((s,t)=>s+(t.komponen||[]).filter(k=>!k.startsWith("__wiring_")).length,0);
  const countReleased=(list)=>list.reduce((s,t)=>{
    const rh=getRenharEntry(t);
    const released=rh?.komponen_released||[];
    return s+(t.komponen||[]).filter(k=>!k.startsWith("__wiring_")).filter(k=>released.includes(k)).length;
  },0);
  const distCount=countReleased(filteredTasks);
  const totalKompFiltered=countKomponen(filteredTasks);
  const allDist=totalKompFiltered>0&&distCount===totalKompFiltered;
  return(
    <div className="fi rhm vkb-rh">
      {toast&&(
        <div style={{position:"fixed",bottom:24,left:"50%",transform:"translateX(-50%)",zIndex:9999,
          background:"#1e293b",color:"#fff",padding:"10px 20px",borderRadius:10,fontSize:13,fontWeight:600,
          boxShadow:"0 8px 24px #00000040",pointerEvents:"none"}}>
          {toast}
        </div>
      )}
      <Card style={{marginBottom:10,padding:"10px 14px"}}>
        <div className="rhm-nav" style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
          <Btn outline color="#2563eb" style={{padding:"5px 12px",fontSize:12}} onClick={()=>setWeekStart(addDays(weekStart,-7))}>{"◀"}</Btn>
          <button className="vkb-l-putih vkb-g vkb-x-2" onClick={()=>{setWeekStart(TODAY);setSelDate(TODAY);}} style={{padding:"5px 12px",borderRadius:8,border:"1px solid #e2e8f0",background:"#f8fafc",fontSize:11,fontWeight:700,color:"#64748b",cursor:"pointer"}}>Hari Ini</button>
          <Btn outline color="#2563eb" style={{padding:"5px 12px",fontSize:12}} onClick={()=>setWeekStart(addDays(weekStart,7))}>{"▶"}</Btn>
          <span className="vkb-x-1" style={{fontSize:13,fontWeight:700,color:"#1e293b",marginLeft:4}}>{fmtShort(weekStart)} — {fmtShort(addDays(weekStart,6))}</span>
          {catchupInfo&&(
            <Btn color="#d97706" disabled={catchupLoading} onClick={tarikKeHariIni}
              title={"Ada "+catchupInfo.jumlahKomponenTotal+" komponen belum selesai dari "+fmtShort(catchupInfo.hariMulai)+", belum ditarik ke hari ini - auto-geser sekarang manual, gak jalan otomatis lagi."}
              style={{fontSize:11,padding:"5px 12px",marginLeft:"auto"}}>
              {catchupLoading?"⏳ Memproses...":`↪️ Tarik dari ${fmtShort(catchupInfo.hariMulai)} (${catchupInfo.jumlahKomponenTotal})`}
            </Btn>
          )}
        </div>
        <div className="rhm-hari" style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:6}}>
          {days.map(d=>{
            const isSel=d===selDate;const isToday=d===TODAY;const cnt=taskCountByDay[d]||0;
            return(
              <button key={d} className={isSel?undefined:isToday?"vkb-l-biru":"vkb-l-putih vkb-g"} onClick={()=>setSelDate(d)}
                style={{padding:"8px 4px",borderRadius:10,border:`2px solid ${isSel?"#2563eb":isToday?"#93c5fd":"#e2e8f0"}`,
                  background:isSel?"#2563eb":isToday?"#eff6ff":"#fff",cursor:"pointer",textAlign:"center",transition:"all .15s"}}>
                <div className={!isSel&&isToday?"vkb-x-biru":undefined} style={{fontSize:10,fontWeight:600,color:isSel?"#fff":isToday?"#2563eb":"#94a3b8",marginBottom:2}}>{getDayLabel(d).split(" ")[0]}</div>
                <div className={isSel?undefined:isToday?"vkb-x-biru":"vkb-x-1"} style={{fontSize:14,fontWeight:800,color:isSel?"#fff":isToday?"#1d4ed8":"#1e293b"}}>{getDayLabel(d).split(" ")[1]||d.slice(8)}</div>
                {cnt>0&&<div style={{marginTop:4,background:isSel?"#ffffff33":"#2563eb",borderRadius:20,padding:"1px 6px",fontSize:9,fontWeight:700,color:"#fff",display:"inline-block"}}>{cnt}</div>}
              </button>
            );
          })}
        </div>
      </Card>
      <div className="rhm-kepala" style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap",alignItems:"center"}}>
        <div className="vkb-x-1" style={{fontWeight:800,fontSize:15,color:"#1e293b"}}>📅 {fmtDateFull(selDate)}</div>
        <div style={{marginLeft:"auto",display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          {totalKompFiltered>0&&<span className="vkb-x-2" style={{fontSize:12,color:"#64748b"}}>{distCount}/{totalKompFiltered} dirilis</span>}
          {!allDist&&totalKompFiltered>0&&<Btn color="#16a34a" style={{fontSize:12,padding:"6px 16px"}} onClick={distributeAll}>📤 Rilis Semua</Btn>}
          {allDist&&totalKompFiltered>0&&<span className="vkb-l-hijau vkb-x-hijau" style={{background:"#f0fdf4",border:"1px solid #bbf7d0",color:"#16a34a",borderRadius:20,padding:"4px 14px",fontSize:12,fontWeight:700}}>✅ Semua Dirilis</span>}
        </div>
      </div>
      <div className="rhm-chip" style={{display:"flex",gap:5,marginBottom:14,flexWrap:"wrap"}}>
        <button className={selProses==="ALL"?undefined:"vkb-l-putih vkb-g vkb-x-2"} onClick={()=>setSelProses("ALL")} style={{padding:"4px 14px",borderRadius:20,border:`1.5px solid ${selProses==="ALL"?"#1d4ed8":"#e2e8f0"}`,background:selProses==="ALL"?"#1d4ed8":"#fff",color:selProses==="ALL"?"#fff":"#64748b",cursor:"pointer",fontSize:11,fontWeight:700}}>Semua ({allTasks.length+npYmMarked.length})</button>
        {ALL_PROSES.filter(pr=>allTasks.some(t=>t.proses===pr)).map(pr=>{
          const pc=PROSES_COLOR[pr]||"#64748b";const cnt=allTasks.filter(t=>t.proses===pr).length;const isSel=selProses===pr;
          return(<button key={pr} className={isSel?undefined:"vkb-l-putih vkb-g vkb-x-2"} onClick={()=>setSelProses(isSel?"ALL":pr)} style={{padding:"4px 14px",borderRadius:20,border:`1.5px solid ${isSel?pc:"#e2e8f0"}`,background:isSel?pc+"18":"#fff",color:isSel?pc:"#64748b",cursor:"pointer",fontSize:11,fontWeight:700}}>{pr} ({cnt})</button>);
        })}
        {["NAMEPLATE","YELLOWMARK"].filter(pr=>npYmMarked.some((t:any)=>t.proses===pr)).map(pr=>{
          const pc=PROSES_COLOR[pr]||"#64748b";const cnt=npYmMarked.filter((t:any)=>t.proses===pr).length;const isSel=selProses===pr;
          return(<button key={pr} className={isSel?undefined:"vkb-l-putih vkb-g vkb-x-2"} onClick={()=>setSelProses(isSel?"ALL":pr)} style={{padding:"4px 14px",borderRadius:20,border:`1.5px solid ${isSel?pc:"#e2e8f0"}`,background:isSel?pc+"18":"#fff",color:isSel?pc:"#64748b",cursor:"pointer",fontSize:11,fontWeight:700}}>{pr} ({cnt})</button>);
        })}
      </div>
      {/* Filter status pipeline (NOT YET/TO DO/IN PROGRESS/DONE) - cuma berlaku ke tabel proses
          yang masuk rantai ALL_PROSES (NAMEPLATE/YELLOWMARK gak punya kolom ini sama sekali). */}
      <div className="rhm-chip" style={{display:"flex",gap:5,marginBottom:14,flexWrap:"wrap"}}>
        {(["ALL","NOT YET","TO DO","IN PROGRESS","DONE"] as const).map(s=>{
          const sc=s==="ALL"?"#475569":STATUS_PIPELINE_STYLE[s].color;
          const isSel=statusFilter===s;
          return(
            <button key={s} className={!isSel?"vkb-l-putih vkb-g vkb-x-2":s==="ALL"?"vkb-x-3":"vkb-xp-"+KELAS_KACA_PIPELINE[s]} onClick={()=>setStatusFilter(isSel?"ALL":s)}
              style={{padding:"4px 14px",borderRadius:20,border:`1.5px solid ${isSel?sc:"#e2e8f0"}`,background:isSel?sc+"18":"#fff",color:isSel?sc:"#64748b",cursor:"pointer",fontSize:11,fontWeight:700}}>
              {s==="ALL"?"Semua Status":STATUS_PIPELINE_LABEL[s]}
            </button>
          );
        })}
        {jumlahKolomFilterAktif>0&&(
          <span className="vkb-x-biru" style={{display:"inline-flex",alignItems:"center",gap:6,marginLeft:6,fontSize:11,color:"#0369a1",fontWeight:700}}>
            <i className="ti ti-filter" style={{fontSize:12}}/>
            {jumlahKolomFilterAktif} filter kolom aktif
            <button className="vkb-x-merah" onClick={()=>{setKolomFilter(KOLOM_FILTER_KOSONG);setKolomFilterBuka(null);}}
              style={{border:"none",background:"none",color:"#dc2626",fontWeight:700,fontSize:11,cursor:"pointer",padding:0,textDecoration:"underline"}}>
              Reset semua
            </button>
          </span>
        )}
      </div>
      {filteredTasks.length===0&&npYmMarked.filter((t:any)=>selProses==="ALL"||t.proses===selProses).length===0&&(
        <div style={{textAlign:"center",padding:"60px 20px",color:"#94a3b8"}}>
          <div style={{fontSize:40,marginBottom:12}}>📭</div>
          <div style={{fontSize:14,fontWeight:600}}>Tidak ada pekerjaan pada tanggal ini</div>
          <div style={{fontSize:12,marginTop:4}}>Tambahkan jadwal di Raw Schedule terlebih dahulu</div>
        </div>
      )}
      {ALL_PROSES.filter(proses=>byProses[proses]).map(proses=>{
        const tasks=byProses[proses]||[];
        const pc=PROSES_COLOR[proses]||"#64748b";
        const divisiKey=Object.entries(DIVISI_PROSES).find(([,ps])=>ps.includes(proses))?.[0];
        const dc=divisiKey?DIVISI_CONFIG[divisiKey]:null;
        const distTasks=countReleased(tasks);
        const totalTasksKomp=countKomponen(tasks);
        const thS={background:"#1e3a8a",color:"#fff",padding:"6px 8px",fontWeight:700,fontSize:10,whiteSpace:"nowrap" as const,textAlign:"left" as const,position:"sticky" as const,top:0,borderRight:"1px solid #ffffff18"};
        return(
          <div key={proses} className="vkb-rh-kartu" style={{marginBottom:20}}>
            <div className="rhm-judul" style={{background:pc,borderRadius:"7px 7px 0 0",padding:"7px 14px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <span style={{fontWeight:900,fontSize:15,color:"#fff"}}>{proses}</span>
                {dc&&<span style={{background:"#ffffff25",color:"#fff",borderRadius:20,padding:"2px 10px",fontSize:11,fontWeight:700}}>{dc.icon} {dc.label}</span>}
                {tasks.length>0&&<span style={{background:"#ffffff25",color:"#fff",borderRadius:20,padding:"2px 10px",fontSize:11,fontWeight:700}}>{tasks.length} tugas</span>}
              </div>
              {tasks.length>0&&<span style={{fontSize:11,color:"#ffffff99",fontWeight:600}}>{distTasks}/{totalTasksKomp} dirilis</span>}
            </div>
            {tasks.length>0&&(
            <div className="rhm-bungkus vkb-kaca-rh" style={{overflowX:"auto",border:"1px solid #e2e8f0",borderTop:"none",borderRadius:"0 0 10px 10px"}}>
              <table className="rhm-t rhm-t11" style={{width:"100%",borderCollapse:"collapse",fontSize:12,tableLayout:"fixed"}}>
                <thead>
                  <tr>
                    <th style={{...thS,width:40,textAlign:"center"}}>No</th>
                    <th style={{...thS,width:130}}>{ikonFilter("Proyek","proyek")}</th>
                    <th style={{...thS,width:200}}>{ikonFilter("Nama Panel","panel")}</th>
                    <th style={{...thS,width:60,textAlign:"center"}}>WP</th>
                    <th style={{...thS,width:80,textAlign:"center"}}>Prioritas</th>
                    <th style={{...thS,width:250}}>{ikonFilter("Komponen","komponen")}</th>
                    <th style={{...thS,width:70,textAlign:"center"}}>QTY</th>
                    <th style={{...thS,width:160}}>Operator</th>
                    <th style={{...thS,width:110,textAlign:"center"}}>{ikonFilter("Status","status")}</th>
                    <th style={{...thS,width:110,textAlign:"center"}}>Status Pipeline</th>
                    <th style={{...thS,width:120,textAlign:"center"}}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {(()=>{
                  const renderedRows=tasks.flatMap((t,ti)=>{
                    const dist=isDist(t);const rh=getRenharEntry(t);
                    const panelData=woData.flatMap(w=>w.panels||[]).find(p=>p.id===t.panelId);
                    const cfg2=panelData?getEffCfg(panelData.tipe):null;
                    const wc=WP_COLOR[t.wp]||"#64748b";const priColor=PRIORITAS_COLOR[t.prioritas]||"#64748b";
                    const isWiringTask=true; // semua proses pakai flow Rilis/Tarik per-komponen (operator pilih sendiri di Vista Pekerja)

                    if(isWiringTask){
                      const ppk=rh?.pekerja_per_komponen||{};
                      const released=rh?.komponen_released||[];
                      return(t.komponen||[]).filter(kode=>!kode.startsWith("__wiring_")).flatMap((kode,ki)=>{
                        const item=cfg2?.wps.flatMap(w=>w.items).find(it=>it.kode===kode);
                        const relevantProsesKode=panelData?getRelevantProsesForKode(kode,panelData.tipe):undefined;
                        const petaPipeline=getCcpAwarePipelineProgressMap(ccpMap,t.panelId,kode,panelData?.checklist?.[kode]);
                        // (T2) peta khusus status: proses mekanik bertanda = 100 (persen tampilan tetap petaPipeline asli)
                        const petaStatus=petaStatusDenganTanda(petaPipeline,t.panelId,kode,petaDikecualikanGlobal(),t.proses);
                        const relevanStatus=relevanStatusDenganTanda(relevantProsesKode,t.panelId,kode,petaDikecualikanGlobal(),t.proses); // (T2b) pendahulu mekanik bertanda dibuang dari gerbang
                        const pipelineStatus=computeProsesStatus(petaStatus,t.proses,relevanStatus);
                        if(statusFilter!=="ALL"&&pipelineStatus!==statusFilter)return[];
                        const idxGlobal=ti*100+ki;
                        const rBg=idxGlobal%2===0?"#fff":"#f8fafc";
                        const sudahRelease=released.includes(kode);
                        const digeserKeTanggal=t.digeserKe?.[kode]||null;
                        // Filter kolom header (29 Sep 2026) - kategori Status & teks Komponen dari
                        // helper yang SAMA dgn sel di bawah (bukan dihitung ulang terpisah).
                        const statusHarian=kategoriStatusHarian(t,kode,panelData,sudahRelease,digeserKeTanggal);
                        const komponenLabel=labelKomponenHarian(panelData,kode);
                        if(!lolosKolomFilter({proyek:t.proyek||"",panel:t.panel||"",komponen:komponenLabel,status:statusHarian.kategori}))return[];
                        // Accordion histori harian BUSBAR (kolom "Proses") - dihitung sekali di sini
                        // (bukan di dalam IIFE kolom Proses) biar bisa dipakai lagi buat baris <tr>
                        // expand tambahan di bawah, gak dihitung dobel.
                        const busbarExpandKey=`${t.rawId}_${kode}`;
                        const busbarHistori=t.proses==="BUSBAR"?getBusbarHistoriHarian(t.panelId,kode,panelData?.checklist?.[kode]?.busbarTahap):[];
                        const busbarIsExpanded=!!expandedBusbarHistori[busbarExpandKey];
                        // BUSBAR nyimpen pekerja_per_komponen[kode] sebagai OBJEK per-tahap
                        // ({FABRIKASI:[..],PLATING:[..],...}), bukan array datar kayak proses
                        // lain - flatten semua tahap jadi satu daftar id biar gak crash .map().
                        const ppkKode=ppk[kode];
                        const opIdsKode:number[]=Array.isArray(ppkKode)?ppkKode:(ppkKode&&typeof ppkKode==="object"?Object.values(ppkKode).flat() as number[]:[]);
                        // Prioritas: (1) nama dari timer beneran di tanggal INI (ground truth siapa
                        // yang ngerjain hari ini) - (2) kalau belum ada yang mulai timer HARI INI
                        // (kasus carry-over yang belum dilanjutkan lagi), fallback ke operator
                        // TERAKHIR yang beneran ngerjain (tanggal berapapun sebelumnya) - biar kolom
                        // operator gak pernah keliatan kosong/gak jelas padahal ada riwayatnya -
                        // (3) kalau fcs_timer_kerja gak punya baris SAMA SEKALI (progress dikunci
                        // tanpa timer), fallback ke pekerja_nama di progress_checkpoint_log -
                        // (4) KHUSUS PASANG KOMPONEN (7 Sep 2026): fallback ke lastOperator dari klik
                        // step live (belum sempat "Simpan Progress") - lihat getPasangKomponenLiveOperatorNames -
                        // (5) fallback ke assignment planner (pekerja_per_komponen) -
                        // (6) TERAKHIR, approksimasi: uploader foto pemasangan terakhir (data lama
                        // sebelum poin 4 ada) - lihat getPasangKomponenFotoOperatorName.
                        // OPERATOR HARIAN (22 Okt 2026, aturan final user - lib/operatorHarian, SAMA dgn kartu vista-pekerja):
                        // pengerja = timer komponen+proses HARI INI (sesi berjalan & selesai); tanpa timer -> nama checkpoint
                        // hari itu; daftar renhar = rencana (redup "belum mulai" / abu-abu "tidak mulai"). Nama dari hari LAIN
                        // tidak lagi ditampilkan di kolom (dulu fallback "lanjutan") - cukup di tooltip "terakhir dikerjakan".
                        // Fallback lama PASANG KOMPONEN (klik langkah live / uploader foto) tetap dipakai HANYA bila hari itu
                        // tidak ada timer & checkpoint sama sekali.
                        const timerKodeHari=operatorHistoryData.filter((x:any)=>String(x.panel_id)===String(t.panelId)&&x.kode_komponen===kode&&x.proses===t.proses);
                        const cpKodeHari=checkpointOperatorData.filter((x:any)=>String(x.panel_id)===String(t.panelId)&&x.kode_komponen===kode&&x.proses===t.proses&&x.tanggal===selDate);
                        const daftarOp=daftarOperatorHarian({timer:timerKodeHari,rencanaIds:opIdsKode,checkpointNama:namaDariCheckpoint(cpKodeHari),namaById:namaPekerjaById,tanggal:selDate,hariIni:hariIniStr});
                        const clKode=panelData?.checklist?.[kode];
                        const liveOpNames=t.proses==="PASANG KOMPONEN"&&daftarOp.sumber==="kosong"?getPasangKomponenLiveOperatorNames(clKode):[];
                        const fotoOpName=t.proses==="PASANG KOMPONEN"&&daftarOp.sumber==="kosong"&&liveOpNames.length===0?getPasangKomponenFotoOperatorName(clKode):null;
                        const isFotoApprox=daftarOp.sumber==="kosong"&&liveOpNames.length===0&&!!fotoOpName;
                        const terakhirOp=daftarOp.pengerja.length===0?(()=>{const f=getFallbackOperatorForKode(t.panelId,kode,t.proses);return f.names.length?f:getCheckpointOperatorForKode(t.panelId,kode,t.proses);})():null;
                        const tooltipTerakhir=terakhirOp&&terakhirOp.names.length&&terakhirOp.tanggal&&terakhirOp.tanggal!==selDate?`Belum ada yang mengerjakan ${fmtShort(selDate)} - terakhir dikerjakan ${fmtShort(terakhirOp.tanggal)} oleh ${terakhirOp.names.join(", ")}`:undefined;
                        const entriOp=[...liveOpNames.map((n:string)=>({id:null,nama:n,status:"checkpoint" as const,menit:0})),...(isFotoApprox?[{id:null,nama:fotoOpName as string,status:"checkpoint" as const,menit:0,foto:true}]:[]),...daftarOp.entri];
                        // Durasi netral per operator di chip (23 Okt 2026, kasus FS.30 STEL 528): gabungan rentang timer orang itu HARI INI.
                        const lamaOp=new Map<number,number>();[...new Set(timerKodeHari.map((x:any)=>Number(x.pekerja_id)))].forEach((pid:number)=>lamaOp.set(pid,menitGabungan(timerKodeHari.filter((x:any)=>Number(x.pekerja_id)===pid))));
                        const td={padding:"5px 8px",borderBottom:"1px solid #f1f5f9",borderRight:"1px solid #f1f5f9",background:digeserKeTanggal?"#fafafa":sudahRelease?"#f0fdf4":rBg,verticalAlign:"middle",opacity:digeserKeTanggal?0.6:1};
                        return[(
                          <tr key={ti+"-"+kode} className={"vkb-baris vkb-rhs-"+statusHarian.kategori+(sudahRelease&&!digeserKeTanggal?" vkb-rh-rilis":"")}>
                            <td style={{...td,textAlign:"center",fontWeight:700,color:"#94a3b8"}}>{ti+1}.{ki+1}</td>
                            <td className="vkb-x-3" style={{...td,fontWeight:600,color:"#475569"}}>{t.proyek}</td>
                            <td className="vkb-x-1" style={{...td,fontWeight:600,color:"#1e293b"}}>{t.panel}</td>
                            <td style={{...td,textAlign:"center"}}>{t.proses!=="BUSBAR"&&<span style={{background:wc,color:"#fff",borderRadius:6,padding:"2px 8px",fontSize:11,fontWeight:700}}>{t.wp}</span>}</td>
                            <td style={{...td,textAlign:"center"}}><span className={t.prioritas==="Tinggi"?"vkb-x-merah":priColor==="#f59e0b"?"vkb-x-sedang":undefined} style={{background:priColor+"18",color:priColor,border:`1px solid ${priColor}33`,borderRadius:20,padding:"2px 9px",fontSize:10,fontWeight:700}}>{t.prioritas}</span></td>
                            <td style={{...td}}>
                              <span className="vkb-l-putih vkb-x-3" style={{background:"#f1f5f9",borderRadius:4,padding:"2px 7px",fontSize:10,color:"#475569",fontWeight:600}}>{komponenLabel}</span>
                              {t.carriedOverFrom&&(
                                <span className="vkb-l-oranye vkb-x-oranye" title={"Belum selesai di "+fmtShort(t.carriedOverFrom)+", lanjut ke hari ini"}
                                  style={{marginLeft:5,background:"#fff7ed",border:"1px solid #fed7aa",color:"#c2410c",borderRadius:20,padding:"1px 7px",fontSize:9,fontWeight:700}}>
                                  🔁 Lanjutan {fmtShort(t.carriedOverFrom)}
                                </span>
                              )}
                              {digeserKeTanggal&&(()=>{
                                // Kasus1 (0% - gak sempat disentuh sama sekali di tanggal ini) dapat
                                // label beda dari kasus2 (partial - udah ada progress) biar user bisa
                                // bedain "gak sempat dikerjakan" vs "udah dikerjain tapi belum tuntas".
                                const pctDiTanggalIni=getProgressAsOfDate(panelData?.checklist?.[kode],t.proses,t.tanggal);
                                const tidakDikerjakan=pctDiTanggalIni<=0;
                                return(
                                  <span className="vkb-l-putih vkb-g vkb-x-2" title={(tidakDikerjakan?"Gak sempat dikerjakan sama sekali di ":"Belum selesai di ")+t.tanggal+", dipindah ke "+fmtShort(digeserKeTanggal)+" (otomatis krn kapasitas, atau dipindah manual lewat Raw Schedule) - data di sini disimpan sbg histori, gak bisa diaksi lagi"}
                                    style={{marginLeft:5,background:"#f1f5f9",border:"1px solid #e2e8f0",color:"#64748b",borderRadius:20,padding:"1px 7px",fontSize:9,fontWeight:700}}>
                                    {tidakDikerjakan?"🚫 Digeser - Tidak Dikerjakan":"➡️ Digeser ke "+fmtShort(digeserKeTanggal)}
                                  </span>
                                );
                              })()}
                            </td>
                            <td style={{...td,textAlign:"center"}}>
                              {PROSES_QTY_GRANULAR.includes(t.proses)?(()=>{
                                const qtyTotalKode=clKode?.qty||0;
                                const qtyDoneKode=getQtyProsesAsOfDate(clKode,t.proses,t.tanggal);
                                const isQtyDone=qtyTotalKode>0&&qtyDoneKode>=qtyTotalKode;
                                return <span className={isQtyDone?"vkb-x-hijau":qtyDoneKode>0?"vkb-x-3":"vkb-x-abu"} style={{fontSize:11,fontWeight:700,color:isQtyDone?"#16a34a":qtyDoneKode>0?"#475569":"#94a3b8"}}>{qtyDoneKode}/{qtyTotalKode}</span>;
                              })():(
                                <span style={{color:"#e2e8f0",fontSize:11}}>—</span>
                              )}
                            </td>
                            <td style={{...td}}>
                              {!sudahRelease&&!digeserKeTanggal?(
                                <span style={{fontSize:11,color:"#cbd5e1",fontStyle:"italic"}}>Belum dirilis</span>
                              ):entriOp.length>0?(
                                <div title={tooltipTerakhir} style={{display:"flex",gap:4,flexWrap:"wrap",alignItems:"center"}}>
                                  {entriOp.map((e:any)=>{
                                    const gaya=e.foto?{background:"#f8fafc",border:"1px dashed #cbd5e1",color:"#94a3b8"}
                                      :e.status==="berjalan"?{background:"#eff6ff",border:"1px solid #93c5fd",color:"#1d4ed8",fontWeight:800}
                                      :e.status==="selesai"?{background:"#f0fdf4",border:"1px solid #bbf7d0",color:"#15803d"}
                                      :e.status==="checkpoint"?{background:"#f8fafc",border:"1px dashed #93c5fd",color:"#1d4ed8"}
                                      :e.status==="belum_mulai"?{background:"#fff",border:"1px dashed #cbd5e1",color:"#94a3b8"}
                                      :{background:"#f1f5f9",border:"1px solid #e2e8f0",color:"#94a3b8",textDecoration:"line-through"};
                                    const ikon=e.foto?"📷":e.status==="berjalan"?"●":e.status==="selesai"?"✓":e.status==="checkpoint"?"📝":"○";
                                    const ket=e.foto?"Perkiraan dari uploader foto pemasangan terakhir - bukan data operator yang pasti"
                                      :LABEL_STATUS_OPERATOR[e.status as keyof typeof LABEL_STATUS_OPERATOR]+(e.menit>0?` · ${labelMenit(e.menit)} (total semua sesi hari itu, per operator)`:"");
                                    return(<span key={e.nama+e.status} className={e.foto?"vkb-l-putih":e.status==="berjalan"?"vkb-l-biru vkb-x-biru":e.status==="selesai"?"vkb-l-hijau vkb-x-hijau":e.status==="checkpoint"?"vkb-l-putih vkb-x-biru":e.status==="belum_mulai"?"vkb-l-putih":"vkb-l-putih vkb-g"} title={ket}
                                      style={{...gaya,borderRadius:20,padding:"2px 8px",fontSize:10,fontWeight:(gaya as any).fontWeight||700,whiteSpace:"nowrap" as const}}>
                                      {ikon} {e.nama}{(e.status==="selesai"||e.status==="berjalan")&&e.id!=null&&lamaOp.has(Number(e.id))?` · ${selDate===hariIniStr?"hari ini ":""}${labelLama(lamaOp.get(Number(e.id))||0)}`:""}{e.status==="belum_mulai"?" · belum mulai":e.status==="tidak_mulai"?" · tidak mulai":""}
                                    </span>);
                                  })}
                                </div>
                              ):digeserKeTanggal?(
                                <span style={{fontSize:11,color:"#cbd5e1",fontStyle:"italic"}}>-</span>
                              ):(<span title={tooltipTerakhir} style={{fontSize:11,color:"#cbd5e1",fontStyle:"italic"}}>{tooltipTerakhir?"Belum mulai hari ini":"Pilih sendiri di tablet"}</span>)}
                              {/* Jejak pengerjaan per hari sebelum tanggal ini (23 Okt 2026) - baris di atas tetap aturan operator hari ini */}
                              {!digeserKeTanggal&&<JejakPengerjaanSel hari={susunJejak({timer:idxJejakTimer.get(kunciJejak(t.panelId,kode,t.proses))||[],cl:clKode,proses:t.proses,checkpoint:idxJejakCp.get(kunciJejak(t.panelId,kode,t.proses))||[],namaById:namaPekerjaById,sebelum:selDate})}/>}
                            </td>
                            <td style={{...td,textAlign:"center"}}>
                              <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6}}>
                              {t.proses==="BUSBAR"&&busbarHistori.length>0&&(
                                <button onClick={()=>setExpandedBusbarHistori(prev=>({...prev,[busbarExpandKey]:!prev[busbarExpandKey]}))}
                                  title={busbarIsExpanded?"Sembunyikan histori harian":"Lihat histori harian per tahap"}
                                  style={{background:"none",border:"none",padding:0,cursor:"pointer",color:"#94a3b8",fontSize:11,lineHeight:1,flexShrink:0}}>
                                  {busbarIsExpanded?"▼":"▶"}
                                </button>
                              )}
                              {(()=>{
                                // Row jejak (digeserKeTanggal) HARUS tetap tampilin status asli walau
                                // kebetulan gak ada row renhar di tanggal hop ini (renhar cuma ada di
                                // tanggal yang beneran dirilis manual - tanggal "numpang lewat" pas
                                // cascading kapasitas gak pernah dapet rilis manual apapun). Dulu bug:
                                // !sudahRelease dicek duluan tanpa peduli jejak, jadi histori di tanggal
                                // hop kelihatan "Belum Dirilis" padahal itu data historis biasa.
                                if(statusHarian.kategori==="BELUM_DIRILIS"){
                                  return <span className="vkb-rh-pil vkb-rh-belum" style={{background:"#f1f5f9",border:"1px solid #e2e8f0",color:"#94a3b8",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>Belum Dirilis</span>;
                                }
                                // Snapshot PERMANEN progress persis di tanggal t.tanggal - bukan progress
                                // terkini/keseluruhan, biar buka tanggal yang sudah lewat tetap nunjukin
                                // angka yang benar walau kerjaannya udah lanjut/kelar di hari-hari setelahnya.
                                const pctKerja=statusHarian.pctKerja; // dari kategoriStatusHarian (satu sumber, lihat atas)
                                // BUSBAR: tambahin label tahap aktif (Fabrikasi/Plating/Heat-Shrink/Pasang)
                                // kalau datanya ada - proses lain gak punya field ini jadi tetap tampil polos.
                                const busbarTahapAktif=t.proses==="BUSBAR"?panelData?.checklist?.[kode]?.busbarTahap?.tahapAktif:null;
                                const BUSBAR_TAHAP_LABEL:Record<string,string>={FABRIKASI:"Fabrikasi",PLATING:"Plating",HEATSHRINK:"Heat-Shrink",PASANG:"Pasang"};
                                const labelTahap=busbarTahapAktif&&BUSBAR_TAHAP_LABEL[busbarTahapAktif]?` · ${BUSBAR_TAHAP_LABEL[busbarTahapAktif]}`:"";
                                // Breakdown tahap busbar (Fabrikasi/Plating/Heat-Shrink/Pasang, iterasi
                                // dinamis - gak semua komponen punya keempatnya) buat tooltip on-hover -
                                // selalu ditampilkan di badge Status manapun (bukan cuma pas "Sedang
                                // Dikerjakan"), undefined kalau busbarTahap belum pernah ditulis (fallback
                                // title kosong, gak ganggu proses non-BUSBAR sama sekali).
                                const busbarTooltip=t.proses==="BUSBAR"?(formatBusbarTahapOperator(panelData?.checklist?.[kode],idxTimerBusbar.get(kunciTimer(t.panelId,kode,"BUSBAR"))||[],namaPekerjaById)??formatBusbarTahapTooltip(panelData?.checklist?.[kode])):undefined;
                                // REVISI (17 Sep 2026, dilaporkan user 2x) - timer aktif SEKARANG dicek
                                // PALING DULU, sebelum pctKerja. Dulu urutannya kebalik (pctKerja>0 dicek
                                // duluan) - begitu progress BUSBAR sudah >0% (yang notabene HAMPIR SELALU
                                // kejadian, progress gabungan lintas tahap jarang persis 0), badge berhenti
                                // di angka persen BEKU (cuma keupdate pas operator klik "Simpan {tahap}"),
                                // gak pernah nyampe ke pengecekan timer sama sekali - dari sisi admin
                                // kelihatan "diam" walau timer beneran jalan di belakang layar. Timer aktif
                                // cuma relevan buat hari kerja SEKARANG - tanggal yang udah lewat itu
                                // sejarah/beku, gak ada timer yang "lagi jalan" buat hari itu.
                                // getTimerAktifAll (bukan getTimerAktif/.find() lama) - BUSBAR bisa punya
                                // >1 tahap AKTIF BERSAMAAN buat kode yang sama (2 operator beda, mis.
                                // Heat-Shrink & Pasang jalan tumpang tindih - dicek live 29 kasus overlap
                                // nyata di histori). Kalau cuma diambil 1 (.find()), timer ke-2 JADI GAK
                                // KELIATAN SAMA SEKALI walau beneran jalan.
                                const timerAktifList=statusHarian.timerAktifList;
                                if(statusHarian.kategori==="TIMER"){
                                  // BUG FIX (21 Sep 2026, dilaporkan user - badge "Plating · 93 menit" nongol
                                  // 2x padahal riwayat cuma 1 entry) - getTimerAktifAll() balikin SEMUA baris
                                  // fcs_timer_kerja aktif per kode+proses, TERMASUK kasus BUSBAR yang dikerjakan
                                  // TIM 2 ORANG (masing-masing pekerja dapet baris timer SENDIRI by design -
                                  // lihat startTimer() vista-pekerja, demi jam-kerja-per-orang akurat). Dicek
                                  // live: 215 pasangan kasus 2 pekerja beda mulai timer TAHAP SAMA dalam <=120
                                  // detik, tersebar di 9 panel busbar - pola UMUM, bukan kasus tunggal. Dulu
                                  // di-.map() mentah per BARIS - N pekerja di tahap sama = N badge identik.
                                  // Sekarang di-group per TAHAP dulu (sama seperti getBusbarHistoriHarian di
                                  // atas, biar 1 sumber logika grouping) - 1 badge per tahap yang beneran
                                  // beda, durasi dihitung dari mulai TERAWAL di grup itu.
                                  const groupedTahap=new Map<string,any[]>();
                                  timerAktifList.forEach((tm:any)=>{
                                    const tKey=tm.tahap||"_";
                                    if(!groupedTahap.has(tKey))groupedTahap.set(tKey,[]);
                                    groupedTahap.get(tKey)!.push(tm);
                                  });
                                  return(
                                    <div title={busbarTooltip} style={{display:"flex",flexWrap:"wrap" as const,gap:4,justifyContent:"center"}}>
                                      {[...groupedTahap.entries()].map(([tahapKey,rows],tmi)=>{
                                        const mulaiTerawal=rows.reduce((min:string,r:any)=>new Date(r.mulai)<new Date(min)?r.mulai:min,rows[0].mulai);
                                        const totalDetikAktif=Math.max(0,Math.floor((Date.now()-new Date(mulaiTerawal).getTime())/1000));
                                        const menitBerjalan=Math.floor(totalDetikAktif/60);
                                        const labelDurasiAktif=menitBerjalan>0?`${menitBerjalan} menit`:`${totalDetikAktif} detik`;
                                        // Timer yang mulai di tanggal lain menampilkan tanggalnya; durasinya tetap dihitung penuh dari mulai.
                                        const jamMulai=new Date(mulaiTerawal).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Jakarta"});
                                        const sejakLabel=tanggalWibDari(mulaiTerawal)===tanggalWibDari(Date.now())?jamMulai:`${fmtShort(tanggalWibDari(mulaiTerawal))} ${jamMulai}`;
                                        const labelTahapTimer=tahapKey!=="_"&&BUSBAR_TAHAP_LABEL[tahapKey]?`${BUSBAR_TAHAP_LABEL[tahapKey]} · `:"";
                                        return <span key={tahapKey+"-"+tmi} title="Sesi yang sedang berjalan sekarang, bukan total hari ini" className="vkb-chip" style={{background:"#fffbeb",border:"1px solid #fde68a",color:"#ca8a04",borderRadius:14,padding:"3px 10px",fontSize:11,fontWeight:700,textAlign:"center" as const}}>🟡 {labelTahapTimer}berjalan sejak {sejakLabel} · {labelDurasiAktif}</span>;
                                      })}
                                    </div>
                                  );
                                }
                                if(statusHarian.kategori==="SELESAI"){
                                  return <span title={busbarTooltip} className="vkb-chip" style={{background:"#f0fdf4",border:"1px solid #bbf7d0",color:"#16a34a",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>✅ Selesai</span>;
                                }
                                if(statusHarian.kategori==="SEDANG"){
                                  return <span title={busbarTooltip} className="vkb-chip" style={{background:"#fffbeb",border:"1px solid #fde68a",color:"#ca8a04",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>🟡 Sedang Dikerjakan ({pctKerja}%{labelTahap})</span>;
                                }
                                // Jejak 0% (gak sempat disentuh sama sekali di tanggal ini) - status beda
                                // dari "Belum Dikerjakan" hidup (yang masih actionable hari ini), karena
                                // ini histori beku, gak akan pernah dikerjakan lagi di tanggal ini.
                                if(statusHarian.kategori==="TIDAK_DIKERJAKAN"){
                                  return <span title={busbarTooltip} className="vkb-chip" style={{background:"#f8fafc",border:"1px solid #e2e8f0",color:"#94a3b8",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>⚪ Tidak Dikerjakan (0%)</span>;
                                }
                                return <span title={busbarTooltip} className="vkb-chip" style={{background:"#fef2f2",border:"1px solid #fecaca",color:"#dc2626",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>🔴 Belum Dikerjakan</span>;
                              })()}
                              </div>
                            </td>
                            <td style={{...td,textAlign:"center"}}>
                              {digeserKeTanggal?(
                                // Baris jejak/histori beku - status pipeline itu LIVE (kondisi sekarang),
                                // bisa kontradiksi sama kolom Status di sebelah kiri yang murni snapshot
                                // tanggal ini (mis. histori bilang "Tidak Dikerjakan" tapi sekarang udah
                                // Done di tanggal lain). Daripada bingungin, tampilin netral aja di sini.
                                <span style={{fontSize:11,color:"#cbd5e1"}}>–</span>
                              ):(
                                <span className={"vkb-rh-pil vkb-rh-"+KELAS_KACA_PIPELINE[pipelineStatus]} title={alasanNotYet(petaStatus,t.proses,relevanStatus)||undefined} style={{background:STATUS_PIPELINE_STYLE[pipelineStatus].bg,color:STATUS_PIPELINE_STYLE[pipelineStatus].color,border:`1px solid ${STATUS_PIPELINE_STYLE[pipelineStatus].border}`,borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700,whiteSpace:"nowrap" as const}}>
                                  {STATUS_PIPELINE_LABEL[pipelineStatus]}
                                </span>
                              )}
                            </td>
                            <td style={{...td,textAlign:"center"}}>
                              {digeserKeTanggal?(
                                <span className="vkb-x-abu" style={{fontSize:10,color:"#94a3b8",fontStyle:"italic"}}>Sudah digeser, aksi di {fmtShort(digeserKeTanggal)}</span>
                              ):(()=>{
                                const pendingKey=`${t.rawId}_${t.wp}_${t.tanggal}_${kode}`;
                                const isPending=pendingRelease.has(pendingKey);
                                // (4 Nov 2026, keputusan user) proses sudah Done -> tombol Tarik disembunyikan. Status = pipelineStatus
                                // yang SAMA dgn label di sebelahnya. Tarik pada item Done hanya mengeluarkan kode dari renhar.komponen/
                                // komponen_released (kartu hilang dari HP, progres/timer tidak berubah). Bila memang perlu ditarik:
                                // koreksi progres dulu (koreksi_progres_admin) -> status bukan Done -> tombol Tarik muncul lagi.
                                if(sudahRelease&&pipelineStatus==="DONE")return(
                                  <span className="vkb-x-hijau" title="Proses sudah Done - tombol Tarik disembunyikan. Bila perlu ditarik, koreksi progres dulu." style={{fontSize:11,color:"#16a34a",fontWeight:600}}>✓ Selesai</span>
                                );
                                return(
                                  <Btn color={sudahRelease?"#dc2626":"#2563eb"} disabled={isPending}
                                    style={{fontSize:11,padding:"5px 14px",opacity:isPending?0.55:1,cursor:isPending?"default":"pointer"}}
                                    onClick={()=>toggleReleaseKomponen(t,kode,item?.nama||kode,sudahRelease)}>
                                    {isPending?"⏳":sudahRelease?"↩️ Tarik":"📤 Rilis"}
                                  </Btn>
                                );
                              })()}
                            </td>
                          </tr>
                        ),
                        // Baris accordion terpisah, cuma dirender kalau lagi di-expand - histori
                        // harian per tahap (tanggal terbaru dulu). Persen ikut ditampilkan kalau
                        // ada (kolom fcs_timer_kerja.progress, baris histori LAMA belum punya nilai
                        // ini - h.persen null - makanya bagian "(x%)" disembunyikan total, JANGAN
                        // pernah render "null%"/"0%" palsu buat data lama).
                        busbarIsExpanded&&busbarHistori.length>0&&(
                          <tr key={ti+"-"+kode+"-histori"}>
                            <td colSpan={11} className="vkb-l-putih vkb-g" style={{padding:"8px 8px 8px 32px",borderBottom:"1px solid #f1f5f9",background:"#fafbff"}}>
                              <div style={{display:"flex",flexDirection:"column" as const,gap:3}}>
                                {busbarHistori.map((h,hi)=>(
                                  <div key={hi} className="vkb-x-3" style={{fontSize:11,color:"#475569"}}>
                                    <span className="vkb-x-1" style={{fontWeight:700,color:"#1e293b"}}>{fmtShort(h.tanggal)}</span>
                                    {" — "}{h.tahapLabel}
                                    {h.persen!=null&&<span className="vkb-x-hijau" style={{color:"#16a34a",fontWeight:700}}> ({h.persen}% tahap)</span>}
                                    {" — "}
                                    {h.operator.length>0?h.operator.join(", "):<span style={{fontStyle:"italic",color:"#94a3b8"}}>operator tidak diketahui</span>}
                                    {h.jam>0&&<span style={{color:"#94a3b8"}}> ({h.jam} jam)</span>}
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ),
                      ].filter(Boolean);
                      }).filter(Boolean);
                    }

                    const workers=(rh?.pekerja||[]).map(id=>pekerja.find(p=>p.id===id)?.nama).filter(Boolean);
                    const rBg=ti%2===0?"#fff":"#f8fafc";
                    const td={padding:"5px 8px",borderBottom:"1px solid #f1f5f9",borderRight:"1px solid #f1f5f9",background:dist?"#f0fdf4":rBg,verticalAlign:"middle"};
                    return[(
                      <tr key={ti}>
                        <td style={{...td,textAlign:"center",fontWeight:700,color:"#94a3b8"}}>{ti+1}</td>
                        <td className="vkb-x-3" style={{...td,fontWeight:600,color:"#475569"}}>{t.proyek}</td>
                        <td className="vkb-x-1" style={{...td,fontWeight:600,color:"#1e293b"}}>{t.panel}</td>
                        <td style={{...td,textAlign:"center"}}><span style={{background:wc,color:"#fff",borderRadius:6,padding:"2px 8px",fontSize:11,fontWeight:700}}>{t.wp}</span></td>
                        <td style={{...td,textAlign:"center"}}><span className={t.prioritas==="Tinggi"?"vkb-x-merah":priColor==="#f59e0b"?"vkb-x-sedang":undefined} style={{background:priColor+"18",color:priColor,border:`1px solid ${priColor}33`,borderRadius:20,padding:"2px 9px",fontSize:10,fontWeight:700}}>{t.prioritas}</span></td>
                        <td style={{...td}}>
                          <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
                            {t.komponen.map(k=>{const item=cfg2?.wps.flatMap(w=>w.items).find(it=>it.kode===k);return(<span key={k} className="vkb-l-putih vkb-x-3" style={{background:"#f1f5f9",borderRadius:4,padding:"2px 7px",fontSize:10,color:"#475569",fontWeight:600}}>{item?.nama||k}</span>);})}
                          </div>
                        </td>
                        <td style={{...td}}>
                          {workers.length>0?(
                            <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{workers.map(n=>(<span key={n} style={{background:"#eff6ff",border:"1px solid #bfdbfe",color:"#1d4ed8",borderRadius:20,padding:"2px 8px",fontSize:10,fontWeight:700}}>👤 {n}</span>))}</div>
                          ):(<span style={{fontSize:11,color:"#cbd5e1",fontStyle:"italic"}}>Belum diassign</span>)}
                        </td>
                        <td style={{...td,textAlign:"center"}}>
                          {dist?<span style={{background:"#f0fdf4",border:"1px solid #bbf7d0",color:"#16a34a",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>✅ Terdistribusi</span>
                            :<span style={{background:"#fef2f2",border:"1px solid #fecaca",color:"#dc2626",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>⏳ Belum</span>}
                        </td>
                        <td style={{...td,textAlign:"center"}}>
                          <Btn color={dist?"#0891b2":"#2563eb"} style={{fontSize:11,padding:"5px 14px"}} onClick={()=>openAssign(t)}>{dist?"👥 Edit":"👤 Distribusi"}</Btn>
                        </td>
                      </tr>
                    )];
                  });
                  if(renderedRows.length===0&&(statusFilter!=="ALL"||jumlahKolomFilterAktif>0)){
                    return(
                      <tr><td colSpan={11} style={{padding:"20px",textAlign:"center",color:"#94a3b8",fontSize:12}}>
                        {jumlahKolomFilterAktif>0
                          ?`Tidak ada komponen di ${proses} yang cocok dengan filter.`
                          :`Tidak ada komponen dengan status "${STATUS_PIPELINE_LABEL[statusFilter as ProsesStatus]}" di ${proses}.`}
                      </td></tr>
                    );
                  }
                  return renderedRows;
                  })()}
                </tbody>
              </table>
            </div>
            )}
          </div>
        );
      })}
      {["NAMEPLATE","YELLOWMARK"].filter(proses=>(selProses==="ALL"||selProses===proses)&&npYmMarked.some((t:any)=>t.proses===proses)).map(proses=>{
        const tasks=npYmMarked.filter((t:any)=>t.proses===proses);
        const isNameplate=proses==="NAMEPLATE";
        const pc=PROSES_COLOR[proses]||"#64748b";
        const divisiKey=Object.entries(DIVISI_PROSES).find(([,ps])=>ps.includes(proses))?.[0];
        const dc=divisiKey?DIVISI_CONFIG[divisiKey]:null;
        const thS={background:"#1e3a8a",color:"#fff",padding:"6px 8px",fontWeight:700,fontSize:10,whiteSpace:"nowrap" as const,textAlign:"left" as const,position:"sticky" as const,top:0,borderRight:"1px solid #ffffff18"};
        return(
          <div key={proses} className="vkb-rh-kartu" style={{marginBottom:20}}>
            <div className="rhm-judul" style={{background:pc,borderRadius:"7px 7px 0 0",padding:"7px 14px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div style={{display:"flex",alignItems:"center",gap:10}}>
                <span style={{fontWeight:900,fontSize:15,color:"#fff"}}>{proses}</span>
                {dc&&<span style={{background:"#ffffff25",color:"#fff",borderRadius:20,padding:"2px 10px",fontSize:11,fontWeight:700}}>{dc.icon} {dc.label}</span>}
                <span style={{background:"#ffffff25",color:"#fff",borderRadius:20,padding:"2px 10px",fontSize:11,fontWeight:700}}>{tasks.length} tugas</span>
              </div>
            </div>
            <div className="rhm-bungkus vkb-kaca-rh" style={{overflowX:"auto",border:"1px solid #e2e8f0",borderTop:"none",borderRadius:"0 0 10px 10px"}}>
              <table className="rhm-t rhm-t9" style={{width:"100%",borderCollapse:"collapse",fontSize:12,tableLayout:"fixed"}}>
                <thead>
                  <tr>
                    <th style={{...thS,width:40,textAlign:"center"}}>No</th>
                    <th style={{...thS,width:130}}>{ikonFilter("Proyek","proyek")}</th>
                    <th style={{...thS,width:200}}>{ikonFilter("Nama Panel","panel")}</th>
                    <th style={{...thS,width:60,textAlign:"center"}}>WP</th>
                    <th style={{...thS,width:80,textAlign:"center"}}>Prioritas</th>
                    <th style={{...thS,width:250}}>Komponen</th>
                    <th style={{...thS,width:160}}>Operator</th>
                    <th style={{...thS,width:110,textAlign:"center"}}>{ikonFilter("Status","status")}</th>
                    <th style={{...thS,width:120,textAlign:"center"}}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {(()=>{
                  const barisNpYm=tasks.map((t:any,ti:number)=>{
                    const panel=t.panel;
                    const pct=(isNameplate?panel.nameplate_progress:panel.yellowmark_progress)||0;
                    const foto=(isNameplate?panel.nameplate_photos:panel.yellowmark_photos)||[];
                    const updatedBy=isNameplate?panel.nameplate_updated_by:panel.yellowmark_updated_by;
                    const updatedAt=isNameplate?panel.nameplate_updated_at:panel.yellowmark_updated_at;
                    // Kategori Status NAMEPLATE/YELLOWMARK (29 Sep 2026) - aturannya BEDA dari tabel
                    // proses (selesai = 100% DAN ada foto), ditentukan SEKALI di sini & dipakai badge
                    // + filter kolom. Komponen null: baris ini bukan komponen BOM (penanda panel).
                    const statusNpYm:KategoriStatusHarian=pct>=100&&foto.length>=1?"SELESAI":pct>0||foto.length>0?"SEDANG":"BELUM";
                    if(!lolosKolomFilter({proyek:panel._wo?.proyek||"",panel:panel.nama||"",komponen:null,status:statusNpYm}))return null;
                    const priColor=PRIORITAS_COLOR[t.prioritas]||"#64748b";
                    const rBg=ti%2===0?"#fff":"#f8fafc";
                    const td={padding:"5px 8px",borderBottom:"1px solid #f1f5f9",borderRight:"1px solid #f1f5f9",background:rBg,verticalAlign:"middle" as const};
                    return(
                      <tr key={t.rawId} className={"vkb-baris vkb-rhs-"+statusNpYm}>
                        <td style={{...td,textAlign:"center",fontWeight:700,color:"#94a3b8"}}>{ti+1}</td>
                        <td className="vkb-x-3" style={{...td,fontWeight:600,color:"#475569"}}>{panel._wo?.proyek}</td>
                        <td className="vkb-x-1" style={{...td,fontWeight:600,color:"#1e293b"}}>{panel.nama}</td>
                        <td style={{...td,textAlign:"center",color:"#cbd5e1"}}>–</td>
                        <td style={{...td,textAlign:"center"}}><span className={t.prioritas==="Tinggi"?"vkb-x-merah":priColor==="#f59e0b"?"vkb-x-sedang":undefined} style={{background:priColor+"18",color:priColor,border:`1px solid ${priColor}33`,borderRadius:20,padding:"2px 9px",fontSize:10,fontWeight:700}}>{t.prioritas}</span></td>
                        <td style={{...td}}>
                          <span className="vkb-l-putih vkb-x-3" style={{background:"#f1f5f9",borderRadius:4,padding:"2px 7px",fontSize:10,color:"#475569",fontWeight:600}}>Fabrikasi {pct}% · {foto.length} foto</span>
                        </td>
                        <td style={{...td}}>
                          {updatedBy?(
                            <span className="vkb-l-biru vkb-x-biru" style={{background:"#eff6ff",border:"1px solid #bfdbfe",color:"#1d4ed8",borderRadius:20,padding:"2px 8px",fontSize:10,fontWeight:700}}>👤 {updatedBy}</span>
                          ):(<span style={{fontSize:11,color:"#cbd5e1",fontStyle:"italic" as const}}>Belum ada progress</span>)}
                        </td>
                        <td style={{...td,textAlign:"center"}}>
                          {statusNpYm==="SELESAI"?(
                            <span className="vkb-chip" style={{background:"#f0fdf4",border:"1px solid #bbf7d0",color:"#16a34a",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>✅ Selesai</span>
                          ):statusNpYm==="SEDANG"?(
                            <span className="vkb-chip" style={{background:"#fffbeb",border:"1px solid #fde68a",color:"#ca8a04",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>🟡 Sedang Dikerjakan ({pct}%)</span>
                          ):(
                            <span className="vkb-chip" style={{background:"#fef2f2",border:"1px solid #fecaca",color:"#dc2626",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700}}>🔴 Belum Dikerjakan</span>
                          )}
                        </td>
                        <td style={{...td,textAlign:"center",fontSize:10,color:"#94a3b8"}}>{updatedAt?fmtRelatif(updatedAt):"–"}</td>
                      </tr>
                    );
                  });
                  if(jumlahKolomFilterAktif>0&&barisNpYm.every((b:any)=>!b)){
                    return(
                      <tr><td colSpan={9} style={{padding:"20px",textAlign:"center",color:"#94a3b8",fontSize:12}}>
                        Tidak ada baris {proses} yang cocok dengan filter{kolomFilter.komponen.length>0?" (filter Komponen tidak berlaku untuk penanda panel ini)":""}.
                      </td></tr>
                    );
                  }
                  return barisNpYm;
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {/* Popover filter kolom header (29 Sep 2026) - SATU instance, position:fixed dari posisi ikon
          yang diklik (lihat HeaderFilterIkon). Overlay transparan buat tutup kalau klik di luar. */}
      {kolomFilterBuka&&(()=>{
        const k=kolomFilterBuka.kolom;
        const opsi=opsiKolomFilter(k);
        const terpilih=kolomFilter[k];
        const JUDUL:Record<KolomFilterKey,string>={proyek:"Filter Proyek",panel:"Filter Nama Panel",komponen:"Filter Komponen",status:"Filter Status"};
        const lebar=240;
        return(
          <>
            <div onClick={()=>setKolomFilterBuka(null)} style={{position:"fixed",inset:0,zIndex:998}}/>
            <div ref={popoverFilterRef} className="vkb-pekat vkb-l-putih vkb-g" onClick={(e:any)=>e.stopPropagation()}
              style={{position:"fixed",left:Math.max(8,Math.min(kolomFilterBuka.x,window.innerWidth-lebar-8)),top:Math.min(kolomFilterBuka.y,window.innerHeight-280),
                zIndex:999,width:lebar,maxHeight:260,overflowY:"auto",overscrollBehavior:"contain",background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,
                boxShadow:"0 4px 16px #00000025",padding:6}}>
              <div style={{padding:"4px 8px",fontSize:10,color:"#94a3b8",fontWeight:700,textTransform:"uppercase",letterSpacing:.3}}>{JUDUL[k]}</div>
              {terpilih.length>0&&(
                <button onClick={()=>setKolomFilter(prev=>({...prev,[k]:[]}))}
                  className="vkb-l-merah vkb-x-merah" style={{width:"100%",padding:"5px 8px",background:"#fef2f2",border:"none",borderRadius:6,color:"#dc2626",fontSize:11,cursor:"pointer",fontFamily:"inherit",textAlign:"left",marginBottom:4}}>
                  ✕ Reset filter
                </button>
              )}
              {opsi.map(o=>{
                const isSel=terpilih.includes(o.value);
                return(
                  <div key={o.value} className={isSel?"vkb-l-biru vkb-x-biru":"vkb-x-1"} onClick={()=>toggleKolomFilter(k,o.value)} title={o.label}
                    style={{padding:"5px 8px",borderRadius:6,cursor:"pointer",fontSize:11,display:"flex",alignItems:"center",gap:7,
                      background:isSel?"#eff6ff":"transparent",color:isSel?"#1d4ed8":"#1e293b"}}>
                    <span style={{width:13,height:13,borderRadius:3,border:`1.5px solid ${isSel?"#1d4ed8":"#cbd5e1"}`,
                      background:isSel?"#1d4ed8":"transparent",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                      {isSel&&<i className="ti ti-check" style={{fontSize:9,color:"#fff"}}/>}
                    </span>
                    <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{o.label}</span>
                  </div>
                );
              })}
              {opsi.length===0&&<div style={{padding:"5px 8px",fontSize:11,color:"#94a3b8"}}>Tidak ada nilai</div>}
            </div>
          </>
        );
      })()}
      {assignModal&&(()=>{
        const{task,divisi,existing}=assignModal;const dc=DIVISI_CONFIG[divisi];
        const pekerjaDivisi=pekerja.filter(p=>p.divisi===divisi);
        return(
          <Modal title={(assignModal.isExisting?"Edit":"Distribusi")+" — "+task.proses} onClose={()=>{setAssignModal(null);setSelPekerja([]);}} width={460}>
            <div className="vkb-x-2" style={{fontSize:12,color:"#64748b",marginBottom:4}}>{task.proyek} · {task.panel}</div>
            <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:16}}>
              <Badge label={task.proses} color={PROSES_COLOR[task.proses]||"#64748b"}/>
              <Badge label={task.wp} color={WP_COLOR[task.wp]||"#64748b"}/>
              {dc&&<Badge label={dc.label} color={dc.color}/>}
              <Badge label={task.prioritas} color={PRIORITAS_COLOR[task.prioritas]||"#64748b"}/>
            </div>
            <Lbl>{"Pilih Operator ("+(dc?.label||divisi)+")"}</Lbl>
            {pekerjaDivisi.length===0?(
              <div className="vkb-l-putih" style={{padding:"16px",background:"#f8fafc",borderRadius:8,fontSize:12,color:"#94a3b8",textAlign:"center"}}>Belum ada pekerja di divisi ini.</div>
            ):(
              <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:16}}>
                {pekerjaDivisi.map(p=>{
                  const isSel=selPekerja.includes(p.id);
                  return(
                    <div key={p.id} className={isSel?undefined:"vkb-l-putih vkb-g"} onClick={()=>setSelPekerja(prev=>isSel?prev.filter(id=>id!==p.id):[...prev,p.id])}
                      style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",borderRadius:10,cursor:"pointer",border:`1.5px solid ${isSel?(dc?.color||"#2563eb"):"#e2e8f0"}`,background:isSel?(dc?.bg||"#eff6ff"):"#f8fafc",transition:"all .15s"}}>
                      <div style={{width:28,height:28,borderRadius:8,background:isSel?(dc?.color||"#2563eb"):(dc?.bg||"#eff6ff"),display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,flexShrink:0,color:isSel?"#fff":(dc?.color||"#2563eb")}}>{isSel?"✓":(dc?.icon||"👤")}</div>
                      <span className={isSel?undefined:"vkb-x-3"} style={{fontWeight:isSel?700:500,fontSize:13,color:isSel?(dc?.color||"#2563eb"):"#475569"}}>{p.nama}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {selPekerja.length>0&&(
              <div className="vkb-l-hijau vkb-x-hijau" style={{padding:"8px 12px",background:"#f0fdf4",borderRadius:8,marginBottom:14,fontSize:12,color:"#16a34a",fontWeight:600}}>
                ✓ {selPekerja.length} operator dipilih: {selPekerja.map(id=>pekerja.find(p=>p.id===id)?.nama).filter(Boolean).join(", ")}
              </div>
            )}
            <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
              <Btn outline color="#64748b" onClick={()=>{setAssignModal(null);setSelPekerja([]);}}>Batal</Btn>
              <Btn color="#1d4ed8" onClick={confirmDistribute}>{assignModal.isExisting?"Simpan":"Distribusi"}</Btn>
            </div>
          </Modal>
        );
      })()}
      <style>{CSS_RHM}</style>
    </div>
  );
}
