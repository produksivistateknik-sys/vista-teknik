import { useState, useEffect, useRef, Suspense } from 'react'
import { lazyP } from '../lib/lazyPrefetch';
import { supabase } from '../lib/supabase'
import { activityLogService } from '../services/activityLogService'
import { workOrderService } from '../services/workOrderService'
import { konfirmasiHapusPanel } from '../lib/konfirmasiHapusPanel'
import { rawScheduleService, pesanPanelBelumFcs, pesanLengkapiDilewati, type StatusFcsWo } from '../services/rawScheduleService'
import { generateAndSaveToRawSchedule, PESAN_GAGAL_MUAT_TANDA } from '../services/fcsService'
import { PANEL_TYPES } from '../constants/panelTypes'
import { initChecklist, checklistEntryPunyaKerja, isKomponenRelevant, getRelevantProsesForKode, woOverallCcpAware, panelOverallCcpAware } from '../lib/panelHelpers'
import { sesuaikanProgressKeQtyBaru } from '../lib/progressQtyHelpers'
import { sinkronCcpSetelahUbahQty } from '../lib/componentProcessProgress'
import { getBusbarKomponen } from '../lib/panelHelpers'
import { daftarBusbarAktif } from '../lib/kodeDikecualikan'
import { cekSebelumArsip, ringkasTimer, pisahProsesBelum, type CekPanelArsip } from '../lib/cekSebelumArsip'
import { komponenBusbarPunyaProgress } from '../lib/progressQtyHelpers'
import { PenyesuaianBusbarModal } from './PenyesuaianBusbarModal'
import { useCcpMap } from '../lib/componentProcessProgress'
import { getLocalDateStr, daysUntil, isDelayed, getStatus, pColor } from '../lib/dateHelpers'
import { setGlobalDirtyPanelIds } from '../lib/globalState'
import { usePanelQtyEditor } from '../lib/usePanelQtyEditor'
import { QtyKomponenInput } from './ui/QtyKomponenInput'
import { useWoDigitalDocs } from '../lib/useWoDigitalDocs'
import { Card, Btn, STitle, Badge, PBar, Modal, Lbl, Inp, Sel } from './ui/Primitives'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { teksHasilTemplate } from '../lib/templateJadwalWp'
import { ModalTemplateWp } from './ModalTemplateWp'
import { cariPelanggaranUrutan, teksPelanggaran } from '../lib/urutanProses'
import { statusWo, catatRevisiWo, catatWoDibuat, ringkasRevisiEdit, rincianRevisiEdit, amankan } from '../lib/woDilihat'
import { useWoRevisiLog } from '../hooks/useWoRevisiLog'
import { tagRevisi, logBelumDilihat, teksLangkah, fmtWaktuWib, MAKS_TAG, type TagRevisi } from '../lib/woRevisiTag'
import { TOKEN_KARTU_STATUS } from '../styles/tokenKartuStatus'
import { aturanHp } from '../styles/responsif'

const PdfViewer=lazyP(()=>import('./PdfViewer').then(m=>({default:m.PdfViewer})));

// Pola sama persis PermintaanAdminTab.tsx/RiwayatGudangTab.tsx - Supabase .select() diam-diam
// batasin max 1000 baris tanpa .range() (TANPA error, tanpa peringatan). Dipakai arsipkanWO() di
// bawah - raw_schedule/renhar/fcs_timer_kerja per-WO bisa nembus 1000 baris buat WO berumur
// panjang (dicek live 13 Sep 2026: WO 151 udah 581 baris fcs_timer_kerja, WO 134 udah 358 baris
// renhar, dan fcs_timer_kerja TERUS tumbuh tiap hari) - kalau kepotong diam-diam, angka jam kerja/
// ringkasan operator/snapshot jadwal yang ke-arsip PERMANEN jadi salah tanpa peringatan sama
// sekali (WO langsung is_archived:true setelahnya, gak ada cara benerin lagi).

export function ManajemenWO({woDilihat,bukaWo,woData,setWoData,createWO,updateWO,logActivity,logAct,log,user,refetchWO,highlightWoId,livePanelTypes}:any){
  // Penanda BARU/REVISI (23 Okt 2026, lib/woDilihat) - hanya akun divisi admin.
  const penandaAktif=user?.divisi==="admin"&&!!woDilihat;
  const statusKartu=(wo:any)=>penandaAktif?statusWo(wo,woDilihat.get(Number(wo.id))):null;
  const bukaKartu=(wo:any)=>{if(penandaAktif&&statusKartu(wo))bukaWo?.(Number(wo.id));};
  // Tag jenis revisi (9 Nov 2026, lib/woRevisiTag): perubahan yang BELUM dilihat admin ini (ditumpuk), hilang begitu kartu dibuka.
  // Log kosong (mis. gagal dimuat) -> dari revisi_ringkas terakhir supaya lencana tidak tampil tanpa keterangan.
  const woRevisiLog=useWoRevisiLog(penandaAktif);
  const [rincianWo,setRincianWo]=useState<number|null>(null);
  const tagKartu=(wo:any):TagRevisi[]=>{
    const t=tagRevisi(logBelumDilihat(woRevisiLog.get(Number(wo.id))||[],woDilihat?.get(Number(wo.id))));
    return t.length?t:tagRevisi([{id:0,wo_id:Number(wo.id),oleh:wo.revisi_oleh||"-",ringkas:wo.revisi_ringkas||null,waktu:wo.revisi_pada}]);
  };
  // livePanelTypes (audit egress Agu 2026) - dulu component ini fetch+build ulang bom_master/
  // panel_type_meta/panel_wp_meta sendiri (duplikat App.tsx yang udah nge-compute livePanelTypes
  // persis sama dan nge-pass ke TaskMonitoring/DetailProgress/RawSchedule/dll), sekarang reuse
  // prop yang sama biar gak double-fetch 3 tabel tiap ManajemenWO ke-mount.
  const bomPanelTypesCache=livePanelTypes;
  const getEffectiveCfg=(tipe:string)=>(bomPanelTypesCache?.[tipe]?.wps?.length>0)?bomPanelTypesCache[tipe]:(PANEL_TYPES as any)[tipe];
  const effectivePanelTypes=(bomPanelTypesCache&&Object.keys(bomPanelTypesCache).length>0)?bomPanelTypesCache:PANEL_TYPES;
  // FASE 10 (21 Sep 2026) - component_process_progress. useCcpMap (lib/componentProcessProgress.ts,
  // AUDIT 21 Sep 2026) - fetch+subscribe REALTIME, bukan fetch sekali. Dipakai baik buat badge
  // persen tampilan MAUPUN snapshot progress yang dikirim ke RPC arsip_panel (prosesArsipPanel di
  // bawah) - aman, ccp selalu mirror checklist real-time (dual-write), bukan snapshot historis-
  // per-tanggal (beda dari kekhawatiran Rencana Harian, Fase 8 - ini "progress SEKARANG", bukan
  // "progress di tanggal lampau").
  const ccpPanelIds=[...new Set(woData.flatMap((w:any)=>(w.panels||[]).map((p:any)=>p.id)))] as number[];
  const ccpMap=useCcpMap(ccpPanelIds);
  // Qty-per-komponen editor (3 Sep 2026, di-extract ke usePanelQtyEditor.ts - dipakai bareng
  // WoDigitalTab.tsx/Engineering juga). getPanel/getWoContext/applyChecklist di-bind ke woData
  // nested-per-WO punya komponen ini - behavior SAMA PERSIS kayak sebelum di-extract.
  const{selectedQtyCells,dirtyQty,handleQtyCellClick,handleQtyCopy,handleQtyPasteMulti,updateItemQty,updateItemQtyBanyak,cancelQtyEdit,saveQtyEdit}=usePanelQtyEditor({
    getPanel:(panelId)=>woData.flatMap((w:any)=>w.panels||[]).find((p:any)=>String(p.id)===panelId),
    getWoContext:(panelId)=>{const wo=woData.find((w:any)=>(w.panels||[]).some((p:any)=>String(p.id)===panelId));return wo?{id:wo.id,wo:wo.wo,proyek:wo.proyek}:undefined;},
    applyChecklist:(panelId,newChecklist)=>setWoData((prev:any)=>prev.map((w:any)=>({...w,panels:(w.panels||[]).map((p:any)=>String(p.id)===panelId?{...p,checklist:newChecklist}:p)}))),
    getEffectiveCfg,
    getUname:()=>{const sess=JSON.parse(localStorage.getItem('vista_admin_session')||'{}');return user?.name||user?.nama||sess?.nama||'Admin';},
  });
  // Gambar WO (REVISI 4 Sep 2026) - reuse useWoDigitalDocs.ts, SAMA PERSIS sumber data yang
  // dipakai Engineering (WoDigitalTab.tsx) - bukan tabel/jalur terpisah. Admin VIEWER-ONLY di
  // sini (gak ada tombol Upload) - upload tetap eksklusif Engineering, konsisten sama desain
  // awal WO Digital.
  const{wiOfPanel:wiOfPanelDoc,revisionsOf:revisionsOfDoc,currentRevOf:currentRevOfDoc}=useWoDigitalDocs();
  const fmtTglDoc=(iso:string)=>iso?new Date(iso).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})+" "+new Date(iso).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"}):"—";
  const blank={wo:"",proyek:"",target:""};
  const blankPanel={noPnl:"1",nama:"",tipe:"FS",qty:1,jumlahCell:0};
  // fcsModal/fcsLoading/fcsResult/fcsForm/selectedPanelIds/panelBobot/WIRING_PROSES/
  // BOBOT_CONFIG/selectedKomponen DIHAPUS (20 Sep 2026, retirement fcs_schedule Fase 1) -
  // seluruhnya cuma dipakai modal "Generate FCS" yang gak reachable dari UI manapun (lihat
  // fcsService.ts). BOBOT_CONFIG malah sudah gak kepakai lagi sebelum ini (dideklarasi,
  // gak pernah dibaca). quickGenModal dkk di bawah (alur v2, generateAndSaveToRawSchedule)
  // TETAP dipertahankan, itu yang aktif dipakai.
  const [quickGenModal,setQuickGenModal]=useState<any>(null);
  const [quickGenTanggal,setQuickGenTanggal]=useState(new Date().toISOString().slice(0,10));
  const [quickGenLoading,setQuickGenLoading]=useState(false);
  const [quickGenResult,setQuickGenResult]=useState<any>(null);
  const [quickGenSelectedPanelIds,setQuickGenSelectedPanelIds]=useState<number[]>([]);
  // TEMPLATE WP (22 Okt 2026, tahap 2): FCS menata proses/WP per Day ke-n template jenis panel (lib/templateJadwalWp).
  // Template otomatis dari jenis panel, bisa diganti per panel; "tanpa template" = cara lama (ikut kapasitas).
  const [quickGenPakaiTemplate,setQuickGenPakaiTemplate]=useState(true);
  const [quickGenPola,setQuickGenPola]=useState<Record<number,string>>({});
  const [tipeBerTemplate,setTipeBerTemplate]=useState<string[]|null>(null);
  const [editTemplateWp,setEditTemplateWp]=useState(false);
  const [muatTemplateKe,setMuatTemplateKe]=useState(0);
  useEffect(()=>{
    if(!quickGenModal)return;
    let batal=false;
    fetchAllPaged((dari,sampai)=>(supabase.from('template_jadwal_wp' as any).select('tipe_panel,proses,wp') as any).order('tipe_panel').order('proses').order('wp').range(dari,sampai))
      .then(rows=>{if(!batal)setTipeBerTemplate([...new Set<string>(rows.map((r:any)=>r.tipe_panel))].sort());})
      .catch(err=>{console.error('[FCS] baca template_jadwal_wp gagal:',err);if(!batal){setTipeBerTemplate([]);alert('Gagal membaca template WP: '+(err?.message||err)+'\nFCS tetap bisa dijalankan tanpa template.');}});
    return()=>{batal=true};
  },[quickGenModal,muatTemplateKe]);
  // STATUS FCS per WO (12 Nov 2026, keputusan user): panel tambahan tidak lagi dijadwalkan otomatis -> kartu WO memberi
  // penanda "N panel belum FCS" & modal FCS mencentang panel itu. Satu sumber: rawScheduleService.statusFcsPerWo.
  // Dimuat ulang saat daftar WO/panel berubah, setelah Simpan Edit WO, dan setelah FCS. Gagal baca = penanda tidak tampil
  // + console.error (tidak menghalangi kerja; modal FCS tetap mencentang semua panel seperti dulu).
  const [statusFcs,setStatusFcs]=useState<Map<number,StatusFcsWo>>(new Map());
  const [muatStatusFcs,setMuatStatusFcs]=useState(0);
  const kunciPanelWo=woData.map((w)=>w.id+':'+(w.panels||[]).map((p)=>p.id).join('.')).join(',');
  useEffect(()=>{
    let batal=false;
    const ids=woData.map((w)=>Number(w.id));
    rawScheduleService.statusFcsPerWo(ids)
      .then(m=>{if(!batal)setStatusFcs(m);})
      .catch(err=>{console.error('[Manajemen WO] baca status FCS gagal:',err);if(!batal)setStatusFcs(new Map());});
    return()=>{batal=true};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[kunciPanelWo,muatStatusFcs]);
  // Centang bawaan modal FCS: WO yang sudah di-FCS -> hanya panel yang belum punya jadwal; WO baru -> semua panel.
  // Penjaga balapan: hasil baca diabaikan bila modal sudah dibuka utk WO lain / ditutup, atau centang sudah diubah user
  // (setiap perubahan centang manual menaikkan fcsCentangKe).
  const fcsCentangKe=useRef(0);
  const bukaFcs=async(wo)=>{
    const ke=++fcsCentangKe.current;
    setQuickGenModal(wo);setQuickGenTanggal(getLocalDateStr());setQuickGenResult(null);setQuickGenPola({});setQuickGenPakaiTemplate(true);setTipeBerTemplate(null);
    setQuickGenSelectedPanelIds((wo.panels||[]).map((p)=>p.id));
    try{
      const st=(await rawScheduleService.statusFcsPerWo([Number(wo.id)])).get(Number(wo.id));
      if(st)setStatusFcs(prev=>{const m=new Map(prev);m.set(Number(wo.id),st);return m;});
      if(fcsCentangKe.current!==ke)return;
      if(st?.sudahFcs&&st.belum.length>0)setQuickGenSelectedPanelIds(st.belum.map(p=>p.id));
    }catch(err){
      console.error('[FCS] baca status FCS gagal - semua panel dicentang:',err);
      if(fcsCentangKe.current===ke)alert('Gagal membaca panel mana yang belum di-FCS: '+(err instanceof Error?err.message:String(err))+'\n\nSemua panel dicentang - periksa pilihan panel sebelum Generate.');
    }
  };
  const [form,setForm]=useState(blank);
  const [panels,setPanels]=useState([{...blankPanel}]);
  const [editId,setEditId]=useState(null);
  // AUDIT FIX (21 Sep 2026, investigasi "panel hilang dari Raw Schedule") - save() manggil
  // saveWOWithSplit() yang isinya beberapa await berurutan (bisa ~1-2 detik) sebelum akhirnya
  // setOpen(false). Tombol "Simpan" TIDAK pernah di-disable selama proses itu - 2x klik cepat
  // (atau double-click gak sengaja) bisa nge-trigger 2 pemanggilan saveWOWithSplit() PARALEL utk
  // WO yang sama, resiko race di logika cleanup panel/raw_schedule-nya (lihat komentar panjang di
  // workOrderService.ts). Guard ini cuma cegah DOUBLE-SUBMIT dari sisi UI - gak mengubah/menghapus
  // data apa pun, murni defensif.
  const [savingWO,setSavingWO]=useState(false);
  // Gambar WO viewer (9 Sep 2026 fix) - dulu tombol "Lihat" pakai window.open(file_url) LANGSUNG
  // ke URL R2 mentah, bypass total PdfViewer.tsx (yang benar-benar dipakai Engineering di
  // WoDigitalTab.tsx - iframe+proxy /pdf-proxy/* biar PDF cross-origin tampil inline, bukan
  // native/download). Disamakan persis pola WoDigitalTab.tsx: state `viewing` + early-return.
  const [viewing,setViewing]=useState<{url:string,title:string,subtitle?:string}|null>(null);
  const [delId,setDelId]=useState(null);
  const [open,setOpen]=useState(false);
  const [expandedWo,setExpandedWo]=useState({});
  const [expandedPanel,setExpandedPanel]=useState({});
  // Scroll+highlight ke WO tertentu (dipicu klik notifikasi push "WO Baru Ditambahkan" -
  // highlightWoId datang dari App.tsx via query param ?wo_id=). glowWoId cuma nyala sebentar
  // (efek visual sementara), beda dari expandedWo yang permanen sampai user collapse manual.
  const woCardRefs=useRef<Record<number,HTMLDivElement|null>>({});
  const [glowWoId,setGlowWoId]=useState<number|null>(null);
  useEffect(()=>{
    if(!highlightWoId)return;
    const id=Number(highlightWoId);
    if(!woData.some((w:any)=>w.id===id))return; // WO-nya belum ke-load di state, tunggu render berikutnya
    setExpandedWo((p:any)=>({...p,[id]:true}));
    setGlowWoId(id);
    const el=woCardRefs.current[id];
    if(el)el.scrollIntoView({behavior:"smooth",block:"center"});
    const t=setTimeout(()=>setGlowWoId((cur)=>cur===id?null:cur),3000);
    return()=>clearTimeout(t);
  },[highlightWoId,woData]);
  const [arsipModal,setArsipModal]=useState<any>(null);
  // Penyesuaian Busbar (2 Okt 2026, KHUSUS Admin - WoDigitalTab/Engineering sengaja tidak) - antrian
  // panel yang perlu ditanya setelah simpan qty (Edit Qty / Edit WO), atau dari tombol "Sesuaikan Busbar".
  const [busbarAntrian,setBusbarAntrian]=useState<{panelId:number;pemicu:string|null}[]>([]);
  // (23 Des 2026) kode bertanda tidak dipakai/tidak diperlukan tidak ikut ditanya - lib/kodeDikecualikan (tanpa tanda = sama)
  const panelPunyaBusbar=(p:any)=>!!p&&daftarBusbarAktif(getBusbarKomponen(p.tipe),p.id).some((k:string)=>komponenBusbarPunyaProgress(p.checklist?.[k]));
  const tanyaBusbar=(panelId:number,pemicu:string|null)=>{
    const p=woData.flatMap((w:any)=>w.panels||[]).find((x:any)=>Number(x.id)===Number(panelId));
    if(panelPunyaBusbar(p))setBusbarAntrian(a=>a.some(x=>x.panelId===Number(panelId))?a:[...a,{panelId:Number(panelId),pemicu}]);
  };
  const [arsipLoading,setArsipLoading]=useState(false);
  const [arsipPanelModal,setArsipPanelModal]=useState<any>(null);
  const [selArsipPanelIds,setSelArsipPanelIds]=useState<Set<number>>(new Set());
  const [arsipPanelLoading,setArsipPanelLoading]=useState(false);

  const toggleArsipPanelId=(id:number)=>{
    setSelArsipPanelIds(prev=>{
      const next=new Set(prev);
      next.has(id)?next.delete(id):next.add(id);
      return next;
    });
  };

  // CEK SEBELUM ARSIP (12 Nov 2026, lapis 3 - NONBLOKIR): proses relevan < 100% atau timer menyala -> dialog
  // "Tetap arsipkan" / "Batal" (lib/cekSebelumArsip). Tanpa temuan -> langsung arsip seperti dulu. RPC tidak berubah.
  // Daftar panel yang DIPERIKSA dikunci (ids) & diteruskan ke prosesArsipPanel - pilihan yang berubah sesudahnya tidak ikut
  // (temuan bug-detector). Selama "Memeriksa..." Batal/✕/centang dikunci; bila modal arsip sudah tertutup/berganti WO saat
  // pemeriksaan selesai, arsip dibatalkan.
  const [cekArsip,setCekArsip]=useState<{temuan:CekPanelArsip[];galat:string|null;ids:number[]}|null>(null);
  const [cekArsipLoading,setCekArsipLoading]=useState(false);
  const modalArsipRef=useRef<unknown>(null);
  useEffect(()=>{modalArsipRef.current=arsipPanelModal;},[arsipPanelModal]);
  const mulaiArsipPanel=async()=>{
    if(selArsipPanelIds.size===0||cekArsipLoading||arsipPanelLoading)return;
    const modal=arsipPanelModal;const ids=[...selArsipPanelIds];
    setCekArsipLoading(true);
    let hasil:{temuan:CekPanelArsip[];galat:string|null};
    try{hasil=await cekSebelumArsip(supabase,(modal.panels||[]).filter((p)=>ids.includes(p.id)),ccpMap);}
    catch(err){console.error('[Arsip panel] cek sebelum arsip gagal:',err);hasil={temuan:[],galat:'Pemeriksaan sebelum arsip gagal. Rincian di konsol.'};}
    setCekArsipLoading(false);
    if(modalArsipRef.current!==modal)return; // modal ditutup / WO lain - jangan arsipkan
    if(hasil.temuan.length>0||hasil.galat){setCekArsip({...hasil,ids});return;}
    await prosesArsipPanel(ids);
  };

  const prosesArsipPanel=async(idsDiperiksa?:number[])=>{
    const idDipilih=new Set<number>(idsDiperiksa||[...selArsipPanelIds]);
    if(idDipilih.size===0)return;
    setArsipPanelLoading(true);
    const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
    const uname=user?.name||user?.nama||sess?.nama||"Admin";
    const panelsToArsip=(arsipPanelModal.panels||[]).filter((p:any)=>idDipilih.has(p.id));
    const gagal:string[]=[];
    let sukses=0;
    for(const p of panelsToArsip){
      const progress=panelOverallCcpAware(p,undefined,ccpMap);
      // (12 Okt 2026, tahap C insiden WO 076) Dulu permintaan + permintaan_item + fcs_tracking_komponen
      // DIHAPUS dari browser (tanpa cek hasil) supaya FK permintaan tidak menolak arsip. Sekarang 1 RPC
      // atomik arsip_panel_aman: permintaan barang TETAP UTUH (dilepas ke panel_id_arsip, disambung lagi
      // saat unarsip), fcs_tracking_komponen ikut dipindah ke arsip oleh arsip_panel.
      const{error}=await supabase.rpc("arsip_panel_aman" as any,{p_panel_id:p.id,p_user:uname,p_progress:progress} as any);
      if(error){console.error('[Arsip panel] gagal',p.id,error);gagal.push(p.nama+": "+error.message);}
      else{
        sukses++;
        await activityLogService.insert({
          user_name:uname,action:"ARSIP PANEL",
          description:"Arsip panel "+p.nama+" ("+progress+"%) dari WO "+arsipPanelModal.wo+" - "+arsipPanelModal.proyek,
          module:"wo",halaman:"Manajemen WO",proyek:arsipPanelModal.proyek||"",panel:p.nama,wo_number:arsipPanelModal.wo,
        });
      }
    }
    setArsipPanelLoading(false);
    if(refetchWO)await refetchWO();
    if(gagal.length>0){
      alert(sukses+" panel berhasil diarsipkan.\n\nGagal ("+gagal.length+"):\n"+gagal.join("\n"));
    } else {
      alert(sukses+" panel berhasil diarsipkan dan disembunyikan dari Raw Schedule/Rencana Harian/Outstanding.");
    }
    setArsipPanelModal(null);
    setSelArsipPanelIds(new Set());
  };

  const arsipkanWO=async(wo:any)=>{
    setArsipLoading(true);
    try{
      const panelIds=(wo.panels||[]).map((p:any)=>p.id);
      const totalPanel=panelIds.length;
      const totalKomponen=(wo.panels||[]).reduce((s:number,p:any)=>s+Object.keys(p.checklist||{}).length,0);

      // Ambil semua raw_schedule/renhar/fcs_timer_kerja untuk WO ini - WAJIB dipaginasi (AUDIT FIX
      // 13 Sep 2026, lihat komentar fetchAllPaged di atas) - ini snapshot SEKALI-JALAN yang
      // di-insert PERMANEN ke fcs_arsip_wo, kalau kepotong diam-diam di 1000 baris gak ada cara
      // benerin lagi setelahnya.
      const rawRows=await fetchAllPaged((from,to)=>supabase.from("raw_schedule").select("*").eq("wo_id",wo.id).range(from,to));
      const renharRows=await fetchAllPaged((from,to)=>supabase.from("renhar").select("*").eq("wo_id",wo.id).range(from,to));
      const timerRows=panelIds.length>0?await fetchAllPaged((from,to)=>supabase.from("fcs_timer_kerja").select("*,pekerja(nama)").in("panel_id",panelIds).range(from,to)):[];
      // Kendala produksi (23 Okt 2026): kendala panel WO ini + kendala "Umum" proyeknya (tabel kendala_produksi,
      // tidak terhapus), termasuk status teratasi. Dulu selalu [] (tabel kendala lama tanpa relasi WO).
      const kendalaRows:any[]=[
        ...(panelIds.length>0?await fetchAllPaged((from,to)=>(supabase.from("kendala_produksi" as any).select("*") as any).in("panel_id",panelIds).is("dihapus_pada",null).order("id").range(from,to)):[]),
        ...await fetchAllPaged((from,to)=>(supabase.from("kendala_produksi" as any).select("*") as any).eq("proyek",wo.proyek).is("panel_id",null).is("dihapus_pada",null).order("id").range(from,to)),
      ];

      const totalJamKerja=(timerRows||[]).reduce((s:number,t:any)=>s+Number(t.durasi_menit||0),0)/60;

      const ringkasanOperatorMap:Record<string,{nama:string,totalMenit:number,jumlahSesi:number}>={};
      (timerRows||[]).forEach((t:any)=>{
        const nama=t.pekerja?.nama||"Tidak diketahui";
        if(!ringkasanOperatorMap[nama])ringkasanOperatorMap[nama]={nama,totalMenit:0,jumlahSesi:0};
        ringkasanOperatorMap[nama].totalMenit+=Number(t.durasi_menit||0);
        ringkasanOperatorMap[nama].jumlahSesi++;
      });
      const ringkasanOperator=Object.values(ringkasanOperatorMap);

      const rincianPanel=(wo.panels||[]).map((p:any)=>({
        id:p.id,nama:p.nama,tipe:p.tipe,qty:p.qty,
        totalKomponen:Object.keys(p.checklist||{}).length,
      }));

      const tanggalSelesaiAktual=getLocalDateStr();
      const selisihHari=Math.round((new Date(tanggalSelesaiAktual).getTime()-new Date(wo.target).getTime())/86400000);
      const statusKetepatan=selisihHari<=0?"tepat_waktu":"telat";

      const{error}=await supabase.from("fcs_arsip_wo").insert({
        wo_id:wo.id,wo_number:wo.wo,proyek:wo.proyek,
        target_selesai:wo.target,tanggal_selesai_aktual:tanggalSelesaiAktual,
        status_ketepatan:statusKetepatan,selisih_hari:Math.abs(selisihHari),
        total_panel:totalPanel,total_komponen:totalKomponen,total_jam_kerja:totalJamKerja,
        ringkasan_operator:ringkasanOperator,rincian_panel:rincianPanel,
        catatan_kendala:kendalaRows||[],
        snapshot_raw_schedule:rawRows||[],snapshot_renhar:renharRows||[],
        diarsipkan_oleh:user?.name||user?.nama||"Admin",
      });

      if(error){alert("Gagal arsipkan: "+error.message);setArsipLoading(false);return;}

      // Tandai WO sebagai sudah diarsipkan, supaya tidak muncul lagi di tampilan aktif
      await supabase.from("work_orders").update({is_archived:true}).eq("id",wo.id);

      const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
      const uname=user?.name||user?.nama||sess?.nama||"Admin";
      await activityLogService.insert({
        user_name:uname,action:"ARSIPKAN WO",
        description:"Arsipkan WO "+wo.wo+" ("+wo.proyek+") - "+totalPanel+" panel, "+totalKomponen+" komponen",
        module:"wo",halaman:"Manajemen WO",proyek:wo.proyek||"",panel:""
      });

      setArsipModal(null);
      if(refetchWO)await refetchWO();
      alert("WO "+wo.wo+" berhasil diarsipkan dan disembunyikan dari tampilan aktif!");
    }catch(err:any){
      alert("Terjadi kesalahan: "+err.message);
    }
    setArsipLoading(false);
  };

  // conflictSink opsional (8 Agu 2026): dipakai save() buat kumpulin peringatan kalau qty PANEL
  // diturunkan sampai bikin qty komponen ikut turun di bawah qtyProses yang udah dikerjakan operator -
  // sama kelas masalahnya kayak yang dicek saveQtyEdit, tapi lewat jalur qty PANEL (modal Edit WO), bukan qty per-komponen di grid.
  // qtyChangeSink opsional (8 Agu 2026): kumpulin {kode,newQty} per panelId buat sync ke
  // raw_schedule (rawScheduleService.syncQtyAfterEdit) setelah save() sukses - jalur qty PANEL ini
  // dulu gak pernah nyentuh raw_schedule sama sekali, beda dari saveQtyEdit yang udah disinkron.
  const buildNp=(list:any[],freshChecklistMap?:Record<string,any>,conflictSink?:string[],qtyChangeSink?:Record<string,{kode:string,oldQty:number,newQty:number}[]>)=>list.filter(p=>p.nama).map((p,i)=>{
    if((p as any).id){
      const newQty=Number(p.qty)||1;
      const origQty=(p as any)._origQty!==undefined?Number((p as any)._origQty)||1:newQty;
      const freshChecklist=freshChecklistMap?.[String((p as any).id)];
      let finalChecklist=freshChecklist||(p as any).checklist||initChecklist(p.tipe,newQty);
      if(origQty!==newQty&&origQty>0&&(p as any).checklist){
        const ratio=newQty/origQty;
        const scaledChecklist:any={};
        const cfg=conflictSink?getEffectiveCfg(p.tipe):null;
        const panelIdStr=String((p as any).id);
        Object.entries(finalChecklist).forEach(([kode,cl]:any)=>{
          const newKodeQty=Math.round((cl.qty||0)*ratio);
          // Persen ikut disesuaikan ke qty baru (2 Okt 2026) - helper yang SAMA dgn grid Edit Qty.
          scaledChecklist[kode]=sesuaikanProgressKeQtyBaru({...cl},cl.qty||0,newKodeQty)||{...cl,qty:newKodeQty};
          scaledChecklist[kode]={...scaledChecklist[kode],qty:newKodeQty};
          if(qtyChangeSink&&newKodeQty!==(cl.qty||0)){
            if(!qtyChangeSink[panelIdStr])qtyChangeSink[panelIdStr]=[];
            qtyChangeSink[panelIdStr].push({kode,oldQty:cl.qty||0,newQty:newKodeQty});
          }
          if(conflictSink){
            const maxQtyProses=Math.max(0,...Object.values(cl.qtyProses||{}).map((v:any)=>Number(v)||0));
            const nama=cfg?.wps?.flatMap((w:any)=>w.items).find((it:any)=>it.kode===kode)?.nama||kode;
            if(maxQtyProses>newKodeQty){
              conflictSink.push(`${p.nama} - ${nama}: progress sudah dikerjakan ${maxQtyProses}, qty baru cuma ${newKodeQty}`);
            } else if(newKodeQty<=0&&(cl.qty||0)>0&&checklistEntryPunyaKerja(cl)){
              // Qty jadi 0 (1 Okt 2026) - bakal dihapus dari jadwal ke depan (sinkronJadwalSetelahUbahQty).
              conflictSink.push(`${p.nama} - ${nama}: qty jadi 0 padahal sudah pernah dikerjakan - akan DIHAPUS dari jadwal hari ini & ke depan`);
            }
          }
        });
        finalChecklist=scaledChecklist;
      }
      return{
        id:(p as any).id,noPnl:Number((p as any).no_pnl??p.noPnl)||i+1,nama:p.nama,tipe:p.tipe,qty:newQty,
        checklist:finalChecklist,
        // (18 Okt 2026) snapshot dasar finalChecklist - service cuma mengirim SELISIHNYA (lib/checklistMerge)
        ...(freshChecklist?{checklistDasar:freshChecklist}:{}),
        catatan:(p as any).catatan||"",
        jumlahCell:Number((p as any).jumlahCell)||0,
      };
    }
    return{
      noPnl:Number((p as any).no_pnl??p.noPnl)||i+1,nama:p.nama,tipe:p.tipe,qty:Number(p.qty)||1,
      checklist:initChecklist(p.tipe,Number(p.qty)||1,bomPanelTypesCache),catatan:"",
      jumlahCell:Number((p as any).jumlahCell)||0,
    };
  });

  const save=async()=>{
    if(savingWO)return;
    setSavingWO(true);
    try{
    const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
    const uname=user?.name||user?.nama||sess?.nama||"Admin";
    if(editId){
      // Snapshot SEBELUM update - buat deteksi "revisi WO" (field WO berubah) vs "tambah panel"
      // (baris tanpa id ditambahkan) di bawah, notifikasi (REVISI 5 Sep 2026). Diambil dari
      // woData (belum ke-overwrite sampai refetchWO() di bawah), bukan dari form/panels yang
      // udah keburu mutasi state lokal pas modal dibuka.
      const origWo=woData.find((w:any)=>w.id===editId);
      const woFieldsChanged=origWo&&(origWo.wo!==form.wo||origWo.proyek!==form.proyek||origWo.target!==form.target);
      const newPanelNames=panels.filter(p=>p.nama&&!(p as any).id).map(p=>p.nama);
      // (10 Okt 2026, insiden WO 076) Panel yang tidak ada di form (baris dihapus / nama dikosongkan) akan
      // DIHAPUS PERMANEN - konfirmasi dampaknya SEBELUM apa pun disimpan; ber-permintaan = dibatalkan.
      if(!(await konfirmasiHapusPanel(editId,panels.filter(p=>p.nama&&(p as any).id).map(p=>(p as any).id))))return;
      // (10 Okt 2026) URUTAN SIMPAN: semua baca/konfirmasi dulu -> hapus panel (RPC atomik, bisa DITOLAK)
      // -> BARU header WO. Dulu header WO disimpan paling awal, jadi kalau hapus panel ditolak (atau
      // konfirmasi qty dibatalkan) header sudah terlanjur berubah = WO setengah tersimpan.
      {
        // ambil checklist TERBARU dari DB biar gak nimpa edit qty admin lain yang masuk selagi modal ini kebuka
        const panelIds=panels.filter(p=>p.nama&&(p as any).id).map(p=>(p as any).id);
        let freshChecklistMap:Record<string,any>={};
        if(panelIds.length>0){
          const{data:freshRows,error:freshErr}=await supabase.from("panels").select("id,checklist").in("id",panelIds);
          if(freshErr)throw new Error('Gagal membaca checklist panel: '+freshErr.message);
          freshChecklistMap=Object.fromEntries((freshRows||[]).map((r:any)=>[String(r.id),r.checklist]));
        }
        const groups:Record<string,any[]>={};
        panels.filter(p=>p.nama).forEach(p=>{
          const tgl=(p as any).tanggal||form.target;
          if(!groups[tgl])groups[tgl]=[];
          groups[tgl].push(p);
        });
        const konflikListPanel:string[]=[];
        const qtyChangeSinkPanel:Record<string,{kode:string,oldQty:number,newQty:number}[]>={};
        const groupedPanels=Object.keys(groups).map(tgl=>({tanggal:tgl,panels:buildNp(groups[tgl],freshChecklistMap,konflikListPanel,qtyChangeSinkPanel)}));
        if(konflikListPanel.length>0){
          const lanjutPanel=window.confirm(
            'PERINGATAN: qty panel diubah sehingga qty sejumlah komponen ikut berkurang di bawah progress yang sudah dikerjakan operator:\n\n'+
            konflikListPanel.join('\n')+
            '\n\nUnit yang sudah dikerjakan TIDAK diubah/dipotong - persen dihitung ulang terhadap qty baru (maks 100%). '+
            'Operator mungkin perlu koreksi manual di Vista Pekerja setelah ini. Lanjutkan simpan?'
          );
          if(!lanjutPanel)return;
        }
        // Hapus panel yang tidak ada di form SEBELUM header WO disimpan (gagal/ditolak = throw, header utuh).
        const idHapus=await workOrderService.panelAkanDihapus(editId,panelIds);
        if(idHapus.length>0)await workOrderService.hapusPanelAman(idHapus,uname,form.wo,form.proyek);
        const result=await updateWO(editId,{wo:form.wo,proyek:form.proyek,target:form.target});
        if(!result.success)throw new Error('Header WO gagal disimpan: '+(result.error||'tidak diketahui')+(idHapus.length>0?' (panel yang dihapus sudah terhapus)':''));
        // (A1.6) peringatan jadwal (lengkapi proses dilewati saat ganti tipe / ubah qty) dikumpulkan & ditampilkan setelah simpan
        const peringatanJadwal:string[]=[...(await workOrderService.saveWOWithSplit(editId,form.wo,form.proyek,form.target,groupedPanels,uname)).peringatanJadwal];
        // FITUR (8 Agu 2026): sync qtyPerKomponen di raw_schedule yang udah ada - sama seperti
        // saveQtyEdit, biar jalur qty PANEL ini juga gak ninggalin raw_schedule basi.
        // REVISI (1 Okt 2026): lewat pintu sinkron bersama - qty jadi 0 dihapus dari jadwal ke
        // depan, qty dari 0 dijadwalkan, sisanya angka disesuaikan (sama persis jalur grid qty).
        const gagalSinkron:string[]=[];
        for(const panelIdStr of Object.keys(qtyChangeSinkPanel)){
          try{
            // Persen di component_process_progress ikut disesuaikan (2 Okt 2026) - sama dgn grid Edit Qty.
            await sinkronCcpSetelahUbahQty(Number(panelIdStr),qtyChangeSinkPanel[panelIdStr],uname);
            const sj=await rawScheduleService.sinkronJadwalSetelahUbahQty(Number(panelIdStr),qtyChangeSinkPanel[panelIdStr],uname);
            if(sj.lengkapiDilewati)peringatanJadwal.push(pesanLengkapiDilewati(sj.panelNama||"#"+panelIdStr));
          }catch(err:any){
            console.error('[Edit WO] sinkron jadwal gagal panel '+panelIdStr+':',err);
            // (A1.7) nama panel, bukan id; pesan tanda sudah memuat nama panel
            const namaP=groupedPanels.flatMap(g=>g.panels).find(p=>'id' in p&&String(p.id)===panelIdStr)?.nama||('#'+panelIdStr);
            const pesanErr=String(err?.message||err);
            gagalSinkron.push(pesanErr.startsWith(PESAN_GAGAL_MUAT_TANDA)?pesanErr:'Panel '+namaP+': '+pesanErr);
          }
        }
        // (A1.7) SATU alert di akhir: gagal sinkron + peringatan jadwal (unik - tipe & qty berubah dlm 1 simpanan = sinkron 2x, pesan sama) + panel belum FCS
        const pesanAkhir:string[]=[];
        if(gagalSinkron.length>0)pesanAkhir.push('Sinkron jadwal GAGAL:\n\n'+gagalSinkron.join('\n\n'));
        const peringatanUnik=[...new Set(peringatanJadwal)];
        if(peringatanUnik.length>0)pesanAkhir.push(peringatanUnik.join('\n\n'));
        Object.keys(qtyChangeSinkPanel).forEach(pid=>tanyaBusbar(Number(pid),'qty panel diubah lewat Edit WO'));
        // Panel BARU di WO yang sudah di-FCS TIDAK lagi dijadwalkan otomatis (12 Nov 2026, keputusan user) - hanya
        // diberi tahu; planner menjalankan ⏱ FCS (panel yang belum di-FCS sudah dicentang otomatis di modal FCS).
        try{
          const belumFcs=await rawScheduleService.panelBaruBelumFcsSetelahEditWo(form.wo,form.proyek);
          if(belumFcs.length>0)pesanAkhir.push(pesanPanelBelumFcs(belumFcs));
        }catch(err:any){
          console.error('[Edit WO] WO tersimpan, cek panel belum FCS gagal:',err);
          pesanAkhir.push('Cek panel yang belum dijadwalkan GAGAL: '+(err?.message||err)+'\n\nCek tombol ⏱ FCS di Manajemen WO.');
        }
        if(pesanAkhir.length>0)alert('WO BERHASIL disimpan.\n\n'+pesanAkhir.join('\n\n────────\n\n'));
        setMuatStatusFcs(n=>n+1);
        if(refetchWO)await refetchWO();
        if(log) await log("EDIT WO","Edit WO "+form.wo+" - "+form.proyek,"work_orders",{module:"wo",action_type:"update",proyek:form.proyek,wo_number:form.wo,halaman:"Manajemen WO"});
        // Penanda REVISI (23 Okt 2026): deadline/proyek/qty panel/tambah-hapus panel - pelaku otomatis dianggap sudah melihat.
        // Gagal mencatat penanda TIDAK menggagalkan simpan (lib/woDilihat amankan).
        if(origWo){
          // (9 Nov 2026) rincian terstruktur ikut dikirim (tag jenis revisi); teks ringkas tetap sama.
          const ubah={lama:{proyek:origWo.proyek,target:origWo.target,panels:(origWo.panels||[]).map((p:any)=>({id:p.id,nama:p.nama,qty:p.qty}))},
            baru:{proyek:form.proyek,target:form.target,panels:panels.map((p:any)=>({id:p.id,nama:p.nama,qty:Number(p.qty)||0}))}};
          const ringkas=ringkasRevisiEdit(ubah);
          if(ringkas)await amankan(()=>catatRevisiWo(supabase,[editId],uname,ringkas,rincianRevisiEdit(ubah)));
        }
        // Push notif "revisi WO"/"tambah panel" (REVISI 5 Sep 2026) - fitur tambahan, GAGAL DI
        // SINI TIDAK BOLEH gagalin proses simpan yang udah beres di atas, try/catch sendiri.
        if(woFieldsChanged){
          try{
            await supabase.functions.invoke("notify-wo-baru",{body:{trigger:"revisi_wo",wo_id:editId,wo_number:form.wo,proyek:form.proyek,target:form.target,admin_nama:uname}});
          }catch{/* notifikasi gagal - diabaikan */}
        }
        if(newPanelNames.length>0){
          try{
            await supabase.functions.invoke("notify-wo-baru",{body:{trigger:"tambah_panel",wo_id:editId,wo_number:form.wo,proyek:form.proyek,admin_nama:uname,panel_names:newPanelNames}});
          }catch{/* notifikasi gagal - diabaikan */}
        }
      }
    } else {
      const np=buildNp(panels);
      const result=await createWO({wo:form.wo,proyek:form.proyek,target:form.target});
      if(result.success){
        await workOrderService.savePanels(result.data.id, np);
        const{data:freshPanels}=await supabase.from("panels").select("*").eq("wo_id",result.data.id).order("no_pnl",{ascending:true});
        const newWo={...result.data,panels:(freshPanels??np).map((p:any)=>({...p,noPnl:p.no_pnl??p.noPnl}))};
        setWoData(prev=>{
          if(prev.some(w=>w.id===result.data.id)){
            return prev.map(w=>w.id===result.data.id?newWo:w);
          }
          return [...prev,newWo];
        });
        if(log) await log("TAMBAH WO","Tambah WO "+form.wo+" - "+form.proyek,"work_orders",{module:"wo",action_type:"create",proyek:form.proyek,wo_number:form.wo,halaman:"Manajemen WO"});
        await amankan(()=>catatWoDibuat(supabase,result.data.id,uname,false)); // penanda BARU (pembuat dianggap sudah melihat)
        // Push notif ke admin + SEMUA divisi operator (REVISI 5 Sep 2026, dulu admin doang) -
        // fitur tambahan, GAGAL DI SINI TIDAK BOLEH gagalin proses simpan yang udah beres di
        // atas, makanya dibungkus try/catch sendiri dan gak di-await sebagai bagian kondisi apapun.
        try{
          await supabase.functions.invoke("notify-wo-baru",{body:{trigger:"baru",wo_id:result.data.id,wo_number:form.wo,proyek:form.proyek,target:form.target,admin_nama:uname}});
        }catch{/* notifikasi gagal - diabaikan, WO tetap tersimpan */}
      }
    }
    setOpen(false);
    }catch(err:any){
      // (10 Okt 2026) dulu tanpa catch - kegagalan simpan (mis. hapus panel ditolak) tidak terlihat sama sekali.
      console.error('[Manajemen WO] simpan WO gagal:',err);
      alert('Gagal simpan WO: '+(err?.message||err)+'\n\nData WO/panel mungkin belum lengkap tersimpan - muat ulang dan cek sebelum mengulang.');
    }finally{
      setSavingWO(false);
    }
  };
  useEffect(()=>{
    setGlobalDirtyPanelIds(new Set(Object.keys(dirtyQty).filter(pid=>Object.keys(dirtyQty[pid]||{}).length>0)));
  },[dirtyQty]);

  if(viewing){
    return(
      <Suspense fallback={<div style={{textAlign:"center",padding:60,color:"#94a3b8",fontSize:13}}>Memuat...</div>}>
        <PdfViewer url={viewing.url} title={viewing.title} subtitle={viewing.subtitle} onBack={()=>setViewing(null)}/>
      </Suspense>
    );
  }

  return(
    <div className="fi">
      {/* Tag jenis revisi (9 Nov 2026): kuning lembut dari token bersama, terang & gelap; tombol ber-kelas "...Btn" krn globalCss gelap. */}
      <style>{TOKEN_KARTU_STATUS+`
.woTagBtn{font-size:10.5px;font-weight:700;border:1px solid var(--ks-penting);background:var(--ks-penting-soft);color:var(--ks-penting);border-radius:20px;padding:1px 8px;cursor:pointer;line-height:1.6;white-space:normal;text-align:left;font-family:inherit}
.woTagBtn:focus-visible{outline:2px solid var(--ks-penting);outline-offset:1px}
.woRincian{padding:10px 16px 12px 40px;background:var(--ks-nb-penting);border-bottom:1px dashed var(--ks-penting);font-size:12.5px;color:var(--text-primary,#1e293b);overflow-wrap:anywhere;text-align:left}
.woRincianJudul{font-size:11px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--ks-penting);margin-bottom:4px}
.woRincianJudul span{text-transform:none;font-weight:500;letter-spacing:0;color:var(--text-secondary,#64748b)}
.woRincianBaris{padding:2px 0}
.woRincianBaris span{color:var(--text-secondary,#64748b)}
${aturanHp(640, `.woRincian{padding-left:16px}`)}
`}</style>
      <div className="vkb-judul-baris" style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
        <STitle style={{marginBottom:0}}>Manajemen Work Order</STitle>
        <Btn color="#1d4ed8" onClick={()=>{setForm(blank);setPanels([{...blankPanel}]);setEditId(null);setOpen(true);}}>+ Tambah WO</Btn>
      </div>
      {woData.length===0&&!open&&(
        <div className="vkb-tirai vkb-tirai-2" style={{textAlign:"center",padding:"60px 20px",color:"#94a3b8"}}>
          <div style={{fontSize:40,marginBottom:12}}>📋</div>
          <div style={{fontSize:14,fontWeight:600}}>Belum ada Work Order</div>
          <div style={{fontSize:12,marginTop:4}}>Klik tombol "+ Tambah WO" untuk membuat WO pertama</div>
        </div>
      )}
      {[...woData].sort((a:any,b:any)=>(a.target||"9999-99-99").localeCompare(b.target||"9999-99-99")).map(wo=>{
        const pct=woOverallCcpAware(wo,ccpMap);const st=getStatus(wo.target,pct);const isExp=expandedWo[wo.id];const d=daysUntil(wo.target);
        const sKartu=statusKartu(wo);const latarKartu=sKartu==="baru"?"#ecfdf5":sKartu==="revisi"?"#fefce8":isExp?"#f8faff":"#fff";
        return(
          <div key={wo.id} ref={(el)=>{woCardRefs.current[wo.id]=el;}}>
          <Card style={{marginBottom:12,borderLeft:`3px solid ${st.color}`,padding:0,overflow:"hidden",
            ...(glowWoId===wo.id?{boxShadow:"0 0 0 3px #2563eb66",transition:"box-shadow .4s ease"}:{transition:"box-shadow .4s ease"})}}>
            <div className="vkb-kepala-kartu" style={{padding:"14px 16px",display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:8,alignItems:"center",
              cursor:"pointer",background:latarKartu,borderBottom:isExp?"1px solid #e2e8f0":"none"}}
              onClick={()=>{bukaKartu(wo);setExpandedWo(p=>({...p,[wo.id]:!p[wo.id]}));}}>
              <div style={{display:"flex",alignItems:"center",gap:10,flex:1,minWidth:0}}>
                <span style={{fontSize:12,color:"#94a3b8"}}>{isExp?"▼":"▶"}</span>
                <div>
                  <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                    <span style={{fontWeight:800,fontSize:15,fontFamily:"'DM Mono',monospace",color:"#1d4ed8"}}>WO {wo.wo}</span>
                    <span style={{color:"var(--text-primary,#1e293b)",fontWeight:700}}>{wo.proyek}</span>
                    {sKartu&&<span title={sKartu==="revisi"?`Direvisi ${wo.revisi_oleh?"oleh "+wo.revisi_oleh:""}${wo.revisi_ringkas?": "+wo.revisi_ringkas:""}`:`WO baru${wo.dibuat_oleh?" dari "+wo.dibuat_oleh:""} - belum Anda buka`}
                      style={{fontSize:10,fontWeight:800,letterSpacing:".05em",borderRadius:20,padding:"2px 8px",
                        background:sKartu==="baru"?"#16a34a":"#ca8a04",color:"#fff"}}>{sKartu==="baru"?"BARU":"REVISI"}</span>}
                    {sKartu==="revisi"&&(()=>{const tags=tagKartu(wo);const lebih=tags.length-MAKS_TAG;return(<>
                      {tags.slice(0,MAKS_TAG).map(tg=>(
                        <button key={tg.jenis} type="button" className="woTagBtn" title="Lihat yang diubah (WO belum ditandai dibuka)" aria-expanded={rincianWo===wo.id}
                          onClick={e=>{e.stopPropagation();setRincianWo(v=>v===wo.id?null:wo.id);}}>● {tg.label}</button>
                      ))}
                      {lebih>0&&<button type="button" className="woTagBtn" onClick={e=>{e.stopPropagation();setRincianWo(v=>v===wo.id?null:wo.id);}}>+{lebih} lagi</button>}
                    </>);})()}
                    <span style={{color:"#94a3b8",fontSize:12}}>📅 {wo.target}</span>
                    {pct<100&&<span style={{fontSize:11,color:st.color,fontWeight:600}}>
                      {isDelayed(wo.target)?`⚠️ -${Math.abs(d)}hr`:`H-${d}`}
                    </span>}
                  </div>
                  <div style={{marginTop:4,display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                    <Badge label={st.label} color={st.color} bg={st.bg}/>
                    <span style={{fontWeight:800,color:pColor(pct),fontFamily:"'DM Mono',monospace"}}>{pct}%</span>
                    <span style={{fontSize:11,color:"#94a3b8"}}>{(wo.panels??[]).length} panel</span>
                    {(()=>{const sf=statusFcs.get(Number(wo.id));if(!sf?.sudahFcs||!sf.belum.length)return null;return(
                      <span title={"Belum dijadwalkan (jalankan ⏱ FCS): "+sf.belum.map(p=>p.nama).join(", ")}
                        style={{fontSize:10.5,fontWeight:800,borderRadius:20,padding:"2px 8px",background:"#fff7ed",color:"#c2410c",border:"1px solid #fdba74"}}>
                        {sf.belum.length} panel belum FCS
                      </span>);})()}
                  </div>
                </div>
              </div>
              <div style={{display:"flex",gap:7}} onClick={e=>e.stopPropagation()}>
                <button onClick={()=>{bukaKartu(wo);setForm({wo:wo.wo,proyek:wo.proyek,target:wo.target});setPanels((wo.panels||[]).map(p=>({id:p.id,noPnl:(p as any).no_pnl??p.noPnl,nama:p.nama,tipe:p.tipe,qty:p.qty,checklist:p.checklist,catatan:p.catatan,jumlahCell:(p as any).jumlahCell??(p as any).jumlah_cell??0,tanggal:wo.target,_origQty:p.qty} as any)));setEditId(wo.id);setOpen(true);}}
                  style={{padding:"5px 14px",borderRadius:7,border:"1px solid #e2e8f0",background:"#f8fafc",color:"#475569",cursor:"pointer",fontSize:12,fontWeight:600}}>✏️ Edit</button>
                <button onClick={()=>{bukaFcs(wo);}}
                  style={{padding:"5px 14px",borderRadius:7,border:"1px solid #bbf7d0",background:"#f0fdf4",color:"#16a34a",cursor:"pointer",fontSize:12,fontWeight:600}}>⏱ FCS</button>
                <button onClick={()=>{setArsipPanelModal(wo);setSelArsipPanelIds(new Set());}}
                  style={{padding:"5px 14px",borderRadius:7,border:"1px solid #e2e8f0",background:"#f8fafc",color:"#475569",cursor:"pointer",fontSize:12,fontWeight:600}}>📦 Arsip</button>
                <button onClick={()=>setDelId(wo.id)}
                  style={{padding:"5px 14px",borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626",cursor:"pointer",fontSize:12,fontWeight:600}}>🗑</button>
              </div>
            </div>
            {sKartu==="revisi"&&rincianWo===wo.id&&(
              <div className="woRincian" role="region" aria-label={`Yang diubah WO ${wo.wo}`}>
                <div className="woRincianJudul">Yang diubah <span>(belum Anda buka - hilang setelah kartu dibuka)</span></div>
                {tagKartu(wo).flatMap(tg=>tg.langkah).sort((a,b)=>Date.parse(a.waktu)-Date.parse(b.waktu)).map((l,i)=>(
                  <div key={i} className="woRincianBaris"><b>{teksLangkah(l.r)}</b> <span>· oleh {l.oleh} · {fmtWaktuWib(l.waktu)}</span></div>
                ))}
              </div>
            )}
            {isExp&&[...(wo.panels||[])].sort((a:any,b:any)=>(Number(a.no_pnl)||0)-(Number(b.no_pnl)||0)).map(p=>{
              const pp=panelOverallCcpAware(p,undefined,ccpMap);const isPExp=expandedPanel[p.id];const cfg=getEffectiveCfg(p.tipe);
              // Gambar WO (REVISI 5 Sep 2026) - dulu CUMA ada di form Edit WO (klik "✏️ Edit"),
              // gak muncul sama sekali di card list biasa (list->expand langsung ke qty grid,
              // gak lewat dokumen) - ditambah di sini juga, viewer-only sama pola Edit form.
              const pWiCard=wiOfPanelDoc(p.id);
              const pCurrentCard=pWiCard?currentRevOfDoc(pWiCard.id):null;
              const pRevisionsCard=pWiCard?revisionsOfDoc(pWiCard.id):[];
              const pLainnyaCard=pRevisionsCard.filter((r:any)=>!r.is_current);
              return(
                <div key={p.id} style={{borderBottom:"1px solid #f1f5f9"}}>
                  <div style={{padding:"10px 16px 10px 28px",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",
                    cursor:"pointer",background:isPExp?"#f8fafc":"#fff",borderBottom:isPExp?"1px solid #f1f5f9":"none"}}
                    onClick={()=>setExpandedPanel(prev=>({...prev,[p.id]:!prev[p.id]}))}>
                    <span style={{fontSize:11,color:"#94a3b8"}}>{isPExp?"▼":"▶"}</span>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                        <span style={{fontWeight:700,color:"#475569",fontSize:12}}>#{p.no_pnl??p.noPnl}</span>
                        <span style={{fontWeight:700,color:"var(--text-primary,#1e293b)",fontSize:13}}>{p.nama}</span>
                      </div>
                      <div style={{display:"flex",gap:6,marginTop:4,flexWrap:"wrap",alignItems:"center"}}>
                        <Badge label={cfg?.label||p.tipe} color={cfg?.color||"#64748b"}/>
                        <Badge label={`Qty: ${p.qty}`} color="#0891b2"/>
                        <Badge label={`${pp}%`} color={pColor(pp)}/>
                        {pCurrentCard?<Badge label="📄 Berlaku" color="#16a34a" bg="#f0fdf4"/>:<Badge label="📄 Belum Ada Dokumen" color="#94a3b8" bg="#f1f5f9"/>}
                        {pCurrentCard?.rev_mark&&<span style={{fontSize:15,fontWeight:800,color:"#dc2626"}}>{pCurrentCard.rev_mark}</span>}
                      </div>
                    </div>
                    <div style={{minWidth:120}}><PBar pct={pp} h={6}/></div>
                  </div>
                  {isPExp&&(
                    <div style={{padding:"12px 16px 12px 28px",background:"#fafbff"}}>
                      <div style={{fontWeight:700,fontSize:12,color:"#1e293b",marginBottom:6}}>📄 Gambar WO</div>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 12px",marginBottom:pLainnyaCard.length>0?8:12,background:"#fff",borderRadius:8,border:"1px solid #e2e8f0",flexWrap:"wrap"}}>
                        <span style={{fontSize:12,color:"#64748b"}}>
                          {pCurrentCard?<>oleh {pCurrentCard.uploaded_by} · {fmtTglDoc(pCurrentCard.uploaded_at)}</>:"Belum ada dokumen"}
                        </span>
                        {pCurrentCard&&<button onClick={()=>setViewing({url:pCurrentCard.file_url,title:pWiCard?.judul||`Panel ${p.no_pnl??p.noPnl} - ${p.nama}`,subtitle:`WO ${wo.wo} - ${wo.proyek}${pCurrentCard.rev_mark?` · ${pCurrentCard.rev_mark}`:""} · oleh ${pCurrentCard.uploaded_by} · ${fmtTglDoc(pCurrentCard.uploaded_at)}`})}
                          style={{padding:"5px 12px",borderRadius:7,border:"1px solid #e2e8f0",background:"#f8fafc",color:"#475569",cursor:"pointer",fontSize:12,fontWeight:600,whiteSpace:"nowrap"}}>Lihat</button>}
                      </div>
                      {pLainnyaCard.length>0&&(
                        <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:12}}>
                          {pLainnyaCard.map((r:any)=>(
                            <div key={r.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"6px 10px",background:"#f8fafc",borderRadius:6,border:"1px solid #e2e8f0"}}>
                              <div style={{minWidth:0}}>
                                <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                                  {r.is_cancelled?<Badge label="❌ Dibatalkan" color="#dc2626" bg="#fef2f2"/>:<Badge label="Tidak Berlaku" color="#64748b" bg="#f1f5f9"/>}
                                  {r.rev_mark&&<span style={{fontSize:13,fontWeight:800,color:"#dc2626"}}>{r.rev_mark}</span>}
                                </div>
                                <div style={{fontSize:10,color:"#94a3b8",marginTop:2}}>oleh {r.uploaded_by} · {fmtTglDoc(r.uploaded_at)}</div>
                                {r.is_cancelled&&<div style={{fontSize:10,color:"#dc2626",marginTop:2}}>Dibatalkan oleh {r.cancelled_by} · {fmtTglDoc(r.cancelled_at)} · Alasan: {r.cancel_reason||"-"}</div>}
                              </div>
                              <button onClick={()=>setViewing({url:r.file_url,title:pWiCard?.judul||`Panel ${p.no_pnl??p.noPnl} - ${p.nama}`,subtitle:`WO ${wo.wo} - ${wo.proyek}${r.rev_mark?` · ${r.rev_mark}`:""} · oleh ${r.uploaded_by} · ${fmtTglDoc(r.uploaded_at)} · Tidak Berlaku`})}
                                style={{background:"none",border:"none",fontSize:11,fontWeight:600,color:"#94a3b8",cursor:"pointer",whiteSpace:"nowrap",padding:0}}>Lihat →</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {isPExp&&cfg&&(
                    <div style={{padding:"12px 16px 12px 28px",background:"#fafbff"}}>
                      {panelPunyaBusbar(p)&&(
                        <div style={{display:"flex",justifyContent:"flex-end",marginBottom:8}}>
                          <button onClick={()=>tanyaBusbar(p.id,null)}
                            style={{padding:"5px 12px",borderRadius:7,border:"1px solid #fcd34d",background:"#fffbeb",color:"#b45309",cursor:"pointer",fontSize:12,fontWeight:700,fontFamily:"inherit"}}>
                            ⚡ Sesuaikan Busbar
                          </button>
                        </div>
                      )}
                      {cfg.wps.map(wpDef=>(
                        <div key={wpDef.wp} style={{marginBottom:12}}>
                          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
                            <span style={{fontWeight:800,fontSize:12,color:wpDef.color,background:wpDef.color+"18",border:`1px solid ${wpDef.color}33`,borderRadius:6,padding:"2px 10px"}}>{wpDef.wp}</span>
                            <span style={{fontSize:11,color:"#94a3b8"}}>{wpDef.range}</span>
                          </div>
                          <div style={{background:"#fff",borderRadius:8,border:"1px solid #e2e8f0",overflow:"hidden"}}>
                            {wpDef.items.map((item,ii)=>{
                              const cl=(p.checklist||{})[item.kode]||{qty:0};const isLocked=cl.qty===0;
                              return(
                                <div key={item.kode} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 12px",
                                  borderBottom:ii<wpDef.items.length-1?"1px solid #f1f5f9":"none",
                                  background:isLocked?"#fffbfb":ii%2===0?wpDef.bg+"66":"#fff",opacity:isLocked?.6:1}}>
                                  <span style={{fontFamily:"'DM Mono',monospace",fontSize:10,color:"#94a3b8",minWidth:44}}>{item.kode}</span>
                                  <span style={{fontSize:12,fontWeight:600,color:"var(--text-primary,#374151)",flex:1}}>
                                    {item.nama}{isLocked&&<span style={{marginLeft:6,fontSize:10,color:"#fca5a5"}}>🔒</span>}
                                  </span>
                                  <div style={{display:"flex",alignItems:"center",gap:6}}>
                                    <span style={{fontSize:11,color:"#94a3b8"}}>Qty:</span>
                                    <QtyKomponenInput idPrefix="qtyinput" panelId={String(p.id)} kode={item.kode} qty={cl.qty}
                                      flatKodes={cfg.wps.flatMap((w:any)=>w.items).map((it:any)=>it.kode)}
                                      isLocked={isLocked}
                                      isSelected={!!(selectedQtyCells&&selectedQtyCells.panelId===String(p.id)&&selectedQtyCells.kodes.includes(item.kode))}
                                      pakaiPasteMulti={!!(selectedQtyCells&&selectedQtyCells.panelId===String(p.id)&&selectedQtyCells.kodes.length>1&&selectedQtyCells.kodes.includes(item.kode))}
                                      onQtyChange={(kode,nilai)=>updateItemQty(String(p.id),kode,nilai)}
                                      onQtyChangeBanyak={entri=>updateItemQtyBanyak(String(p.id),entri)}
                                      onCellClick={(kode,shift)=>handleQtyCellClick(String(p.id),kode,cfg.wps.flatMap((w:any)=>w.items).map((it:any)=>it.kode),shift)}
                                      onCopy={e=>handleQtyCopy(String(p.id),e)}
                                      onPasteMulti={e=>handleQtyPasteMulti(String(p.id),e)}/>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {dirtyQty[String(p.id)]&&Object.keys(dirtyQty[String(p.id)]).length>0&&(
                    <div style={{display:"flex",gap:10,justifyContent:"flex-end",padding:"12px 16px",borderTop:"1px dashed #e2e8f0",marginTop:4,background:"#f8faff"}}>
                      <button onClick={()=>cancelQtyEdit(String(p.id))}
                        style={{padding:"8px 20px",borderRadius:8,border:"1.5px solid #e2e8f0",background:"#f8fafc",color:"#64748b",cursor:"pointer",fontSize:13,fontWeight:700,fontFamily:"inherit"}}>
                        Batal
                      </button>
                      <button onClick={async()=>{const r=await saveQtyEdit(String(p.id));if(r)tanyaBusbar(p.id,r.ringkasan);}}
                        style={{padding:"8px 24px",borderRadius:8,border:"none",background:"#1d4ed8",color:"#fff",cursor:"pointer",fontSize:13,fontWeight:700,fontFamily:"inherit",boxShadow:"0 2px 8px #2563eb33"}}>
                        Simpan Perubahan
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
          </div>
        );
      })}
      {(()=>{
        const antri=busbarAntrian[0];if(!antri)return null;
        const woA=woData.find((w:any)=>(w.panels||[]).some((x:any)=>Number(x.id)===antri.panelId));
        const pA=woA?.panels?.find((x:any)=>Number(x.id)===antri.panelId);
        if(!woA||!pA)return null;
        const sess=JSON.parse(localStorage.getItem('vista_admin_session')||'{}');
        return <PenyesuaianBusbarModal key={antri.panelId} panel={pA} konteks={{proyek:woA.proyek,woNumber:woA.wo}} pemicu={antri.pemicu}
          uname={user?.name||user?.nama||sess?.nama||'Admin'}
          onClose={()=>setBusbarAntrian(a=>a.slice(1))}
          onSaved={(cl:any)=>setWoData((prev:any)=>prev.map((w:any)=>({...w,panels:(w.panels||[]).map((x:any)=>Number(x.id)===antri.panelId?{...x,checklist:cl}:x)})))}/>;
      })()}
      {arsipModal&&(
        <Modal title="Arsipkan Work Order?" onClose={()=>{if(!arsipLoading)setArsipModal(null);}} width={420}>
          <div style={{background:"#fffbeb",border:"1px solid #fde68a",borderRadius:8,padding:"10px 14px",marginBottom:16,fontSize:12,color:"#92400e",display:"flex",gap:8,alignItems:"flex-start"}}>
            <i className="ti ti-alert-triangle" style={{fontSize:16,marginTop:1}}/>
            <span>WO <strong>{arsipModal.wo}</strong> ({arsipModal.proyek}) akan diarsipkan. Semua data (Raw Schedule, Rencana Harian, riwayat kerja) akan disimpan permanen sebagai histori.</span>
          </div>
          <div style={{fontSize:12,color:"#475569",marginBottom:16}}>
            <div>📦 {(arsipModal.panels||[]).length} panel akan diarsipkan</div>
          </div>
          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <Btn outline color="#64748b" onClick={()=>setArsipModal(null)} disabled={arsipLoading}>Batal</Btn>
            <Btn color="#16a34a" onClick={()=>arsipkanWO(arsipModal)} disabled={arsipLoading}>
              {arsipLoading?"⏳ Mengarsipkan...":"📦 Arsipkan Sekarang"}
            </Btn>
          </div>
        </Modal>
      )}
      {arsipPanelModal&&(
        <Modal title={"Arsip Panel — WO "+arsipPanelModal.wo+" ("+arsipPanelModal.proyek+")"}
          onClose={()=>{if(!arsipPanelLoading&&!cekArsipLoading){setArsipPanelModal(null);setSelArsipPanelIds(new Set());}}} width={480}>
          <div style={{fontSize:11,color:"#64748b",marginBottom:12}}>
            Pilih panel yang mau diarsipkan. Semua data terkait (Raw Schedule, Rencana Harian, checklist/progress, riwayat timer, QC, Nameplate/Yellowmark) dipindah ke arsip dan hilang dari tampilan aktif - bisa dikembalikan kapan saja lewat tab Arsip.
          </div>
          <div style={{display:"flex",flexDirection:"column" as const,gap:6,maxHeight:340,overflowY:"auto" as const,marginBottom:14}}>
            {(arsipPanelModal.panels||[]).length===0?(
              <div style={{textAlign:"center" as const,padding:20,color:"#94a3b8",fontSize:12}}>WO ini tidak punya panel.</div>
            ):(arsipPanelModal.panels||[]).map((p:any)=>{
              const pp=panelOverallCcpAware(p,undefined,ccpMap);
              const checked=selArsipPanelIds.has(p.id);
              return(
                <label key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",
                  borderRadius:8,border:`1.5px solid ${checked?"#1d4ed8":"#e2e8f0"}`,background:checked?"#eff6ff":"#fff",cursor:"pointer"}}>
                  <input type="checkbox" checked={checked} disabled={cekArsipLoading||arsipPanelLoading} onChange={()=>toggleArsipPanelId(p.id)}/>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontWeight:700,fontSize:12,color:"#1e293b"}}>#{p.no_pnl??p.noPnl} {p.nama}</div>
                    <div style={{fontSize:10,color:"#94a3b8"}}>{p.tipe} · Qty {p.qty}</div>
                  </div>
                  <div style={{minWidth:90,display:"flex",alignItems:"center",gap:6}}>
                    <PBar pct={pp} h={6}/>
                    <span style={{fontWeight:700,fontSize:11,color:pColor(pp)}}>{pp}%</span>
                  </div>
                </label>
              );
            })}
          </div>
          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <Btn outline color="#64748b" onClick={()=>{setArsipPanelModal(null);setSelArsipPanelIds(new Set());}} disabled={arsipPanelLoading||cekArsipLoading}>Batal</Btn>
            <Btn color="#1d4ed8" onClick={mulaiArsipPanel} disabled={arsipPanelLoading||cekArsipLoading||selArsipPanelIds.size===0}>
              {arsipPanelLoading?"⏳ Mengarsipkan...":cekArsipLoading?"⏳ Memeriksa...":`📦 Arsipkan ${selArsipPanelIds.size} Panel`}
            </Btn>
          </div>
        </Modal>
      )}
      {cekArsip&&(
        <Modal title="Ada pekerjaan yang belum selesai" onClose={()=>setCekArsip(null)} width={520}>
          <div style={{fontSize:12.5,color:"var(--text-secondary,#475569)",marginBottom:10}}>{cekArsip.temuan.length>0?"Panel berikut masih punya proses di bawah 100% atau timer yang menyala. ":""}Panel tetap bisa diarsipkan; timer yang menyala tidak dihentikan otomatis.</div>
          {cekArsip.galat&&<div style={{fontSize:12.5,fontWeight:700,color:"var(--text-primary,#1e293b)",border:"1px dashed var(--border-color,#cbd5e1)",borderRadius:8,padding:"6px 10px",marginBottom:10}}>⚠ {cekArsip.galat}</div>}
          <div style={{maxHeight:320,overflowY:"auto" as const,display:"flex",flexDirection:"column" as const,gap:8,marginBottom:14}}>
            {cekArsip.temuan.map(t=>(
              <div key={t.id} style={{border:"1px solid var(--border-color,#e2e8f0)",borderRadius:8,padding:"8px 10px",fontSize:12.5,color:"var(--text-secondary,#475569)",lineHeight:1.5}}>
                <div style={{fontWeight:700,color:"var(--text-primary,#1e293b)",marginBottom:3}}>{t.nama}</div>
                {(()=>{const p=pisahProsesBelum(t.prosesBelum);return(<>
                  {p.berjalan.length>0&&<div><b>Sedang berjalan:</b> {p.berjalan.join(", ")}</div>}
                  {p.belumMulai.length>0&&<div><b>Belum dimulai:</b> {p.belumMulai.join(", ")}</div>}
                </>);})()}
                {t.timer.length>0&&<div style={{marginTop:2}}><b>⚠ Timer masih menyala:</b>{ringkasTimer(t.timer).map((x,i)=><div key={i} style={{paddingLeft:10}}>• {x}</div>)}</div>}
              </div>
            ))}
          </div>
          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <Btn outline color="#64748b" onClick={()=>setCekArsip(null)}>Batal</Btn>
            <Btn color="#1d4ed8" onClick={()=>{const ids=cekArsip.ids;setCekArsip(null);prosesArsipPanel(ids);}}>Tetap arsipkan</Btn>
          </div>
        </Modal>
      )}
      {delId&&(
        <Modal title="Hapus WO?" onClose={()=>setDelId(null)} width={360}>
          <div style={{textAlign:"center"}}>
            <div style={{fontSize:32,marginBottom:8}}>🗑</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:8}}>Data tidak dapat dikembalikan.</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:6,lineHeight:1.45,textAlign:"left"}}>WO tidak bisa dihapus bila punya permintaan barang, panelnya sudah dikerjakan, atau punya panel di arsip. Panel yang tidak dilanjutkan diarsipkan lewat tombol "Arsip" pada kartu WO di Manajemen WO (akun Admin); WO-nya tetap tersimpan.</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:20,lineHeight:1.45,textAlign:"left"}}>Gambar WO Digital ikut terhapus. Berkas PDF tetap tersimpan; tautannya dicatat di Riwayat Aktivitas.</div>
            <div style={{display:"flex",gap:10,justifyContent:"center"}}>
              <Btn outline color="#64748b" onClick={()=>setDelId(null)}>Batal</Btn>
              <Btn color="#dc2626" onClick={async()=>{
  const sess=JSON.parse(localStorage.getItem('vista_admin_session')||'{}');
  const uname=sess?.nama||sess?.name||'Admin';
  // Logic cascade delete FK-safe DIEKSTRAK (4 Sep 2026) ke workOrderService.removeWithDependencies -
  // dipakai ulang juga oleh WoDigitalTab (Engineering). Behavior SAMA PERSIS: tiap step wajib
  // lolos cek error dulu, kalau ada yang gagal proses berhenti total (gak ada yang keburu
  // terhapus dianggap sukses) - lihat komentar bug fix 29 Agu 2026 di workOrderService.ts.
  try{
    await workOrderService.removeWithDependencies(delId as number,uname,{halaman:'Manajemen WO'});
  }catch(err:any){
    console.error('[Hapus WO] gagal',err);
    alert('Gagal menghapus WO: '+(err?.message||err)+'\n\nTidak ada data yang terhapus.');
    return;
  }
  setWoData(prev=>prev.filter(w=>w.id!==delId));
  setDelId(null);
}}>Hapus</Btn>
            </div>
          </div>
        </Modal>
      )}
      {open&&(
        <Card style={{marginBottom:16,border:"2px solid #2563eb",background:"#f8faff"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
            <div style={{fontWeight:800,fontSize:16,color:"var(--text-primary,#1e293b)"}}>{editId?"✏️ Edit WO":"📝 Tambah WO Baru"}</div>
            <button onClick={()=>setOpen(false)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#94a3b8"}}>✕</button>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:20}}>
            <div><Lbl>No WO</Lbl><Inp placeholder="016" value={form.wo} onChange={e=>setForm({...form,wo:e.target.value})}/></div>
            <div><Lbl>Nama Proyek</Lbl><Inp placeholder="Bali Tennis Court" value={form.proyek} onChange={e=>setForm({...form,proyek:e.target.value})}/></div>
            <div><Lbl>Target Tanggal</Lbl><Inp type="date" value={form.target} onChange={e=>{
              const newTarget=e.target.value;
              const oldTarget=form.target;
              // BUG FIX (29 Agu 2026): dulu ubah field ini doang gak nyentuh tanggal per-panel
              // (di-init = target LAMA pas modal dibuka, lihat setPanels di baris pembuka edit) -
              // pas Simpan, saveWOWithSplit ngeliat SEMUA panel "beda tanggal" dari target BARU
              // (karena masih nyangkut di tanggal lama) terus di-split ke WO sibling BARU dengan
              // TARGET LAMA, WO asli jadi 0 panel & ke-auto-delete - net effect: ubah deadline
              // malah bikin panel-panelnya nyangkut di deadline lama. Sekarang panel yang tanggal-
              // nya MASIH ikut default (== target lama, belum di-override manual lewat field per-
              // panel di bawah) ikut ke-update ke target baru. Panel yang SUDAH sengaja di-override
              // manual (tanggal beda dari target lama) TIDAK disentuh - fitur split-per-panel yang
              // sudah ada tetap jalan persis seperti sebelumnya.
              setPanels(panels.map(p=>((p as any).tanggal===oldTarget)?{...p,tanggal:newTarget}:p));
              setForm({...form,target:newTarget});
            }}/></div>
          </div>
          <div style={{fontWeight:700,fontSize:14,marginBottom:12,borderTop:"1px solid #e2e8f0",paddingTop:16}}>Panel</div>
          {panels.map((p,i)=>(
            <div key={i} style={{background:"#fff",borderRadius:10,padding:14,marginBottom:10,border:"1px solid #e2e8f0"}}>
              <div style={{display:"grid",gridTemplateColumns:"50px 1fr 120px 55px 100px 130px 32px",gap:8,alignItems:"end"}}>
                <div><Lbl>No</Lbl><Inp value={p.noPnl} onChange={e=>{const n=[...panels];n[i]={...n[i],noPnl:e.target.value};setPanels(n);}} placeholder="1"/></div>
                <div><Lbl>Nama Panel</Lbl><Inp value={p.nama} onChange={e=>{const n=[...panels];n[i]={...n[i],nama:e.target.value};setPanels(n);}} placeholder="Nama panel..."/></div>
                <div><Lbl>Tipe</Lbl>
                  <Sel value={p.tipe} onChange={e=>{const n=[...panels];n[i]={...n[i],tipe:e.target.value};setPanels(n);}}>
                    {Object.entries(effectivePanelTypes).map(([k,v]:any)=><option key={k} value={k}>{v.label}</option>)}
                  </Sel>
                </div>
                <div><Lbl>Qty</Lbl><Inp type="number" min="1" value={p.qty} onChange={e=>{const n=[...panels];n[i]={...n[i],qty:e.target.value};setPanels(n);}}/></div>
                <div><Lbl>Jumlah Cell</Lbl>
                  <Inp type="number" min="0" value={(p as any).jumlahCell??0} onChange={e=>{const n=[...panels];n[i]={...n[i],jumlahCell:e.target.value} as any;setPanels(n);}}/>
                </div>
                <div><Lbl>Tanggal</Lbl>
                  <Inp type="date" value={(p as any).tanggal||form.target||""} onChange={e=>{const n=[...panels];n[i]={...n[i],tanggal:e.target.value} as any;setPanels(n);}}/>
                </div>
                <div style={{paddingBottom:2}}>
                  <button onClick={()=>setPanels(panels.filter((_,j)=>j!==i))}
                    style={{width:32,height:36,borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626",cursor:"pointer",fontSize:14}}>✕</button>
                </div>
              </div>
            </div>
          ))}
          <button onClick={()=>{
            const maxNo=panels.reduce((max,p)=>{const n=parseInt(p.noPnl)||0;return n>max?n:max;},0);
            setPanels([...panels,{...blankPanel,noPnl:String(maxNo+1),tanggal:form.target} as any]);
          }}
            style={{width:"100%",padding:"9px",borderRadius:8,border:"1.5px dashed #cbd5e1",
              background:"transparent",color:"#64748b",cursor:"pointer",fontSize:13,fontWeight:600,marginBottom:16}}>
            + Tambah Panel
          </button>

          {editId&&(
            <>
              <div style={{fontWeight:700,fontSize:14,marginBottom:12,borderTop:"1px solid #e2e8f0",paddingTop:16}}>📄 Gambar WO</div>
              <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:16}}>
                {panels.filter((p:any)=>p.id).length===0?(
                  <div style={{fontSize:12,color:"#94a3b8",padding:"10px 12px",background:"#f8fafc",borderRadius:8,border:"1px solid #e2e8f0"}}>
                    Belum ada panel tersimpan.
                  </div>
                ):panels.filter((p:any)=>p.id).map((p:any)=>{
                  const panelLabel=`Panel ${p.noPnl} - ${p.nama}`;
                  const wi=wiOfPanelDoc(p.id);
                  const current=wi?currentRevOfDoc(wi.id):null;
                  const revisions=wi?revisionsOfDoc(wi.id):[];
                  const lainnya=revisions.filter((r:any)=>!r.is_current);
                  return(
                    <div key={p.id} style={{display:"flex",flexDirection:"column",gap:8}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 12px",background:"#fff",borderRadius:8,border:"1px solid #e2e8f0"}}>
                        <span style={{fontSize:12,color:"#64748b"}}><b style={{color:"#1e293b"}}>{panelLabel}</b><br/>
                          {current?<>Berlaku: {current.rev_mark?<span style={{fontSize:15,fontWeight:800,color:"#dc2626"}}>{current.rev_mark}</span>:"(tanpa keterangan)"} · oleh {current.uploaded_by} · {fmtTglDoc(current.uploaded_at)}</>:"Belum ada dokumen"}
                        </span>
                        {current&&<button onClick={()=>setViewing({url:current.file_url,title:wi?.judul||panelLabel,subtitle:`WO ${form.wo} - ${form.proyek}${current.rev_mark?` · ${current.rev_mark}`:""} · oleh ${current.uploaded_by} · ${fmtTglDoc(current.uploaded_at)}`})}
                          style={{padding:"5px 12px",borderRadius:7,border:"1px solid #e2e8f0",background:"#f8fafc",color:"#475569",cursor:"pointer",fontSize:12,fontWeight:600,whiteSpace:"nowrap"}}>Lihat</button>}
                      </div>
                      {lainnya.length>0&&(
                        <div style={{display:"flex",flexDirection:"column",gap:6,paddingLeft:12}}>
                          {lainnya.map((r:any)=>(
                            <div key={r.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"6px 10px",background:"#f8fafc",borderRadius:6,border:"1px solid #e2e8f0"}}>
                              <div style={{minWidth:0}}>
                                <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                                  {r.is_cancelled?<Badge label="❌ Dibatalkan" color="#dc2626" bg="#fef2f2"/>:<Badge label="Tidak Berlaku" color="#64748b" bg="#f1f5f9"/>}
                                  {r.rev_mark&&<span style={{fontSize:13,fontWeight:800,color:"#dc2626"}}>{r.rev_mark}</span>}
                                </div>
                                <div style={{fontSize:10,color:"#94a3b8",marginTop:2}}>oleh {r.uploaded_by} · {fmtTglDoc(r.uploaded_at)}</div>
                                {r.is_cancelled&&<div style={{fontSize:10,color:"#dc2626",marginTop:2}}>Dibatalkan oleh {r.cancelled_by} · {fmtTglDoc(r.cancelled_at)} · Alasan: {r.cancel_reason||"-"}</div>}
                              </div>
                              <button onClick={()=>setViewing({url:r.file_url,title:wi?.judul||panelLabel,subtitle:`WO ${form.wo} - ${form.proyek}${r.rev_mark?` · ${r.rev_mark}`:""} · oleh ${r.uploaded_by} · ${fmtTglDoc(r.uploaded_at)} · Tidak Berlaku`})}
                                style={{background:"none",border:"none",fontSize:11,fontWeight:600,color:"#94a3b8",cursor:"pointer",whiteSpace:"nowrap",padding:0}}>Lihat →</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <Btn outline color="#64748b" onClick={()=>setOpen(false)} disabled={savingWO}>Batal</Btn>
            <Btn color="#1d4ed8" onClick={save} disabled={savingWO} style={savingWO?{opacity:.6,cursor:"not-allowed"}:undefined}>{savingWO?"Menyimpan...":(editId?"Simpan":"Tambah WO")}</Btn>
          </div>
        </Card>
      )}
      {editTemplateWp&&<ModalTemplateWp user={user} onTutup={berubah=>{setEditTemplateWp(false);if(berubah){setTipeBerTemplate(null);setMuatTemplateKe(n=>n+1);}}}/>}
      {quickGenModal&&(
        <Modal title={"⏱ Generate ke Raw Schedule — WO "+quickGenModal.wo} onClose={()=>{fcsCentangKe.current++;setQuickGenModal(null);setQuickGenResult(null);}} width={quickGenPakaiTemplate?520:420}>
          {!quickGenResult?(
            <div>
              <div style={{fontSize:12,color:"#64748b",marginBottom:14}}>{quickGenPakaiTemplate
                ?"Komponen aktif panel terpilih ditata per Day ke-n template jenis panel (Day 1 = Tanggal Mulai; Minggu & tanggal berkapasitas 0 dilewati; kapasitas boleh bentrok). WIRING & BUSBAR = hari PASANG KOMPONEN paling awal, QC TEST & PACKING = H-1 target WO."
                :"Sistem bakal otomatis jadwalin semua komponen aktif dari panel yang dipilih di bawah, distribusi ngikutin kapasitas harian, langsung masuk ke Raw Schedule."}</div>
              <div style={{marginBottom:14}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                  <div style={{fontSize:11,fontWeight:700,color:"#64748b",textTransform:"uppercase" as const,letterSpacing:.4}}>Pilih Panel ({quickGenSelectedPanelIds.length}/{(quickGenModal.panels||[]).length})</div>
                  <div style={{display:"flex",gap:6}}>
                    <button onClick={()=>{fcsCentangKe.current++;setQuickGenSelectedPanelIds((quickGenModal.panels||[]).map((p:any)=>p.id));}}
                      style={{fontSize:10,color:"#1d4ed8",background:"none",border:"none",cursor:"pointer",fontWeight:600}}>Pilih Semua</button>
                    <button onClick={()=>{fcsCentangKe.current++;setQuickGenSelectedPanelIds([]);}}
                      style={{fontSize:10,color:"#dc2626",background:"none",border:"none",cursor:"pointer",fontWeight:600}}>Kosongkan</button>
                  </div>
                </div>
                <div style={{maxHeight:140,overflowY:"auto" as const,border:"1px solid #e2e8f0",borderRadius:8,padding:8}}>
                  {(quickGenModal.panels||[]).map((p:any)=>{
                    const checked=quickGenSelectedPanelIds.includes(p.id);
                    return(
                      <div key={p.id} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 6px",borderRadius:6,background:checked?"#eff6ff":"transparent",flexWrap:"wrap" as const}}>
                        <label style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",flex:"1 1 150px"}}>
                          <input type="checkbox" checked={checked}
                            onChange={()=>{fcsCentangKe.current++;setQuickGenSelectedPanelIds(prev=>checked?prev.filter(id=>id!==p.id):[...prev,p.id]);}}/>
                          <span style={{fontSize:12,color:"#1e293b"}}>{p.nama}</span>
                          <span style={{fontSize:10,color:"#94a3b8"}}>({p.tipe})</span>
                          {(()=>{const sf=statusFcs.get(Number(quickGenModal.id));return sf?.sudahFcs&&sf.belum.some(b=>b.id===Number(p.id))
                            ?<span style={{fontSize:9.5,fontWeight:800,borderRadius:20,padding:"1px 7px",background:"#fff7ed",color:"#c2410c",border:"1px solid #fdba74"}}>belum FCS</span>:null;})()}
                        </label>
                        {quickGenPakaiTemplate&&(
                          <select aria-label={"Template "+p.nama} value={quickGenPola[p.id]||''} onChange={e=>setQuickGenPola(prev=>({...prev,[p.id]:e.target.value}))}
                            style={{height:24,borderRadius:6,border:"1px solid #cbd5e1",fontSize:10.5,fontFamily:"inherit",maxWidth:170}}>
                            <option value="">{tipeBerTemplate===null?"Memuat template…":(tipeBerTemplate.includes(p.tipe)?"Template otomatis ("+p.tipe+")":"Tidak ada template (cara lama)")}</option>
                            {(tipeBerTemplate||[]).map(t=><option key={t} value={t}>Template {t}</option>)}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div style={{marginBottom:16}}>
                <Lbl>Tanggal Mulai{quickGenPakaiTemplate?" (Day 1)":""}</Lbl>
                <Inp type="date" value={quickGenTanggal} onChange={(e:any)=>setQuickGenTanggal(e.target.value)}/>
                <label style={{display:"flex",alignItems:"center",gap:6,marginTop:8,fontSize:12,color:"#334155",cursor:"pointer"}}>
                  <input type="checkbox" checked={quickGenPakaiTemplate} onChange={e=>setQuickGenPakaiTemplate(e.target.checked)}/>
                  Tata dengan template WP
                  <button type="button" onClick={()=>setEditTemplateWp(true)} style={{marginLeft:"auto",fontSize:11,color:"#1d4ed8",background:"none",border:"none",cursor:"pointer",fontWeight:700,fontFamily:"inherit"}}>✎ Atur template</button>
                </label>
              </div>
              <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
                <Btn outline color="#64748b" onClick={()=>{fcsCentangKe.current++;setQuickGenModal(null);}}>Batal</Btn>
<Btn color="#16a34a" disabled={quickGenSelectedPanelIds.length===0} onClick={async()=>{
                  setQuickGenLoading(true);
                  const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
                  const uname=user?.name||user?.nama||sess?.nama||"Admin";
                  const tipePer:Record<number,string>={};
                  quickGenSelectedPanelIds.forEach(id=>{if(quickGenPola[id])tipePer[id]=quickGenPola[id];});
                  const opsiGen=quickGenPakaiTemplate?{template:{tipeTemplatePerPanel:tipePer}}:undefined;
                  let res=await generateAndSaveToRawSchedule(quickGenModal.id,quickGenTanggal,uname,quickGenSelectedPanelIds,undefined,opsiGen);
                  if(!res.success&&res.error==="__ALREADY_EXISTS__"){
                    const lanjut=confirm("Panel yang dipilih UDAH punya jadwal di Raw Schedule.\n\nGenerate ulang bakal SKIP TOTAL komponen yang udah pernah dijadwalkan (gak diapa-apain lagi, gak ditambah gak diubah) - cuma komponen yang BENAR-BENAR belum pernah ada di jadwal yang bakal diisi."+(quickGenPakaiTemplate?"\n\nTemplate WP hanya menata yang belum terjadwal itu; jadwal yang sudah ada (termasuk yang diatur manual) TIDAK digeser. BUSBAR/QC TEST/PACKING hanya diisi bila barisnya masih kosong.":"")+"\n\nYakin mau lanjut?");
                    if(lanjut){
                      res=await generateAndSaveToRawSchedule(quickGenModal.id,quickGenTanggal,"__force__"+uname,quickGenSelectedPanelIds,undefined,opsiGen);
                    } else {
                      setQuickGenLoading(false);
                      return;
                    }
                  }
                  // Cek urutan proses hasil (peringatan saja) - baca jadwal panel terpilih, error dicek.
                  let urutan:string[]=[];
                  if(res.success){
                    try{
                      const rowsU=await fetchAllPaged((dari,sampai)=>(supabase.from('raw_schedule').select('id,panel_id,proses,schedule,deleted_at') as any).in('panel_id',quickGenSelectedPanelIds).order('id').range(dari,sampai));
                      const byId=new Map((quickGenModal.panels||[]).map((p:any)=>[Number(p.id),p]));
                      urutan=cariPelanggaranUrutan(rowsU,{panelById:(id:number)=>byId.get(id) as any,prosesRelevan:getRelevantProsesForKode},new Set(quickGenSelectedPanelIds)).map(teksPelanggaran);
                    }catch(err:any){console.error('[FCS] cek urutan hasil gagal:',err);urutan=['(cek urutan gagal: '+(err?.message||err)+')'];}
                  }
                  setQuickGenResult({...res,urutan});
                  setQuickGenLoading(false);
                  if(res.success){
                    // FIX (5 Agu 2026): generateAndSaveToRawSchedule gak pernah nulis activity_log
                    // sendiri - aksi bulk-generate (apalagi __force__, yang bisa nyentuh panel yang
                    // udah lama terjadwal) jadi gak kelihatan di histori manapun. Root cause laporan
                    // "SDP-PASTEURIZER tiba-tiba jadwal full lagi" cuma ketauan dari createdAt di
                    // dalam data schedule-nya sendiri, bukan dari Activity Log.
                    const namaPanel=(quickGenModal.panels||[]).filter((p:any)=>quickGenSelectedPanelIds.includes(p.id)).map((p:any)=>p.nama).join(', ');
                    await activityLogService.insert({
                      user_name:uname,action:'GENERATE JADWAL FCS',
                      description:'Generate jadwal Raw Schedule WO '+quickGenModal.wo+' - '+quickGenModal.proyek+' ('+quickGenSelectedPanelIds.length+' panel: '+namaPanel+'), mulai '+quickGenTanggal+', '+res.count+' baris dibuat'
                        +(res.template?' | template WP: '+res.template.map(teksHasilTemplate).join(' | '):' | tanpa template')
                        +(urutan.length?' | urutan terbalik: '+urutan.join('; '):''),
                      module:'wo',halaman:'Manajemen WO',proyek:quickGenModal.proyek||'',wo_number:quickGenModal.wo||'',
                    });
                    if(refetchWO)await refetchWO();
                    setMuatStatusFcs(n=>n+1);
                  }
                }}>{quickGenLoading?"⏳ Generating...":quickGenSelectedPanelIds.length===0?"Pilih panel dulu":"Generate → ("+quickGenSelectedPanelIds.length+" panel)"}</Btn>
              </div>
            </div>
          ):(
            <div style={{textAlign:"center" as const,padding:"20px 0"}}>
              {quickGenResult.success?(
                <div>
                  <div style={{fontSize:40,marginBottom:12}}>✅</div>
                  <div style={{fontSize:16,fontWeight:700,color:"#16a34a",marginBottom:8}}>Berhasil!</div>
                  <div style={{fontSize:13,color:"#64748b"}}>{quickGenResult.count} jadwal dibuat di Raw Schedule</div>
                  {(quickGenResult.template||[]).length>0&&(
                    <div style={{textAlign:"left" as const,marginTop:12,maxHeight:260,overflowY:"auto" as const}}>
                      {quickGenResult.template.map((h:any)=>(
                        <div key={h.panelId} style={{border:"1px solid #e2e8f0",borderRadius:8,padding:"7px 9px",marginBottom:6,fontSize:11.5}}>
                          <div style={{fontWeight:700,color:"#1e293b"}}>{h.panel} <span style={{color:"#94a3b8",fontWeight:500}}>({h.tipe}{h.tipeTemplate?", template "+h.tipeTemplate:""})</span></div>
                          {h.tanpaTemplate?<div style={{color:"#92400e"}}>Tidak ada template - dijadwalkan dengan cara lama.</div>
                            :<div style={{color:"#475569",lineHeight:1.6}}>Day 1 = {h.day1} · {Object.entries(h.tanggalProses).map(([pr,t]:any)=>pr+" "+t.map((x:string)=>x.slice(8)+"/"+x.slice(5,7)).join(",")).join(" · ")}</div>}
                          {h.diLuarTemplate.length>0&&<div style={{color:"#7c3aed",marginTop:3}}>Di luar template (hari proses sebelumnya pada WP yang sama): {h.diLuarTemplate.join("; ")}</div>}
                          {h.peringatan.map((x:string)=><div key={x} style={{color:"#b91c1c",marginTop:3}}>⚠ {x}</div>)}
                        </div>
                      ))}
                    </div>
                  )}
                  {(quickGenResult.urutan||[]).length>0&&<div style={{textAlign:"left" as const,color:"#b91c1c",fontSize:11.5,marginTop:6}}>⚠ Urutan proses terbalik: {quickGenResult.urutan.join("; ")}</div>}
                </div>
              ):(
                <div>
                  <div style={{fontSize:40,marginBottom:12}}>❌</div>
                  <div style={{fontSize:16,fontWeight:700,color:"#dc2626",marginBottom:8}}>Gagal</div>
                  <div style={{fontSize:13,color:"#64748b"}}>{quickGenResult.error}</div>
                </div>
              )}
              <div style={{marginTop:16}}>
                <Btn color="#1d4ed8" onClick={()=>{setQuickGenModal(null);setQuickGenResult(null);}}>Tutup</Btn>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );

}
