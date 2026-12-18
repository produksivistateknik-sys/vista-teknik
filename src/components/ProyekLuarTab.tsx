import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "../lib/supabase";
import { activityLogService } from "../services/activityLogService";
import { DIVISI_CONFIG } from "../constants/panelTypes";
import { FotoZoomViewer, type FotoViewer } from "./FotoZoomViewer";
import { UnduhWordProyekLuar } from './UnduhWordProyekLuar'
import type { PantauProyekLuar } from '../hooks/useProyekLuarPantau'
import { fetchAllPaged } from '../lib/fetchAllPaged'
import { laporError } from '../lib/laporError'
import type { RecordPL } from '../lib/laporanProyekLuarDocx'
import { aktivitasPL, aktifHariIniPL, entriAktifPL, adaEntriHariIniPL } from '../lib/proyekLuarPantau'
import { istilahPL, type KalimatPL } from '../lib/proyekLuarKalimat'
import { ProyekLuarKartu } from './ProyekLuarKartu'
import { ProyekLuarRincian } from './ProyekLuarRincian'

// ─────────────────────────────────────────────────────────────────────────────
// PROYEK LUAR (30 Agu 2026) - sidebar tab sendiri - laporan/dokumentasi pekerjaan operator di proyek eksternal, input dari
// Vista Pekerja (ProyekLuarView.tsx). Proyek = proyek_luar, entri per hari = proyek_luar_entri (multi-hari 25 Okt 2026).
// Pantau harian (24 Okt 2026): urut aktivitas terakhir, "Diperbarui HH:MM", filter "Aktif hari ini" (hari kerja WIB).
//
// KALIMAT BERFOTO TAHAP 2 (1 Des 2026, keputusan user): daftar = GRID KARTU per proyek (ProyekLuarKartu), klik kartu =
// RINCIAN (ProyekLuarRincian): kalimat bernomor (proyek_luar_kalimat, migration 20261201020000) + foto miliknya, "Foto lainnya",
// ubah/hapus kalimat per kalimat. Lencana angka merah per admin (RPC ringkasan_pembaruan_proyek_luar lewat useProyekLuarPantau);
// proyek ditandai dilihat SAAT RINCIAN DIBUKA (dulu: kartu terlihat 2 detik). Tanda "Baru" di rincian memakai batas yang
// ditangkap saat dibuka, bersih saat kembali ke daftar. Filter/pencarian dipertahankan saat kembali (state di sini).
// Aktif/Arsip/Dihapus, Aktif hari ini, ringkasan outstanding, Unduh Word, Buka kembali, Arsipkan, Hapus tetap.
// ─────────────────────────────────────────────────────────────────────────────

// Token warna & gaya bersama kartu/rincian (terang/gelap, kontras AA), fokus keyboard (global CSS mematikan outline), teks utk
// pembaca layar. Nama kelas tanpa "card"/"modal". Isi dibungkus <section> supaya aturan gelap global ".fi > div" (!important)
// tidak menimpa garis status, scrim dialog & toast.
const CSS_PLX=`
.plx{--pl-redup:#5b6577;--pl-aksi:#1d4ed8;--pl-bahaya:#b91c1c;--pl-sukses:#15803d;--pl-oranye:#c2410c;--pl-kartu:var(--card-bg,#fff)}
.plx ::placeholder{color:var(--pl-redup);opacity:1}
[data-theme="dark"] .plx{--pl-redup:#a3aec2;--pl-aksi:#93c5fd;--pl-bahaya:#fca5a5;--pl-sukses:#86efac;--pl-oranye:#fdba74;--pl-kartu:var(--bg-tertiary,#232739)}
.plx button:focus-visible,.plx input:focus-visible,.plx textarea:focus-visible,.plx select:focus-visible{outline:2px solid #2563eb!important;outline-offset:2px}
[data-theme="dark"] .plx button:focus-visible,[data-theme="dark"] .plx input:focus-visible,[data-theme="dark"] .plx textarea:focus-visible,[data-theme="dark"] .plx select:focus-visible{outline-color:#93c5fd!important}
.plx .pl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.plx .plx-kartu:hover{box-shadow:0 4px 14px rgba(15,23,42,.16)!important}
`;

export function ProyekLuarTab({pantau,namaAdmin}:{pantau?:PantauProyekLuar;namaAdmin?:string}={}){
  const[loading,setLoading]=useState(true);
  const[loadError,setLoadError]=useState<string|null>(null);
  const[list,setList]=useState<any[]>([]);
  const[entriSemua,setEntriSemua]=useState<any[]>([]);
  const[kalimatSemua,setKalimatSemua]=useState<KalimatPL[]>([]);
  const[filterDivisi,setFilterDivisi]=useState("ALL");
  const[filterStatus,setFilterStatus]=useState("ALL");
  const[search,setSearch]=useState("");
  const[viewMode,setViewMode]=useState<"aktif"|"arsip"|"dihapus">("aktif");
  const[hanyaHariIni,setHanyaHariIni]=useState(false);
  const[savingId,setSavingId]=useState<number|null>(null);
  const[sibuk,setSibuk]=useState(false);
  const[fotoViewer,setFotoViewer]=useState<{fotos:FotoViewer[],startIndex:number,label:string}|null>(null);
  const[wordAwal,setWordAwal]=useState<RecordPL|null>(null);
  const[buka,setBuka]=useState<{id:number;batasMs:number|null}|null>(null);
  const sesiAdmin=(()=>{try{return JSON.parse(localStorage.getItem("vista_admin_session")||"{}")}catch{return{}}})();
  const bolehUbah=sesiAdmin?.divisi==="admin";
  const oleh=String(namaAdmin||sesiAdmin?.nama||sesiAdmin?.name||"Admin").trim(); // sama dgn nama lencana (App namaAdminWo)
  const[toast,setToast]=useState<{msg:string;error?:boolean}|null>(null);
  const toastTimer=useRef<any>(null);
  const tampilToast=(msg:string,error=false)=>{
    setToast({msg,error});
    if(toastTimer.current)clearTimeout(toastTimer.current);
    toastTimer.current=setTimeout(()=>setToast(null),4000);
  };

  // silent: dipakai pemuat ulang (pantau) biar list gak "berkedip". Paginasi eksplisit (fetchAllPaged, .order + .range) - kalimat
  // akan lewat 1000 baris.
  const nomorMuat=useRef(0);
  const fetchList=async(silent=false)=>{
    const nomor=++nomorMuat.current;
    if(!silent)setLoading(true);
    try{
      const[p,e,k]=await Promise.all([
        fetchAllPaged((a,z)=>supabase.from("proyek_luar" as any).select("*").order("id").range(a,z)),
        fetchAllPaged((a,z)=>supabase.from("proyek_luar_entri" as any).select("*").order("id").range(a,z)),
        fetchAllPaged((a,z)=>supabase.from("proyek_luar_kalimat" as any).select("id,entri_id,urutan,teks,dibuat_oleh,dibuat_pada,diubah_oleh,diubah_pada,dihapus_pada").is("dihapus_pada",null).order("id").range(a,z)),
      ]);
      if(nomor!==nomorMuat.current)return; // sudah ada muat ulang yang lebih baru
      setList(p);setEntriSemua(e);setKalimatSemua(k as KalimatPL[]);setLoadError(null);
    }catch(err:any){
      console.error("Gagal memuat proyek_luar / entri / kalimat:",err);
      laporError("supabase_error",err,{aksi:"muat proyek luar admin"});
      if(nomor===nomorMuat.current)setLoadError(err?.message||String(err));
    }finally{if(nomor===nomorMuat.current)setLoading(false);} // muat terakhir (silent atau tidak) yang mematikan loading
  };
  useEffect(()=>{
    fetchList();
    if(pantau)return; // dimuat ulang lewat ringkasan pantau (efek di bawah)
    const ch=supabase.channel("realtime-proyek-luar-admin")
      .on("postgres_changes",{event:"*",schema:"public",table:"proyek_luar"},()=>fetchList(true))
      .subscribe();
    return()=>{supabase.removeChannel(ch);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  // Ringkasan pantau berubah (entri/kalimat berubah -> trigger menaikkan aktivitas proyek) -> muat ulang data lengkap.
  const tandaTerakhir=useRef<string|null>(null);
  useEffect(()=>{
    if(!pantau?.tanda)return;
    if(tandaTerakhir.current===null){tandaTerakhir.current=pantau.tanda;return;}
    if(tandaTerakhir.current===pantau.tanda)return;
    tandaTerakhir.current=pantau.tanda;
    fetchList(true);
  },[pantau?.tanda]);

  // ── data turunan ──
  const entriPer=useMemo(()=>{
    const m=new Map<number,any[]>();
    for(const e of entriSemua){const k=Number(e.proyek_id);if(!m.has(k))m.set(k,[]);m.get(k)!.push(e);}
    return m;
  },[entriSemua]);
  const kalimatPerEntri=useMemo(()=>{
    const m=new Map<number,number>();
    for(const k of kalimatSemua)if(!k.dihapus_pada)m.set(Number(k.entri_id),(m.get(Number(k.entri_id))||0)+1);
    return m;
  },[kalimatSemua]);
  const divisiList=useMemo(()=>[...new Set(list.map(l=>l.divisi))],[list]);
  const q=search.trim().toLowerCase();
  const dalamMode=useMemo(()=>list.filter(l=>viewMode==="dihapus"?!!l.dihapus_pada:!l.dihapus_pada&&(viewMode==="arsip"?!!l.is_archived:!l.is_archived))
    .sort((a,b)=>(Date.parse(aktivitasPL(b)||"")||0)-(Date.parse(aktivitasPL(a)||"")||0)||b.id-a.id),[list,viewMode]);
  const jmlHariIni=useMemo(()=>dalamMode.filter(l=>aktifHariIniPL(l)).length,[dalamMode]);
  const jmlKosongHariIni=useMemo(()=>dalamMode.filter(l=>l.status==="berlangsung"&&!adaEntriHariIniPL(entriPer.get(Number(l.id)))).length,[dalamMode,entriPer]);
  const filtered=useMemo(()=>dalamMode.filter(l=>{
    if(filterDivisi!=="ALL"&&l.divisi!==filterDivisi)return false;
    if(filterStatus!=="ALL"&&l.status!==filterStatus)return false;
    if(hanyaHariIni&&!aktifHariIniPL(l))return false;
    if(q){
      const operator=(entriPer.get(Number(l.id))||[]).map(e=>e.operator_nama||"").join(" ");
      if(!`${l.nama_lokasi||""} ${l.lokasi||""} ${l.operator_nama||""} ${l.dibuat_oleh||""} ${operator}`.toLowerCase().includes(q))return false;
    }
    return true;
  }),[dalamMode,filterDivisi,filterStatus,q,hanyaHariIni,entriPer]);
  const adaFilter=filterDivisi!=="ALL"||filterStatus!=="ALL"||!!q||hanyaHariIni;
  // Word: satu record = satu entri hari (proyek tidak dihapus) + kalimat aktifnya (Tahap 4: kalimat lalu fotonya).
  const kalimatEntri=useMemo(()=>{
    const m=new Map<number,KalimatPL[]>();
    for(const k of kalimatSemua){if(k.dihapus_pada)continue;const id=Number(k.entri_id);if(!m.has(id))m.set(id,[]);m.get(id)!.push(k);}
    return m;
  },[kalimatSemua]);
  const recordWord=useMemo(()=>list.filter(p=>!p.dihapus_pada).flatMap(p=>entriAktifPL(entriPer.get(Number(p.id))).map((e):RecordPL=>({
    id:Number(e.id),proyek_id:Number(p.id),nama_lokasi:p.nama_lokasi,lokasi:p.lokasi,tanggal:e.tanggal,catatan:e.catatan,status:p.status,
    operator_nama:e.operator_nama,divisi:e.divisi,foto:Array.isArray(e.foto)?e.foto:[],kalimat:kalimatEntri.get(Number(e.id))||[]}))),[list,entriPer,kalimatEntri]);

  // ── buka / tutup rincian ──
  const bukaRincian=(l:any)=>{
    // batas "Baru" = terakhir admin ini melihat proyek (atau mulai lencana bila belum pernah) - ditangkap SEBELUM ditandai dilihat
    const dilihat=pantau?.dilihat.get(Number(l.id));
    const mulai=pantau?.lencanaMulai;
    const batas=dilihat?Date.parse(dilihat):mulai?Date.parse(mulai):NaN;
    setBuka({id:Number(l.id),batasMs:pantau?.penanda&&Number.isFinite(batas)?batas:null});
    if(pantau?.penanda)pantau.tandai([Number(l.id)]);
    document.querySelector(".erp-body")?.scrollTo?.({top:0}); // scroller halaman = .erp-body, bukan window
  };
  const tutupRincian=()=>{
    if(buka&&pantau?.penanda)pantau.tandai([buka.id]); // pembaruan yang masuk selama rincian terbuka sudah terlihat
    setBuka(null);
  };

  // ── aksi (semua RPC dicek error) ──
  const rpc=async(fn:string,args:any,apa:string)=>{
    const{data,error}=await supabase.rpc(fn as any,args);
    if(error){console.error(`[Proyek Luar] ${apa} gagal:`,error);laporError("supabase_error",error,{aksi:apa});throw error;}
    return data as any;
  };
  const jalankan=async(apa:string,kerja:()=>Promise<any>,berhasil:string)=>{
    if(sibuk)return false;
    setSibuk(true);
    try{await kerja();tampilToast(berhasil);await fetchList(true);return true;}
    catch(err:any){tampilToast(`Gagal ${apa}: ${istilahPL(err?.message||String(err))}`,true);return false;}
    finally{setSibuk(false);}
  };
  const ubahStatus=(l:any,status:"selesai"|"berlangsung")=>jalankan(status==="selesai"?"menandai Selesai":"membuka kembali",
    async()=>{await rpc("ubah_status_proyek_luar",{p_proyek_id:l.id,p_status:status,p_oleh:oleh,p_pekerja_id:null,p_admin:true},"ubah status proyek luar");pantau?.tandai([l.id]);},
    status==="selesai"?`"${l.nama_lokasi}" ditandai Selesai`:`"${l.nama_lokasi}" dibuka kembali`);
  const fmtTanggal=(t:string)=>{const d=new Date(t+"T00:00:00");return isNaN(d.getTime())?t:d.toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"});};
  const hapusEntri=(e:any,ringkas?:{pekerjaan:number;dokumentasi:number})=>{
    const isi=ringkas?`\n\n${ringkas.pekerjaan} pekerjaan dan ${ringkas.dokumentasi} dokumentasi ikut terhapus dari laporan ini.`:"";
    if(!confirm(`Hapus laporan hari ${fmtTanggal(e.tanggal)} oleh ${e.operator_nama}?${isi}\n\nLaporan disembunyikan dan bisa dipulihkan admin (lihat "laporan hari dihapus" di bawah rincian).`))return;
    jalankan("menghapus laporan hari",()=>rpc("hapus_entri_proyek_luar",{p_entri_id:e.id,p_oleh:oleh,p_pekerja_id:null,p_admin:true},"hapus entri proyek luar"),"Laporan hari dihapus");
  };
  const hapusProyek=(l:any)=>{
    if(!confirm(`Hapus proyek "${l.nama_lokasi}"?\n\nProyek pindah ke tampilan "Dihapus" dan bisa dipulihkan.`))return;
    jalankan("menghapus proyek",()=>rpc("hapus_proyek_luar",{p_proyek_id:l.id,p_oleh:oleh,p_pekerja_id:null,p_admin:true},"hapus proyek luar"),`"${l.nama_lokasi}" dihapus`);
  };
  const pulihkan=(proyekId:number,entriId:number|null)=>jalankan("memulihkan",
    ()=>rpc("pulihkan_proyek_luar",{p_proyek_id:proyekId,p_entri_id:entriId,p_oleh:oleh},"pulihkan proyek luar"),entriId?"Laporan hari dipulihkan":"Proyek dipulihkan");
  const simpanInfo=(id:number,nama:string,lokasi:string)=>jalankan("mengubah nama/lokasi",
    ()=>rpc("ubah_info_proyek_luar",{p_proyek_id:id,p_nama:nama,p_lokasi:lokasi,p_oleh:oleh},"ubah info proyek luar"),"Nama & lokasi tersimpan");
  const toggleArsip=async(l:any)=>{
    if(savingId!=null)return;
    const jadiArsip=!l.is_archived;
    setSavingId(l.id);
    // .select() biar update yang ditolak RLS (0 baris, tanpa error) ketahuan - jangan silent.
    const{data,error}=await supabase.from("proyek_luar" as any)
      .update({is_archived:jadiArsip,updated_at:new Date().toISOString()}).eq("id",l.id).select("id");
    setSavingId(null);
    if(error||!data||data.length===0){
      console.error("Gagal ubah arsip proyek_luar:",error||"0 baris terupdate");
      tampilToast("Gagal "+(jadiArsip?"mengarsipkan":"membatalkan arsip")+": "+(error?.message||"tidak ada data yang berubah"),true);
      return;
    }
    setList(prev=>prev.map(x=>x.id===l.id?{...x,is_archived:jadiArsip}:x));
    tampilToast(jadiArsip?`"${l.nama_lokasi}" diarsipkan`:`"${l.nama_lokasi}" dikembalikan ke Aktif`);
    await activityLogService.insert({user_name:oleh,action:jadiArsip?"ARSIP PROYEK LUAR":"BATAL ARSIP PROYEK LUAR",
      description:(jadiArsip?"Arsipkan":"Batalkan arsip")+" Proyek Luar: "+l.nama_lokasi+" ("+l.lokasi+")",
      module:"proyek_luar",halaman:"Proyek Luar"}); // gagal dicatat di console oleh service
  };

  const selStyle=(extra:any={})=>({padding:"9px 12px",minHeight:40,boxSizing:"border-box" as const,borderRadius:8,border:"1px solid var(--border-color,#e2e8f0)",fontSize:13,
    background:"var(--card-bg,#fff)",color:"var(--text-primary,#1e293b)",minWidth:0,...extra});
  const tabBtn=(aktif:boolean)=>({padding:"9px 14px",minHeight:40,borderRadius:8,border:"none",cursor:"pointer",fontSize:13,fontWeight:500,
    background:aktif?"#1d4ed8":"var(--bg-secondary,#f1f5f9)",color:aktif?"#fff":"var(--text-secondary,#334155)"});
  const kosong=(teks:string)=>(<div className="vkb-tirai" style={{padding:"28px 4px",color:"var(--text-secondary,#475569)",fontSize:13,textAlign:"left"}}>{teks}</div>);

  // proyek yang dibuka hilang dari data (dihapus permanen) -> lBuka null -> grid tampil dengan sendirinya
  const lBuka=buka?list.find(x=>Number(x.id)===buka.id):null;
  const lihatFoto=(fotos:any[],idx:number,label:string)=>setFotoViewer({fotos:fotos.map(f=>({url:f.url,uploaded_at:f.uploaded_at,name:f.name,mime:f.mime})),startIndex:idx,label});

  return(
    <div className="fi plx" style={{textAlign:"left"}}>
      <style>{CSS_PLX}</style>
      <section>
      {pantau?.penanda&&pantau.galatPantau&&(
        <div role="alert" style={{marginBottom:10,padding:"8px 12px",borderRadius:8,background:"#fffbeb",border:"1px solid #fde68a",color:"#92400e",fontSize:12.5}}>
          ⚠ Angka pembaruan (lencana) gagal dimuat - bisa belum terbaru. Dicoba lagi otomatis.
        </div>
      )}
      {lBuka?(
        <ProyekLuarRincian l={lBuka} entriAktif={entriAktifPL(entriPer.get(Number(lBuka.id)))}
          entriDihapus={(entriPer.get(Number(lBuka.id))||[]).filter(e=>e.dihapus_pada)}
          kalimat={kalimatSemua.filter(k=>(entriPer.get(Number(lBuka.id))||[]).some(e=>Number(e.id)===Number(k.entri_id)))}
          bolehUbah={bolehUbah} oleh={oleh} batasBaruMs={buka?.batasMs??null} sibuk={sibuk} savingArsip={savingId===lBuka.id} galatMuat={loadError}
          aksi={{
            onKembali:tutupRincian,
            onWord:()=>{const r=recordWord.find(x=>x.proyek_id===lBuka.id);if(r)setWordAwal(r);},
            onStatus:(s)=>ubahStatus(lBuka,s),
            onArsip:()=>toggleArsip(lBuka),
            onHapusProyek:()=>hapusProyek(lBuka),
            onPulihkan:(entriId)=>pulihkan(lBuka.id,entriId),
            onHapusEntri:hapusEntri,
            onSimpanInfo:(nama,lokasi)=>simpanInfo(lBuka.id,nama,lokasi),
            onLihatFoto:lihatFoto,
            onMuatUlang:()=>fetchList(true),
            toast:tampilToast,
          }}/>
      ):(<>
      <div className="vkb-bilah vkb-pk" style={{display:"flex",gap:10,marginBottom:12,flexWrap:"wrap"}}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari nama proyek / lokasi / operator..." aria-label="Cari proyek"
          style={selStyle({flex:"2 1 200px"})}/>
        <select value={filterDivisi} onChange={e=>setFilterDivisi(e.target.value)} style={selStyle({cursor:"pointer",flex:"1 1 140px"})} aria-label="Filter divisi">
          <option value="ALL">Semua Divisi</option>
          {divisiList.map(d=>(<option key={d} value={d}>{(DIVISI_CONFIG as any)[d]?.label||d}</option>))}
        </select>
        <select value={filterStatus} onChange={e=>setFilterStatus(e.target.value)} style={selStyle({cursor:"pointer",flex:"1 1 140px"})} aria-label="Filter status">
          <option value="ALL">Semua Status</option>
          <option value="berlangsung">Berlangsung</option>
          <option value="selesai">Selesai</option>
        </select>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          <button onClick={()=>setViewMode("aktif")} style={tabBtn(viewMode==="aktif")}>Aktif</button>
          <button onClick={()=>setViewMode("arsip")} style={tabBtn(viewMode==="arsip")}>🗄️ Arsip</button>
          {bolehUbah&&<button onClick={()=>setViewMode("dihapus")} style={tabBtn(viewMode==="dihapus")}>🗑 Dihapus</button>}
        </div>
        <button onClick={()=>setHanyaHariIni(x=>!x)} title="Proyek yang laporan hari / pekerjaan / dokumentasi / statusnya berubah pada hari kerja ini (07.00-06.59 WIB)"
          style={{...tabBtn(hanyaHariIni),background:hanyaHariIni?"#15803d":"var(--bg-secondary,#f1f5f9)"}}>Aktif hari ini ({jmlHariIni})</button>
      </div>

      {!loading&&loadError&&list.length>0&&(
        <div role="alert" style={{marginBottom:10,padding:"8px 12px",borderRadius:8,background:"#fef2f2",border:"1px solid #fecaca",color:"#b91c1c",fontSize:12.5}}>
          ⚠ Data terbaru gagal dimuat ({loadError}) - yang tampil mungkin belum terbaru.{" "}
          <button onClick={()=>fetchList(true)} style={{border:"none",background:"none",color:"#b91c1c",fontWeight:700,textDecoration:"underline",cursor:"pointer",padding:0}}>Coba lagi</button>
        </div>
      )}
      {!loading&&!(loadError&&list.length===0)&&(
        <div className="vkb-tirai vkb-tirai-2" style={{fontSize:13,color:"var(--text-secondary,#475569)",marginBottom:12}}>
          <b style={{color:"var(--text-primary,#1e293b)"}}>{dalamMode.length}</b>{" "}
          {viewMode==="aktif"?"proyek outstanding — belum diarsipkan":viewMode==="arsip"?"proyek diarsipkan":"proyek dihapus (bisa dipulihkan)"}
          {viewMode!=="dihapus"&&<> · <b style={{color:"var(--text-primary,#0f172a)"}}>{jmlHariIni}</b> aktif hari ini{jmlKosongHariIni>0&&<> · {jmlKosongHariIni} Berlangsung belum ada laporan hari ini</>}</>}
          {adaFilter&&<> · {filtered.length} cocok dengan filter</>}
        </div>
      )}

      {loading?kosong("Memuat data...")
      :loadError&&list.length===0?(
        <div style={{padding:"12px 14px",borderRadius:8,background:"#fef2f2",border:"1px solid #fecaca",color:"#b91c1c",fontSize:13}}>
          ⚠ Gagal memuat laporan Proyek Luar ({loadError}).{" "}
          <button onClick={()=>fetchList()} style={{border:"none",background:"none",color:"#b91c1c",fontWeight:700,textDecoration:"underline",cursor:"pointer",padding:0}}>Coba lagi</button>
        </div>
      )
      :filtered.length===0?kosong(dalamMode.length===0
        ?(viewMode==="arsip"?"Belum ada proyek diarsipkan.":viewMode==="dihapus"?"Tidak ada proyek yang dihapus.":"Tidak ada proyek outstanding — semua sudah diarsipkan.")
        :"Tidak ada proyek yang cocok dengan filter.")
      :(
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,260px),1fr))",gap:14,paddingTop:6}}>
          {filtered.map(l=>{
            const aktifE=entriAktifPL(entriPer.get(Number(l.id)));
            return(
              <ProyekLuarKartu key={l.id} l={l} hari={aktifE.length}
                kalimat={aktifE.reduce((n,e)=>n+(kalimatPerEntri.get(Number(e.id))||0),0)}
                foto={aktifE.reduce((n,e)=>n+(Array.isArray(e.foto)?e.foto.length:0),0)}
                lencana={pantau?.penanda?(pantau.lencana.get(Number(l.id))||0):0}
                onBuka={()=>bukaRincian(l)}/>
            );
          })}
        </div>
      )}
      </>)}

      {toast&&(
        <div style={{position:"fixed",bottom:20,left:"50%",transform:"translateX(-50%)",zIndex:1200,maxWidth:"calc(100vw - 32px)",
          background:toast.error?"#b91c1c":"#1e293b",color:"#fff",borderRadius:10,padding:"10px 16px",fontSize:13,fontWeight:600,
          boxShadow:"0 6px 20px #0003",textAlign:"left"}}>
          {toast.msg}
        </div>
      )}

      </section>
      {wordAwal&&<UnduhWordProyekLuar awal={wordAwal} semua={recordWord} onClose={()=>setWordAwal(null)} bolehSimpan={bolehUbah} oleh={oleh} onTersimpan={()=>{fetchList(true);}}/>}
      {fotoViewer&&<FotoZoomViewer fotos={fotoViewer.fotos} startIndex={fotoViewer.startIndex} label={fotoViewer.label} onClose={()=>setFotoViewer(null)}/>}
    </div>
  );
}

