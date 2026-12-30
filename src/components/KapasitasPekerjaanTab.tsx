import { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { PANEL_TYPES, ALL_PROSES } from '../constants/panelTypes'
import { isKomponenRelevant } from '../lib/panelHelpers'
import { susunKomboProcessTime, type BarisBomPT, type BarisProcessTimeDb } from '../lib/processTimeExcel'
import { muatProsesRelevanGlobal } from '../lib/prosesRelevan'
import { Lbl, Inp, Sel, Btn } from './ui/Primitives'
import { simpanChecklistSelisih } from "../lib/checklistMerge";

export function KapasitasPekerjaanTab(){
  const [processList,setProcessList]=useState<any[]>([]);
  const [loading,setLoading]=useState(true);
  const [bomList,setBomList]=useState<any[]>([]);
  const [showAddBom,setShowAddBom]=useState(false);
  const [editBom,setEditBom]=useState<any>(null);
  const [bomForm,setBomForm]=useState({kode_komponen:"",nama_komponen:"",tipe_panel:"FS",wp:"WP1",urutan:0});
  const [filterTipeBom,setFilterTipeBom]=useState("FS");
  const [bomSearch,setBomSearch]=useState("");
  const [migrating,setMigrating]=useState(false);
  const [migrateResult,setMigrateResult]=useState<string>("");
  const [wizardTipe,setWizardTipe]=useState<string>("");
  const [wizardStep,setWizardStep]=useState(0);
  const [wizardWp,setWizardWp]=useState("WP1");
  const [wizardColor,setWizardColor]=useState("#3b82f6");
  const [wizardRange,setWizardRange]=useState("");
  const [wizardAllNama,setWizardAllNama]=useState<string[]>([]);
  const [wizardSelectedNama,setWizardSelectedNama]=useState<string[]>([]);
  const [wizardProsesPerNama,setWizardProsesPerNama]=useState<Record<string,string[]>>({});
  const [wizardSaving,setWizardSaving]=useState(false);
  const WP_OPTIONS=["WP1","WP2","WP3","WP4","WP5","WP6"];
  const [expandedWpKey,setExpandedWpKey]=useState<string|null>(null);
  const WP_COLOR_PRESET=["#f59e0b","#22c55e","#06b6d4","#f97316","#8b5cf6","#ec4899","#3b82f6","#ef4444"];
  const namaUserSesi=()=>{
    try{const s=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");return s?.nama||s?.name||"Admin";}catch{return "Admin";}
  };
  // (8 Okt 2026, insiden OU_FS) Nomor kode komponen berikutnya dari RPC - dihitung dari SEMUA jejak
  // kode tipe itu (bom_master, mapping proses, process time, checklist panel live & arsip), bukan
  // cuma bom_master. Dulu: kode tertinggi dihapus -> nomornya dipakai ulang & komponen baru
  // "mewarisi" mapping proses/process time/checklist komponen lama. Satu sumber utk wizard &
  // Tambah Komponen (lihat migration 20261008010000_tipe_panel_hapus_aman.sql).
  const ambilNomorKodeBerikutnya=async(tipe:string):Promise<number>=>{
    const{data,error}=await supabase.rpc("nomor_kode_komponen_berikutnya",{p_tipe_panel:tipe});
    if(error)throw error;
    const n=Number(data);
    if(!Number.isFinite(n)||n<1)throw new Error(`Nomor kode berikutnya tidak valid: ${data}`);
    return n;
  };
  // Nama komponen yang SUDAH ada di tipe+WP ini (wizard menolak nama dobel dalam 1 tipe+WP - insiden
  // OU_FS: "Box (include ambang)" sampai 4x di WP1). Dibaca segar dari DB, bukan bomList lokal.
  const ambilNamaSudahAda=async(tipe:string,wp:string):Promise<Set<string>>=>{
    const{data,error}=await supabase.from("bom_master").select("nama_komponen").eq("tipe_panel",tipe).eq("wp",wp).range(0,4999);
    if(error)throw error;
    return new Set((data||[]).map((r:any)=>String(r.nama_komponen).trim().toLowerCase()));
  };
  const [wizardNamaSudahAda,setWizardNamaSudahAda]=useState<Set<string>>(new Set());

  const openWizard=async(tipe:string)=>{
    // Paginasi + cek error (8 Okt 2026) - dulu select polos tanpa .range() & error diabaikan.
    let semua:any[]=[];
    for(let from=0;;from+=1000){
      const{data,error}=await supabase.from("bom_master").select("nama_komponen").range(from,from+999);
      if(error){console.error("[Wizard WP] gagal ambil daftar komponen:",error);alert("Gagal memuat daftar komponen: "+error.message);return;}
      semua=semua.concat(data||[]);
      if(!data||data.length<1000)break;
    }
    const uniqueNama=Array.from(new Set(semua.map((r:any)=>r.nama_komponen))).sort();
    setWizardAllNama(uniqueNama);
    setWizardNamaSudahAda(new Set());
    setWizardTipe(tipe);
    setWizardWp("WP1");
    setWizardColor("#3b82f6");
    setWizardRange("");
    setWizardSelectedNama([]);
    setWizardProsesPerNama({});
    setWizardStep(1);
  };
  const toggleWizardNama=(nama:string)=>{
    setWizardSelectedNama(prev=>prev.includes(nama)?prev.filter(n=>n!==nama):[...prev,nama]);
  };
  const toggleWizardProses=(nama:string,proses:string)=>{
    setWizardProsesPerNama(prev=>{
      const curr=prev[nama]||[];
      const next=curr.includes(proses)?curr.filter(p=>p!==proses):[...curr,proses];
      return{...prev,[nama]:next};
    });
  };
  // Lanjut dari langkah 1 (pilih WP) ke langkah 2 - muat nama komponen yang sudah ada di tipe+WP
  // ini supaya ditandai "sudah ada" & tidak bisa dicentang lagi.
  const lanjutKePilihKomponen=async()=>{
    try{
      const sudah=await ambilNamaSudahAda(wizardTipe,wizardWp);
      setWizardNamaSudahAda(sudah);
      setWizardSelectedNama(prev=>prev.filter(n=>!sudah.has(n.trim().toLowerCase())));
      setWizardStep(2);
    }catch(err:any){
      console.error("[Wizard WP] gagal cek komponen yang sudah ada:",err);
      alert("Gagal memuat komponen yang sudah ada: "+(err?.message||err));
    }
  };

  // Muat ulang mapping proses-relevan global (dipakai setelah wizard / hapus jenis / hapus komponen).
  // (15 Okt 2026) satu helper bersama lib/prosesRelevan (paginasi + urutan tetap + cek error), sama dgn App.tsx.
  const segarkanProsesRelevanGlobal=async()=>{
    const ok=await muatProsesRelevanGlobal();
    if(!ok)alert("Data tersimpan, tapi gagal memuat ulang daftar proses relevan. Muat ulang halaman supaya tampilan proses komponen benar.");
  };

  // PERBAIKAN (8 Okt 2026, insiden OU_FS): dulu semua langkah tanpa cek error (gagal = diam-diam
  // setengah tersimpan), nama dobel dalam 1 tipe+WP diterima, nomor kode bisa dipakai ulang.
  // Sekarang: tiap langkah dicek, berhenti di langkah pertama yang gagal & lapor apa saja yang
  // SUDAH tersimpan; nama yang sudah ada di tipe+WP dilewati (dicek ulang segar saat simpan);
  // nomor kode dari RPC nomor_kode_komponen_berikutnya.
  const saveWizardWp=async()=>{
    if(wizardSaving)return;
    setWizardSaving(true);
    const tersimpan:string[]=[];
    const dilewati:string[]=[];
    let gagal:string|null=null;
    try{
      const{error:wpErr}=await supabase.from("panel_wp_meta").upsert({tipe_panel:wizardTipe,wp:wizardWp,color:wizardColor,range_label:wizardRange},{onConflict:"tipe_panel,wp"});
      if(wpErr)throw wpErr;
      const sudah=await ambilNamaSudahAda(wizardTipe,wizardWp);
      let nomor=await ambilNomorKodeBerikutnya(wizardTipe);
      for(const nama of wizardSelectedNama){
        const kunci=nama.trim().toLowerCase();
        if(sudah.has(kunci)){dilewati.push(nama);continue;}
        const kodeBaru=`${wizardTipe}.${nomor}`;
        const{error:bomErr}=await supabase.from("bom_master").insert({kode_komponen:kodeBaru,nama_komponen:nama,tipe_panel:wizardTipe,wp:wizardWp,urutan:0});
        if(bomErr){gagal=`simpan komponen "${nama}" (${kodeBaru}): ${bomErr.message}`;break;}
        nomor++;
        sudah.add(kunci);
        const prosesList=wizardProsesPerNama[nama]||[];
        if(prosesList.length>0){
          const{error:relErr}=await supabase.from("bom_proses_relevan").insert(prosesList.map(p=>({kode_komponen:kodeBaru,tipe_panel:wizardTipe,jenis_pekerjaan:p})));
          if(relErr){tersimpan.push(`${kodeBaru} ${nama} (TANPA mapping proses)`);gagal=`simpan proses komponen "${nama}" (${kodeBaru}): ${relErr.message} - atur prosesnya lewat tombol proses di tabel BOM`;break;}
        }
        tersimpan.push(`${kodeBaru} ${nama}`);
      }
    }catch(err:any){
      gagal=err?.message||String(err);
    }
    if(tersimpan.length>0){
      const{error:logErr}=await supabase.from("activity_log").insert({user_name:namaUserSesi(),action:"TAMBAH KOMPONEN WP (WIZARD)",module:"master_data",halaman:"Kapasitas Pekerjaan",
        description:`Tipe ${wizardTipe} ${wizardWp}: ${tersimpan.join(", ")}${dilewati.length?` | dilewati (sudah ada): ${dilewati.join(", ")}`:""}`});
      if(logErr)console.error("[Wizard WP] catat activity_log gagal:",logErr);
    }
    await segarkanProsesRelevanGlobal();
    await fetchPanelTypeMeta();
    await fetchBom();
    setWizardSaving(false);
    if(gagal){
      console.error("[Wizard WP] gagal:",gagal);
      alert(`Gagal: ${gagal}\n\nSudah tersimpan (${tersimpan.length}): ${tersimpan.join(", ")||"-"}${dilewati.length?`\nDilewati karena sudah ada: ${dilewati.join(", ")}`:""}`);
      return;
    }
    if(dilewati.length)alert(`Tersimpan ${tersimpan.length} komponen.\nDilewati karena sudah ada di ${wizardTipe} ${wizardWp}: ${dilewati.join(", ")}`);
    setWizardStep(0);
  };
  const [prosesRelevanModal,setProsesRelevanModal]=useState<any>(null);
  const [selectedProsesRelevan,setSelectedProsesRelevan]=useState<string[]>([]);
  const [savingProsesRelevan,setSavingProsesRelevan]=useState(false);
  // Isi mapping saat modal dibuka - pembanding utk log perubahan (15 Okt 2026).
  const [prosesRelevanAwal,setProsesRelevanAwal]=useState<string[]>([]);

  const openProsesModal=async(b:any)=>{
    const{data,error}=await supabase.from("bom_proses_relevan").select("jenis_pekerjaan")
      .eq("kode_komponen",b.kode_komponen).eq("tipe_panel",b.tipe_panel);
    // (15 Okt 2026) dulu tanpa cek error - gagal = modal tampil semua proses TIDAK tercentang, lalu bila disimpan
    // mapping yang ada ikut terhapus.
    if(error){console.error("[Proses relevan] gagal membaca mapping:",error);alert("Gagal membaca proses relevan "+b.kode_komponen+": "+error.message);return;}
    const awal=(data||[]).map((r:any)=>r.jenis_pekerjaan);
    setSelectedProsesRelevan(awal);
    setProsesRelevanAwal(awal);
    setProsesRelevanModal(b);
  };
  const toggleProsesRelevan=(proses:string)=>{
    setSelectedProsesRelevan(prev=>prev.includes(proses)?prev.filter(p=>p!==proses):[...prev,proses]);
  };
  const saveProsesRelevan=async()=>{
    if(!prosesRelevanModal)return;
    setSavingProsesRelevan(true);
    // FIX (16 Sep 2026) - dulu delete()+insert() langsung dari client. bom_proses_relevan RLS
    // aktif TANPA policy DELETE utk anon -> delete SELALU silent no-op (dilaporkan sukses padahal
    // 0 baris kehapus) - hapus proses lewat UI ini gak pernah beneran tersimpan, mapping lama
    // malah numpuk duplikat tiap kali disimpan ulang. Sekarang lewat RPC SECURITY DEFINER
    // (set_bom_proses_relevan, migration 20260916010000) - delete beneran jalan (privilege
    // function owner), scope cuma bisa replace mapping 1 kode+tipe ini, RLS tabel gak diubah.
    const{error}=await supabase.rpc("set_bom_proses_relevan",{
      p_kode_komponen:prosesRelevanModal.kode_komponen,
      p_tipe_panel:prosesRelevanModal.tipe_panel,
      p_proses_list:selectedProsesRelevan,
    });
    if(error){
      alert("Gagal menyimpan proses relevan: "+error.message);
      setSavingProsesRelevan(false);
      return;
    }
    // LOG PERUBAHAN (15 Okt 2026, permintaan user) - dulu simpan mapping tidak tercatat sama sekali, sehingga
    // perubahan master (mis. proses yang hilang tapi sudah dikerjakan operator) tidak bisa ditelusuri.
    const ditambah=selectedProsesRelevan.filter(p=>!prosesRelevanAwal.includes(p));
    const dihapus=prosesRelevanAwal.filter(p=>!selectedProsesRelevan.includes(p));
    if(ditambah.length||dihapus.length){
      const{error:logErr}=await supabase.from("activity_log").insert({user_name:namaUserSesi(),action:"ATUR PROSES RELEVAN",module:"master_data",halaman:"Kapasitas Pekerjaan",
        description:`${prosesRelevanModal.tipe_panel} ${prosesRelevanModal.kode_komponen} ${prosesRelevanModal.nama_komponen||""}: `
          +[ditambah.length?"+"+ditambah.join(", +"):"",dihapus.length?"-"+dihapus.join(", -"):""].filter(Boolean).join(" ; ")
          +` | sekarang: ${selectedProsesRelevan.join(", ")||"(kosong)"}`});
      if(logErr)console.error("[Proses relevan] tersimpan, tapi catat activity_log gagal:",logErr);
    }
    // (15 Okt 2026) dulu select("*") tanpa range -> terpotong 1000 baris; sekarang helper bersama.
    await segarkanProsesRelevanGlobal();
    setSavingProsesRelevan(false);
    setProsesRelevanModal(null);
  };
  const [panelTypeList,setPanelTypeList]=useState<any[]>([]);
  const [panelWpList,setPanelWpList]=useState<any[]>([]);
  const [expandedTipePanel,setExpandedTipePanel]=useState<string|null>(null);
  const [showAddTipe,setShowAddTipe]=useState(false);
  const [tipeForm,setTipeForm]=useState({tipe_panel:"",label:""});
  const [editWpMeta,setEditWpMeta]=useState<any>(null);
  const [wpForm,setWpForm]=useState({tipe_panel:"",wp:"",color:"#3b82f6",range_label:""});
  const [showAddWp,setShowAddWp]=useState(false);

  const fetchPanelTypeMeta=async()=>{
    const{data:t}=await supabase.from("panel_type_meta").select("*").order("tipe_panel");
    const{data:w}=await supabase.from("panel_wp_meta").select("*").order("wp");
    setPanelTypeList(t??[]);
    setPanelWpList(w??[]);
  };
  useEffect(()=>{fetchPanelTypeMeta();},[]);

  const saveTipePanel=async()=>{
    if(!tipeForm.tipe_panel||!tipeForm.label)return;
    const{error}=await supabase.from("panel_type_meta").insert(tipeForm);
    if(error){alert("Gagal: "+error.message);return;}
    await fetchPanelTypeMeta();
    setShowAddTipe(false);
    setTipeForm({tipe_panel:"",label:""});
  };
  // PERBAIKAN (8 Okt 2026, insiden OU_FS): dulu cuma hapus panel_wp_meta + panel_type_meta (error
  // diabaikan) - komponen BOM, mapping proses & process time tertinggal, lalu muncul lagi semua
  // begitu jenis dibuat ulang. Sekarang lewat RPC hapus_tipe_panel: 1 transaksi, DITOLAK kalau
  // jenis masih dipakai panel (live/arsip/jadwal FCS/arsip seksi), tercatat di activity_log.
  const deleteTipePanel=async(tipe:string)=>{
    if(!confirm(`Yakin hapus tipe panel "${tipe}"?\n\nSemua WP, komponen BOM, mapping proses & process time tipe ini IKUT TERHAPUS permanen.\n(Ditolak otomatis kalau tipe ini masih dipakai panel.)`))return;
    const{data,error}=await supabase.rpc("hapus_tipe_panel",{p_tipe_panel:tipe,p_user:namaUserSesi()});
    if(error){
      console.error(`[Hapus tipe panel ${tipe}] gagal:`,error);
      alert("Gagal hapus tipe panel: "+error.message);
      return;
    }
    const r:any=data||{};
    alert(`Tipe panel "${tipe}" dihapus: ${r.wp??0} WP, ${r.bom??0} komponen BOM, ${r.proses_relevan??0} mapping proses, ${r.process_time??0} process time.`);
    await segarkanProsesRelevanGlobal();
    await fetchPanelTypeMeta();
    await fetchBom();
  };
  const saveWpMeta=async()=>{
    if(!wpForm.tipe_panel||!wpForm.wp)return;
    if(editWpMeta){
      const{error}=await supabase.from("panel_wp_meta").update(wpForm).eq("id",editWpMeta.id);
      if(error){alert("Gagal: "+error.message);return;}
    } else {
      const{error}=await supabase.from("panel_wp_meta").insert(wpForm);
      if(error){alert("Gagal: "+error.message);return;}
    }
    await fetchPanelTypeMeta();
    setShowAddWp(false);
    setEditWpMeta(null);
    setWpForm({tipe_panel:"",wp:"",color:"#3b82f6",range_label:""});
  };
  const deleteWpMeta=async(id:number)=>{
    if(!confirm("Yakin hapus WP ini?"))return;
    await supabase.from("panel_wp_meta").delete().eq("id",id);
    await fetchPanelTypeMeta();
  };

  const migrateFromPanelTypes=async()=>{
    if(!confirm("Ini bakal nambahin SEMUA komponen dari PANEL_TYPES (config lama) ke Master Data BOM. Komponen yang kode+tipe-nya sama bakal di-skip (gak dobel). Lanjut?"))return;
    setMigrating(true);
    setMigrateResult("");
    const rows:any[]=[];
    Object.entries(PANEL_TYPES).forEach(([tipe,cfg]:any)=>{
      (cfg.wps||[]).forEach((wpDef:any)=>{
        (wpDef.items||[]).forEach((item:any,idx:number)=>{
          rows.push({
            kode_komponen:item.kode,
            nama_komponen:item.nama,
            tipe_panel:tipe,
            wp:wpDef.wp,
            urutan:idx,
          });
        });
      });
    });
    const{data,error}=await supabase.from("bom_master").upsert(rows,{onConflict:"kode_komponen,tipe_panel",ignoreDuplicates:true}).select();
    setMigrating(false);
    if(error){setMigrateResult("Gagal: "+error.message);return;}
    setMigrateResult(`Selesai! ${data?.length||0} komponen baru ditambahkan dari total ${rows.length} yang diproses (sisanya sudah ada sebelumnya, di-skip).`);
    await fetchBom();
  };
  const [activeTab,setActiveTab]=useState("processtime");
  const [editProc,setEditProc]=useState<any>(null);
  const [showAddProc,setShowAddProc]=useState(false);
  const [procForm,setProcForm]=useState({kode_komponen:"",nama_komponen:"",tipe_panel:"FS",wp:"WP1",jenis_pekerjaan:"POTONG",menit_per_pcs:0});
  const [overrideList,setOverrideList]=useState<any[]>([]);
  const [editOverride,setEditOverride]=useState<any>(null);
  const [overrideForm,setOverrideForm]=useState({tanggal:new Date().toISOString().slice(0,10),jenis_pekerjaan:["POTONG"] as string[],jam_kerja:8,efektivitas_pct:80,jumlah_orang:6,keterangan:""});
  const [overrideJenisDropdownOpen,setOverrideJenisDropdownOpen]=useState(false);
  const PROSES_ORANG=["WIRING POWER","WIRING CONTROL"];
  const isProsesOrang=(p:string)=>PROSES_ORANG.includes(p);
  const [overrideMode,setOverrideMode]=useState<"single"|"rentang">("single");
  const [rentangForm,setRentangForm]=useState({tanggalMulai:new Date().toISOString().slice(0,10),tanggalAkhir:new Date().toISOString().slice(0,10),hariAktif:[1,2,3,4,5,7] as number[],jenis_pekerjaan:[...ALL_PROSES] as string[],jam_kerja:8,efektivitas_pct:80,jumlah_orang:6,keterangan:""});
  const [rentangSaving,setRentangSaving]=useState(false);
  const [rentangResult,setRentangResult]=useState<{sukses:number;skip:number}|null>(null);

  const HARI_LABEL_OV:any={1:"Sen",2:"Sel",3:"Rab",4:"Kam",5:"Jum",6:"Sab",7:"Min"};
  const [filterProsesOverride,setFilterProsesOverride]=useState<string[]>([]);

  const overrideListFiltered=useMemo(()=>{
    if(filterProsesOverride.length===0)return overrideList;
    return overrideList.filter((o:any)=>filterProsesOverride.includes(o.jenis_pekerjaan));
  },[overrideList,filterProsesOverride]);

  const overrideJam=overrideListFiltered.filter((o:any)=>o.tipe_kapasitas!=="orang");
  const overrideOrang=overrideListFiltered.filter((o:any)=>o.tipe_kapasitas==="orang");

  const toggleHariRentang=(h:number)=>{
    setRentangForm(prev=>({...prev,hariAktif:prev.hariAktif.includes(h)?prev.hariAktif.filter(x=>x!==h):[...prev.hariAktif,h].sort()}));
  };

  const saveRentangOverride=async()=>{
    if(!rentangForm.tanggalMulai||!rentangForm.tanggalAkhir||rentangForm.hariAktif.length===0)return;
    if(rentangForm.tanggalAkhir<rentangForm.tanggalMulai){alert("Tanggal akhir harus setelah tanggal mulai");return;}
    setRentangSaving(true);
    setRentangResult(null);
    const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
    const createdBy=sess?.nama||sess?.name||"Admin";
    const prosesList=Array.isArray(rentangForm.jenis_pekerjaan)?rentangForm.jenis_pekerjaan:[rentangForm.jenis_pekerjaan];
    const rows:any[]=[];
    let cur=new Date(rentangForm.tanggalMulai);
    const end=new Date(rentangForm.tanggalAkhir);
    let safety=0;
    while(cur<=end&&safety<366){
      const hari=cur.getDay()===0?7:cur.getDay();
      if(rentangForm.hariAktif.includes(hari)){
        const tgl=cur.toISOString().slice(0,10);
        for(const proses of prosesList){
          const isOrangRentang=isProsesOrang(proses);
          rows.push({
            tanggal:tgl,
            jenis_pekerjaan:proses,
            ...(isOrangRentang
              ?{tipe_kapasitas:"orang",jumlah_orang:Number(rentangForm.jumlah_orang),jam_kerja:null,efektivitas_pct:100}
              :{tipe_kapasitas:"jam",jam_kerja:Number(rentangForm.jam_kerja),efektivitas_pct:Number(rentangForm.efektivitas_pct),jumlah_orang:null}),
            keterangan:rentangForm.keterangan,
            created_by:createdBy,
          });
        }
      }
      cur.setDate(cur.getDate()+1);
      safety++;
    }
    if(rows.length===0){setRentangSaving(false);alert("Tidak ada tanggal yang match dengan hari terpilih");return;}
    const{data,error}=await supabase.from("fcs_kapasitas_override").upsert(rows,{onConflict:"tanggal,jenis_pekerjaan",ignoreDuplicates:false}).select();
    setRentangSaving(false);
    if(error){alert("Gagal: "+error.message);return;}
    setRentangResult({sukses:data?.length||0,skip:rows.length-(data?.length||0)});
    await fetchOverride();
  };
  const [filterTipe,setFilterTipe]=useState("FS");
  const [filterPekerjaan,setFilterPekerjaan]=useState("ALL");
  const [search,setSearch]=useState("");
  // (30 Des 2026) Export Excel Process Time per jenis panel - lib/processTimeExcel (JSZip dimuat saat diklik)
  const [eksporPT,setEksporPT]=useState<{jalan:boolean;pesan?:string;galat?:boolean;jenis?:string;tahap?:"simpan"|"muat"|"berkas"}>({jalan:false});
  // Simpanan menit/pcs (ketik/tempel di tabel) yang masih berjalan - Export menunggu semuanya selesai dulu.
  const simpanPTRef=useRef<Set<Promise<void>>>(new Set());
  const lacakSimpanPT=(p:PromiseLike<unknown>)=>{
    const j:Promise<void>=Promise.resolve(p).then(()=>{},()=>{}).finally(()=>{simpanPTRef.current.delete(j);});
    simpanPTRef.current.add(j);
  };

  const HARI_LABEL:any={1:"Sen",2:"Sel",3:"Rab",4:"Kam",5:"Jum",6:"Sab",7:"Min"};
  const ALL_TIPE=panelTypeList.length>0?panelTypeList.map((t:any)=>t.tipe_panel):["FS","F3B","WM_MS","WM_POLY"];
  const ALL_WP=["WP1","WP2","WP3","WP4","WP5","WP6"];

  useEffect(()=>{
    fetchAll();
    fetchOverride();
    fetchBom();
  },[]);

  const naturalKodeSort=(a:string,b:string)=>{
    const parse=(k:string)=>{
      const m=String(k).match(/^(.*?)(\d+)$/);
      return m?{prefix:m[1],num:parseInt(m[2],10)}:{prefix:k,num:0};
    };
    const pa=parse(a),pb=parse(b);
    if(pa.prefix!==pb.prefix)return pa.prefix.localeCompare(pb.prefix);
    return pa.num-pb.num;
  };

  // opsi.diam (30 Des 2026, Export Excel Process Time): tanpa alert, mengembalikan daftar terurut / null bila gagal.
  const fetchBom=async(opsi:{diam?:boolean}={}):Promise<BarisBomPT[]|null>=>{
    // (15 Okt 2026) semua halaman + cek error; gagal = daftar BOM lama tetap (tidak diganti data setengah).
    let data:any[];
    try{data=await fetchAllPaged((dari,sampai)=>supabase.from("bom_master").select("*").order("id").range(dari,sampai));}
    catch(err:any){console.error("[Kapasitas] gagal muat bom_master:",err);if(!opsi.diam)alert("Gagal memuat Master Data BOM: "+(err?.message||err));return null;}
    const sorted=data.slice().sort((a:any,b:any)=>{
      if(a.tipe_panel!==b.tipe_panel)return a.tipe_panel.localeCompare(b.tipe_panel);
      if(a.wp!==b.wp)return String(a.wp).localeCompare(String(b.wp));
      const ua=Number(a.urutan)||0,ub=Number(b.urutan)||0;
      if(ua!==ub)return ua-ub;
      return naturalKodeSort(a.kode_komponen,b.kode_komponen);
    });
    setBomList(sorted);
    return sorted;
  };

  const nextUrutanUntukTipeWp=(tipe:string,wp:string)=>{
    let maxUrutan=0;
    bomList.filter((b:any)=>b.tipe_panel===tipe&&b.wp===wp).forEach((b:any)=>{
      maxUrutan=Math.max(maxUrutan,Number(b.urutan)||0);
    });
    return maxUrutan+1;
  };

  const blankChecklistEntry=()=>({
    qty:0,qtyProses:{},
    progress:ALL_PROSES.reduce((a,p)=>({...a,[p]:0}),{} as Record<string,number>),
    progressByDate:ALL_PROSES.reduce((a,p)=>({...a,[p]:{}}),{} as Record<string,any>),
    stepDates:ALL_PROSES.reduce((a,p)=>({...a,[p]:{}}),{} as Record<string,any>),
  });

  // Komponen BOM baru langsung otomatis muncul di SEMUA panel existing yang tipe-nya cocok -
  // qty:0, gak nyentuh entry checklist komponen lain sama sekali. Gak perlu tombol generate/
  // regenerate manual apapun lagi (dulu ini kerjaan "Sinkronkan Checklist Panel").
  const propagateKodeBaruKePanel=async(tipe:string,kodeBaru:string)=>{
    const gagalSebar:number[]=[];
    let from=0;
    const pageSize=1000;
    while(true){
      const{data:panels,error}=await supabase.from("panels").select("id,checklist").eq("tipe",tipe).order("id").range(from,from+pageSize-1);
      if(error){console.error("[propagateKodeBaruKePanel] gagal baca panel:",error);alert(`Komponen ${kodeBaru} tersimpan di BOM, tapi gagal dibaca daftar panel ${tipe}: ${error.message}\n\nKomponen belum muncul di panel yang sudah ada - laporkan ke admin sistem.`);return;}
      if(!panels)break;
      for(const p of panels as any[]){
        if(p.checklist&&Object.prototype.hasOwnProperty.call(p.checklist,kodeBaru))continue;
        // (18 Okt 2026) cuma kode baru yang ditambahkan (merge_panel_checklist_dalam), bukan seluruh checklist
        // ditulis ulang (bisa menimpa progres/foto operator yang masuk di jeda baca->tulis); error dicek (A.2).
        const{error:eTambah}=await simpanChecklistSelisih(p.id,p.checklist||{},{...(p.checklist||{}),[kodeBaru]:blankChecklistEntry()});
        if(eTambah){gagalSebar.push(p.id);console.error(`[propagateKodeBaruKePanel] gagal tambah ${kodeBaru} ke panel ${p.id}:`,eTambah);}
      }
      if(panels.length<pageSize)break;
      from+=pageSize;
    }
    if(gagalSebar.length)alert(`Komponen ${kodeBaru} GAGAL ditambahkan ke ${gagalSebar.length} panel (id ${gagalSebar.slice(0,10).join(", ")}${gagalSebar.length>10?", ...":""}). Simpan ulang komponen ini atau laporkan ke admin sistem.`);
  };

  // kode_komponen dulu ke-hitung ulang tiap insert/delete (geser semua kode lebih besar/kecil) -
  // itu akar bug lama: panels.checklist/raw_schedule/renhar nyimpen kode_komponen sebagai KEY
  // STABIL, jadi begitu kode digeser, data histori panel lama nyambung ke komponen yang SALAH
  // secara diam-diam. Sekarang kode_komponen PERMANEN: sekali dibuat gak pernah berubah/digeser/
  // dipakai ulang, biar selamanya jadi identifier yang bisa dipercaya.
  const nextKodeUntukTipe=(tipe:string)=>{
    let maxNum=0;
    bomList.filter((b:any)=>b.tipe_panel===tipe).forEach((b:any)=>{
      const m=String(b.kode_komponen).match(/(\d+)$/);
      if(m)maxNum=Math.max(maxNum,parseInt(m[1],10));
    });
    return`${tipe}.${maxNum+1}`;
  };
  // Pratinjau kode di form Tambah Komponen (8 Okt 2026) - pakai RPC yang sama dgn saat simpan supaya
  // yang ditampilkan = yang benar-benar dipakai. nextKodeUntukTipe (bomList lokal) cuma tampilan
  // sementara selama RPC belum menjawab.
  const [pratinjauKode,setPratinjauKode]=useState<string|null>(null);
  useEffect(()=>{
    if(!showAddBom||editBom){setPratinjauKode(null);return;}
    let batal=false;
    setPratinjauKode(null);
    ambilNomorKodeBerikutnya(bomForm.tipe_panel)
      .then(n=>{if(!batal)setPratinjauKode(`${bomForm.tipe_panel}.${n}`);})
      .catch(err=>console.error("[Tambah komponen BOM] pratinjau kode gagal:",err));
    return()=>{batal=true;};
  },[showAddBom,editBom,bomForm.tipe_panel]);

  const saveBom=async()=>{
    if(!bomForm.nama_komponen)return;
    // urutan ditulis ke DB SELALU dihitung ulang fresh tepat sebelum submit (bukan pakai nilai
    // yang sempat kehitung di form sebelumnya) - biar gak ada race condition kalau ada 2 orang
    // nambah/pindah komponen ke WP yang sama nyaris bersamaan.
    const nextUrutanFresh=async(tipe:string,wp:string)=>{
      const{data:existingTargetWp}=await supabase.from("bom_master").select("urutan").eq("tipe_panel",tipe).eq("wp",wp);
      let maxUrutan=0;
      (existingTargetWp||[]).forEach((r:any)=>{maxUrutan=Math.max(maxUrutan,Number(r.urutan)||0);});
      return maxUrutan+1;
    };
    if(editBom){
      // kode_komponen sengaja TIDAK ikut di-update - begitu dibuat, kode itu identitas permanen.
      // Tapi nama_komponen SEBELUMNYA masih bisa diedit bebas walau kode itu sudah dipakai -
      // itu akar bug "qty komponen hilang" (31 Agu 2026): kode yang sama tiba-tiba berarti lain,
      // checklist panel lama (disimpan per-kode) jadi salah label diam-diam. Sekarang kalau kode
      // ini sudah ada qty>0 di panel manapun, nama-nya dikunci - harus tambah komponen baru,
      // bukan rename yang lama.
      if(bomForm.nama_komponen!==editBom.nama_komponen){
        const{data:panelsTipeIni}=await supabase.from("panels").select("checklist").eq("tipe",editBom.tipe_panel);
        const dipakai=(panelsTipeIni||[]).some((p:any)=>(p.checklist?.[editBom.kode_komponen]?.qty||0)>0);
        if(dipakai){
          alert(`Nama komponen "${editBom.nama_komponen}" (kode ${editBom.kode_komponen}) tidak bisa diubah - kode ini sudah punya qty terisi di panel yang sudah ada.\n\nKalau maksudnya komponen ini beda dari "${editBom.nama_komponen}", tambahkan sebagai komponen BARU (tombol Tambah Komponen), jangan rename yang ini - supaya data qty panel lama gak jadi salah label.`);
          return;
        }
      }
      // urutan cuma di-hitung-ulang kalau tipe_panel/WP-nya beneran diubah (pindah ke akhir grup
      // baru) - kalau WP-nya sama persis, posisi aslinya dipertahankan apa adanya.
      const wpBerubah=bomForm.tipe_panel!==editBom.tipe_panel||bomForm.wp!==editBom.wp;
      const urutanFinal=wpBerubah?await nextUrutanFresh(bomForm.tipe_panel,bomForm.wp):(editBom.urutan||0);
      const{error}=await supabase.from("bom_master").update({nama_komponen:bomForm.nama_komponen,tipe_panel:bomForm.tipe_panel,wp:bomForm.wp,urutan:urutanFinal,updated_at:new Date().toISOString()}).eq("id",editBom.id);
      if(error){alert("Gagal: "+error.message);return;}
    } else {
      // Fresh-fetch (bukan dari bomList lokal) buat mastiin gak collide walau ada admin lain yang
      // barusan nambah komponen tipe yang sama.
      // (8 Okt 2026) Nomor dari RPC - tidak pernah memakai ulang kode yang pernah ada (lihat
      // ambilNomorKodeBerikutnya).
      let nomor:number;
      try{nomor=await ambilNomorKodeBerikutnya(bomForm.tipe_panel);}
      catch(err:any){console.error("[Tambah komponen BOM] gagal ambil nomor kode:",err);alert("Gagal menentukan kode komponen: "+(err?.message||err));return;}
      const kodeBaru=`${bomForm.tipe_panel}.${nomor}`;
      const urutanFinal=await nextUrutanFresh(bomForm.tipe_panel,bomForm.wp);
      const{error}=await supabase.from("bom_master").insert({nama_komponen:bomForm.nama_komponen,tipe_panel:bomForm.tipe_panel,wp:bomForm.wp,urutan:urutanFinal,kode_komponen:kodeBaru});
      if(error){alert("Gagal: "+error.message);return;}
      await propagateKodeBaruKePanel(bomForm.tipe_panel,kodeBaru);
    }
    await fetchBom();
    setShowAddBom(false);
    setEditBom(null);
    setBomForm({kode_komponen:"",nama_komponen:"",tipe_panel:"FS",wp:"WP1",urutan:0});
  };

  // PERBAIKAN (8 Okt 2026, insiden OU_FS): dulu cuma hapus baris bom_master - mapping proses
  // (bom_proses_relevan) tertinggal yatim. Sekarang lewat RPC hapus_bom_komponen: mapping proses &
  // process time ikut dihapus HANYA kalau kode itu tidak ada di checklist panel manapun (kalau masih
  // dipakai, sengaja dibiarkan - trigger cap progress Mekanik menganggap kode tanpa mapping relevan
  // utk semua proses). Janji "kode tidak dipakai ulang" kini benar-benar dijaga RPC
  // nomor_kode_komponen_berikutnya.
  const deleteBom=async(id:number)=>{
    if(!confirm("Yakin hapus komponen ini dari Master Data BOM?\n\nKodenya TIDAK akan dipakai ulang buat komponen lain (biar checklist panel yang sudah ada gak pernah nyambung ke komponen yang salah) - bakal ninggalin celah nomor, itu wajar & aman."))return;
    const{error}=await supabase.rpc("hapus_bom_komponen",{p_id:id,p_user:namaUserSesi()});
    if(error){console.error(`[Hapus komponen BOM ${id}] gagal:`,error);alert("Gagal: "+error.message);}
    await segarkanProsesRelevanGlobal();
    await fetchBom();
  };

  // BUG FIX (21 Sep 2026) - kelas bug sama persis dgn fetchCap() RawSchedule.tsx (tabel ini
  // sudah >1000 baris, TANPA .range() diam-diam kepotong tanpa error). Paginasi penuh - lihat
  // komentar panjang di RawSchedule.tsx buat detail insiden aslinya.
  const fetchOverride=async()=>{
    let all:any[]=[],from=0;
    const PAGE=1000;
    for(;;){
      const{data,error}=await supabase.from("fcs_kapasitas_override").select("*")
        .order("tanggal",{ascending:false}).range(from,from+PAGE-1);
      if(error){console.error("gagal ambil fcs_kapasitas_override:",error);break;}
      const rows=data??[];
      all=all.concat(rows);
      if(rows.length<PAGE)break;
      from+=PAGE;
    }
    setOverrideList(all);
  };

  const saveOverride=async()=>{
    if(overrideForm.jenis_pekerjaan.length===0){alert("Pilih minimal 1 jenis pekerjaan");return;}
    const isOrang=isProsesOrang(overrideForm.jenis_pekerjaan[0]);
    if(!overrideForm.tanggal)return;
    if(isOrang&&!overrideForm.jumlah_orang)return;
    if(!isOrang&&!overrideForm.jam_kerja)return;
    const payload:any=isOrang
      ?{tipe_kapasitas:"orang",jumlah_orang:Number(overrideForm.jumlah_orang),jam_kerja:null,efektivitas_pct:100,keterangan:overrideForm.keterangan}
      :{tipe_kapasitas:"jam",jam_kerja:Number(overrideForm.jam_kerja),efektivitas_pct:Number(overrideForm.efektivitas_pct),jumlah_orang:null,keterangan:overrideForm.keterangan};
    if(editOverride){
      const{error}=await supabase.from("fcs_kapasitas_override").update(payload).eq("id",editOverride.id);
      if(!error){await fetchOverride();setEditOverride(null);setOverrideForm({tanggal:new Date().toISOString().slice(0,10),jenis_pekerjaan:["POTONG"],jam_kerja:8,efektivitas_pct:80,jumlah_orang:6,keterangan:""});}
      else alert("Gagal simpan: "+error.message);
    } else {
      const sudahAda=overrideForm.jenis_pekerjaan.filter(jp=>overrideList.some((o:any)=>o.tanggal===overrideForm.tanggal&&o.jenis_pekerjaan===jp));
      const belumAda=overrideForm.jenis_pekerjaan.filter(jp=>!sudahAda.includes(jp));
      if(belumAda.length===0){
        alert("Semua jenis pekerjaan yang dipilih sudah ada override untuk tanggal ini. Gunakan tombol Edit di tabel untuk mengubahnya.");
        return;
      }
      const sess=JSON.parse(localStorage.getItem("vista_admin_session")||"{}");
      const rows=belumAda.map(jp=>({
        tanggal:overrideForm.tanggal,
        jenis_pekerjaan:jp,
        ...payload,
        created_by:sess?.nama||sess?.name||"Admin",
      }));
      const{error}=await supabase.from("fcs_kapasitas_override").insert(rows);
      if(!error){
        await fetchOverride();
        setOverrideForm({tanggal:new Date().toISOString().slice(0,10),jenis_pekerjaan:["POTONG"],jam_kerja:8,efektivitas_pct:80,jumlah_orang:6,keterangan:""});
        if(sudahAda.length>0){
          alert("Berhasil ditambahkan untuk: "+belumAda.join(", ")+".\nDilewati karena sudah ada override: "+sudahAda.join(", ")+" (gunakan tombol Edit untuk mengubahnya).");
        }
      }
      else alert("Gagal simpan: "+error.message);
    }
  };

  const deleteOverride=async(id:number)=>{
    await supabase.from("fcs_kapasitas_override").delete().eq("id",id);
    setOverrideList(prev=>prev.filter((o:any)=>o.id!==id));
  };

  // opsi.diam (30 Des 2026, Export Excel): tanpa layar "Memuat data..." & tanpa alert; mengembalikan daftar / null bila gagal.
  const fetchAll=async(opsi:{diam?:boolean}={}):Promise<BarisProcessTimeDb[]|null>=>{
    if(!opsi.diam)setLoading(true);
    // (15 Okt 2026) semua halaman (urutan sama + id sbg pemutus seri) + cek error; gagal = daftar lama tetap.
    let hasil:BarisProcessTimeDb[]|null=null;
    try{
      const p=await fetchAllPaged((dari,sampai)=>supabase.from("fcs_process_time").select("*").order("tipe_panel").order("wp").order("kode_komponen").order("id").range(dari,sampai));
      setProcessList(p);
      hasil=p;
    }catch(err:any){console.error("[Kapasitas] gagal muat process time:",err);if(!opsi.diam)alert("Gagal memuat daftar waktu proses: "+(err?.message||err));}
    if(!opsi.diam)setLoading(false);
    return hasil;
  };

  const saveProcess=async()=>{
    if(!procForm.kode_komponen.trim()||!procForm.nama_komponen.trim())return;
    if(editProc){
      const{error}=await supabase.from("fcs_process_time").update({
        nama_komponen:procForm.nama_komponen,
        tipe_panel:procForm.tipe_panel,
        wp:procForm.wp,
        jenis_pekerjaan:procForm.jenis_pekerjaan,
        menit_per_pcs:Number(procForm.menit_per_pcs),
      }).eq("id",editProc.id);
      if(!error){
        setProcessList(prev=>prev.map(p=>p.id===editProc.id?{...p,...procForm}:p));
        setEditProc(null);setShowAddProc(false);
      }
    } else {
      const{data,error}=await supabase.from("fcs_process_time").insert({
        kode_komponen:procForm.kode_komponen.trim(),
        nama_komponen:procForm.nama_komponen.trim(),
        tipe_panel:procForm.tipe_panel,
        wp:procForm.wp,
        jenis_pekerjaan:procForm.jenis_pekerjaan,
        menit_per_pcs:Number(procForm.menit_per_pcs),
      }).select().single();
      if(!error&&data){
        setProcessList(prev=>[...prev,data]);
        setProcForm({kode_komponen:"",nama_komponen:"",tipe_panel:"FS",wp:"WP1",jenis_pekerjaan:"POTONG",menit_per_pcs:0});
        setShowAddProc(false);
      } else if(error){
        alert("Gagal simpan: "+error.message);
      }
    }
  };

  const deleteProcess=async(id:number)=>{
    await supabase.from("fcs_process_time").delete().eq("id",id);
    setProcessList(prev=>prev.filter(p=>p.id!==id));
  };

  // (30 Des 2026) kombinasi layar = helper bersama dgn Export Excel (lib/processTimeExcel susunKomboProcessTime, CLAUDE.md B.1)
  const combosList=useMemo(()=>susunKomboProcessTime(bomList,processList,ALL_PROSES,isKomponenRelevant) as any[],[processList,bomList]);

  // Export Excel: SELURUH kombinasi jenis panel aktif (tidak ikut kotak cari / filter pekerjaan), dari data yang DIMUAT ULANG
  // (loader layar, mode diam) setelah simpanan menit/pcs yang berjalan selesai. Input menit memakai key id+nilai supaya ikut
  // terpasang ulang dgn nilai segar setelah muat ulang (defaultValue tidak berubah sendiri - nilai basi bisa menimpa editan user lain).
  const eksporExcelProcessTime=async()=>{
    if(eksporPT.jalan)return;
    const jenis=filterTipe;
    setEksporPT({jalan:true,jenis,tahap:"simpan"});
    try{
      // 1. tunggu simpanan menit/pcs yang masih berjalan (termasuk yang mulai selama menunggu)
      while(simpanPTRef.current.size)await Promise.all([...simpanPTRef.current]);
      // 2. muat ulang lewat loader layar (dipaginasi + cek error); gagal -> tidak ada berkas
      setEksporPT({jalan:true,jenis,tahap:"muat"});
      const[ptDb,bomDb]=await Promise.all([fetchAll({diam:true}),fetchBom({diam:true})]);
      if(!ptDb||!bomDb){setEksporPT({jalan:false,galat:true,jenis,pesan:"Data gagal dimuat, Excel tidak dibuat."});return;}
      const combosJenis=susunKomboProcessTime(bomDb,ptDb,ALL_PROSES,isKomponenRelevant).filter(p=>p.tipe_panel===jenis);
      if(combosJenis.length===0){setEksporPT({jalan:false,galat:true,jenis,pesan:`Jenis panel ${jenis} belum punya komponen dengan proses - tidak ada yang diekspor.`});return;}
      setEksporPT({jalan:true,jenis,tahap:"berkas"});
      const{susunWorkbookProcessTime,buatBerkasProcessTime,namaBerkasProcessTime}=await import("../lib/processTimeExcel");
      const waktuMs=Date.now();
      const wb=susunWorkbookProcessTime({jenis,combos:combosJenis,prosesUrut:ALL_PROSES,waktuMs});
      const blob=await buatBerkasProcessTime(wb,"blob");
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;a.download=namaBerkasProcessTime(jenis,waktuMs);
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      setEksporPT({jalan:false,jenis,pesan:`Excel diunduh: ${wb.jumlahKomponen} komponen, ${wb.jumlahBarisProses} baris proses.`});
    }catch(e){
      console.error("[Process Time] gagal membuat Excel:",e);
      setEksporPT({jalan:false,galat:true,jenis,pesan:"Gagal membuat Excel: "+(e instanceof Error?e.message:String(e))});
    }
  };

  const filteredProcess=combosList.filter((p:any)=>{
    const matchTipe=filterTipe==="ALL"||p.tipe_panel===filterTipe;
    const matchPek=filterPekerjaan==="ALL"||p.jenis_pekerjaan===filterPekerjaan;
    const matchSearch=!search||p.nama_komponen.toLowerCase().includes(search.toLowerCase())||p.kode_komponen.toLowerCase().includes(search.toLowerCase());
    return matchTipe&&matchPek&&matchSearch;
  });

  const thS:any={background:"#1e2330",color:"#c8d0e8",padding:"7px 12px",fontWeight:600,fontSize:10,textAlign:"left" as const,whiteSpace:"nowrap" as const,borderRight:"1px solid #ffffff10",textTransform:"uppercase" as const,letterSpacing:.4};

  if(loading)return <div style={{textAlign:"center",padding:40,color:"#94a3b8"}}>Memuat data...</div>;

  return(
    <div className="fi">
      {/* Sub-tab switcher */}
      <div style={{display:"flex",gap:2,marginBottom:16,borderBottom:"1px solid #e2e8f0"}}>
        {[{id:"processtime",l:"⚡ Process Time"},{id:"bom",l:"📋 Master Data BOM"},{id:"jenispanel",l:"🗂 Jenis Panel"}].map(t=>(
          <button key={t.id} onClick={()=>setActiveTab(t.id)}
            style={{padding:"8px 18px",fontSize:12,fontWeight:activeTab===t.id?700:500,
              color:activeTab===t.id?"#1d4ed8":"#64748b",cursor:"pointer",
              background:activeTab===t.id?"#eff6ff":"transparent",
              border:"none",borderBottom:activeTab===t.id?"2px solid #1d4ed8":"2px solid transparent",
              fontFamily:"inherit",borderRadius:"6px 6px 0 0"}}>
            {t.l}
          </button>
        ))}
      </div>


      {/* TAB: Process Time */}
      {activeTab==="processtime"&&(
        <div>
          {/* Sub-tab tipe panel */}
          <div style={{display:"flex",gap:2,marginBottom:14,background:"#f1f5f9",borderRadius:8,padding:3,width:"fit-content"}}>
            {ALL_TIPE.map(t=>{
              const cnt=processList.filter((p:any)=>p.tipe_panel===t).length;
              return(
                <button key={t} onClick={()=>setFilterTipe(t)}
                  style={{padding:"7px 16px",borderRadius:6,border:"none",cursor:"pointer",fontSize:12,
                    fontWeight:filterTipe===t?700:500,
                    background:filterTipe===t?"#fff":"transparent",
                    color:filterTipe===t?"#1d4ed8":"#64748b",
                    boxShadow:filterTipe===t?"0 1px 3px #00000015":"none",
                    fontFamily:"inherit",display:"flex",alignItems:"center",gap:6}}>
                  {t}
                  <span style={{background:filterTipe===t?"#eff6ff":"#e2e8f0",color:filterTipe===t?"#1d4ed8":"#94a3b8",
                    borderRadius:20,padding:"1px 7px",fontSize:10,fontWeight:700}}>{cnt}</span>
                </button>
              );
            })}
          </div>

          {/* Toolbar */}
          <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap" as const,alignItems:"center"}}>
            <input value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="🔍 Cari komponen..."
              style={{height:30,padding:"0 10px",border:"1px solid #e2e8f0",borderRadius:8,fontSize:11,background:"#fff",outline:"none",color:"#1e293b",fontFamily:"inherit",width:200}}/>
            <select value={filterPekerjaan} onChange={e=>setFilterPekerjaan(e.target.value)}
              style={{height:30,padding:"0 8px",border:"1px solid #e2e8f0",borderRadius:8,fontSize:11,background:"#fff",outline:"none",fontFamily:"inherit"}}>
              <option value="ALL">Semua Pekerjaan</option>
              {ALL_PROSES.map(p=><option key={p} value={p}>{p}</option>)}
            </select>
            <span style={{fontSize:11,color:"#94a3b8",marginLeft:"auto"}}>{filteredProcess.length} komponen</span>
            <button onClick={()=>void eksporExcelProcessTime()} disabled={eksporPT.jalan} title={`Unduh seluruh process time jenis panel ${filterTipe} (tidak ikut kotak cari / filter pekerjaan)`}
              style={{height:30,padding:"0 14px",borderRadius:8,border:"none",background:eksporPT.jalan?"#64748b":"#15803d",color:"#fff",fontSize:11,fontWeight:700,cursor:eksporPT.jalan?"wait":"pointer",fontFamily:"inherit"}}>{!eksporPT.jalan?"📥 Export Excel":eksporPT.tahap==="simpan"?"Menunggu simpanan…":eksporPT.tahap==="muat"?"Memuat data…":"Menyiapkan Excel…"}</button>
            <button onClick={()=>{setEditProc(null);setProcForm({kode_komponen:"",nama_komponen:"",tipe_panel:filterTipe,wp:"WP1",jenis_pekerjaan:"POTONG",menit_per_pcs:0});setShowAddProc(true);}}
              style={{padding:"6px 14px",borderRadius:8,border:"none",background:"#1d4ed8",color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>+ Tambah Komponen</button>
            {/* pesan Export di baris sendiri (melipat) - tidak mendorong tombol turun */}
            {eksporPT.pesan&&eksporPT.jenis===filterTipe&&<span role="status" style={{flexBasis:"100%",textAlign:"right" as const,overflowWrap:"anywhere" as const,fontSize:11,fontWeight:600,color:eksporPT.galat?"#b91c1c":"#15803d"}}>{eksporPT.pesan}</span>}
          </div>

          {/* Grouped by Jenis Pekerjaan */}
          {(filterPekerjaan==="ALL"?ALL_PROSES:[filterPekerjaan]).map((proses:string)=>{
            const groupItems=filteredProcess.filter((p:any)=>p.jenis_pekerjaan===proses);
            if(groupItems.length===0&&!(showAddProc&&proses===procForm.jenis_pekerjaan))return null;
            const procColors:any={
              POTONG:"#f59e0b",BENDING:"#8b5cf6",STEL:"#06b6d4",RENDAM:"#0ea5e9",PAINTING:"#ec4899",
              RAKIT:"#10b981","PASANG KOMPONEN":"#3b82f6",BUSBAR:"#f43f5e",
              "WIRING CONTROL":"#6366f1","WIRING POWER":"#0ea5e9","QC TEST":"#84cc16",PACKING:"#64748b"
            };
            const pc=procColors[proses]||"#64748b";
            return(
              <div key={proses} style={{marginBottom:18}}>
                <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
                  <span style={{width:8,height:8,borderRadius:99,background:pc,display:"inline-block"}}/>
                  <span style={{fontWeight:800,fontSize:13,color:"#1e293b"}}>{proses}</span>
                  <span style={{background:pc+"15",color:pc,borderRadius:20,padding:"1px 9px",fontSize:10,fontWeight:700}}>{groupItems.length} komponen</span>
                  <div style={{flex:1,height:1,background:"#f1f5f9"}}/>
                </div>



                <div style={{overflowX:"auto" as const,borderRadius:10,border:"1px solid #e2e8f0"}}>
                  <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
                    <thead><tr>
                      <th style={thS}>Kode</th>
                      <th style={thS}>Nama Komponen</th>
                      <th style={{...thS,textAlign:"center" as const}}>Tipe Panel</th>
                      <th style={{...thS,textAlign:"center" as const}}>WP</th>
                      <th style={{...thS,textAlign:"center" as const}}>Menit/Pcs</th>
                      <th style={{...thS,textAlign:"center" as const}}>Aksi</th>
                    </tr></thead>
                    <tbody>
                      {groupItems.map((p:any,i:number)=>{
                        const rBg=i%2===0?"#fff":"#f8fafc";
                        const td:any={padding:"7px 12px",borderBottom:"1px solid #f1f5f9",borderRight:"1px solid #f1f5f9",background:rBg,verticalAlign:"middle"};
                        return(
                          <tr key={`${p.tipe_panel}_${p.kode_komponen}_${p.jenis_pekerjaan}`}>
                            <td style={{...td,fontFamily:"monospace",fontWeight:700,color:"#1d4ed8"}}>{p.kode_komponen}</td>
                            <td style={{...td,fontWeight:500,color:"#1e293b"}}>{p.nama_komponen}</td>
                            <td style={{...td,textAlign:"center" as const}}>
                              <span style={{background:"#eff6ff",color:"#1d4ed8",borderRadius:20,padding:"1px 8px",fontSize:10,fontWeight:700}}>{p.tipe_panel}</span>
                            </td>
                            <td style={{...td,textAlign:"center" as const}}>
                              <span style={{background:"#f1f5f9",color:"#475569",borderRadius:20,padding:"1px 8px",fontSize:10,fontWeight:700}}>{p.wp}</span>
                            </td>
                            <td style={{...td,textAlign:"center" as const}}>
                              <input type="number" key={`${p.id??"baru"}_${p.menit_per_pcs}`} defaultValue={p.menit_per_pcs}
                                onBlur={(e:any)=>{
                                  const val=Number(e.target.value)||0;
                                  if(val===p.menit_per_pcs)return;
                                  if(p.id){
                                    lacakSimpanPT(supabase.from("fcs_process_time").update({menit_per_pcs:val}).eq("id",p.id).then(()=>{
                                      setProcessList(prev=>prev.map((x:any)=>x.id===p.id?{...x,menit_per_pcs:val}:x));
                                    }));
                                  } else {
                                    lacakSimpanPT(supabase.from("fcs_process_time").insert({
                                      kode_komponen:p.kode_komponen,nama_komponen:p.nama_komponen,tipe_panel:p.tipe_panel,
                                      wp:p.wp,jenis_pekerjaan:p.jenis_pekerjaan,menit_per_pcs:val,
                                    }).select().single().then(({data,error}:any)=>{
                                      if(!error&&data)setProcessList(prev=>[...prev,data]);
                                    }));
                                  }
                                }}
                                onPaste={(e:any)=>{
                                  const text=e.clipboardData.getData("text");
                                  const values=text.split(/\r?\n|\t/).map((v:string)=>v.trim()).filter((v:string)=>v!=="");
                                  if(values.length<=1)return;
                                  e.preventDefault();
                                  values.forEach((v:string,k:number)=>{
                                    const targetRow=groupItems[i+k];
                                    if(!targetRow)return;
                                    const val=parseFloat(v)||0;
                                    if(targetRow.id){
                                      lacakSimpanPT(supabase.from("fcs_process_time").update({menit_per_pcs:val}).eq("id",targetRow.id).then(()=>{
                                        setProcessList(prev=>prev.map((x:any)=>x.id===targetRow.id?{...x,menit_per_pcs:val}:x));
                                      }));
                                    } else {
                                      lacakSimpanPT(supabase.from("fcs_process_time").insert({
                                        kode_komponen:targetRow.kode_komponen,nama_komponen:targetRow.nama_komponen,tipe_panel:targetRow.tipe_panel,
                                        wp:targetRow.wp,jenis_pekerjaan:targetRow.jenis_pekerjaan,menit_per_pcs:val,
                                      }).select().single().then(({data,error}:any)=>{
                                        if(!error&&data)setProcessList(prev=>[...prev,data]);
                                      }));
                                    }
                                  });
                                }}
                                style={{width:55,padding:"4px 6px",borderRadius:6,border:"1px solid #e2e8f0",
                                  textAlign:"center" as const,fontWeight:800,fontSize:13,fontFamily:"'DM Mono',monospace",
                                  color:p.menit_per_pcs>0?"#1d4ed8":"#94a3b8",outline:"none"}}/>
                              <span style={{fontSize:10,color:"#94a3b8",marginLeft:3}}>mnt</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

          {filteredProcess.length===0&&(
            <div style={{textAlign:"center",padding:40,color:"#94a3b8",background:"#fff",borderRadius:10,border:"1px solid #e2e8f0"}}>
              <div style={{fontSize:28,marginBottom:8}}>📋</div>
              <div style={{fontWeight:600,fontSize:13,marginBottom:4}}>Tidak ada komponen untuk filter ini</div>
              <div style={{fontSize:11}}>Coba ganti filter tipe panel atau jenis pekerjaan</div>
            </div>
          )}
        </div>
      )}

            {activeTab==="bom"&&(
        <div>
          <div style={{display:"flex",gap:8,marginBottom:14,alignItems:"center",flexWrap:"wrap" as const}}>
            <input value={bomSearch} onChange={e=>setBomSearch(e.target.value)} placeholder="Cari kode/nama komponen..."
              style={{padding:"7px 12px",borderRadius:8,border:"1.5px solid #e2e8f0",fontSize:12,minWidth:200}}/>
            <select value={filterTipeBom} onChange={e=>setFilterTipeBom(e.target.value)}
              style={{padding:"7px 12px",borderRadius:8,border:"1.5px solid #e2e8f0",fontSize:12}}>
              <option value="ALL">Semua Tipe</option>
              {ALL_TIPE.map(t=><option key={t} value={t}>{t}</option>)}
            </select>
            <button disabled={migrating} onClick={migrateFromPanelTypes}
              style={{marginLeft:"auto",padding:"7px 16px",borderRadius:8,border:"1.5px solid #9333ea",background:"#faf5ff",color:"#9333ea",fontSize:12,fontWeight:700,cursor:migrating?"not-allowed":"pointer",fontFamily:"inherit"}}>
              {migrating?"⏳ Migrasi...":"⬇ Migrasi dari PANEL_TYPES"}
            </button>
            <button onClick={()=>{const t=filterTipeBom==="ALL"?"FS":filterTipeBom;setShowAddBom(true);setEditBom(null);setBomForm({kode_komponen:"",nama_komponen:"",tipe_panel:t,wp:"WP1",urutan:0});}}
              style={{padding:"7px 16px",borderRadius:8,border:"none",background:"#1d4ed8",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>+ Tambah Komponen</button>
          </div>
          {migrateResult&&(
            <div style={{background:"#f0fdf4",border:"1px solid #bbf7d0",borderRadius:8,padding:"8px 12px",marginBottom:12,fontSize:12,color:"#16a34a",fontWeight:600}}>{migrateResult}</div>
          )}
          <div style={{overflowX:"auto" as const,borderRadius:8,border:"1px solid #e2e8f0"}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
              <thead>
                <tr style={{background:"#f8fafc"}}>
                  <th style={{padding:"8px 12px",textAlign:"left" as const,fontSize:10,color:"#64748b",fontWeight:700}}>KODE</th>
                  <th style={{padding:"8px 12px",textAlign:"left" as const,fontSize:10,color:"#64748b",fontWeight:700}}>NAMA KOMPONEN</th>
                  <th style={{padding:"8px 12px",textAlign:"left" as const,fontSize:10,color:"#64748b",fontWeight:700}}>TIPE PANEL</th>
                  <th style={{padding:"8px 12px",textAlign:"left" as const,fontSize:10,color:"#64748b",fontWeight:700}}>WP</th>
                  <th style={{padding:"8px 12px",textAlign:"center" as const,fontSize:10,color:"#64748b",fontWeight:700}}>URUTAN</th>
                  <th style={{padding:"8px 12px",textAlign:"center" as const,fontSize:10,color:"#64748b",fontWeight:700}}>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {bomList.filter((b:any)=>
                  (filterTipeBom==="ALL"||b.tipe_panel===filterTipeBom) &&
                  (!bomSearch||b.kode_komponen.toLowerCase().includes(bomSearch.toLowerCase())||b.nama_komponen.toLowerCase().includes(bomSearch.toLowerCase()))
                ).map((b:any,i:number)=>(
                  <tr key={b.id} style={{background:i%2===0?"#fff":"#f8fafc",borderTop:"1px solid #f1f5f9"}}>
                    <td style={{padding:"7px 12px",fontFamily:"'DM Mono',monospace",fontWeight:700,color:"#1e293b"}}>{b.kode_komponen}</td>
                    <td style={{padding:"7px 12px",color:"#374151"}}>{b.nama_komponen}</td>
                    <td style={{padding:"7px 12px"}}><span style={{background:"#eff6ff",color:"#1d4ed8",borderRadius:6,padding:"2px 8px",fontSize:10,fontWeight:700}}>{b.tipe_panel}</span></td>
                    <td style={{padding:"7px 12px"}}><span style={{background:"#f1f5f9",color:"#64748b",borderRadius:6,padding:"2px 8px",fontSize:10,fontWeight:700}}>{b.wp}</span></td>
                    <td style={{padding:"7px 12px",textAlign:"center" as const,color:"#94a3b8",fontWeight:700}}>{b.urutan||0}</td>
                    <td style={{padding:"7px 12px",textAlign:"center" as const}}>
                      <button onClick={()=>openProsesModal(b)} title="Atur proses relevan"
                        style={{background:"none",border:"none",cursor:"pointer",color:"#7c3aed",fontSize:12,marginRight:8}}>🔧</button>
                      <button onClick={()=>{setEditBom(b);setBomForm({kode_komponen:b.kode_komponen,nama_komponen:b.nama_komponen,tipe_panel:b.tipe_panel,wp:b.wp,urutan:b.urutan||0});setShowAddBom(true);}}
                        style={{background:"none",border:"none",cursor:"pointer",color:"#1d4ed8",fontSize:12,marginRight:8}}>✎</button>
                      <button onClick={()=>deleteBom(b.id)}
                        style={{background:"none",border:"none",cursor:"pointer",color:"#dc2626",fontSize:12}}>🗑</button>
                    </td>
                  </tr>
                ))}
                {bomList.filter((b:any)=>
                  (filterTipeBom==="ALL"||b.tipe_panel===filterTipeBom) &&
                  (!bomSearch||b.kode_komponen.toLowerCase().includes(bomSearch.toLowerCase())||b.nama_komponen.toLowerCase().includes(bomSearch.toLowerCase()))
                ).length===0&&(
                  <tr><td colSpan={6} style={{padding:24,textAlign:"center" as const,color:"#94a3b8",fontSize:12}}>Belum ada komponen. Klik "+ Tambah Komponen" buat mulai.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {showAddBom&&(
            <div onClick={()=>{setShowAddBom(false);setEditBom(null);}}
              style={{position:"fixed" as const,inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
              <div onClick={(e:any)=>e.stopPropagation()}
                style={{background:"#fff",borderRadius:12,padding:20,width:400,maxWidth:"100%"}}>
                <div style={{fontWeight:800,fontSize:14,marginBottom:14}}>{editBom?"Edit":"Tambah"} Komponen BOM</div>
                <div style={{display:"flex",flexDirection:"column" as const,gap:10}}>
                  <div>
                    <Lbl>Kode Komponen</Lbl>
                    <div style={{padding:"9px 12px",borderRadius:8,border:"1.5px solid #e2e8f0",background:"#f1f5f9",color:"#475569",fontSize:13,fontFamily:"'DM Mono',monospace",fontWeight:700}}>
                      {editBom?bomForm.kode_komponen:(pratinjauKode||nextKodeUntukTipe(bomForm.tipe_panel))}
                    </div>
                    <div style={{fontSize:10,color:"#94a3b8",marginTop:3}}>
                      {editBom?"Kode gak bisa diubah - sudah jadi identitas permanen di data panel yang sudah ada.":"Otomatis, nomor berikutnya buat tipe panel ini."}
                    </div>
                  </div>
                  <div>
                    <Lbl>Nama Komponen</Lbl>
                    <Inp value={bomForm.nama_komponen} onChange={(e:any)=>setBomForm({...bomForm,nama_komponen:e.target.value})} placeholder="misal Groundplate"/>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <div>
                      <Lbl>Tipe Panel</Lbl>
                      <Sel value={bomForm.tipe_panel} onChange={(e:any)=>setBomForm({...bomForm,tipe_panel:e.target.value})}>
                        {ALL_TIPE.map(t=><option key={t} value={t}>{t}</option>)}
                      </Sel>
                    </div>
                    <div>
                      <Lbl>WP</Lbl>
                      <Sel value={bomForm.wp} onChange={(e:any)=>setBomForm({...bomForm,wp:e.target.value})}>
                        {ALL_WP.map(w=><option key={w} value={w}>{w}</option>)}
                      </Sel>
                    </div>
                  </div>
                  <div>
                    <Lbl>Urutan Tampil</Lbl>
                    <div style={{padding:"9px 12px",borderRadius:8,border:"1.5px solid #e2e8f0",background:"#f1f5f9",color:"#475569",fontSize:13,fontFamily:"'DM Mono',monospace",fontWeight:700}}>
                      {editBom&&bomForm.tipe_panel===editBom.tipe_panel&&bomForm.wp===editBom.wp?(editBom.urutan||0):nextUrutanUntukTipeWp(bomForm.tipe_panel,bomForm.wp)}
                    </div>
                    <div style={{fontSize:10,color:"#94a3b8",marginTop:3}}>Otomatis, urutan terakhir di WP ini - ikut nyesuaiin kalau Tipe Panel/WP diganti.</div>
                  </div>
                </div>
                <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:16}}>
                  <Btn outline color="#64748b" onClick={()=>{setShowAddBom(false);setEditBom(null);}}>Batal</Btn>
                  <Btn color="#1d4ed8" onClick={saveBom}>Simpan</Btn>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {activeTab==="jenispanel"&&(
        <div>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
            <div style={{fontSize:12,color:"#64748b"}}>Kelola tipe panel & pembagian WP-nya (label, warna, range kode) - langsung dari sini, gak perlu edit kode lagi</div>
            <button onClick={()=>{setShowAddTipe(true);setTipeForm({tipe_panel:"",label:""});}}
              style={{padding:"7px 16px",borderRadius:8,border:"none",background:"#1d4ed8",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap" as const}}>+ Tambah Tipe Panel</button>
          </div>
          {panelTypeList.length===0?(
            <div style={{padding:24,textAlign:"center" as const,color:"#94a3b8",fontSize:12}}>Belum ada tipe panel. Klik "+ Tambah Tipe Panel" buat mulai.</div>
          ):(
            panelTypeList.map((t:any)=>{
              const wps=panelWpList.filter((w:any)=>w.tipe_panel===t.tipe_panel);
              const isExp=expandedTipePanel===t.tipe_panel;
              return(
                <div key={t.tipe_panel} style={{border:"1px solid #e2e8f0",borderRadius:10,marginBottom:10,overflow:"hidden"}}>
                  <div onClick={()=>setExpandedTipePanel(isExp?null:t.tipe_panel)}
                    style={{display:"flex",alignItems:"center",gap:10,padding:"12px 16px",cursor:"pointer",background:isExp?"#f8faff":"#fff"}}>
                    <span style={{fontSize:14}}>{isExp?"▼":"▶"}</span>
                    <div style={{flex:1}}>
                      <div style={{fontWeight:700,fontSize:13,color:"#1e293b"}}>{t.tipe_panel} — {t.label}</div>
                      <div style={{fontSize:11,color:"#64748b"}}>{wps.length} WP</div>
                    </div>
                    <button onClick={(e:any)=>{e.stopPropagation();deleteTipePanel(t.tipe_panel);}}
                      style={{background:"none",border:"none",cursor:"pointer",color:"#dc2626",fontSize:14}}>🗑</button>
                  </div>
                  {isExp&&(
                    <div style={{padding:"12px 16px",borderTop:"1px solid #e2e8f0"}}>
                      <div style={{display:"flex",justifyContent:"flex-end",marginBottom:10}}>
                        <button onClick={()=>openWizard(t.tipe_panel)}
                          style={{padding:"5px 12px",borderRadius:6,border:"1px solid #1d4ed8",background:"#eff6ff",color:"#1d4ed8",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>+ Tambah WP</button>
                      </div>
                      {wps.map((w:any)=>{
                        const wpKey=w.tipe_panel+"_"+w.wp;
                        const isWpExp=expandedWpKey===wpKey;
                        const komponenDiWp=bomList.filter((b:any)=>b.tipe_panel===w.tipe_panel&&b.wp===w.wp);
                        return(
                        <div key={w.id} style={{borderRadius:8,border:"1px solid #e2e8f0",marginBottom:6,overflow:"hidden"}}>
                          <div onClick={()=>setExpandedWpKey(isWpExp?null:wpKey)} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",cursor:"pointer",background:isWpExp?"#f8faff":"#fff"}}>
                            <span style={{fontSize:11}}>{isWpExp?"▼":"▶"}</span>
                            <span style={{width:16,height:16,borderRadius:4,background:w.color,flexShrink:0}}/>
                            <span style={{fontWeight:700,fontSize:12,color:"#1e293b",minWidth:50}}>{w.wp}</span>
                            <span style={{fontSize:11,color:"#64748b",flex:1}}>{w.range_label} · {komponenDiWp.length} komponen</span>
                            <button onClick={(e:any)=>{e.stopPropagation();setEditWpMeta(w);setWpForm({tipe_panel:w.tipe_panel,wp:w.wp,color:w.color,range_label:w.range_label||""});setShowAddWp(true);}}
                              style={{background:"none",border:"none",cursor:"pointer",color:"#2563eb",fontSize:13}}>✎</button>
                            <button onClick={(e:any)=>{e.stopPropagation();deleteWpMeta(w.id);}}
                              style={{background:"none",border:"none",cursor:"pointer",color:"#dc2626",fontSize:13}}>🗑</button>
                          </div>
                          {isWpExp&&(
                            <div style={{padding:"8px 10px",borderTop:"1px solid #e2e8f0",background:"#fafbfc"}}>
                              {komponenDiWp.length===0?(
                                <div style={{fontSize:11,color:"#94a3b8",padding:"8px 0"}}>Belum ada komponen di WP ini.</div>
                              ):komponenDiWp.map((b:any)=>(
                                <div key={b.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 8px",borderRadius:6,background:"#fff",border:"1px solid #f1f5f9",marginBottom:4}}>
                                  <span style={{fontSize:10,color:"#94a3b8",fontWeight:700,minWidth:60}}>{b.kode_komponen}</span>
                                  <span style={{fontSize:12,color:"#1e293b",flex:1}}>{b.nama_komponen}</span>
                                  <button onClick={()=>openProsesModal(b)} title="Atur proses relevan"
                                    style={{background:"none",border:"none",cursor:"pointer",color:"#7c3aed",fontSize:12,marginRight:4}}>🔧</button>
                                  <button onClick={()=>{setEditBom(b);setBomForm({kode_komponen:b.kode_komponen,nama_komponen:b.nama_komponen,tipe_panel:b.tipe_panel,wp:b.wp,urutan:b.urutan||0});setShowAddBom(true);}}
                                    style={{background:"none",border:"none",cursor:"pointer",color:"#1d4ed8",fontSize:12,marginRight:4}}>✎</button>
                                  <button onClick={()=>deleteBom(b.id)}
                                    style={{background:"none",border:"none",cursor:"pointer",color:"#dc2626",fontSize:12}}>🗑</button>
                                </div>
                              ))}
                              <button onClick={()=>{
                                setWizardTipe(w.tipe_panel);setWizardWp(w.wp);setWizardColor(w.color);setWizardRange(w.range_label||"");
                                fetchAllPaged((dari,sampai)=>supabase.from("bom_master").select("nama_komponen").order("id").range(dari,sampai)).catch((err:any)=>{console.error("[Wizard BOM] gagal muat nama komponen:",err);alert("Gagal memuat daftar nama komponen: "+(err?.message||err));return null;}).then((data:any)=>{
                                  if(!data)return;
                                  const uniqueNama=(Array.from(new Set((data||[]).map((r:any)=>r.nama_komponen))) as string[]).sort();
                                  setWizardAllNama(uniqueNama);
                                  setWizardSelectedNama([]);setWizardProsesPerNama({});setWizardStep(2);
                                });
                              }} style={{marginTop:6,padding:"5px 10px",borderRadius:6,border:"1px dashed #94a3b8",background:"#fff",color:"#64748b",fontSize:11,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>+ Tambah Komponen ke WP Ini</button>
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
      {showAddTipe&&(
        <div onClick={()=>setShowAddTipe(false)} style={{position:"fixed" as const,inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
          <div onClick={(e:any)=>e.stopPropagation()} style={{background:"#fff",borderRadius:12,padding:20,width:360}}>
            <div style={{fontWeight:800,fontSize:15,marginBottom:14}}>+ Tambah Tipe Panel</div>
            <div style={{marginBottom:10}}>
              <Lbl>Kode Tipe (unik, misal FS, WM_MS)</Lbl>
              <Inp value={tipeForm.tipe_panel} onChange={(e:any)=>setTipeForm({...tipeForm,tipe_panel:e.target.value.toUpperCase()})}/>
            </div>
            <div style={{marginBottom:16}}>
              <Lbl>Label Tampilan</Lbl>
              <Inp value={tipeForm.label} onChange={(e:any)=>setTipeForm({...tipeForm,label:e.target.value})}/>
            </div>
            <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
              <Btn outline color="#64748b" onClick={()=>setShowAddTipe(false)}>Batal</Btn>
              <Btn color="#1d4ed8" onClick={saveTipePanel}>Simpan</Btn>
            </div>
          </div>
        </div>
      )}
      {showAddWp&&(
        <div onClick={()=>{setShowAddWp(false);setEditWpMeta(null);}} style={{position:"fixed" as const,inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
          <div onClick={(e:any)=>e.stopPropagation()} style={{background:"#fff",borderRadius:12,padding:20,width:360}}>
            <div style={{fontWeight:800,fontSize:15,marginBottom:14}}>{editWpMeta?"Edit WP":"+ Tambah WP"}</div>
            <div style={{marginBottom:10}}>
              <Lbl>Kode WP (misal WP1)</Lbl>
              <Inp value={wpForm.wp} disabled={!!editWpMeta} onChange={(e:any)=>setWpForm({...wpForm,wp:e.target.value.toUpperCase()})}/>
            </div>
            <div style={{marginBottom:10}}>
              <Lbl>Warna</Lbl>
              <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
                {WP_COLOR_PRESET.map(c=>(
                  <button key={c} type="button" onClick={()=>setWpForm({...wpForm,color:c})}
                    style={{width:30,height:30,borderRadius:8,background:c,cursor:"pointer",border:wpForm.color===c?"3px solid #1e293b":"1.5px solid #e2e8f0"}}/>
                ))}
              </div>
            </div>
            <div style={{marginBottom:16}}>
              <Lbl>Range/Keterangan (misal FS.1-10)</Lbl>
              <Inp value={wpForm.range_label} onChange={(e:any)=>setWpForm({...wpForm,range_label:e.target.value})}/>
            </div>
            <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
              <Btn outline color="#64748b" onClick={()=>{setShowAddWp(false);setEditWpMeta(null);}}>Batal</Btn>
              <Btn color="#1d4ed8" onClick={saveWpMeta}>Simpan</Btn>
            </div>
          </div>
        </div>
      )}
      {prosesRelevanModal&&(
        <div onClick={()=>setProsesRelevanModal(null)} style={{position:"fixed" as const,inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
          <div onClick={(e:any)=>e.stopPropagation()} style={{background:"#fff",borderRadius:12,padding:20,width:380,maxHeight:"80vh",overflowY:"auto" as const}}>
            <div style={{fontWeight:800,fontSize:15,marginBottom:4}}>🔧 Atur Proses Relevan</div>
            <div style={{fontSize:12,color:"#64748b",marginBottom:14}}>{prosesRelevanModal.kode_komponen} — {prosesRelevanModal.nama_komponen} ({prosesRelevanModal.tipe_panel})</div>
            <div style={{fontSize:11,color:"#94a3b8",marginBottom:10}}>Centang proses yang BUTUH komponen ini. Yang gak dicentang berarti komponen ini gak muncul di proses itu.</div>
            <div style={{display:"flex",flexDirection:"column" as const,gap:6,marginBottom:16}}>
              {ALL_PROSES.map((proses:string)=>(
                <label key={proses} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",borderRadius:7,border:`1.5px solid ${selectedProsesRelevan.includes(proses)?"#7c3aed":"#e2e8f0"}`,background:selectedProsesRelevan.includes(proses)?"#f5f3ff":"#f8fafc",cursor:"pointer"}}>
                  <input type="checkbox" checked={selectedProsesRelevan.includes(proses)} onChange={()=>toggleProsesRelevan(proses)}/>
                  <span style={{fontSize:12,fontWeight:selectedProsesRelevan.includes(proses)?700:400,color:selectedProsesRelevan.includes(proses)?"#7c3aed":"#475569"}}>{proses}</span>
                </label>
              ))}
            </div>
            <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
              <Btn outline color="#64748b" onClick={()=>setProsesRelevanModal(null)}>Batal</Btn>
              <Btn color="#7c3aed" onClick={saveProsesRelevan}>{savingProsesRelevan?"Menyimpan...":"Simpan"}</Btn>
            </div>
          </div>
        </div>
      )}
      {wizardStep>0&&(
        <div onClick={()=>setWizardStep(0)} style={{position:"fixed" as const,inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
          <div onClick={(e:any)=>e.stopPropagation()} style={{background:"#fff",borderRadius:12,padding:20,width:480,maxHeight:"85vh",overflowY:"auto" as const}}>
            <div style={{fontWeight:800,fontSize:16,marginBottom:4}}>+ Tambah WP — {wizardTipe}</div>
            <div style={{fontSize:11,color:"#94a3b8",marginBottom:16}}>Langkah {wizardStep} dari 3</div>

            {wizardStep===1&&(
              <div>
                <div style={{marginBottom:10}}>
                  <Lbl>Pilih WP</Lbl>
                  <Sel value={wizardWp} onChange={(e:any)=>setWizardWp(e.target.value)}>
                    {WP_OPTIONS.map(wp=><option key={wp} value={wp}>{wp}</option>)}
                  </Sel>
                </div>
                <div style={{marginBottom:10}}>
                  <Lbl>Warna</Lbl>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
                    {WP_COLOR_PRESET.map(c=>(
                      <button key={c} type="button" onClick={()=>setWizardColor(c)}
                        style={{width:30,height:30,borderRadius:8,background:c,cursor:"pointer",border:wizardColor===c?"3px solid #1e293b":"1.5px solid #e2e8f0"}}/>
                    ))}
                  </div>
                </div>
                <div style={{marginBottom:16}}>
                  <Lbl>Range/Keterangan (opsional)</Lbl>
                  <Inp value={wizardRange} onChange={(e:any)=>setWizardRange(e.target.value)} placeholder={`misal ${wizardTipe}.1-5`}/>
                </div>
                <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
                  <Btn outline color="#64748b" onClick={()=>setWizardStep(0)}>Batal</Btn>
                  <Btn color="#1d4ed8" onClick={lanjutKePilihKomponen}>Lanjut →</Btn>
                </div>
              </div>
            )}

            {wizardStep===2&&(
              <div>
                <div style={{fontSize:12,color:"#64748b",marginBottom:10}}>Centang komponen yang dipakai di {wizardWp} buat tipe panel ini:</div>
                <div style={{display:"flex",flexDirection:"column" as const,gap:5,maxHeight:320,overflowY:"auto" as const,marginBottom:16}}>
                  {wizardAllNama.map(nama=>{
                    // Sudah ada di tipe+WP ini -> tidak bisa dicentang lagi (cegah nama dobel, insiden OU_FS).
                    const sudahAda=wizardNamaSudahAda.has(String(nama).trim().toLowerCase());
                    return(
                    <label key={nama} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 10px",borderRadius:6,border:`1.5px solid ${wizardSelectedNama.includes(nama)?"#1d4ed8":"#e2e8f0"}`,background:sudahAda?"#f1f5f9":wizardSelectedNama.includes(nama)?"#eff6ff":"#f8fafc",cursor:sudahAda?"not-allowed":"pointer",opacity:sudahAda?.6:1}}>
                      <input type="checkbox" disabled={sudahAda} checked={!sudahAda&&wizardSelectedNama.includes(nama)} onChange={()=>toggleWizardNama(nama)}/>
                      <span style={{fontSize:12,fontWeight:wizardSelectedNama.includes(nama)?700:400,flex:1}}>{nama}</span>
                      {sudahAda&&<span style={{fontSize:10,fontWeight:700,color:"#64748b",background:"#e2e8f0",borderRadius:99,padding:"1px 8px",whiteSpace:"nowrap" as const}}>sudah ada di {wizardWp}</span>}
                    </label>
                    );
                  })}
                </div>
                <div style={{display:"flex",justifyContent:"space-between",gap:8}}>
                  <Btn outline color="#64748b" onClick={()=>setWizardStep(1)}>← Kembali</Btn>
                  <Btn color="#1d4ed8" onClick={()=>wizardSelectedNama.length>0&&setWizardStep(3)}>Lanjut ({wizardSelectedNama.length} dipilih) →</Btn>
                </div>
              </div>
            )}

            {wizardStep===3&&(
              <div>
                <div style={{fontSize:12,color:"#64748b",marginBottom:10}}>Centang proses yang butuh tiap komponen:</div>
                <div style={{display:"flex",flexDirection:"column" as const,gap:12,maxHeight:400,overflowY:"auto" as const,marginBottom:16}}>
                  {wizardSelectedNama.map(nama=>(
                    <div key={nama} style={{border:"1px solid #e2e8f0",borderRadius:8,padding:10}}>
                      <div style={{fontWeight:700,fontSize:12,marginBottom:6}}>{nama}</div>
                      <div style={{display:"flex",flexWrap:"wrap" as const,gap:5}}>
                        {ALL_PROSES.map((proses:string)=>{
                          const checked=(wizardProsesPerNama[nama]||[]).includes(proses);
                          return(
                            <button key={proses} onClick={()=>toggleWizardProses(nama,proses)}
                              style={{padding:"3px 8px",borderRadius:5,border:`1.5px solid ${checked?"#7c3aed":"#e2e8f0"}`,background:checked?"#f5f3ff":"#fff",color:checked?"#7c3aed":"#94a3b8",fontSize:10,fontWeight:checked?700:400,cursor:"pointer"}}>
                              {proses}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{display:"flex",justifyContent:"space-between",gap:8}}>
                  <Btn outline color="#64748b" onClick={()=>setWizardStep(2)}>← Kembali</Btn>
                  <Btn color="#16a34a" onClick={saveWizardWp} disabled={wizardSaving}>{wizardSaving?"Menyimpan...":"Simpan WP Ini"}</Btn>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showAddProc&&(
        <div onClick={()=>{setShowAddProc(false);setEditProc(null);}}
          style={{position:"fixed" as const,inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:9999,padding:16}}>
          <div onClick={(e:any)=>e.stopPropagation()}
            style={{background:"#fff",borderRadius:12,width:"100%",maxWidth:560,padding:20,maxHeight:"85vh",overflowY:"auto" as const}}>
            <div style={{fontWeight:700,fontSize:14,color:"#1e293b",marginBottom:14}}>{editProc?"✏️ Edit Process Time":"➕ Tambah Process Time"}</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" as const,letterSpacing:.4,marginBottom:4}}>Tipe Panel</div>
                <select value={procForm.tipe_panel} onChange={e=>setProcForm({...procForm,tipe_panel:e.target.value,kode_komponen:"",nama_komponen:""})}
                  style={{width:"100%",padding:"9px 10px",borderRadius:7,border:"1.5px solid #e2e8f0",fontSize:13}}>
                  {ALL_TIPE.map(t=><option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" as const,letterSpacing:.4,marginBottom:4}}>WP</div>
                <select value={procForm.wp} onChange={e=>setProcForm({...procForm,wp:e.target.value,kode_komponen:"",nama_komponen:""})}
                  style={{width:"100%",padding:"9px 10px",borderRadius:7,border:"1.5px solid #e2e8f0",fontSize:13}}>
                  {ALL_WP.map(w=><option key={w} value={w}>{w}</option>)}
                </select>
              </div>
            </div>
            <div style={{marginBottom:10}}>
              <div style={{fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" as const,letterSpacing:.4,marginBottom:4}}>Komponen (dari Master Data BOM)</div>
              <select value={procForm.kode_komponen} disabled={!!editProc}
                onChange={e=>{
                  const kode=e.target.value;
                  const item=bomList.find((b:any)=>b.tipe_panel===procForm.tipe_panel&&b.wp===procForm.wp&&b.kode_komponen===kode);
                  setProcForm({...procForm,kode_komponen:kode,nama_komponen:item?.nama_komponen||""});
                }}
                style={{width:"100%",padding:"9px 10px",borderRadius:7,border:"1.5px solid #e2e8f0",fontSize:13,background:editProc?"#f1f5f9":"#fff"}}>
                <option value="">-- Pilih komponen --</option>
                {bomList.filter((b:any)=>b.tipe_panel===procForm.tipe_panel&&b.wp===procForm.wp).map((b:any)=>(
                  <option key={b.kode_komponen} value={b.kode_komponen}>{b.kode_komponen} — {b.nama_komponen}</option>
                ))}
              </select>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" as const,letterSpacing:.4,marginBottom:4}}>Jenis Pekerjaan</div>
                <select value={procForm.jenis_pekerjaan} onChange={e=>setProcForm({...procForm,jenis_pekerjaan:e.target.value})}
                  style={{width:"100%",padding:"9px 10px",borderRadius:7,border:"1.5px solid #e2e8f0",fontSize:13}}>
                  {ALL_PROSES.map(p=><option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" as const,letterSpacing:.4,marginBottom:4}}>Menit/Pcs</div>
                <input type="number" min="0" step="0.25" value={procForm.menit_per_pcs}
                  onChange={e=>setProcForm({...procForm,menit_per_pcs:parseFloat(e.target.value)||0})}
                  style={{width:"100%",padding:"9px 10px",borderRadius:7,border:"1.5px solid #e2e8f0",fontSize:13,textAlign:"center" as const}}/>
              </div>
            </div>
            <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}>
              <button onClick={()=>{setShowAddProc(false);setEditProc(null);}}
                style={{padding:"8px 16px",borderRadius:7,border:"1px solid #e2e8f0",background:"#f8fafc",color:"#64748b",fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>Batal</button>
              <button onClick={saveProcess}
                style={{padding:"8px 18px",borderRadius:7,border:"none",background:"#1d4ed8",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>{editProc?"Simpan":"+ Tambah"}</button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: Override Tanggal */}

    </div>
  );
}
