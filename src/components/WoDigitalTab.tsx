import { useState, useEffect, useMemo, Suspense } from "react";
import { lazyP } from "../lib/lazyPrefetch";
import { supabase } from "../lib/supabase";
import { activityLogService } from "../services/activityLogService";
import { workOrderService } from "../services/workOrderService";
import { konfirmasiHapusPanel } from "../lib/konfirmasiHapusPanel";
import { rawScheduleService, pesanPanelBelumFcs } from "../services/rawScheduleService";
import { PANEL_TYPES } from "../constants/panelTypes";
import { usePanelQtyEditor } from "../lib/usePanelQtyEditor";
import { QtyKomponenInput } from "./ui/QtyKomponenInput";
import { useWoDigitalDocs } from "../lib/useWoDigitalDocs";
import { broadcastWoEngineeringEvent } from "../lib/useWoEngineeringBroadcast";
import { initChecklist, woOverall } from "../lib/panelHelpers";
import { getStatus, daysUntil, isDelayed } from "../lib/dateHelpers";
import { Card, Badge, Modal, Lbl, Btn, Inp, Sel } from "./ui/Primitives";
import { fetchAllPaged } from "../lib/fetchAllPaged";
import { catatRevisiWo, catatWoDibuat, ringkasRevisiEdit, rincianRevisiEdit, amankan } from "../lib/woDilihat";

const PdfViewer=lazyP(()=>import("./PdfViewer").then(m=>({default:m.PdfViewer})));

// Banner broadcast "WO diubah Engineering" (17 Sep 2026, fitur baru) - broadcastWoEngineeringEvent
// dipindah ke lib/useWoEngineeringBroadcast.ts (17 Sep 2026, sore) supaya bisa dipakai ulang di
// useWoDigitalDocs.ts (upload/revisi gambar) juga - lihat komentar lengkap di sana. 1 event per
// aksi Save di sini (bukan per sub-trigger notify-wo-baru yang bisa 2x dalam 1 save kalau field
// WO DAN panel baru berubah bareng - broadcast ini SENGAJA 1 event = 1 aksi Save, biar gak dobel
// banner buat 1 momen yang sama). Gate divisi==='engineering' di caller (defense-in-depth - tab
// ini praktiknya eksklusif Engineering, ENGINEERING_ALLOWED_TABS/sidebar admin gak expose tab
// "wodigital" lagi, tapi gak digantungkan ke asumsi itu doang).

// Paginasi eksplisit (BUG FIX 5 Sep 2026) - Supabase/PostgREST default mentok 1000 baris per
// request tanpa .range(), sama kelas bug yang udah kejadian di renharService/rawScheduleService/
// workOrderService. work_orders/panels masih kecil sekarang (puluhan baris), tapi fetchAll() di
// bawah query keduanya polos tanpa paginasi - begitu salah satunya tembus 1000 baris, sisanya
// ke-cut diam-diam dari daftar WO Digital. Gak pakai workOrderService.getAll() (embedded panels
// per-WO) karena komponen ini butuh panelsAll FLAT (di-filter/dipetakan lintas WO di banyak
// tempat) - restrukturnya lebih berisiko daripada nambah paginasi lokal biasa.

// ─────────────────────────────────────────────────────────────────────────────
// WO DIGITAL (31 Agu 2026) - digitalisasi gambar teknik (construction drawing CAD, PDF dari
// software eksternal) yang biasanya dicetak fisik jadi panduan kerja operator. Engineering
// upload PDF di sini, sistem tempel watermark logo Vista (pdfWatermark.ts, pdf-lib) sebelum
// simpan ke R2, Admin (view-only) & operator akses/download versi digital dari Vista Pekerja
// (WoDigitalView.tsx).
//
// Search-first (pola sama persis ProyekLuarTab.tsx) - daftar WO baru muncul setelah ketik
// nomor WO/proyek, biar gak nge-dump seluruh WO tiap kali tab dibuka.
//
// Revisi: 1 work_instruction (slot drawing per WO/panel) bisa punya banyak wi_revisions -
// cuma SATU yang is_current=true ("Berlaku", badge hijau), sisanya "Tidak Berlaku" (badge abu)
// tapi tetap tersimpan buat riwayat. Dijamin di level DB lewat unique partial index
// (wi_revisions_one_current, migration 20260831030000).
//
// Tabel BELUM masuk src/types/supabase-generated.ts - pakai (table as any), pola yang sudah
// ada di codebase ini buat tabel baru yang belum di-generate types-nya.
//
// REDESIGN (1 Sep 2026) - klik card WO (yang sudah ada dokumen) SWAP seluruh tampilan list
// jadi halaman viewer full (bukan modal overlay lagi) - state `viewing` di level WoDigitalTab
// + early-return, pola sama kayak LaporanQCView.tsx (list->detail->list, tombol "‹ Kembali").
// Panel chip sekarang SELALU tampil di card (dulu baru muncul kalau expand). Upload/Riwayat
// revisi (khusus Engineering/admin) jadi baris terpisah di bawah header card, event-nya
// stopPropagation biar gak ke-trigger navigasi ke viewer pas diklik.
//
// REVISI (4 Sep 2026) - dokumen sekarang PER-PANEL, bukan 1 slot per WO lagi. Skema gak
// berubah (panel_id di work_instructions sudah nullable dari awal, migration 20260831030000) -
// cuma query/insert yang dulu selalu pakai panel_id:null sekarang di-scope ke panel_id
// spesifik. Card header gak lagi klik-untuk-lihat (gak ada 1 dokumen tunggal per WO lagi),
// upload/riwayat/lihat pindah ke masing-masing baris panel (gabung sama qty editor). 2
// dokumen lama (upload sebelum revisi ini, panel_id masih null) SENGAJA dibiarkan orphan -
// gak di-migrasi otomatis (ambigu WO 000 punya 2 panel, WO 056 sekarang 0 panel) - keputusan
// user, upload ulang manual per-panel kalau perlu. Vista Pekerja (WoDigitalView.tsx) ikut
// direvisi sama.
// ─────────────────────────────────────────────────────────────────────────────
export function WoDigitalTab({user,livePanelTypes}:{user?:any;livePanelTypes?:any}={}){
  // Role Engineering (31 Agu 2026) - cuma Engineering yang boleh upload/upload-revisi gambar
  // teknik, DAN (REVISI 3 Sep 2026) satu-satunya yang boleh Tambah/Edit WO+panel dari halaman
  // ini. Admin (dan siapa pun selain engineering) VIEW-ONLY.
  const canUpload=user?.divisi==="engineering";
  const getEffectiveCfg=(tipe:string)=>(livePanelTypes?.[tipe]?.wps?.length>0)?livePanelTypes[tipe]:(PANEL_TYPES as any)[tipe];
  const effectivePanelTypes=(livePanelTypes&&Object.keys(livePanelTypes).length>0)?livePanelTypes:PANEL_TYPES;
  const[loading,setLoading]=useState(true);
  const[woList,setWoList]=useState<any[]>([]);
  const[panelsAll,setPanelsAll]=useState<any[]>([]);
  const[search,setSearch]=useState("");
  const[expandedWo,setExpandedWo]=useState<Record<number,boolean>>({});
  const[expandedPanelQty,setExpandedPanelQty]=useState<Record<number,boolean>>({});
  const[viewing,setViewing]=useState<{url:string,title:string,subtitle?:string}|null>(null);
  const[delId,setDelId]=useState<number|null>(null);
  const[delLoading,setDelLoading]=useState(false);

  // Dokumen (work_instructions/wi_revisions) DIEKSTRAK (4 Sep 2026) ke useWoDigitalDocs.ts -
  // fetch+realtime-nya sekarang independen dari fetchAll di bawah (dulu digabung 1 query),
  // dipakai ulang di ManajemenWO.tsx (Admin, viewer-only).
  const{wiOfPanel,revisionsOf,currentRevOf,uploadDoc:uploadDocPipeline,cancelRevisi}=useWoDigitalDocs();

  // silent (4 Sep 2026, fix pola sama RiwayatGudangTab.tsx) - dipakai listener realtime di bawah
  // (tanpa filter, dengar SEMUA work_orders/panels) biar list gak "berkedip" tiap ada perubahan
  // WO/panel manapun, sementara aksi sendiri (simpan/hapus/upload) tetap non-silent buat feedback.
  const fetchAll=async(silent=false)=>{
    if(!silent)setLoading(true);
    // Panel fetch (REVISI 3 Sep 2026) - dulu cuma "id,wo_id,nama" (buat chip nama doang), sekarang
    // select("*") - form Tambah/Edit & qty-editor per-komponen butuh tipe/qty/checklist/jumlah_cell
    // penuh.
    const[wo,panels]=await Promise.all([
      fetchAllPaged((from,to)=>supabase.from("work_orders").select("id,wo,proyek,target,is_archived").order("created_at",{ascending:false}).range(from,to)),
      fetchAllPaged((from,to)=>supabase.from("panels").select("*").range(from,to)),
    ]);
    setWoList(wo);
    setPanelsAll(panels);
    if(!silent)setLoading(false);
  };
  useEffect(()=>{
    fetchAll();
  },[]);
  // Filter server-side UPDATE/DELETE panels by id=in.(...) (audit egress 6 Sep 2026) - dulu
  // dengar event:"*" TANPA filter di panels (select("*") ikut narik checklist, bisa puluhan KB
  // per baris) - panel APAPUN berubah di seluruh pabrik trigger refetch semua WO+panel di sini.
  // INSERT panels TETAP tanpa filter (panel baru belum ada di panelIdsKey). work_orders TETAP
  // tanpa filter (row jauh lebih kecil, jumlah WO juga jauh lebih sedikit drpd panel).
  const panelIdsKey=useMemo(()=>[...new Set(panelsAll.map((p:any)=>p.id))].sort((a,b)=>a-b).join(","),[panelsAll]);
  useEffect(()=>{
    if(!panelIdsKey)return;
    const filterClause=panelIdsKey.split(",").length<=100?`id=in.(${panelIdsKey})`:undefined;
    const ch=supabase.channel("realtime-wo-digital-admin")
      .on("postgres_changes",{event:"*",schema:"public",table:"work_orders"},()=>fetchAll(true))
      .on("postgres_changes",filterClause?{event:"UPDATE",schema:"public",table:"panels",filter:filterClause}:{event:"UPDATE",schema:"public",table:"panels"},()=>fetchAll(true))
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"panels"},()=>fetchAll(true))
      .on("postgres_changes",filterClause?{event:"DELETE",schema:"public",table:"panels",filter:filterClause}:{event:"DELETE",schema:"public",table:"panels"},()=>fetchAll(true))
      .subscribe();
    return()=>{supabase.removeChannel(ch);};
  },[panelIdsKey]);

  // Qty-per-komponen editor (reuse usePanelQtyEditor.ts - SAMA PERSIS logic Manajemen WO, lihat
  // komentar di file hook-nya). getPanel/getWoContext/applyChecklist di-bind ke panelsAll flat
  // (beda dari ManajemenWO yang nested per-WO) - behavior tetap identik.
  const{selectedQtyCells,dirtyQty,handleQtyCellClick,handleQtyCopy,handleQtyPasteMulti,updateItemQty,updateItemQtyBanyak,cancelQtyEdit,saveQtyEdit}=usePanelQtyEditor({
    getPanel:(panelId)=>panelsAll.find((p:any)=>String(p.id)===panelId),
    getWoContext:(panelId)=>{const p=panelsAll.find((p2:any)=>String(p2.id)===panelId);const w=p?woList.find((w2:any)=>w2.id===p.wo_id):null;return w?{id:w.id,wo:w.wo,proyek:w.proyek}:undefined;},
    applyChecklist:(panelId,newChecklist)=>setPanelsAll(prev=>prev.map((p:any)=>String(p.id)===panelId?{...p,checklist:newChecklist}:p)),
    getEffectiveCfg,
    getUname:()=>user?.name||user?.nama||"Admin",
  });

  // ── Tambah/Edit WO (REVISI 3 Sep 2026) - reuse workOrderService PERSIS sama Manajemen WO,
  // WO yang dibuat/diedit dari sini otomatis konsisten (tabel sama, gak ada jalur terpisah). ──
  const blankForm={wo:"",proyek:"",target:""};
  const blankPanelRow={noPnl:"1",nama:"",tipe:"FS",qty:1,jumlahCell:0};
  const[formOpen,setFormOpen]=useState(false);
  const[form,setForm]=useState(blankForm);
  const[formPanels,setFormPanels]=useState<any[]>([{...blankPanelRow}]);
  const[formEditId,setFormEditId]=useState<number|null>(null);
  const[formSaving,setFormSaving]=useState(false);

  const openTambahWo=()=>{setForm(blankForm);setFormPanels([{...blankPanelRow}]);setFormEditId(null);setFormOpen(true);};
  const openEditWo=(w:any)=>{
    const woPanels=panelsAll.filter((p:any)=>p.wo_id===w.id);
    setForm({wo:w.wo,proyek:w.proyek,target:w.target});
    setFormPanels(woPanels.map((p:any)=>({id:p.id,noPnl:p.no_pnl,nama:p.nama,tipe:p.tipe,qty:p.qty,checklist:p.checklist,catatan:p.catatan,jumlahCell:p.jumlah_cell??0,tanggal:w.target})));
    setFormEditId(w.id);
    setFormOpen(true);
  };
  // Panel existing (punya id) -> checklist DIPERTAHANKAN apa adanya (gak ada auto-rescale qty
  // panel->per-kode di sini, beda dari Manajemen WO yang punya buildNp+konfirmasi konflik sendiri -
  // form Engineering ini SENGAJA dipangkas, sesuai task). Panel baru -> checklist di-generate fresh
  // dari BOM (initChecklist), SAMA PERSIS cara Manajemen WO bikin panel baru.
  // FIX (2 Okt 2026, insiden WO 069 CLS FONTAINE 30 Sep): panel existing TIDAK mengirim checklist -
  // dulu salinan saat form DIBUKA ditulis ulang utuh saat Simpan, menimpa progress yang disimpan
  // operator selama form terbuka (14 komponen PAINTING 100% jadi 0%). workOrderService sekarang
  // mempertahankan checklist di DB kalau checklist tidak dikirim (ganti tipe tetap baca dari DB).
  const buildPanelsForSave=()=>formPanels.map((p:any)=>p.id?({
    id:p.id,noPnl:p.noPnl,nama:p.nama,tipe:p.tipe,qty:Number(p.qty)||1,checklist:undefined,
    catatan:p.catatan||"",jumlahCell:Number(p.jumlahCell)||0,tanggal:p.tanggal,
  }):({
    noPnl:p.noPnl,nama:p.nama,tipe:p.tipe,qty:Number(p.qty)||1,
    checklist:initChecklist(p.tipe,Number(p.qty)||1,effectivePanelTypes),catatan:"",
    jumlahCell:Number(p.jumlahCell)||0,tanggal:p.tanggal,
  }));

  const saveWoForm=async()=>{
    if(!form.wo.trim()||!form.proyek.trim()||!form.target){alert("No WO, Nama Proyek, dan Target Tanggal wajib diisi.");return;}
    if(formPanels.some((p:any)=>!p.nama?.trim())){alert("Nama panel wajib diisi untuk semua baris.");return;}
    setFormSaving(true);
    const uname=user?.name||user?.nama||"Engineering";
    try{
      const panelsToSave=buildPanelsForSave();
      if(formEditId){
        // (10 Okt 2026, insiden WO 076 dari form ini) Panel yang tidak ada di form akan DIHAPUS PERMANEN -
        // konfirmasi dampaknya SEBELUM apa pun disimpan; panel ber-permintaan = simpan dibatalkan.
        if(!(await konfirmasiHapusPanel(formEditId,formPanels.filter((p:any)=>p.id).map((p:any)=>p.id)))){setFormSaving(false);return;}
        // Snapshot SEBELUM update - buat deteksi "revisi WO"/"tambah panel" notifikasi (REVISI
        // 5 Sep 2026), sama pola ManajemenWO.tsx. Diambil dari woList (belum ke-overwrite
        // sampai fetchAll() di bawah).
        const origWo=woList.find((w:any)=>w.id===formEditId);
        const woFieldsChanged=origWo&&(origWo.wo!==form.wo||origWo.proyek!==form.proyek||origWo.target!==form.target);
        const newPanelNames=formPanels.filter((p:any)=>p.nama&&!p.id).map((p:any)=>p.nama);
        // Grouped per tanggal-per-panel (fitur split existing di saveWOWithSplit) - panel yang
        // tanggal-nya di-override manual beda dari target utama otomatis di-split ke WO sibling,
        // sama persis Manajemen WO.
        const byTanggal:Record<string,any[]>={};
        panelsToSave.forEach((p:any)=>{const t=p.tanggal||form.target;(byTanggal[t]=byTanggal[t]||[]).push(p);});
        const groupedReal=Object.entries(byTanggal).map(([tanggal,panels])=>({tanggal,panels}));
        // Penanda REVISI (23 Okt 2026, lib/woDilihat): panel SEBELUM simpan (woList tidak memuat panel).
        const{data:panelLama,error:panelLamaErr}=await supabase.from("panels").select("id,nama,qty").eq("wo_id",formEditId).order("id").range(0,999);
        if(panelLamaErr)console.error("[WO Digital Edit WO] gagal membaca panel lama (penanda revisi dilewati):",panelLamaErr);
        const hasilSimpan=await workOrderService.saveWOWithSplit(formEditId,form.wo,form.proyek,form.target,groupedReal,uname);
        // (A1.6) ganti tipe: langkah lengkapi proses dilewati (tanda gagal dibaca) -> peringatan setelah tersimpan
        // (A1.8, K3) SATU alert di akhir seperti Edit WO Manajemen WO: peringatan jadwal (unik) + panel belum FCS / galat cek
        const pesanAkhir:string[]=[];
        const peringatanUnik=[...new Set(hasilSimpan.peringatanJadwal)];
        if(peringatanUnik.length>0)pesanAkhir.push(peringatanUnik.join("\n\n"));
        // Form ini TIDAK menyimpan header WO (saveWOWithSplit tidak update work_orders; target beda = split) - perilaku lama,
        // jadi hanya perubahan PANEL (qty/tambah/hapus) yang dihitung revisi di sini.
        if(origWo&&!panelLamaErr){
          const ubah={lama:{proyek:form.proyek,target:form.target,panels:panelLama||[]},baru:{proyek:form.proyek,target:form.target,panels:formPanels.map((p:any)=>({id:p.id,nama:p.nama,qty:Number(p.qty)||0}))}};
          const ringkas=ringkasRevisiEdit(ubah);
          if(ringkas)await amankan(()=>catatRevisiWo(supabase,[formEditId],uname,ringkas,rincianRevisiEdit(ubah))); // (9 Nov 2026) + rincian terstruktur
        }
        // Panel BARU di WO yang sudah di-FCS TIDAK lagi dijadwalkan otomatis (12 Nov 2026, keputusan user) - hanya
        // diberi tahu; planner menjalankan ⏱ FCS di Manajemen WO.
        try{
          const belumFcs=await rawScheduleService.panelBaruBelumFcsSetelahEditWo(form.wo,form.proyek);
          if(belumFcs.length>0)pesanAkhir.push(pesanPanelBelumFcs(belumFcs));
        }catch(err:any){
          console.error('[WO Digital Edit WO] WO tersimpan, cek panel belum FCS gagal:',err);
          pesanAkhir.push('Cek panel yang belum dijadwalkan GAGAL: '+(err?.message||err)+'\n\nCek tombol ⏱ FCS di Manajemen WO.');
        }
        if(pesanAkhir.length>0)alert('WO BERHASIL disimpan.\n\n'+pesanAkhir.join('\n\n────────\n\n'));
        if(user?.divisi==="engineering"){
          try{
            await broadcastWoEngineeringEvent({woId:formEditId,woNumber:form.wo,proyek:form.proyek,jenisPerubahan:"edit",dilakukanOleh:uname});
          }catch{/* banner broadcast gagal - diabaikan, WO tetap tersimpan */}
        }
        if(woFieldsChanged){
          try{
            await supabase.functions.invoke("notify-wo-baru",{body:{trigger:"revisi_wo",wo_id:formEditId,wo_number:form.wo,proyek:form.proyek,target:form.target,admin_nama:uname}});
          }catch{/* notifikasi gagal - diabaikan */}
        }
        if(newPanelNames.length>0){
          try{
            await supabase.functions.invoke("notify-wo-baru",{body:{trigger:"tambah_panel",wo_id:formEditId,wo_number:form.wo,proyek:form.proyek,admin_nama:uname,panel_names:newPanelNames}});
          }catch{/* notifikasi gagal - diabaikan */}
        }
      } else {
        const{data:newWo,error}=await supabase.from("work_orders").insert({wo:form.wo.trim(),proyek:form.proyek.trim(),target:form.target}).select().single();
        if(error||!newWo)throw new Error(error?.message||"Gagal buat WO");
        await activityLogService.insert({user_name:uname,action:"TAMBAH WO",description:"Tambah WO "+form.wo+" - "+form.proyek,module:"wo",halaman:"WO Digital",proyek:form.proyek,wo_number:form.wo});
        await workOrderService.savePanels(newWo.id,panelsToSave);
        await amankan(()=>catatWoDibuat(supabase,newWo.id,uname,false)); // penanda BARU (pembuat dianggap sudah melihat)
        try{
          await supabase.functions.invoke("notify-wo-baru",{body:{trigger:"baru",wo_id:newWo.id,wo_number:form.wo,proyek:form.proyek,target:form.target,admin_nama:uname}});
        }catch{/* notifikasi gagal - diabaikan, WO tetap tersimpan */}
        if(user?.divisi==="engineering"){
          try{
            await broadcastWoEngineeringEvent({woId:newWo.id,woNumber:form.wo,proyek:form.proyek,jenisPerubahan:"tambah",dilakukanOleh:uname});
          }catch{/* banner broadcast gagal - diabaikan, WO tetap tersimpan */}
        }

        // Upload dokumen yang ditahan pas isi form (REVISI 4 Sep 2026) - savePanels() insert
        // tanpa .select(), jadi id panel baru belum diketahui di sini. Query ulang panels by
        // wo_id, match balik ke formPanels via no_pnl (unik per WO). WO+panel SUDAH tersimpan
        // di titik ini - kegagalan upload dokumen TIDAK di-rollback, cuma dilaporkan.
        const pendingRows=formPanels.filter((p:any)=>p.pendingFile);
        if(pendingRows.length>0){
          const{data:insertedPanels}=await supabase.from("panels").select("id,no_pnl").eq("wo_id",newWo.id);
          const pool=[...(insertedPanels||[])];
          const failed:string[]=[];
          for(const pp of pendingRows){
            const idx=pool.findIndex((ip:any)=>String(ip.no_pnl)===String(pp.noPnl));
            const match=idx>=0?pool.splice(idx,1)[0]:null;
            const panelLabel=`Panel ${pp.noPnl} - ${pp.nama}`;
            if(!match){failed.push(`${panelLabel} (panel tidak ditemukan)`);continue;}
            try{
              await uploadDocPipeline(match.id,panelLabel,newWo.id,form.wo,form.proyek,pp.pendingFile,`Gambar Teknik - ${panelLabel}`,pp.pendingRevMark||"",uname);
            }catch(upErr:any){
              failed.push(`${panelLabel} (${upErr?.message||"gagal upload"})`);
            }
          }
          if(failed.length>0){
            alert("WO berhasil tersimpan, tapi dokumen gagal terupload untuk:\n- "+failed.join("\n- ")+"\n\nUpload ulang lewat Edit WO.");
          }
        }
      }
      setFormOpen(false);
      fetchAll();
    }catch(err:any){
      alert("Gagal simpan WO: "+(err?.message||"unknown error"));
    }
    setFormSaving(false);
  };

  // Hapus WO (REVISI 4 Sep 2026) - reuse workOrderService.removeWithDependencies (EKSTRAK dari
  // ManajemenWO.tsx, cascade delete FK-safe yang sama persis, SATU sumber logic gak ada
  // duplikat/drift). Konfirmasi dulu lewat modal (delId), sama pola kayak Manajemen WO.
  const doDeleteWo=async()=>{
    if(!delId)return;
    setDelLoading(true);
    const uname=user?.name||user?.nama||"Engineering";
    try{
      await workOrderService.removeWithDependencies(delId,uname,{halaman:"WO Digital"});
      setWoList(prev=>prev.filter((w:any)=>w.id!==delId));
      setDelId(null);
    }catch(err:any){
      console.error('[Hapus WO] gagal',err);
      alert('Gagal menghapus WO: '+(err?.message||err)+'\n\nTidak ada data yang terhapus.');
    }
    setDelLoading(false);
  };

  const q=search.trim().toLowerCase();
  // WO Digital sekarang cuma nampilin WO aktif (REVISI 4 Sep 2026) - toggle Aktif/Arsip lama
  // dihapus, WO yang diarsip (is_archived=true) dilihat lewat sidebar "Arsip" (di bawah WO
  // Digital) yang reuse ArsipTab.tsx, bukan lagi toggle di halaman ini.
  const filteredWo=useMemo(()=>{
    return woList.filter(w=>{
      if(!!w.is_archived)return false;
      if(q&&!(w.wo||"").toLowerCase().includes(q)&&!(w.proyek||"").toLowerCase().includes(q))return false;
      return true;
    // Urutkan by target tanggal (6 Sep 2026) - konsisten sama ManajemenWO.tsx (Admin) baris
    // ~361, biar list WO Engineering & Admin gak beda urutan.
    }).sort((a:any,b:any)=>(a.target||"9999-99-99").localeCompare(b.target||"9999-99-99"));
  },[woList,q]);

  // Stats WO sekarang agregat dari semua panel-nya (dulu 1 dokumen = 1 WO).
  const statsOfWo=(woId:number)=>{
    const woPanels=panelsAll.filter(p=>p.wo_id===woId);
    let docCount=0,totalPages=0,lastUpload="";
    woPanels.forEach(p=>{
      const wi=wiOfPanel(p.id);
      const current=wi?currentRevOf(wi.id):null;
      if(current){
        docCount++;
        totalPages+=current.page_count||0;
        if(!lastUpload||current.uploaded_at>lastUpload)lastUpload=current.uploaded_at;
      }
    });
    return{docCount,totalPanels:woPanels.length,totalPages,lastUpload};
  };

  // ── Upload modal (per-panel, REVISI 4 Sep 2026) ──
  const[uploadTarget,setUploadTarget]=useState<{panelId:number,panelLabel:string,woId:number,woLabel:string,proyek:string}|null>(null);
  const[uploadFile,setUploadFile]=useState<File|null>(null);
  const[uploadJudul,setUploadJudul]=useState("");
  const[uploadRevMark,setUploadRevMark]=useState("");
  const[uploading,setUploading]=useState(false);
  const[uploadStage,setUploadStage]=useState("");

  const openUpload=(panelId:number,panelLabel:string,woId:number,woLabel:string,proyek:string)=>{
    const existing=wiOfPanel(panelId);
    setUploadTarget({panelId,panelLabel,woId,woLabel,proyek});
    setUploadFile(null);
    setUploadJudul(existing?.judul||`Gambar Teknik - ${panelLabel}`);
    setUploadRevMark("");
  };

  // ── Batalkan Revisi modal (19 Sep 2026, FITUR BARU) ── cuma revisi "Berlaku" yang bisa
  // dibatalkan (lihat validasi di cancelRevisi()) - dipicu kasus IHSAN salah upload gambar
  // panel YD EXPANDER - SIDOARJO 2, dicek live sebelumnya SAMA SEKALI TIDAK ADA cara membatalkan
  // revisi dari UI. Alasan WAJIB diisi (divalidasi doCancel di bawah SEBELUM panggil hook,
  // bukan cuma disabled tombol - jaga-jaga textarea trim jadi kosong).
  const[cancelTarget,setCancelTarget]=useState<{revisionId:number,panelLabel:string,woId:number,woLabel:string,proyek:string}|null>(null);
  const[cancelReason,setCancelReason]=useState("");
  const[cancelling,setCancelling]=useState(false);

  const openCancel=(revisionId:number,panelLabel:string,woId:number,woLabel:string,proyek:string)=>{
    setCancelTarget({revisionId,panelLabel,woId,woLabel,proyek});
    setCancelReason("");
  };
  const doCancel=async()=>{
    if(!cancelTarget)return;
    const alasan=cancelReason.trim();
    if(!alasan){alert("Alasan pembatalan wajib diisi.");return;}
    setCancelling(true);
    try{
      const uname=user?.name||user?.nama||"Engineering";
      await cancelRevisi(cancelTarget.revisionId,cancelTarget.panelLabel,cancelTarget.woId,cancelTarget.woLabel,cancelTarget.proyek,alasan,uname);
      setCancelTarget(null);
    }catch(err:any){
      alert("Gagal membatalkan revisi: "+(err?.message||"unknown error"));
    }
    setCancelling(false);
  };

  // Pipeline upload dokumen sekarang di useWoDigitalDocs.ts (diekstrak 4 Sep 2026, alias
  // uploadDocPipeline - dipakai ulang juga di ManajemenWO.tsx viewer-only build, dan di sini
  // buat modal revisi + upload sekaligus pas Tambah WO Baru, lihat saveWoForm di bawah).
  const doUpload=async()=>{
    if(!uploadTarget||!uploadFile)return;
    if(!uploadFile.type.includes("pdf")){alert("File harus berupa PDF.");return;}
    setUploading(true);
    try{
      // FIX (6 Sep 2026) - dulu baca localStorage.vista_admin_session langsung, bisa basi
      // (device yang sebelumnya login user lain) - sekarang pakai prop `user` yang sama
      // persis dipakai aksi Tambah/Hapus WO lain di file ini (selalu live, ikut login aktif).
      const uname=user?.name||user?.nama||"Engineering";
      await uploadDocPipeline(uploadTarget.panelId,uploadTarget.panelLabel,uploadTarget.woId,uploadTarget.woLabel,uploadTarget.proyek,uploadFile,uploadJudul,uploadRevMark,uname,setUploadStage);
      setUploadTarget(null);setUploadFile(null);setUploadJudul("");setUploadRevMark("");
      fetchAll();
    }catch(err:any){
      alert("Gagal upload: "+(err?.message||"unknown error"));
    }
    setUploading(false);setUploadStage("");
  };

  const fmtTgl=(iso:string)=>iso?new Date(iso).toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"})+" "+new Date(iso).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit"}):"—";

  if(viewing){
    return(
      <Suspense fallback={<div style={{textAlign:"center",padding:60,color:"#94a3b8",fontSize:13}}>Memuat...</div>}>
        <PdfViewer url={viewing.url} title={viewing.title} subtitle={viewing.subtitle} onBack={()=>setViewing(null)}/>
      </Suspense>
    );
  }

  return(
    <div className="fi">
      <div style={{display:"flex",gap:10,marginBottom:16,flexWrap:"wrap"}}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari nomor WO / proyek..."
          style={{flex:2,minWidth:200,padding:"9px 12px",borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)",
            fontSize:13,background:"var(--card-bg,#fff)",color:"var(--text-primary,#1e293b)"}}/>
        {canUpload&&<Btn color="#1d4ed8" onClick={openTambahWo}>+ Tambah WO</Btn>}
      </div>

      {formOpen&&(
        <Card style={{marginBottom:16,border:"2px solid #2563eb",background:"var(--bg-secondary,#f8faff)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
            <div style={{fontWeight:800,fontSize:16,color:"var(--text-primary,#1e293b)"}}>{formEditId?"✏️ Edit WO":"📝 Tambah WO Baru"}</div>
            <button onClick={()=>setFormOpen(false)} style={{background:"none",border:"none",cursor:"pointer",fontSize:20,color:"#94a3b8"}}>✕</button>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:20}}>
            <div><Lbl>No WO</Lbl><Inp placeholder="016" value={form.wo} onChange={(e:any)=>setForm({...form,wo:e.target.value})}/></div>
            <div><Lbl>Nama Proyek</Lbl><Inp placeholder="Bali Tennis Court" value={form.proyek} onChange={(e:any)=>setForm({...form,proyek:e.target.value})}/></div>
            <div><Lbl>Target Tanggal</Lbl><Inp type="date" value={form.target} onChange={(e:any)=>{
              const newTarget=e.target.value;const oldTarget=form.target;
              setFormPanels(formPanels.map((p:any)=>(p.tanggal===oldTarget)?{...p,tanggal:newTarget}:p));
              setForm({...form,target:newTarget});
            }}/></div>
          </div>
          <div style={{fontWeight:700,fontSize:14,marginBottom:12,borderTop:"1px solid var(--border-color,#e2e8f0)",paddingTop:16}}>Panel</div>
          {formPanels.map((p,i)=>(
            <div key={i} style={{background:"var(--card-bg,#fff)",borderRadius:10,padding:14,marginBottom:10,border:"1px solid var(--border-color,#e2e8f0)"}}>
              <div style={{display:"grid",gridTemplateColumns:"50px 1fr 120px 55px 100px 130px 32px",gap:8,alignItems:"end"}}>
                <div><Lbl>No</Lbl><Inp value={p.noPnl} onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],noPnl:e.target.value};setFormPanels(n);}} placeholder="1"/></div>
                <div><Lbl>Nama Panel</Lbl><Inp value={p.nama} onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],nama:e.target.value};setFormPanels(n);}} placeholder="Nama panel..."/></div>
                <div><Lbl>Tipe</Lbl>
                  <Sel value={p.tipe} onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],tipe:e.target.value};setFormPanels(n);}}>
                    {Object.entries(effectivePanelTypes).map(([k,v]:any)=><option key={k} value={k}>{v.label}</option>)}
                  </Sel>
                </div>
                <div><Lbl>Qty</Lbl><Inp type="number" min="1" value={p.qty} onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],qty:e.target.value};setFormPanels(n);}}/></div>
                <div><Lbl>Jumlah Cell</Lbl>
                  <Inp type="number" min="0" value={p.jumlahCell??0} onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],jumlahCell:e.target.value};setFormPanels(n);}}/>
                </div>
                <div><Lbl>Tanggal</Lbl>
                  <Inp type="date" value={p.tanggal||form.target||""} onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],tanggal:e.target.value};setFormPanels(n);}}/>
                </div>
                <div style={{paddingBottom:2}}>
                  <button onClick={()=>setFormPanels(formPanels.filter((_,j)=>j!==i))}
                    style={{width:32,height:36,borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626",cursor:"pointer",fontSize:14}}>✕</button>
                </div>
              </div>
            </div>
          ))}
          <button onClick={()=>{
            const maxNo=formPanels.reduce((max,p)=>{const n=parseInt(p.noPnl)||0;return n>max?n:max;},0);
            setFormPanels([...formPanels,{...blankPanelRow,noPnl:String(maxNo+1),tanggal:form.target}]);
          }}
            style={{width:"100%",padding:"9px",borderRadius:8,border:"1.5px dashed #cbd5e1",
              background:"transparent",color:"#64748b",cursor:"pointer",fontSize:13,fontWeight:600,marginBottom:16}}>
            + Tambah Panel
          </button>

          <div style={{fontWeight:700,fontSize:14,marginBottom:12,borderTop:"1px solid var(--border-color,#e2e8f0)",paddingTop:16}}>📄 Dokumen Gambar Teknik (per panel)</div>
          <div style={{display:"flex",flexDirection:"column",gap:10,marginBottom:16}}>
            {formPanels.map((p:any,i:number)=>{
              if(!p.id){
                // Edit WO existing, tambah panel baru (SENGAJA gak didukung, scope task cuma
                // Tambah WO Baru - saveWOWithSplit lebih kompleks/berisiko buat disentuh).
                if(formEditId){
                  return(
                    <div key={i} style={{fontSize:12,color:"#94a3b8",padding:"10px 12px",background:"var(--bg-secondary,#f8fafc)",borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)"}}>
                      {p.nama||`Panel #${p.noPnl}`}: simpan WO dulu, baru bisa upload dokumen.
                    </div>
                  );
                }
                // Tambah WO Baru (REVISI 4 Sep 2026) - panel belum ada id (belum ke-insert),
                // file ditahan dulu di formPanels[i].pendingFile (belum diupload), baru
                // benar-benar diupload di saveWoForm SETELAH panel dapat id dari DB.
                return(
                  <div key={i} style={{display:"flex",flexDirection:"column",gap:6,padding:"10px 12px",background:"var(--card-bg,#fff)",borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)"}}>
                    <span style={{fontSize:12,fontWeight:700,color:"var(--text-primary,#1e293b)"}}>{p.nama||`Panel #${p.noPnl}`}</span>
                    <label style={{display:"flex",alignItems:"center",gap:8,padding:"8px 10px",borderRadius:8,border:"1.5px dashed #cbd5e1",background:"var(--bg-secondary,#f8fafc)",cursor:"pointer"}}>
                      <input type="file" accept="application/pdf" style={{display:"none"}}
                        onChange={e=>{const f=e.target.files?.[0]||null;const n=[...formPanels];n[i]={...n[i],pendingFile:f};setFormPanels(n);}}/>
                      <i className="ti ti-upload" style={{fontSize:16,color:"#64748b"}}/>
                      <span style={{fontSize:12,color:"#64748b",fontWeight:600}}>{p.pendingFile?p.pendingFile.name:"Pilih file PDF gambar teknik (opsional)..."}</span>
                    </label>
                    {p.pendingFile&&(
                      <Inp placeholder="Keterangan revisi (opsional)" value={p.pendingRevMark||""}
                        onChange={(e:any)=>{const n=[...formPanels];n[i]={...n[i],pendingRevMark:e.target.value};setFormPanels(n);}}/>
                    )}
                  </div>
                );
              }
              const panelLabel=`Panel ${p.noPnl} - ${p.nama}`;
              const wi=wiOfPanel(p.id);
              const current=wi?currentRevOf(wi.id):null;
              const revisions=wi?revisionsOf(wi.id):[];
              const lainnya=revisions.filter((r:any)=>!r.is_current);
              return(
                <div key={p.id} style={{display:"flex",flexDirection:"column",gap:8}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 12px",background:"var(--card-bg,#fff)",borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)"}}>
                    <span style={{fontSize:12,color:"#64748b"}}><b style={{color:"var(--text-primary,#1e293b)"}}>{panelLabel}</b><br/>
                      {current?<>Berlaku: {current.rev_mark?<span style={{fontSize:15,fontWeight:800,color:"#dc2626"}}>{current.rev_mark}</span>:"(tanpa keterangan)"} · oleh {current.uploaded_by} · {fmtTgl(current.uploaded_at)}</>:"Belum ada dokumen"}
                    </span>
                    <Btn color="#1d4ed8" onClick={()=>openUpload(p.id,panelLabel,formEditId as number,form.wo,form.proyek)}>{current?"Upload Revisi":"+ Upload"}</Btn>
                  </div>
                  {lainnya.length>0&&(
                    <div style={{display:"flex",flexDirection:"column",gap:6,paddingLeft:12}}>
                      {lainnya.map((r:any)=>(
                        <div key={r.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"6px 10px",background:"var(--bg-secondary,#f8fafc)",borderRadius:6,border:"1px solid var(--border-color,#e2e8f0)"}}>
                          <div style={{minWidth:0}}>
                            <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                              {r.is_cancelled?<Badge label="❌ Dibatalkan" color="#dc2626" bg="#fef2f2"/>:<Badge label="Tidak Berlaku" color="#64748b" bg="#f1f5f9"/>}
                              {r.rev_mark&&<span style={{fontSize:13,fontWeight:800,color:"#dc2626"}}>{r.rev_mark}</span>}
                            </div>
                            <div style={{fontSize:10,color:"#94a3b8",marginTop:2}}>oleh {r.uploaded_by} · {fmtTgl(r.uploaded_at)}</div>
                            {r.is_cancelled&&<div style={{fontSize:10,color:"#dc2626",marginTop:2}}>Dibatalkan oleh {r.cancelled_by} · {fmtTgl(r.cancelled_at)} · Alasan: {r.cancel_reason||"-"}</div>}
                          </div>
                          <button onClick={()=>setViewing({url:r.file_url,title:wi?.judul||panelLabel,subtitle:`${panelLabel} - WO ${form.wo}${r.rev_mark?` · ${r.rev_mark}`:""} · oleh ${r.uploaded_by} · ${fmtTgl(r.uploaded_at)}`})}
                            style={{background:"none",border:"none",fontSize:11,fontWeight:600,color:"#94a3b8",cursor:"pointer",whiteSpace:"nowrap",padding:0}}>Lihat →</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <Btn outline color="#64748b" onClick={()=>setFormOpen(false)}>Batal</Btn>
            <Btn color="#1d4ed8" onClick={saveWoForm} disabled={formSaving}>{formSaving?"Menyimpan...":(formEditId?"Simpan":"Tambah WO")}</Btn>
          </div>
        </Card>
      )}

      {loading?(
        <div className="vkb-tirai" style={{textAlign:"center",padding:40,color:"#94a3b8"}}>Memuat data...</div>
      ):filteredWo.length===0?(
        <div className="vkb-tirai" style={{textAlign:"center",padding:40,color:"#94a3b8"}}>Belum ada WO aktif.</div>
      ):(
        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {filteredWo.map(w=>{
            const stats=statsOfWo(w.id);
            // Restyle ikutin pola card Manajemen WO PERSIS (REVISI 4 Sep 2026) - border kiri +
            // badge status dari getStatus (butuh pct internal buat deteksi SELESAI, tapi angka
            // %-nya SENGAJA gak ditampilkan - task Engineering ini pangkas progress bar/persen).
            const pct=woOverall({panels:panelsAll.filter((p:any)=>p.wo_id===w.id)});
            const st=getStatus(w.target,pct);
            const isExp=expandedWo[w.id];
            const d=daysUntil(w.target);
            const panelCount=panelsAll.filter((p:any)=>p.wo_id===w.id).length;
            return(
              <Card key={w.id} style={{padding:0,overflow:"hidden",borderLeft:`3px solid ${st.color}`}}>
                <div className="vkb-kepala-kartu" style={{padding:"14px 16px",display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:8,alignItems:"center",
                  cursor:"pointer",background:isExp?"#f8faff":"var(--card-bg,#fff)",borderBottom:isExp?"1px solid var(--border-color,#e2e8f0)":"none"}}
                  onClick={()=>setExpandedWo(prev=>({...prev,[w.id]:!prev[w.id]}))}>
                  <div style={{display:"flex",alignItems:"center",gap:10,flex:1,minWidth:0}}>
                    <span style={{fontSize:12,color:"#94a3b8"}}>{isExp?"▼":"▶"}</span>
                    <div>
                      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                        <span style={{fontWeight:800,fontSize:15,fontFamily:"'DM Mono',monospace",color:"#1d4ed8"}}>WO {w.wo}</span>
                        <span style={{color:"var(--text-primary,#1e293b)",fontWeight:700}}>{w.proyek}</span>
                        <span style={{color:"#94a3b8",fontSize:12}}>📅 {w.target}</span>
                        {pct<100&&<span style={{fontSize:11,color:st.color,fontWeight:600}}>
                          {isDelayed(w.target)?`⚠️ -${Math.abs(d)}hr`:`H-${d}`}
                        </span>}
                      </div>
                      <div style={{marginTop:4,display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                        <Badge label={st.label} color={st.color} bg={st.bg}/>
                        {stats.totalPanels>0&&(stats.docCount===stats.totalPanels?<Badge label="Semua Ada Dokumen" color="#16a34a" bg="#f0fdf4"/>:stats.docCount>0?<Badge label={`${stats.docCount}/${stats.totalPanels} Dokumen`} color="#d97706" bg="#fffbeb"/>:<Badge label="Belum Ada Dokumen" color="#94a3b8" bg="var(--bg-secondary,#f1f5f9)"/>)}
                        <span style={{fontSize:11,color:"#94a3b8"}}>{panelCount} panel</span>
                      </div>
                    </div>
                  </div>
                  {canUpload&&(
                    <div style={{display:"flex",gap:7}} onClick={e=>e.stopPropagation()}>
                      <button onClick={()=>openEditWo(w)}
                        style={{padding:"5px 14px",borderRadius:7,border:"1px solid var(--border-color,#e2e8f0)",background:"var(--bg-secondary,#f8fafc)",color:"#475569",cursor:"pointer",fontSize:12,fontWeight:600}}>✏️ Edit</button>
                      <button onClick={()=>setDelId(w.id)}
                        style={{padding:"5px 14px",borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626",cursor:"pointer",fontSize:12,fontWeight:600}}>🗑</button>
                    </div>
                  )}
                </div>
                {/* Dokumen + Qty per-komponen (REVISI 4 Sep 2026 - dokumen digabung ke sini, per
                    panel bukan per WO lagi, dan sekarang di balik accordion card-level `isExp`,
                    sama pola Manajemen WO). Qty editor reuse usePanelQtyEditor.ts, TANPA FCS/
                    progress bar (sengaja dipangkas dari versi Manajemen WO, sesuai task Engineering). */}
                {isExp&&panelsAll.filter((p:any)=>p.wo_id===w.id).map((p:any)=>{
                  const cfg=getEffectiveCfg(p.tipe);
                  const isPExp=expandedPanelQty[p.id];
                  const panelLabel=`Panel ${p.no_pnl} - ${p.nama}`;
                  const pWi=wiOfPanel(p.id);
                  const pCurrent=pWi?currentRevOf(pWi.id):null;
                  const pRevisions=pWi?revisionsOf(pWi.id):[];
                  const pLainnya=pRevisions.filter((r:any)=>!r.is_current);
                  const openPanelViewer=(rev:any)=>setViewing({url:rev.file_url,title:pWi?.judul||panelLabel,
                    subtitle:`${panelLabel} - WO ${w.wo}${rev.rev_mark?` · ${rev.rev_mark}`:""} · oleh ${rev.uploaded_by} · ${fmtTgl(rev.uploaded_at)}`});
                  return(
                    <div key={p.id} onClick={e=>e.stopPropagation()} style={{borderTop:"1px solid var(--border-color,#f1f5f9)"}}>
                      <div onClick={()=>setExpandedPanelQty(prev=>({...prev,[p.id]:!prev[p.id]}))}
                        style={{padding:"9px 16px",display:"flex",alignItems:"center",gap:8,cursor:"pointer",background:"var(--bg-secondary,#f8fafc)",flexWrap:"wrap"}}>
                        <span style={{fontSize:11,color:"#94a3b8"}}>{isPExp?"▼":"▶"}</span>
                        <span style={{fontWeight:700,color:"#475569",fontSize:12}}>#{p.no_pnl}</span>
                        <span style={{fontWeight:700,color:"var(--text-primary,#1e293b)",fontSize:12.5}}>{p.nama}</span>
                        <Badge label={cfg?.label||p.tipe} color={cfg?.color||"#64748b"}/>
                        <Badge label={`Qty: ${p.qty}`} color="#0891b2"/>
                        <span style={{marginLeft:"auto"}}>
                          {pCurrent?<Badge label="📄 Berlaku" color="#16a34a" bg="#f0fdf4"/>:<Badge label="📄 Belum Ada Dokumen" color="#94a3b8" bg="var(--bg-secondary,#f1f5f9)"/>}
                        </span>
                      </div>
                      {isPExp&&(
                        <div style={{padding:"10px 16px 10px 28px",background:"var(--bg-secondary,#fafbff)"}}>
                          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 12px",marginBottom:10,background:"var(--card-bg,#fff)",borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)",flexWrap:"wrap"}}>
                            <span style={{fontSize:12,color:"#64748b"}}>
                              {pCurrent?<>Berlaku: {pCurrent.rev_mark?<span style={{fontSize:15,fontWeight:800,color:"#dc2626"}}>{pCurrent.rev_mark}</span>:"(tanpa keterangan)"} · oleh {pCurrent.uploaded_by} · {fmtTgl(pCurrent.uploaded_at)}</>:"Belum ada dokumen"}
                            </span>
                            <div style={{display:"flex",gap:8,flexShrink:0}}>
                              {pCurrent&&<button onClick={()=>openPanelViewer(pCurrent)}
                                style={{padding:"5px 12px",borderRadius:7,border:"1px solid var(--border-color,#e2e8f0)",background:"var(--bg-secondary,#f8fafc)",color:"#475569",cursor:"pointer",fontSize:12,fontWeight:600}}>Lihat</button>}
                              {canUpload&&pCurrent&&<button onClick={()=>openCancel(pCurrent.id,panelLabel,w.id,w.wo,w.proyek)}
                                style={{padding:"5px 12px",borderRadius:7,border:"1px solid #fecaca",background:"#fef2f2",color:"#dc2626",cursor:"pointer",fontSize:12,fontWeight:600}}>🗑️ Batalkan</button>}
                              {canUpload&&<Btn color="#1d4ed8" onClick={()=>openUpload(p.id,panelLabel,w.id,w.wo,w.proyek)}>{pCurrent?"Upload Revisi":"+ Upload"}</Btn>}
                            </div>
                          </div>
                          {pLainnya.length>0&&(
                            <div style={{marginBottom:10}}>
                              {/* Auto-terbuka (fix 4 Sep 2026) - dulu di balik toggle collapsed, bikin
                                  keliatan kayak revisi lama "hilang" padahal cuma tersembunyi. Sekarang
                                  konsisten sama form Tambah/Edit yang udah auto-terbuka dari awal. */}
                              <div style={{color:"#64748b",fontSize:11,fontWeight:700,marginBottom:6}}>Riwayat revisi ({pLainnya.length})</div>
                              <div style={{display:"flex",flexDirection:"column",gap:6}}>
                                {pLainnya.map((r:any)=>(
                                  <div key={r.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"6px 8px",background:"var(--card-bg,#fff)",borderRadius:6,border:"1px solid var(--border-color,#e2e8f0)"}}>
                                    <div style={{minWidth:0}}>
                                      <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                                        {r.is_cancelled?<Badge label="❌ Dibatalkan" color="#dc2626" bg="#fef2f2"/>:<Badge label="Tidak Berlaku" color="#64748b" bg="#f1f5f9"/>}
                                        {r.rev_mark&&<span style={{fontSize:13,fontWeight:800,color:"#dc2626"}}>{r.rev_mark}</span>}
                                      </div>
                                      <div style={{fontSize:10,color:"#94a3b8",marginTop:2}}>oleh {r.uploaded_by} · {fmtTgl(r.uploaded_at)}</div>
                                      {/* Jejak audit pembatalan (19 Sep 2026) - siapa/kapan/kenapa, TIDAK
                                          pernah dihapus dari sini, baris revisi tetap utuh selamanya. */}
                                      {r.is_cancelled&&<div style={{fontSize:10,color:"#dc2626",marginTop:2}}>Dibatalkan oleh {r.cancelled_by} · {fmtTgl(r.cancelled_at)} · Alasan: {r.cancel_reason||"-"}</div>}
                                    </div>
                                    <button onClick={()=>openPanelViewer(r)}
                                      style={{background:"none",border:"none",fontSize:11,fontWeight:600,color:"#94a3b8",cursor:"pointer",whiteSpace:"nowrap",padding:0}}>Lihat →</button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {cfg&&cfg.wps.map((wpDef:any)=>(
                            <div key={wpDef.wp} style={{marginBottom:10}}>
                              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
                                <span style={{fontWeight:800,fontSize:12,color:wpDef.color,background:wpDef.color+"18",border:`1px solid ${wpDef.color}33`,borderRadius:6,padding:"2px 10px"}}>{wpDef.wp}</span>
                                <span style={{fontSize:11,color:"#94a3b8"}}>{wpDef.range}</span>
                              </div>
                              <div style={{background:"var(--card-bg,#fff)",borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)",overflow:"hidden"}}>
                                {wpDef.items.map((item:any,ii:number)=>{
                                  const cl=(p.checklist||{})[item.kode]||{qty:0};
                                  // (16 Okt 2026) tanda qty 0 sama dgn Manajemen WO: merah + 🔒 (tampilan saja, tetap bisa diisi)
                                  const isLocked=cl.qty===0;
                                  const flatKodes=cfg.wps.flatMap((ww:any)=>ww.items).map((it:any)=>it.kode);
                                  const isSel=selectedQtyCells&&selectedQtyCells.panelId===String(p.id)&&selectedQtyCells.kodes.includes(item.kode);
                                  return(
                                    <div key={item.kode} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 12px",
                                      borderBottom:ii<wpDef.items.length-1?"1px solid #f1f5f9":"none",background:isLocked?"#fffbfb":ii%2===0?wpDef.bg+"66":"var(--card-bg,#fff)",opacity:isLocked?.6:1}}>
                                      <span style={{fontFamily:"'DM Mono',monospace",fontSize:10,color:"#94a3b8",minWidth:44}}>{item.kode}</span>
                                      <span style={{fontSize:12,fontWeight:600,color:"var(--text-primary,#374151)",flex:1}}>
                                        {item.nama}{isLocked&&<span style={{marginLeft:6,fontSize:10,color:"#fca5a5"}}>🔒</span>}
                                      </span>
                                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                                        <span style={{fontSize:11,color:"#94a3b8"}}>Qty:</span>
                                        <QtyKomponenInput idPrefix="engqty" panelId={String(p.id)} kode={item.kode} qty={cl.qty}
                                          flatKodes={flatKodes} isLocked={isLocked} isSelected={!!isSel}
                                          pakaiPasteMulti={!!(isSel&&selectedQtyCells&&selectedQtyCells.kodes.length>1)}
                                          onQtyChange={(kode,nilai)=>updateItemQty(String(p.id),kode,nilai)}
                                          onQtyChangeBanyak={entri=>updateItemQtyBanyak(String(p.id),entri)}
                                          onCellClick={(kode,shift)=>handleQtyCellClick(String(p.id),kode,flatKodes,shift)}
                                          onCopy={e=>handleQtyCopy(String(p.id),e)}
                                          onPasteMulti={e=>handleQtyPasteMulti(String(p.id),e)}
                                          latar="var(--card-bg,#fff)" garis="var(--border-color,#e2e8f0)"/>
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
                        <div style={{display:"flex",gap:10,justifyContent:"flex-end",padding:"10px 16px",borderTop:"1px dashed var(--border-color,#e2e8f0)",background:"var(--bg-secondary,#f8faff)"}}>
                          <button onClick={()=>cancelQtyEdit(String(p.id))}
                            style={{padding:"7px 16px",borderRadius:8,border:"1.5px solid var(--border-color,#e2e8f0)",background:"var(--bg-secondary,#f8fafc)",color:"#64748b",cursor:"pointer",fontSize:12.5,fontWeight:700,fontFamily:"inherit"}}>Batal</button>
                          <button onClick={()=>saveQtyEdit(String(p.id))}
                            style={{padding:"7px 20px",borderRadius:8,border:"none",background:"#1d4ed8",color:"#fff",cursor:"pointer",fontSize:12.5,fontWeight:700,fontFamily:"inherit"}}>Simpan Perubahan</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </Card>
            );
          })}
        </div>
      )}

      {uploadTarget&&(
        <Modal title={"Upload Gambar Teknik"} onClose={()=>{if(!uploading)setUploadTarget(null);}} width={460}>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <div style={{fontSize:12,color:"#64748b"}}>
              {uploadTarget.panelLabel} · WO {uploadTarget.woLabel}
            </div>
            <div>
              <Lbl>Judul Dokumen</Lbl>
              <Inp value={uploadJudul} onChange={(e:any)=>setUploadJudul(e.target.value)} disabled={uploading} placeholder="mis. Construction Drawing LVMDP"/>
            </div>
            <div>
              <Lbl>Keterangan Revisi (opsional)</Lbl>
              <Inp value={uploadRevMark} onChange={(e:any)=>setUploadRevMark(e.target.value)} disabled={uploading} placeholder="mis. Revisi 2 - update dimensi busbar"/>
            </div>
            <div>
              <Lbl>File PDF</Lbl>
              <label style={{display:"flex",alignItems:"center",gap:8,padding:"14px",borderRadius:10,border:"1.5px dashed #cbd5e1",background:"var(--bg-secondary,#f8fafc)",cursor:uploading?"default":"pointer"}}>
                <input type="file" accept="application/pdf" disabled={uploading} style={{display:"none"}}
                  onChange={e=>setUploadFile(e.target.files?.[0]||null)}/>
                <i className="ti ti-upload" style={{fontSize:18,color:"#64748b"}}/>
                <span style={{fontSize:12.5,color:"#64748b",fontWeight:600}}>{uploadFile?uploadFile.name:"Pilih file PDF (construction drawing)..."}</span>
              </label>
            </div>
            {uploading&&(
              <div style={{textAlign:"center",padding:12,background:"#eff6ff",borderRadius:10,fontSize:12.5,fontWeight:700,color:"#1d4ed8"}}>{uploadStage}</div>
            )}
            <Btn color="#1d4ed8" onClick={doUpload} disabled={uploading||!uploadFile}>{uploading?"Memproses...":"Upload & Tempel Watermark"}</Btn>
          </div>
        </Modal>
      )}

      {cancelTarget&&(
        <Modal title="Batalkan Revisi?" onClose={()=>{if(!cancelling)setCancelTarget(null);}} width={420}>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <div style={{fontSize:12,color:"#64748b"}}>{cancelTarget.panelLabel} · WO {cancelTarget.woLabel}</div>
            <div style={{fontSize:12.5,color:"#dc2626",background:"#fef2f2",border:"1px solid #fecaca",borderRadius:8,padding:"10px 12px"}}>
              Revisi ini akan ditandai <b>Dibatalkan</b> (bukan dihapus - file & riwayat tetap tersimpan).
              Kalau ada revisi sebelumnya yang belum dibatalkan, itu otomatis jadi "Berlaku" lagi -
              kalau tidak ada, slot dokumen panel ini balik ke "Belum ada dokumen".
            </div>
            <div>
              <Lbl>Alasan Pembatalan (wajib)</Lbl>
              <textarea value={cancelReason} onChange={(e:any)=>setCancelReason(e.target.value)} disabled={cancelling}
                placeholder="mis. Salah upload file, seharusnya untuk panel lain" rows={3}
                style={{width:"100%",padding:"9px 12px",borderRadius:8,border:"1.5px solid var(--border-color,#e2e8f0)",
                  background:"var(--input-bg,#f8fafc)",color:"var(--text-primary,#1e293b)",fontSize:13,fontFamily:"inherit",resize:"vertical" as const}}/>
            </div>
            <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
              <Btn outline color="#64748b" onClick={()=>setCancelTarget(null)} disabled={cancelling}>Batal</Btn>
              <Btn color="#dc2626" onClick={doCancel} disabled={cancelling||!cancelReason.trim()}>{cancelling?"Memproses...":"🗑️ Batalkan Revisi"}</Btn>
            </div>
          </div>
        </Modal>
      )}

      {delId&&(
        <Modal title="Hapus WO?" onClose={()=>{if(!delLoading)setDelId(null);}} width={360}>
          <div style={{textAlign:"center"}}>
            <div style={{fontSize:32,marginBottom:8}}>🗑</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:8}}>Data tidak dapat dikembalikan.</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:6,lineHeight:1.45,textAlign:"left"}}>WO tidak bisa dihapus bila punya permintaan barang, panelnya sudah dikerjakan, atau punya panel di arsip. Panel yang tidak dilanjutkan diarsipkan lewat tombol "Arsip" pada kartu WO di Manajemen WO (akun Admin); WO-nya tetap tersimpan.</div>
            <div style={{fontSize:13,color:"#64748b",marginBottom:20,lineHeight:1.45,textAlign:"left"}}>Gambar WO Digital ikut terhapus. Berkas PDF tetap tersimpan; tautannya dicatat di Riwayat Aktivitas.</div>
            <div style={{display:"flex",gap:10,justifyContent:"center"}}>
              <Btn outline color="#64748b" onClick={()=>setDelId(null)} disabled={delLoading}>Batal</Btn>
              <Btn color="#dc2626" onClick={doDeleteWo} disabled={delLoading}>{delLoading?"Menghapus...":"Hapus"}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
