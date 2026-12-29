import { useState, useMemo, useEffect, useRef, Fragment, Suspense, memo, type ReactNode } from 'react';
import { lazyP, unduhSemuaHalaman } from './lib/lazyPrefetch';
import { samakanReferensi } from './lib/samakanReferensi';
import { realtimeSemuaSehat } from './lib/statusRealtime';
import QRCode from 'qrcode';
import { usePekerja } from './hooks/usePekerja'
import { useRenhar } from './hooks/useRenhar'
import { useKendalaTerbuka } from './hooks/useKendalaTerbuka'
import { useWoDilihat } from './hooks/useWoDilihat'
import { useProyekLuarPantau } from './hooks/useProyekLuarPantau'
import { statusWo } from './lib/woDilihat'
import { supabase } from './lib/supabase'
import { pasangPemulihRealtime } from './lib/pemulihRealtime'
import { useWorkOrders } from './hooks/useWorkOrders'
import { workOrderService } from './services/workOrderService'
import { useRawSchedule } from './hooks/useRawSchedule'
import { useActivityLog } from './hooks/useActivityLog'
import { activityLogService } from './services/activityLogService'
import { isPushSupported, getPushStatus, subscribeToPush, unsubscribeFromPush, type PushStatus } from './lib/pushNotif'

import {
  PANEL_TYPES, ALL_PROSES, WP_LIST, PCT_STEPS, PCT_MANUAL, PRIORITAS,
  PROSES_COLOR, WP_COLOR, PRIORITAS_COLOR,
  DIVISI_PROSES, DIVISI_PROSES_MAP, QTY_DIVISI,
  KOMPONEN_PROSES_MAP, BUSBAR_KOMPONEN, BUSBAR_COLORS,
  DIVISI_CONFIG, OPERATOR_ROLES, PROSES_ORANG_RAW_GLOBAL,
} from './constants/panelTypes'
import {
  getBusbarKomponen, isKomponenRelevant, getRelevantProsesForKode, getEffCfgGlobal,
  initChecklist, naturalKodeSortGlobal, buildPanelTypesFromBom,
  getProgressOnDate, getLatestProgress, getProgressFromHistory, getBestProgress,
  calcPanelProgress, panelOverall, woOverall, wpProgress,
} from './lib/panelHelpers'
import {
  TODAY, daysUntil, isDelayed, isUrgent, getStatus,
  pColor, pBg, addDays, fmtDate, fmtShort, getDayLabel, fmtDateFull,
} from './lib/dateHelpers'
import {
  GLOBAL_DIRTY_PANEL_IDS, GLOBAL_DIRTY_RENHAR_IDS, GLOBAL_DIRTY_RAW_IDS,
  setGlobalProsesRelevan, setGlobalLivePanelTypes, setGlobalDirtyPanelIds, uid,
  markRenharDirty, markRawDirty,
} from './lib/globalState'
import { muatProsesRelevanGlobal } from './lib/prosesRelevan'
import { muatKodeDikecualikanTerurut, pemuatPernahBerhasil } from './lib/muatKodeDikecualikan'
import { useVersiDikecualikan } from './hooks/useVersiDikecualikan'
import { muatAturanUrutan } from './lib/urutanProses'
import { fetchAllPaged } from './lib/fetchAllPaged'
import { GCss } from './styles/globalCss'
import { CSS_MOBILE } from './styles/mobileCss'
import { CSS_GAYA_KLASIK, CSS_KACA_BIRU, CSS_KACA_GELAP_ISI, bacaGaya, simpanGaya, type GayaTampilan } from './styles/gayaKacaBiru'
import { useModeMobile, teksTombolTampilan } from './lib/modeMobile'
import { useVersionCheck, useDateRollover } from './lib/versionCheck'
import { LOGO_JRENG_HEADER, ALT_LOGO_JRENG } from './lib/logoJreng'
import { Badge, PBar, Card, Lbl, Inp, Sel, Btn, STitle, Modal } from './components/ui/Primitives'
import { Login } from './components/Login'
import { GlobalSearch } from './components/GlobalSearch'
import { WoEngineeringBanner } from './components/WoEngineeringBanner'
import { SesiProduksiStokToast } from './components/SesiProduksiStokToast'
import { mintaBukaSesiProduksiStok } from './lib/navProduksiStok'

const TrackingView = lazyP(() => import('./components/TrackingView').then(m => ({ default: m.TrackingView })))
const TrackingPekerja = lazyP(() => import('./components/TrackingPekerja').then(m => ({ default: m.TrackingPekerja })))
const RencanaHarian = lazyP(() => import('./components/RencanaHarianHome').then(m => ({ default: m.RencanaHarianHome })))
const ActivityLogView = lazyP(() => import('./components/ActivityLogView').then(m => ({ default: m.ActivityLogView })))
const KendalaDanCatatan = lazyP(() => import('./components/KendalaDanCatatan').then(m => ({ default: m.KendalaDanCatatan })))
const LaporanOutstanding = lazyP(() => import('./components/LaporanOutstanding').then(m => ({ default: m.LaporanOutstanding })))
const Dashboard = lazyP(() => import('./components/Dashboard').then(m => ({ default: m.Dashboard })))
const AiAssistantChat = lazyP(() => import('./components/AiAssistantChat').then(m => ({ default: m.AiAssistantChat })))
const TaskMonitoring = lazyP(() => import('./components/TaskMonitoring').then(m => ({ default: m.TaskMonitoring })))
const SummaryProgress = lazyP(() => import('./components/SummaryProgress').then(m => ({ default: m.SummaryProgress })))
const DetailProgress = lazyP(() => import('./components/DetailProgress').then(m => ({ default: m.DetailProgress })))
const RawSchedule = lazyP(() => import('./components/RawSchedule').then(m => ({ default: m.RawSchedule })))
const RawScheduleAccordion = lazyP(() => import('./components/RawScheduleAccordion').then(m => ({ default: m.RawScheduleAccordion })))
const OutstandingView = lazyP(() => import('./components/OutstandingView').then(m => ({ default: m.OutstandingView })))
const ManajemenWO = lazyP(() => import('./components/ManajemenWO').then(m => ({ default: m.ManajemenWO })))
import { titipTautanInv } from './lib/inventarisNotif'
const InventarisMaintenanceTab = lazyP(() => import('./components/InventarisMaintenanceTab').then(m => ({ default: m.InventarisMaintenanceTab })))
const StokMonitoringTab = lazyP(() => import('./components/StokMonitoringTab').then(m => ({ default: m.StokMonitoringTab })))
const PermintaanAdminTab = lazyP(() => import('./components/PermintaanAdminTab').then(m => ({ default: m.PermintaanAdminTab })))
const ArsipTab = lazyP(() => import('./components/ArsipTab').then(m => ({ default: m.ArsipTab })))
const SystemTab = lazyP(() => import('./components/SystemTab').then(m => ({ default: m.SystemTab })))
const ProyekLuarTab = lazyP(() => import('./components/ProyekLuarTab').then(m => ({ default: m.ProyekLuarTab })))
const MomFatTab = lazyP(() => import('./components/MomFatTab').then(m => ({ default: m.MomFatTab })))
const WoDigitalTab = lazyP(() => import('./components/WoDigitalTab').then(m => ({ default: m.WoDigitalTab })))

const TabFallback = <div style={{textAlign:"center" as const,padding:60,color:"#94a3b8",fontSize:13}}>Memuat...</div>;
// PERFORMA (4 Okt 2026, audit lambat) - tab yang pernah dibuka tetap mounted (display:none, lihat
// visitedTabs) dan dulu IKUT render ulang tiap App render (Raw Schedule saja 128 rb node DOM).
// Selama tersembunyi, render dari App dilewati; begitu dibuka lagi langsung dirender dengan props
// TERBARU (state internal & realtime milik tab tetap jalan seperti biasa). Dipakai khusus tab
// read-heavy yang diaudit: Raw Schedule, Summary Progress, Detail Progress.
const TabKeepAlive = memo(({children}:{aktif:boolean,children:ReactNode})=><>{children}</>,
  (_lama,baru)=>!baru.aktif);

// Peta child->parent accordion sidebar "Report Produksi" (30 Agu 2026) - statis, gak
// tergantung `user`/permission (itu cuma nentuin item MANA yang keliatan, bukan struktur
// parent-child-nya). Sengaja konstanta MODULE-LEVEL (bukan dalam SIDEBAR_MENUS yang
// dihitung di dalam komponen SETELAH early-return landing/login) - dipakai di useEffect
// auto-expand yang HARUS ada di posisi awal (sebelum early-return) biar urutan hook
// konsisten tiap render (react error #310 kalau enggak).
const NAV_PARENT_OF_CHILD:Record<string,string>={
  tracking_report:"report_produksi",
  momfat:"report_produksi",
  proyekluar:"report_produksi",
  // Engineering only (WO Digital > Arsip, REVISI 4 Sep 2026) - no-op buat admin (item "arsip"
  // di sidebar admin gak punya parent/children, expandedNav["wodigital"] gak pernah dibaca).
  arsip:"wodigital",
};

// Guard role Engineering (5 Sep 2026, BUG FIX - celah eskalasi privilese) - satu-satunya
// sumber kebenaran tab yang boleh diakses Engineering, dipakai di useEffect tab-tracking di
// bawah buat nutup SEMUA jalur navigasi di luar sidebar (?tab=wo di URL, klik hasil GlobalSearch,
// klik notifikasi) sekaligus - sidebar Engineering (SIDEBAR_MENUS cabang isEngineering) HARUS
// tetap sinkron sama daftar ini kalau nambah/kurang menu Engineering di masa depan.
const ENGINEERING_ALLOWED_TABS=new Set(["wodigital","arsip","tracking_report","momfat","proyekluar"]);
// Role HRGA (6 Nov 2026, keputusan user) - pola sama dgn Engineering: hanya Inventaris & Maintenance. Hak di dalam tab sama
// dgn admin (inv_aktor hanya memeriksa akun aktif). Pembatasan ini di aplikasi, bukan di database.
// Tab kelompok C (kerja berat di meja - audit mobile 12 Nov 2026): di mode mobile tampil apa adanya + banner kecil yang
// bisa ditutup. Aksi TIDAK disembunyikan (keputusan user butir 5).
const TAB_KELOMPOK_C=new Set(["raw","raw_lama","outstanding","wo","tracking_report","momfat","wodigital","masteruser"]);
// Gaya Kaca "tampil penuh" (T5/T6/T9-A): DAFTAR tab yang panel isinya dilepas (kelas .erp-body; hanya CSS gayaKacaBiru.ts yang
// membacanya, Klasik tidak terpengaruh). Tab di luar daftar tetap berpanel. vkb-penuh-umum = aturan bersama T9 (kartu/bilah/tirai);
// baris kedua = 7 tab T9-B + kendala (T10).
const KELAS_TAMPIL_PENUH:Record<string,string>={dashboard:" vkb-penuh",rencana:" vkb-penuh vkb-penuh-rh",
  ...Object.fromEntries(["ai_assistant","arsip","stok","taskmonitoring","activity","proyekluar","momfat","laporan_outstanding","outstanding",
    "summary","detail","wo","wodigital","tracking","inventaris","permintaan_admin","kendala"].map(t=>[t," vkb-penuh vkb-penuh-umum"]))};
const ROLE_TERBATAS:Record<string,{izin:Set<string>;awal:string}>={
  engineering:{izin:ENGINEERING_ALLOWED_TABS,awal:"wodigital"},
  hrga:{izin:new Set(["inventaris"]),awal:"inventaris"},
};

export default function App(){
  const hasNewVersion=useVersionCheck();
  const hasDateRolled=useDateRollover();
  const [,setPage]=useState("landing"); // nilai "landing"/"login"/"app" tidak lagi dibaca (LandingPage diganti AnimasiMasuk, 14 Nov 2026)
  const [user,setUser]=useState(null);
  // FIX KEAMANAN (7 Sep 2026) - lihat komentar di effect "Restore admin session" di bawah.
  const [sessionMismatch,setSessionMismatch]=useState(false);
  // tab "raw_sandbox" (menu PERCOBAAN Raw per WP) dihapus 28 Okt 2026 saat penukaran -> tersimpan lama diarahkan ke "raw"
  // T4 Inventaris (30 Okt 2026): menu "Maintenance (lama)" dihapus -> tab tersimpan / tautan notifikasi lama (?tab=maintenance) ke "inventaris"
  const tabLama=(t:string)=>t==="raw_sandbox"?"raw":t==="maintenance"?"inventaris":t;
  const tabAwal=()=>tabLama(localStorage.getItem("vista_teknik_active_tab")||"dashboard");
  const [tab,setTab]=useState(tabAwal);
  // TAMPILAN MOBILE (12 Nov 2026, T0 - lib/modeMobile) - dideklarasikan sebelum efek tab (laci ditutup di efek itu).
  const modeTampilan=useModeMobile();
  const modeMobile=modeTampilan.mobile;
  const [laciUntukTab,setLaciUntukTab]=useState<string|null>(null);
  const MAX_MOUNTED_TABS=4;
  const [visitedTabs,setVisitedTabs]=useState<string[]>(()=>[tabAwal()]);
  const tabDibukaSesiIni=useRef<Set<string>>(new Set());
  // (16 Okt 2026) unduh semua halaman di belakang layar setelah login - menu yang dibuka belakangan tidak gagal walau
  // ada deploy baru sementara tab ini terbuka (lib/lazyPrefetch.ts).
  useEffect(()=>{if(user)unduhSemuaHalaman();},[user]);
  useEffect(()=>{
    // Guard role Engineering (5 Sep 2026, BUG FIX - celah eskalasi privilese) - `visitedTabs.
    // includes(id)` adalah SATU-SATUNYA syarat komponen admin (ManajemenWO/SystemTab/dst) ke-mount
    // di blok render bawah; `tab===id` cuma ngatur display:block/none abis komponennya mounted.
    // Sebelum fix ini, `tab` bisa diarahkan ke tab admin manapun lewat jalur DI LUAR sidebar
    // (?tab=wo di URL - baca useEffect lain di atas, klik hasil WO di GlobalSearch, klik
    // notifikasi) - semua jalur itu manggil setTab() yang sama, gak ada satu pun yang ngecek role.
    // Nge-block DI SINI (sebelum tab keinjeksi ke visitedTabs) nutup SEMUA jalur itu sekaligus,
    // gak peduli gimana `tab` state-nya keubah - dan aktif buang tab admin yang ke-seed duluan ke
    // visitedTabs (initial state dari localStorage, device bersama bekas sesi Admin).
    const roleTerbatas=ROLE_TERBATAS[user?.divisi];
    if(roleTerbatas&&!roleTerbatas.izin.has(tab)){
      setTab(roleTerbatas.awal);
      return;
    }
    localStorage.setItem("vista_teknik_active_tab",tab);
    // (16 Okt 2026) versi baru sudah ter-deploy & tab ini mau membuka menu yang BELUM pernah dibuka di sesi ini ->
    // muat ulang langsung ke menu itu (tab tersimpan di atas) daripada gagal memuat file versi lama (chunk error).
    // Menu yang sudah pernah dibuka tidak memicu reload (isian yang belum disimpan di menu lain tidak hilang).
    if(hasNewVersion&&tabDibukaSesiIni.current.size>0&&!tabDibukaSesiIni.current.has(tab)){window.location.reload();return;}
    tabDibukaSesiIni.current.add(tab);
    // (12 Nov 2026, T0 mobile) laci ditutup di setiap pindah tab (sidebar, GlobalSearch, notifikasi, menu induk).
    setLaciUntukTab(null);
    setVisitedTabs(prev=>{
      const allowed=roleTerbatas?prev.filter(t=>roleTerbatas.izin.has(t)):prev;
      const without=allowed.filter(t=>t!==tab);
      const next=[...without,tab];
      return next.length>MAX_MOUNTED_TABS?next.slice(next.length-MAX_MOUNTED_TABS):next;
    });
    // Auto-expand accordion parent kalau tab aktif adalah salah satu child-nya (misal deep-link
    // notif lama ?tab=proyekluar, atau restore dari localStorage) - biar gak "hilang" ke-tutup.
    // Pakai NAV_PARENT_OF_CHILD (konstanta module-level), BUKAN SIDEBAR_MENUS - SIDEBAR_MENUS
    // dihitung SETELAH early-return landing/login di bawah, jadi belum ke-inisialisasi sama
    // sekali kalau effect ini (WAJIB tetap di posisi awal, sebelum early-return, biar urutan
    // hook konsisten tiap render) sempat jalan sebelum user login.
    const parentId=NAV_PARENT_OF_CHILD[tab];
    if(parentId)setExpandedNav(prev=>({...prev,[parentId]:true}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[tab,user?.divisi]);
  const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
  // TAMPILAN MOBILE (12 Nov 2026, T0 - lib/modeMobile): sidebar jadi laci (state terpisah, sidebarCollapsed desktop tidak
  // disentuh); sbCiut = tampilan ciut hanya berlaku di desktop. Laci ditutup otomatis setiap pindah tab.
  // laciUntukTab = tab tempat laci dibuka (dideklarasikan di atas efek tab); pindah tab / keluar mode mobile -> tertutup.
  const laciBuka=modeMobile&&laciUntukTab===tab;
  const sbCiut=sidebarCollapsed&&!modeMobile;
  const [bannerDesktopTutup,setBannerDesktopTutup]=useState<string[]>(()=>{try{const v=JSON.parse(localStorage.getItem("vista_teknik_banner_desktop_tutup")||"[]");return Array.isArray(v)?v.filter((x:unknown)=>typeof x==="string"):[];}catch{return [];}});
  const tutupBannerDesktop=(id:string)=>setBannerDesktopTutup(prev=>{const b=[...new Set([...prev,id])];try{localStorage.setItem("vista_teknik_banner_desktop_tutup",JSON.stringify(b));}catch{/* mode privat */}return b;});
  // Accordion sidebar (30 Agu 2026, "Report Produksi") - key=id parent, value=expanded/tidak.
  const [expandedNav,setExpandedNav]=useState<Record<string,boolean>>({});
  const [showNotif,setShowNotif]=useState(false);
  const [notifQcGagal,setNotifQcGagal]=useState<any[]>([]);
  // Deep-link dari notifikasi push (mis. "WO Baru Ditambahkan", url=/?tab=wo&wo_id=X) - baca
  // query string SEKALI pas mount, arahkan ke tab yang dimaksud + simpan wo_id buat di-scroll ke
  // ManajemenWO. Query string dibersihkan abis dibaca biar refresh manual gak scroll ulang.
  const [highlightWoId,setHighlightWoId]=useState<number|null>(null);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const tabParam=params.get("tab");
    const woIdParam=params.get("wo_id");
    // ?inv=barang:12 / laporan:5 / jadwal:8 / notif (push tindakan operator, 31 Okt 2026) -> dititipkan ke tab Inventaris
    const invParam=params.get("inv");
    if(tabParam)setTab(tabLama(tabParam));
    if(woIdParam)setHighlightWoId(Number(woIdParam));
    if(invParam){titipTautanInv(invParam);if(!tabParam)setTab("inventaris");}
    if(tabParam||woIdParam||invParam)window.history.replaceState(null,"",window.location.pathname);
  },[]);

  useEffect(()=>{
    const fetchQcGagal=()=>{
      supabase.from("fcs_notifikasi").select("*").eq("tipe","qc_gagal").eq("dibaca",false)
        .order("created_at",{ascending:false}).then(({data})=>{setNotifQcGagal(data??[]);});
    };
    fetchQcGagal();
    const ch=supabase.channel("realtime-qc-gagal-global")
      .on("postgres_changes",{event:"*",schema:"public",table:"fcs_notifikasi"},fetchQcGagal)
      .subscribe();
    return()=>{supabase.removeChannel(ch);};
  },[]);

  const tandaiQcGagalDibaca=async(id:number)=>{
    await supabase.from("fcs_notifikasi").update({dibaca:true}).eq("id",id);
    setNotifQcGagal(prev=>prev.filter((n:any)=>n.id!==id));
  };
  const [showSearch,setShowSearch]=useState(false);
  const [searchQuery,setSearchQuery]=useState("");
  const [darkMode,setDarkMode]=useState(()=>{
    return localStorage.getItem("vista_dark_mode")==="true";
  });
  // Gaya tampilan Klasik | Kaca biru (15 Des 2026, T1) - per browser, bawaan GAYA_BAWAAN (styles/gayaKacaBiru).
  const [gaya,setGaya]=useState<GayaTampilan>(bacaGaya);
  // Toggle push notification di header (REVISI 5 Sep 2026) - dulu satu-satunya jalur subscribe
  // cuma banner sekali-tampil di MaintenancePageTab.tsx (dismiss = gak pernah bisa aktifin lagi
  // dari mana pun). Status LIVE dari Push API browser (pola sama persis vista-pekerja punya
  // NotifikasiPushToggle) - gak disimpan localStorage/DB, browser sendiri yang inget lintas sesi.
  const [pushStatus,setPushStatus]=useState<PushStatus|"checking">("checking");
  const [pushLoading,setPushLoading]=useState(false);
  const refreshPushStatus=async()=>{setPushStatus(isPushSupported()?await getPushStatus():"unsupported");};
  useEffect(()=>{refreshPushStatus();},[]);
  const togglePush=async()=>{
    if(!(user as any)?.username)return;
    // BUG FIX (5 Sep 2026) - dulu tombol ini di-disable HTML-native pas pushStatus==="denied",
    // penjelasannya cuma ada di title (tooltip hover) - gak pernah kelihatan di tablet/layar
    // sentuh (gak ada hover), jadi user tablet cuma lihat ikon abu-abu tanpa tahu kenapa/gimana
    // benerinnya. Sekarang tombol TETAP bisa di-tap biar penjelasannya nyampe lewat alert juga.
    if(pushStatus==="denied"){
      alert("Notifikasi diblokir di pengaturan browser/tablet ini, gak bisa diaktifkan lewat tombol ini.\n\nCara benerin:\n1. Buka pengaturan situs (biasanya ikon gembok/info di sebelah alamat website) → Notifikasi → pilih Izinkan.\n2. Kalau pakai tablet Android, cek juga: Pengaturan Android → Aplikasi → (nama browser yang dipakai) → Notifikasi → pastikan diizinkan.\n3. Muat ulang halaman ini, lalu coba tombol lonceng lagi.");
      return;
    }
    setPushLoading(true);
    if(pushStatus==="active"){
      const res=await unsubscribeFromPush();
      if(!res.success)alert("Gagal nonaktifkan notifikasi: "+(res.error||"unknown error"));
    } else {
      const res=await subscribeToPush((user as any).username);
      if(!res.success)alert("Gagal aktifkan notifikasi: "+(res.error||"unknown error"));
    }
    await refreshPushStatus();
    setPushLoading(false);
  };
  const [ctxMenu,setCtxMenu]=useState<{x:number;y:number}|null>(null);
  const [showShortcutModal,setShowShortcutModal]=useState(false);
  const [showAboutModal,setShowAboutModal]=useState(false);
  useEffect(()=>{
    const handleContextMenu=(e:MouseEvent)=>{
      e.preventDefault();
      setCtxMenu({x:e.clientX,y:e.clientY});
    };
    const handleClick=()=>setCtxMenu(null);
    document.addEventListener("contextmenu",handleContextMenu);
    document.addEventListener("click",handleClick);
    return()=>{
      document.removeEventListener("contextmenu",handleContextMenu);
      document.removeEventListener("click",handleClick);
    };
  },[]);
  // Restore admin session
  useEffect(()=>{
    const saved=localStorage.getItem("vista_admin_session");
    if(saved){
      try{
        const parsed=JSON.parse(saved);
        // FIX KEAMANAN (7 Sep 2026) - localStorage dibagi bersama SEMUA tab/window di browser
        // yang sama, gak per-tab. Insiden nyata: operator Engineering login di 1 tab, di tab
        // lain (browser yang sama) ada yang login sebagai Admin - localStorage ketimpa diam-
        // diam. Reload tab Engineering (mis. gara-gara banner "Versi baru tersedia") lalu
        // "mewarisi" identitas Admin itu tanpa siapapun sadar. sessionId per-tab (sessionStorage,
        // TIDAK dibagi antar tab) dipakai buat deteksi: kalau tab ini SEBELUMNYA sudah kenal
        // sessionId lain (beda dari yang di localStorage sekarang), berarti ada login LAIN
        // terjadi di browser ini sejak tab ini terakhir aktif - JANGAN restore diam-diam, paksa
        // balik ke layar login. Tab yang BENAR-BENAR baru (belum pernah kenal sessionId apapun)
        // tetap restore seperti biasa - gak ganggu kenyamanan buka tab baru di browser yang
        // sudah login (bukan itu yang jadi masalah keamanannya).
        const tabSessionId=sessionStorage.getItem("vista_admin_tab_session_id");
        if(tabSessionId&&parsed.sessionId&&tabSessionId!==parsed.sessionId){
          sessionStorage.removeItem("vista_admin_tab_session_id");
          setSessionMismatch(true);
          setPage("login");
          return;
        }
        setUser({...parsed,name:parsed.name||parsed.nama});
        setPage("app");
        if(parsed.sessionId)sessionStorage.setItem("vista_admin_tab_session_id",parsed.sessionId);
      }catch(e){ console.error('Session restore error:',e); }
    }
  },[]);
const [woData, setWoData] = useState<any[]>([]);
const [rawData, setRawData] = useState<any[]>([]);
const [renhar, setRenhar] = useState<any[]>([]);
const [pekerja, setPekerja] = useState<any[]>([]);
  // Kendala produksi (23 Okt 2026): badge & lonceng = kendala BELUM teratasi (tabel kendala_produksi), admin saja.
  const { kendalaTerbuka, galatKendala, refetchKendalaTerbuka } = useKendalaTerbuka((user as any)?.divisi==='admin')
  // Penanda BARU/REVISI Manajemen WO (23 Okt 2026) - per admin login, hanya akun divisi admin (lib/woDilihat).
  const namaAdminWo=String((user as any)?.nama||(user as any)?.name||'').trim();
  const { dilihat:woDilihat, bukaWo } = useWoDilihat(namaAdminWo,(user as any)?.divisi==='admin')
  // Pantau harian Proyek Luar (24 Okt 2026): admin & Engineering bisa melihat tab-nya; penanda BARU/DIPERBARUI + badge admin saja.
  const pantauPL = useProyekLuarPantau(namaAdminWo,['admin','engineering'].includes((user as any)?.divisi),(user as any)?.divisi==='admin')
  const [maintenanceOverdueCount, setMaintenanceOverdueCount] = useState(0)
  // Badge Maintenance (29 Sep 2026, CLAUDE.md A.1/A.2) - dulu select row lalu .length (kepotong
  // di 1000) & error ditelan (badge diam-diam hilang). Sekarang count exact head:true (gak narik
  // row sama sekali), dan kalau gagal: console.error + badge "!" - angka lama gak ditimpa 0 biar
  // jadwal terlambat gak kelihatan "aman" padahal cuma gagal muat.
  const [maintenanceAlertError, setMaintenanceAlertError] = useState(false)
  // (29 Okt 2026, Inventaris & Maintenance T2) badge pindah ke menu baru: jadwal AKTIF berstatus Terlambat/Segera dari
  // view inv_jadwal_v (satu sumber dgn tab & HP operator; batas Segera = inv_pengaturan, 2 hari). Pemulih realtime:
  // status berganti karena tanggal (bukan hanya karena data berubah) -> polling 30 dtk ikut menyegarkan.
  useEffect(() => pasangPemulihRealtime(supabase, {
    nama: 'realtime-maint-alert', tabel: 'inv_jadwal', label: 'badge Inventaris', jedaMs: 800,
    muat: async () => {
      // jadwal milik barang nonaktif tidak dihitung (sama dgn kartu ringkasan tab & HP operator)
      let count = 0, error: unknown = null
      try {
        /* eslint-disable @typescript-eslint/no-explicit-any -- tabel inv_* belum ada di tipe hasil generate */
        const [jadwal, nonaktifRows] = await Promise.all([
          fetchAllPaged((from, to) => (supabase as any).from('inv_jadwal_v').select('id,barang_id').eq('aktif', true).in('status_jadwal', ['terlambat', 'segera']).order('id').range(from, to)),
          fetchAllPaged((from, to) => (supabase as any).from('inv_barang').select('id').eq('aktif', false).order('id').range(from, to)),
        ])
        /* eslint-enable @typescript-eslint/no-explicit-any */
        const nonaktif = new Set(nonaktifRows.map((x: { id: number }) => x.id))
        count = jadwal.filter((x: { barang_id: number }) => !nonaktif.has(x.barang_id)).length
      } catch (e) { error = e }
      if (error) {
        console.error('[App] gagal hitung badge Inventaris & Maintenance (inv_jadwal_v):', error)
        setMaintenanceAlertError(true)
        return
      }
      setMaintenanceAlertError(false)
      setMaintenanceOverdueCount(count || 0)
    },
  }), [])
  // Badge "Permintaan Barang" (7 Sep 2026, fitur approval admin) - jumlah item status
  // 'menunggu_admin' yang belum diputuskan sama sekali.
  // Cek error (29 Sep 2026, CLAUDE.md A.2) - pola sama badge Maintenance di atas: gagal ->
  // console.error + badge "!", angka lama gak ditimpa 0.
  const [pendingPermintaanCount, setPendingPermintaanCount] = useState(0)
  const [pendingPermintaanError, setPendingPermintaanError] = useState(false)
  useEffect(() => {
    const fetchPendingPermintaan = async () => {
      const { count, error } = await supabase.from('permintaan_item').select('id', { count: 'exact', head: true }).eq('status', 'menunggu_admin')
      if (error) {
        console.error('[App] gagal hitung badge Permintaan Barang (permintaan_item):', error)
        setPendingPermintaanError(true)
        return
      }
      setPendingPermintaanError(false)
      setPendingPermintaanCount(count || 0)
    }
    fetchPendingPermintaan()
    const ch = supabase.channel('realtime-permintaan-admin-count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'permintaan_item' }, fetchPendingPermintaan)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])
  // activity_log cuma dimuat setelah tab pemakainya (Stok/Activity Log/Master User) pernah dibuka -
  // lihat useActivityLog (PERFORMA 7 Okt 2026).
  const butuhActivityLog=visitedTabs.some(t=>t==="stok"||t==="activity"||t==="masteruser")
  const { data: activityLog, siap: activityLogSiap, refetch: refetchActivityLog } = useActivityLog(butuhActivityLog)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const refreshAll = async () => {
    setIsRefreshing(true)
    try {
      await Promise.all([
        refetchWO?.(),
        refetchRaw?.(),
        refetchRenhar?.(),
        refetchKendalaTerbuka?.(),
        refetchPekerja?.(),
        refetchActivityLog?.(),
      ])
    } finally {
      setTimeout(() => setIsRefreshing(false), 400)
    }
  }
  const logActivity = null
  const logAct = null
  const log = async (action:string, description:string, module:string, extra?:any) => {

    const sess = JSON.parse(localStorage.getItem('vista_admin_session')||'{}')
    const uname = user?.name||user?.nama||sess?.nama||sess?.name||'Unknown User'
    await activityLogService.insert({user_name:uname,action,description,module,
      halaman:extra?.halaman||'',proyek:extra?.proyek||'',
      panel:extra?.panel||'',wo_number:extra?.wo_number||''})
  }








const { data: woList, loading: woLoading, create: createWO, update: updateWO, refetch: refetchWO } = useWorkOrders()
const [livePanelTypes,setLivePanelTypes]=useState<any>({});
useEffect(()=>{
  // (15 Okt 2026, audit paginasi) bom_master dibaca semua halaman + semua hasil dicek; gagal = konfigurasi BOM lama
  // tetap dipakai (tidak diganti data setengah).
  const fetchBomCfg=async()=>{
    try{
      const [bomRows,typeMetaRes,wpMetaRes]:any=await Promise.all([
        fetchAllPaged((dari,sampai)=>supabase.from("bom_master").select("*").order("id").range(dari,sampai)),
        supabase.from("panel_type_meta").select("*"),
        supabase.from("panel_wp_meta").select("*"),
      ]);
      if(typeMetaRes.error)throw typeMetaRes.error;
      if(wpMetaRes.error)throw wpMetaRes.error;
      if(bomRows.length>0)setLivePanelTypes(buildPanelTypesFromBom(bomRows,typeMetaRes.data,wpMetaRes.data));
    }catch(err:any){console.error("[BOM] gagal memuat konfigurasi BOM (dipakai data lama):",err);}
  };
  fetchBomCfg();
  // Ditulis lewat wizard BOM (KapasitasPekerjaanTab) - kalau ada tab admin lain kebuka
  // bareng, edit BOM/WP di situ harus langsung ke-refresh di sini juga, gak nunggu reload.
  const ch=supabase.channel("realtime-bom-cfg-app")
    .on("postgres_changes",{event:"*",schema:"public",table:"bom_master"},fetchBomCfg)
    .on("postgres_changes",{event:"*",schema:"public",table:"panel_type_meta"},fetchBomCfg)
    .on("postgres_changes",{event:"*",schema:"public",table:"panel_wp_meta"},fetchBomCfg)
    .subscribe();
  return()=>{supabase.removeChannel(ch);};
},[]);
useEffect(()=>{setGlobalLivePanelTypes(livePanelTypes);},[livePanelTypes]);
useEffect(()=>{
  // (15 Okt 2026, insiden WO 069 DP-ROOF OU_FS) lewat helper bersama lib/prosesRelevan: paginasi .range() +
  // urutan tetap + cek error. Dulu select("*") tanpa range -> terpotong 1000 baris (tabel 1005) -> proses
  // relevan sebagian komponen hilang dari semua tampilan progres.
  let sudahLaporGagal=false;
  const fetchProsesRelevan=async()=>{
    const ok=await muatProsesRelevanGlobal();
    if(!ok&&!sudahLaporGagal){
      sudahLaporGagal=true;
      alert("Gagal memuat daftar proses relevan komponen (Master Data BOM). Sebagian kolom proses di tabel progres bisa tidak tampil - muat ulang halaman.");
    }
  };
  fetchProsesRelevan();
  muatAturanUrutan(); // (22 Okt 2026) aturan urutan proses (tabel urutan_proses) - gagal = peringatan urutan mati sementara + log
  const ch=supabase.channel("realtime-bom-proses-relevan-app")
    .on("postgres_changes",{event:"*",schema:"public",table:"bom_proses_relevan"},fetchProsesRelevan)
    .subscribe();
  return()=>{supabase.removeChannel(ch);};
},[]);
// (23 Des 2026, tahap 2 / A1 BUSBAR) komponen dikecualikan per panel (v_komponen_dikecualikan_aktif) -> peta global yang dibaca
// getPanelBusbarKomponen dkk (lib/kodeDikecualikan). Dimuat saat buka & saat tab kembali aktif; versi dinaikkan supaya App
// merender ulang (halaman lain lewat hooks/useVersiDikecualikan). Tabel belum masuk publikasi realtime.
// (A1.1) Gagal: muat pertama -> tidak ada pengecualian; muat ulang -> data terakhir yang berhasil tetap dipakai. Keduanya diberi
// toast SEKALI sampai ada muat yang berhasil lagi (tab bolak-balik tidak memunculkan toast berulang).
// (A2.1 M1) App berlangganan versi peta (bukan state lokal yg hanya dinaikkan effect ini): muat ulang dari Detail Progress
// (setelah tandai/batal) juga merender ulang App -> halaman tanpa useVersiDikecualikan (mis. Manajemen WO) ikut segar.
useVersiDikecualikan();
const [toastDikecualikan,setToastDikecualikan]=useState<string|null>(null);
const toastDikecualikanRef=useRef<{sudah:boolean;timer:ReturnType<typeof setTimeout>|null}>({sudah:false,timer:null});
useEffect(()=>{
  const ref=toastDikecualikanRef.current;
  // (bug-detector K1 -> A2.1 M1) muat ulang beruntun: hanya hasil panggilan TERAKHIR yang dipakai. Penghitung urutan kini di
  // modul pemuat (muatKodeDikecualikanTerurut), dipakai bersama Detail Progress - hasil lama dari sumber mana pun tidak menimpa.
  const muat=()=>{void muatKodeDikecualikanTerurut().then(({ok,terbaru})=>{
    if(!terbaru)return;
    if(ok){ref.sudah=false;return;}
    if(ref.sudah)return;
    ref.sudah=true;
    setToastDikecualikan(pemuatPernahBerhasil()
      ?"Gagal memuat ulang tanda \"tidak diperlukan\" - memakai data terakhir yang berhasil dimuat."
      :"Gagal memuat tanda \"tidak diperlukan\" - semua komponen tetap dihitung. Coba muat ulang halaman.");
    if(ref.timer)clearTimeout(ref.timer);
    ref.timer=setTimeout(()=>setToastDikecualikan(null),6000);
  });};
  muat();
  const saatTampil=()=>{if(document.visibilityState==="visible")muat();};
  document.addEventListener("visibilitychange",saatTampil);
  return()=>{document.removeEventListener("visibilitychange",saatTampil);if(ref.timer)clearTimeout(ref.timer);};
},[]);
const getEffCfg=(tipe:string)=>(livePanelTypes?.[tipe]?.wps?.length>0)?livePanelTypes[tipe]:(PANEL_TYPES as any)[tipe];
const { data: pekerjaList, loading: pekerjaLoading, create: createPekerja, update: updatePekerja, remove: removePekerja, refetch: refetchPekerja } = usePekerja()

const { data: renharList, loading: renharLoading, create: createRenhar, update: updateRenhar, remove: removeRenhar, refetch: refetchRenhar } = useRenhar()
const { data: rawList, loading: rawLoading, create: createRaw, update: updateRaw, remove: removeRaw, refetch: refetchRaw } = useRawSchedule()

// Refetch paksa pas tab balik keliatan/aktif - koneksi realtime WebSocket bisa diam2 mati kalau
// tab lama di-background/idle (perilaku umum browser buat hemat resource), dan gak ada mekanisme
// otomatis buat nyadarin app-nya connection itu udah putus. Efeknya: renharList/rawList/woList
// "beku" di snapshot terakhir sebelum putus - user liat status lama terus (misal komponen yang
// sebenarnya udah dirilis planner lain/tab lain masih kelihatan "Belum Dirilis") sampai tab-nya
// di-refresh manual. visibilitychange nutup celah ini: begitu tab aktif lagi, paksa fetch ulang
// data utama biar nyamain balik ke DB terkini, gak nunggu realtime nyambung sendiri (kalaupun
// nyambung, ada window basi di antaranya).
// (4 Okt 2026, hemat lalu lintas) Ambil ulang data utama HANYA kalau perlu - lihat
// lib/statusRealtime.ts. Hook menandai status tiap channel realtime & ambil ulang sendiri begitu
// tersambung kembali setelah putus. Di sini:
// - tab aktif lagi: ambil ulang kalau tab tersembunyi >= 60 dtk ATAU ada channel tidak sehat
//   (alt-tab sebentar tidak lagi memicu ambil ulang 3 tabel penuh);
// - heartbeat 60 dtk: dilewati selama SEMUA channel sehat, kecuali jaring pengaman ambil ulang
//   penuh tiap 10 menit (event yang hilang walau koneksi tampak sehat). Channel tidak sehat
//   (putus/error/belum tersambung) -> tetap tiap 60 dtk persis seperti dulu.
// Dirty-tracking (window 15 dtk) & samakanReferensi tidak berubah.
const CHANNEL_DATA_UTAMA=["renhar","raw","wo"];
const JEDA_PENGAMAN_MS=10*60*1000;
const terakhirAmbilPenuhRef=useRef(Date.now());
const tersembunyiSejakRef=useRef<number|null>(null);
const ambilUlangDataUtama=()=>{
  terakhirAmbilPenuhRef.current=Date.now();
  refetchRenhar?.();
  refetchRaw?.();
  refetchWO?.();
};
useEffect(()=>{
  const onVisible=()=>{
    if(document.visibilityState!=="visible"){tersembunyiSejakRef.current=Date.now();return;}
    const lama=tersembunyiSejakRef.current;
    tersembunyiSejakRef.current=null;
    const lamaTersembunyi=lama==null||Date.now()-lama>=60000;
    if(lamaTersembunyi||!realtimeSemuaSehat(CHANNEL_DATA_UTAMA))ambilUlangDataUtama();
  };
  document.addEventListener("visibilitychange",onVisible);
  return ()=>document.removeEventListener("visibilitychange",onVisible);
// eslint-disable-next-line react-hooks/exhaustive-deps
},[refetchRenhar,refetchRaw,refetchWO]);

useEffect(()=>{
  const iv=setInterval(()=>{
    // Tab di background: lewati (begitu aktif lagi, handler visibilitychange di atas yang menilai).
    if(document.visibilityState!=="visible")return;
    const sehat=realtimeSemuaSehat(CHANNEL_DATA_UTAMA);
    if(sehat&&Date.now()-terakhirAmbilPenuhRef.current<JEDA_PENGAMAN_MS)return;
    ambilUlangDataUtama();
  },60000);
  return ()=>clearInterval(iv);
},[refetchRenhar,refetchRaw,refetchWO]);

// withRenharQueue - serialisasi SEMUA tulisan renhar per (raw_id+wp+tanggal), DIBAGI antara
// Rencana Harian & Raw Schedule (bukan masing2 punya queue sendiri) - keduanya bisa mounted
// BARENGAN (fitur "4 tab tetap mounted"), jadi kalau queue-nya terpisah per-komponen, klik
// Rilis di satu tab tetap bisa race sama Distribusi/Drag di tab lain, dua2nya insert row renhar
// baru buat kombinasi yang sama -> duplikat lagi. Fetch FRESH dari DB tepat sebelum tiap
// operasi (bukan baca dari state renhar yang bisa stale) + ORDER BY updated_at DESC supaya
// kalaupun (jarang) masih ada row dobel yang lolos, yang kepilih konsisten row PALING BARU.
// PENTING: queue ini cuma serialisasi DALAM SATU TAB/browser (renharOpQueueRef itu useRef,
// hidup di satu instance React) - gak bisa nyegah race ANTAR TAB/DEVICE/BROWSER yang beda,
// yang masing2 punya queue-nya sendiri. Buat itu ada UNIQUE constraint di level database
// (renhar_raw_wp_tanggal_unique) - kalau 2 sesi beda tetap kebetulan bareng2 insert row baru
// buat kombinasi yang sama, salah satu bakal ditolak DB (23505). fn() HARUS throw kalau
// createRenhar-nya gagal (bukan diem2 aja) biar retry di bawah ini kepicu - re-fetch bakal
// nemuin row yang barusan dibuat sesi lain itu, lanjut ke jalur update alih2 insert lagi.
// BUG FIX (8 Okt 2026, Rilis PP-04 Groundplate gagal terus): dulu `prev.then(...)` - begitu SATU
// operasi gagal (mis. koneksi putus sesaat), promise antrian key itu tertolak selamanya & SEMUA
// klik berikutnya utk raw+wp+tanggal yang sama ikut gagal TANPA mengirim request apa pun (dibuktikan
// di headless: klik ke-2 = 0 request) sampai halaman dimuat ulang. Sekarang kegagalan operasi
// sebelumnya ditelan KHUSUS utk urutan antrian (error-nya tetap dilempar ke pemanggil aslinya).
// Plus: error fetch fresh dulu diabaikan -> fn(null) = dikira "belum ada renhar" lalu mencoba
// insert baris baru. Sekarang dilempar (operasi dibatalkan dgn pesan jelas).
const renharOpQueueRef = useRef<Record<string,Promise<any>>>({});
const withRenharQueue = async (task:any, fn:(existingFresh:any)=>Promise<void>) => {
  const key = `${task.rawId}_${task.wp}_${task.tanggal}`;
  const prev = renharOpQueueRef.current[key] || Promise.resolve();
  const thisOp = prev.catch(() => {}).then(async () => {
    for(let attempt=0; attempt<4; attempt++){
      const { data, error } = await supabase.from("renhar").select("*")
        .eq("raw_id", task.rawId).eq("wp", task.wp).eq("tanggal", task.tanggal)
        .order("updated_at", { ascending: false, nullsFirst: false }).limit(1);
      if(error) throw Object.assign(new Error("Gagal membaca data rencana harian terbaru: "+error.message), { code: error.code });
      try{
        await fn(data?.[0] || null);
        return;
      }catch(err:any){
        if(err?.code==="23505"&&attempt<3)continue;
        throw err;
      }
    }
  });
  renharOpQueueRef.current[key] = thisOp;
  await thisOp;
};

const woSyncTimerRef = useRef<any>(null);
useEffect(() => {
  if (!woLoading) {
    if (woSyncTimerRef.current) clearTimeout(woSyncTimerRef.current);
    woSyncTimerRef.current = setTimeout(() => {
      // samakanReferensi (4 Okt 2026, performa): isi tetap persis woList/hasil merge di bawah,
      // bagian yang tidak berubah memakai objek lama -> tab yang tidak terdampak tidak render ulang.
      if(GLOBAL_DIRTY_PANEL_IDS.size===0){
        setWoData(prev=>samakanReferensi(prev,woList));
        return;
      }
      setWoData(prev=>{
        const prevPanelMap:Record<string,any>={};
        prev.forEach((wo:any)=>(wo.panels||[]).forEach((p:any)=>{prevPanelMap[String(p.id)]=p;}));
        return samakanReferensi(prev,woList.map((wo:any)=>({
          ...wo,
          panels:(wo.panels||[]).map((p:any)=>{
            if(GLOBAL_DIRTY_PANEL_IDS.has(String(p.id))&&prevPanelMap[String(p.id)]){
              return{...p,checklist:prevPanelMap[String(p.id)].checklist};
            }
            return p;
          }),
        })));
      });
    }, 1200);
  }
  return () => { if (woSyncTimerRef.current) clearTimeout(woSyncTimerRef.current); };
}, [woList, woLoading])

useEffect(() => {
  if (!pekerjaLoading) setPekerja(pekerjaList)
}, [pekerjaList, pekerjaLoading])

// renharListRef/rawListRef di-update SETIAP render (bukan cuma di dalam effect) - biar pas
// timer debounce di bawah akhirnya nembak, dia selalu baca renharList/rawList PALING BARU,
// bukan snapshot lama yang ke-capture closure dari effect run yang menjadwalkan timer itu.
// Ini nutup race: aksi lokal (misal drag WP di Raw Schedule) yang optimistically update
// rawData bisa ke-timpa balik ke versi lama kalau timer debounce nembak pakai closure basi.
const renharListRef = useRef(renharList);
renharListRef.current = renharList;
const rawListRef = useRef(rawList);
rawListRef.current = rawList;

const renharSyncTimerRef = useRef<any>(null);
useEffect(() => {
  if (!renharLoading) {
    if (renharSyncTimerRef.current) clearTimeout(renharSyncTimerRef.current);
    renharSyncTimerRef.current = setTimeout(() => {
      if(GLOBAL_DIRTY_RENHAR_IDS.size===0){
        setRenhar((prev:any[])=>samakanReferensi(prev,renharListRef.current));
        return;
      }
      // Row yang lagi dirty (baru aja ditulis lokal, misal abis klik Rilis) dipertahankan versi
      // lokalnya - JANGAN ketimpa snapshot renharList yang mungkin belum nyusul perubahannya.
      setRenhar((prev:any[])=>{
        const prevMap:Record<string,any>={};
        prev.forEach((r:any)=>{prevMap[String(r.id)]=r;});
        const merged=renharListRef.current.map((r:any)=>
          GLOBAL_DIRTY_RENHAR_IDS.has(String(r.id))&&prevMap[String(r.id)]?prevMap[String(r.id)]:r);
        // Row yang BARU DIBUAT (createRenhar - misal task yang belum pernah punya row renhar
        // sebelumnya, klik Rilis pertama kali) belum tentu udah nongol di renharListRef.current
        // kalau echo realtime INSERT-nya belum nyampe - .map() di atas cuma iterasi row yang
        // ADA di situ, jadi row baru yang dirty bisa ke-skip total (hilang dari tampilan padahal
        // udah benar tersimpan di DB). Tambahin balik row dirty yang belum muncul di fresh list.
        const freshIds=new Set(renharListRef.current.map((r:any)=>String(r.id)));
        prev.forEach((r:any)=>{
          if(GLOBAL_DIRTY_RENHAR_IDS.has(String(r.id))&&!freshIds.has(String(r.id)))merged.push(r);
        });
        return samakanReferensi(prev,merged);
      });
    }, 1200);
  }
  return () => { if (renharSyncTimerRef.current) clearTimeout(renharSyncTimerRef.current); };
}, [renharList, renharLoading])

const rawSyncTimerRef = useRef<any>(null);
useEffect(() => {
  if (!rawLoading) {
    if (rawSyncTimerRef.current) clearTimeout(rawSyncTimerRef.current);
    rawSyncTimerRef.current = setTimeout(() => {
      if(GLOBAL_DIRTY_RAW_IDS.size===0){
        setRawData((prev:any[])=>samakanReferensi(prev,rawListRef.current));
        return;
      }
      setRawData((prev:any[])=>{
        const prevMap:Record<string,any>={};
        prev.forEach((r:any)=>{prevMap[String(r.id)]=r;});
        const merged=rawListRef.current.map((r:any)=>
          GLOBAL_DIRTY_RAW_IDS.has(String(r.id))&&prevMap[String(r.id)]?prevMap[String(r.id)]:r);
        // Sama kayak merge renhar di atas - row raw_schedule yang baru dibuat lokal (createRaw)
        // bisa belum nongol di rawListRef.current kalau echo realtime-nya belum nyampe. Tambahin
        // balik row dirty yang belum muncul di fresh list biar gak ilang dari tampilan.
        const freshIds=new Set(rawListRef.current.map((r:any)=>String(r.id)));
        prev.forEach((r:any)=>{
          if(GLOBAL_DIRTY_RAW_IDS.has(String(r.id))&&!freshIds.has(String(r.id)))merged.push(r);
        });
        return samakanReferensi(prev,merged);
      });
    }, 1200);
  }
  return () => { if (rawSyncTimerRef.current) clearTimeout(rawSyncTimerRef.current); };
}, [rawList, rawLoading])

// PERFORMA (4 Okt 2026): dulu rawData.filter(...woData.some...) ditulis langsung di JSX 3 tab
// (Raw Schedule/Outstanding/Rencana Harian) -> array BARU tiap App render, O(raw x WO). Sekarang
// dihitung sekali; hanya dihitung ulang kalau rawData atau DAFTAR id WO berubah. Isi sama persis
// (baris raw yang wo_id-nya ada di woData).
const woIdKey=useMemo(()=>woData.map((w:any)=>w.id).join(","),[woData]);
const rawDataWoAktif=useMemo(()=>{
  const ids=new Set(woData.map((w:any)=>w.id));
  return rawData.filter((r:any)=>ids.has(r.wo_id));
// eslint-disable-next-line react-hooks/exhaustive-deps
},[rawData,woIdKey]);

// (14 Nov 2026, logo JRENG Tahap 4) halaman "Masuk ke Aplikasi" (LandingPage) diganti animasi masuk otomatis di
// main.tsx (AnimasiMasuk, lapisan di atas aplikasi). page "landing" kini = belum masuk -> langsung ke Login di bawah.
  if(!user)return <Login sessionMismatchNotice={sessionMismatch?"Sesi login di perangkat/tab ini sudah digantikan oleh login lain. Silakan login ulang untuk melanjutkan.":undefined} onLogin={u=>{
    setSessionMismatch(false);
    setUser(u);
    setPage("app");
    // Engineering cuma punya 1 menu (WO Digital) - langsung arahkan ke situ, gak lewat
    // "redirect" (yang default-nya ke dashboard, menu yang gak ada di sidebar Engineering).
    setTab(ROLE_TERBATAS[u.divisi]?.awal||"redirect");
  }}/>;

  const isOp=OPERATOR_ROLES.includes(user?.divisi);

  // Apply dark mode langsung tanpa useEffect
  localStorage.setItem("vista_dark_mode", String(darkMode));
  document.documentElement.setAttribute("data-theme", darkMode?"dark":"light");
  document.documentElement.setAttribute("data-gaya", gaya);
  // Redirect operator ke vista-pekerja
  if(isOp) return(
    <div style={{minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",background:"#f1f5f9",padding:20}}>
      <style>{GCss}</style>
      <div style={{background:"#fff",borderRadius:20,padding:"40px 48px",textAlign:"center",boxShadow:"0 4px 24px #00000012",maxWidth:420,width:"100%"}}>
        <div style={{fontSize:48,marginBottom:16}}>⚡</div>
        <div style={{fontWeight:900,fontSize:22,color:"#1e293b",marginBottom:8}}>Halo, {user.name||user.nama}!</div>
        <div style={{fontSize:14,color:"#64748b",marginBottom:24,lineHeight:1.6}}>
          Sebagai <strong>{DIVISI_CONFIG[user.divisi]?.label}</strong>, gunakan aplikasi <strong>Vista Pekerja</strong> untuk mengakses jadwal dan update progress kerja kamu.
        </div>
        <a href="https://vista-pekerja.vercel.app" target="_blank" rel="noopener noreferrer"
          style={{display:"inline-flex",alignItems:"center",gap:10,background:"#1d4ed8",color:"#fff",
            fontWeight:800,fontSize:15,padding:"14px 32px",borderRadius:12,textDecoration:"none",
            boxShadow:"0 4px 14px #2563eb33",marginBottom:16}}>
          Buka Vista Pekerja →
        </a>
        <div style={{marginTop:16}}>
          <button onClick={()=>{setUser(null);setPage("landing");localStorage.removeItem("vista_admin_session");sessionStorage.removeItem("vista_admin_tab_session_id");}}
            style={{background:"none",border:"1px solid #e2e8f0",color:"#94a3b8",borderRadius:8,
              padding:"8px 20px",cursor:"pointer",fontSize:13,fontWeight:600}}>
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
  const cfg=DIVISI_CONFIG[user.divisi];
  const isEngineering=user.divisi==="engineering";
  const isHrga=user.divisi==="hrga";
  const canWO=["admin"].includes(user.divisi);
  const canRaw=["admin"].includes(user.divisi);

  const canPekerja=["admin"].includes(user.divisi);

  const canKendala=["admin"].includes(user.divisi);

  const canRencana=["admin"].includes(user.divisi);



  // Role Engineering (31 Agu 2026) - login sama kayak Admin (akun individual, admins.divisi),
  // tapi sidebar-nya SENGAJA array baru terpisah (bukan SIDEBAR_MENUS admin yang di-hide
  // item-per-item) - cuma 1 menu: WO Digital, tempat mereka upload gambar teknik. Admin
  // tetap lihat WO Digital juga (buat VIEW/download), cuma tombol Upload-nya yang disembunyikan
  // di WoDigitalTab sendiri lewat prop `user` (canUpload=divisi==="engineering").
  //
  // REVISI (4 Sep 2026) - dua tambahan: (1) "WO Digital" dapat sub-item "Arsip" - reuse tab id
  // "arsip" yang SAMA PERSIS dipakai admin (ArsipTab.tsx, komponen di-share apa adanya, gak ada
  // duplikat), toggle Aktif/Arsip lama di WoDigitalTab sendiri sudah dihapus, digantikan ini.
  // (2) Grup "Report Produksi" (Quality Center/MOM FAT/Proyek Luar) - Engineering sekarang dapat
  // akses sama persis kayak admin (request eksplisit, bukan cuma Quality Center).
  const SIDEBAR_MENUS=isHrga?[
    {group:"SYSTEM",items:[
      {id:"inventaris",label:"Inventaris & Maintenance",icon:"ti ti-tool",badge:maintenanceAlertError?"!":maintenanceOverdueCount>0?maintenanceOverdueCount:null},
    ]},
  ]:isEngineering?[
    {group:"PRODUKSI",items:[
      {id:"wodigital",label:"Manajemen WO",icon:"ti ti-file-type-pdf",navigable:true,children:[
        {id:"arsip",label:"Arsip",icon:"ti ti-archive"},
      ]},
      {id:"report_produksi",label:"Report Produksi",icon:"ti ti-report",children:[
        {id:"tracking_report",label:"Quality Center",icon:"ti ti-list-search"},
        {id:"momfat",label:"MOM FAT",icon:"ti ti-file-text"},
        {id:"proyekluar",label:"Proyek Luar",icon:"ti ti-building-factory-2"},
      ]},
    ]},
  ]:[
    {group:"MONITORING",items:[
      {id:"dashboard",label:"Dashboard",icon:"ti ti-layout-dashboard"},
      {id:"ai_assistant",label:"AI Assistant",icon:"ti ti-sparkles"},
      {id:"summary",label:"Summary Progress",icon:"ti ti-chart-bar"},
      {id:"taskmonitoring",label:"Task Monitoring",icon:"ti ti-list-check"},
      {id:"detail",label:"Detail Progress",icon:"ti ti-zoom-in"},
      {id:"stok",label:"Stok Komponen",icon:"ti ti-package"},
      // Report Produksi (30 Agu 2026) - accordion gabungan Quality Center + MOM FAT + Proyek
      // Luar. Visibility PER CHILD (bukan seragam per-parent) sengaja dipertahankan sama
      // persis kayak sebelum digabung: Quality Center selalu tampil ke semua user, MOM FAT &
      // Proyek Luar tetap admin-only (dulu ada di dalam blok ["admin"].includes(user?.divisi)
      // di grup SYSTEM) - biar gak ada regresi hak akses cuma gara-gara direstruktur.
      {id:"report_produksi",label:"Report Produksi",icon:"ti ti-report",children:[
        {id:"tracking_report",label:"Quality Center",icon:"ti ti-list-search"},
        ...(["admin"].includes(user?.divisi)?[
          {id:"momfat",label:"MOM FAT",icon:"ti ti-file-text"},
          {id:"proyekluar",label:"Proyek Luar",icon:"ti ti-building-factory-2",badge:pantauPL.jumlahPerluDilihat>0?pantauPL.jumlahPerluDilihat:null},
        ]:[]),
      ]},
    ]},
    {group:"PRODUKSI",items:[
      // PENUKARAN (28 Okt 2026): "raw" = tampilan per WP (RawScheduleAccordion); tampilan lama tetap ada sbg cadangan "raw_lama".
      ...(canRaw?[{id:"raw",label:"Raw Schedule",icon:"ti ti-calendar-event"}]:[]),
      ...(canRaw?[{id:"raw_lama",label:"Raw Schedule (lama)",icon:"ti ti-history"}]:[]),
      ...(canRaw?[{id:"outstanding",label:"Outstanding",icon:"ti ti-list-details"}]:[]),
      ...(canRencana?[{id:"rencana",label:"Rencana Harian",icon:"ti ti-clipboard-list"}]:[]),
      // Kendala produksi (23 Okt 2026) - dipindah dari grup SYSTEM ke dekat Rencana Harian/Outstanding; badge = belum teratasi.
      ...(canKendala?[{id:"kendala",label:"Kendala dan Catatan",icon:"ti ti-alert-triangle",badge:galatKendala?"!":kendalaTerbuka.length>0?kendalaTerbuka.length:null}]:[]),
      // Laporan Outstanding (23 Okt 2026) - teks WhatsApp harian planner; beda dari menu "Outstanding" (alat atur jadwal).
      ...(canKendala?[{id:"laporan_outstanding",label:"Laporan Outstanding",icon:"ti ti-report-analytics"}]:[]),
      // badge = WO aktif berstatus BARU/REVISI utk admin ini (23 Okt 2026, lib/woDilihat)
      ...(canWO?[{id:"wo",label:"Manajemen WO",icon:"ti ti-file-description",badge:(()=>{const n=woData.filter((w:any)=>statusWo(w,woDilihat.get(Number(w.id)))).length;return n>0?n:null;})()}]:[]),
      ...(canWO?[{id:"arsip",label:"Arsip",icon:"ti ti-archive"}]:[]),
      // "WO Digital" DIHAPUS dari sidebar Admin (REVISI 4 Sep 2026) - digantikan section
      // "Gambar WO" langsung di form Edit WO Manajemen WO (viewer-only, reuse
      // useWoDigitalDocs.ts). Tab id "wodigital" TETAP dirender di App.tsx (line ~950) -
      // Engineering (SIDEBAR_MENUS terpisah, line ~515) masih akses penuh, cuma sidebar
      // Admin yang gak nunjukkin nav item ke sana lagi.
    ]},
    {group:"SYSTEM",items:[
      ...(["admin"].includes(user?.divisi)?[
        {id:"permintaan_admin",label:"Permintaan Barang",icon:"ti ti-clipboard-check",badge:pendingPermintaanError?"!":pendingPermintaanCount>0?pendingPermintaanCount:null},
        {id:"tracking",label:"Tracking Pekerja",icon:"ti ti-chart-line"},
        {id:"activity",label:"Activity Log",icon:"ti ti-list-details"},
        {id:"inventaris",label:"Inventaris & Maintenance",icon:"ti ti-tool",badge:maintenanceAlertError?"!":maintenanceOverdueCount>0?maintenanceOverdueCount:null},
        {id:"masteruser",label:"Database",icon:"ti ti-settings"},
      ]:[]),
    ]},
  ];

  const alerts=woData.filter(w=>woOverall(w)<100&&(isDelayed(w.target)||isUrgent(w.target))).length;
  // Data notifikasi lengkap
  const notifItems=woData.filter(w=>woOverall(w)<100&&(isDelayed(w.target)||isUrgent(w.target)))
    .map(w=>({
      id:w.id,
      wo:w.wo,
      proyek:w.proyek,
      target:w.target,
      pct:woOverall(w),
      isDelayed:isDelayed(w.target),
      isUrgent:isUrgent(w.target),
      daysLeft:daysUntil(w.target),
    }))
    .sort((a,b)=>a.daysLeft-b.daysLeft);

  // Kendala belum selesai
  const kendalaNotif=kendalaTerbuka.slice(0,5); // terbaru dulu (urut id menurun)
  const allNavItemsFlat=SIDEBAR_MENUS.flatMap(g=>g.items).flatMap((i:any)=>i.children?i.children:[i]);
  const activeLabel=allNavItemsFlat.find((i:any)=>i.id===tab)?.label||"Dashboard";

  const showTooltip=(e:any,label:string)=>{
    if(!sbCiut)return;
    let tip=document.getElementById("erp-tip") as HTMLElement;
    if(!tip){tip=document.createElement("div");tip.id="erp-tip";tip.className="erp-tooltip-el";document.body.appendChild(tip);}
    const r=e.currentTarget.getBoundingClientRect();
    tip.textContent=label;tip.style.display="block";
    tip.style.top=(r.top+r.height/2)+"px";tip.style.left="58px";
  };
  const hideTooltip=()=>{const tip=document.getElementById("erp-tip");if(tip)(tip as HTMLElement).style.display="none";};

  return(
    <>
      <style>{GCss}</style>
      <style>{CSS_MOBILE}</style>
      <style>{CSS_GAYA_KLASIK}</style>
      {/* T9-P (P3): lembar gaya Kaca dipasang HANYA saat Kaca - di Klasik browser tidak menguji aturan Kaca sama sekali.
          data-gaya diubah saat render (di atas) & <style> ikut commit yang sama -> tanpa kedip saat ganti gaya. */}
      {gaya==="kaca"&&<style>{CSS_KACA_BIRU}</style>}
      {/* jaring atribut mode gelap Kaca: dipasang HANYA saat Kaca + gelap (Klasik/Kaca terang: biaya hitung gaya 0) */}
      {gaya==="kaca"&&darkMode&&<style>{CSS_KACA_GELAP_ISI}</style>}
      {(hasNewVersion||hasDateRolled)&&(
        <div style={{position:"fixed",top:0,left:0,right:0,zIndex:10000,background:"#1e293b",color:"#fff",
          display:"flex",alignItems:"center",justifyContent:"center",gap:12,padding:"8px 16px",fontSize:12.5}}>
          <span>{hasNewVersion?"🔄 Ada versi baru aplikasi ini - halaman kamu masih pakai versi lama, muat ulang biar gak kejadian bug lama muncul lagi.":"📅 Tanggal sudah berganti ke hari baru - halaman ini dibuka dari kemarin, muat ulang biar fitur bertanggal (deadline, riwayat progress) pakai tanggal yang benar."}</span>
          <button onClick={()=>window.location.reload()}
            style={{padding:"5px 14px",borderRadius:7,border:"none",background:"#fff",color:"#1e293b",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit",flexShrink:0}}>
            Muat Ulang
          </button>
        </div>
      )}
      <WoEngineeringBanner akun={user?.username&&!isHrga?`teknik:${user.username}`:null} topOffset={(hasNewVersion||hasDateRolled)?40:0}/>
      {/* Toast sesi Produksi Stok baru (2 Okt 2026) - KHUSUS divisi admin (yg bisa buka Database >
          Stok), "Lihat" -> tab Database > Stok > Produksi Stok, panel sesi aktif di-scroll ke layar. */}
      {user?.divisi==="admin"&&<SesiProduksiStokToast onLihat={()=>{setTab("masteruser");mintaBukaSesiProduksiStok();}}/>}
      {toastDikecualikan&&(
        <div role="status" aria-live="polite" style={{position:"fixed",bottom:24,left:"50%",transform:"translateX(-50%)",zIndex:9999,
          background:"#1e293b",color:"#fff",padding:"10px 20px",borderRadius:10,fontSize:13,fontWeight:600,width:"max-content",maxWidth:"calc(100% - 32px)",boxSizing:"border-box",
          boxShadow:"0 8px 24px #00000040",pointerEvents:"none"}}>
          {toastDikecualikan}
        </div>
      )}
      {ctxMenu&&(
        <div
          onClick={(e:any)=>e.stopPropagation()}
          style={{
            position:"fixed",top:ctxMenu.y,left:ctxMenu.x,background:"#fff",
            border:"1px solid #e2e8f0",borderRadius:8,boxShadow:"0 8px 24px #00000022",
            zIndex:9999,minWidth:220,padding:6,fontSize:13,fontFamily:"inherit"
          }}>
          <div style={{padding:"6px 10px",fontSize:10,fontWeight:700,color:"#94a3b8",textTransform:"uppercase" as const,letterSpacing:.4}}>Navigasi & Tampilan</div>
          <button onClick={()=>{window.location.reload();setCtxMenu(null);}}
            style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left" as const,padding:"8px 10px",border:"none",background:"none",cursor:"pointer",borderRadius:6,color:"#1e293b",fontFamily:"inherit",fontSize:13}}
            onMouseEnter={(e:any)=>e.currentTarget.style.background="#f1f5f9"}
            onMouseLeave={(e:any)=>e.currentTarget.style.background="none"}>
            <span>🔄</span><span>Refresh Data</span>
          </button>
          <button onClick={()=>{window.location.reload();setCtxMenu(null);}}
            style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left" as const,padding:"8px 10px",border:"none",background:"none",cursor:"pointer",borderRadius:6,color:"#1e293b",fontFamily:"inherit",fontSize:13}}
            onMouseEnter={(e:any)=>e.currentTarget.style.background="#f1f5f9"}
            onMouseLeave={(e:any)=>e.currentTarget.style.background="none"}>
            <span>↻</span><span>Reload Halaman</span>
          </button>
          <div style={{height:1,background:"#f1f5f9",margin:"4px 0"}}/>
          <div style={{padding:"6px 10px",fontSize:10,fontWeight:700,color:"#94a3b8",textTransform:"uppercase" as const,letterSpacing:.4}}>Tab & Window</div>
          <button onClick={()=>{window.open(window.location.href,"_blank");setCtxMenu(null);}}
            style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left" as const,padding:"8px 10px",border:"none",background:"none",cursor:"pointer",borderRadius:6,color:"#1e293b",fontFamily:"inherit",fontSize:13}}
            onMouseEnter={(e:any)=>e.currentTarget.style.background="#f1f5f9"}
            onMouseLeave={(e:any)=>e.currentTarget.style.background="none"}>
            <span>⧉</span><span>Buka di Tab Baru</span>
          </button>
          <button onClick={()=>{navigator.clipboard.writeText(window.location.href);alert("Tautan disalin ke clipboard");setCtxMenu(null);}}
            style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left" as const,padding:"8px 10px",border:"none",background:"none",cursor:"pointer",borderRadius:6,color:"#1e293b",fontFamily:"inherit",fontSize:13}}
            onMouseEnter={(e:any)=>e.currentTarget.style.background="#f1f5f9"}
            onMouseLeave={(e:any)=>e.currentTarget.style.background="none"}>
            <span>📋</span><span>Salin Tautan Halaman</span>
          </button>
          <div style={{height:1,background:"#f1f5f9",margin:"4px 0"}}/>
          <div style={{padding:"6px 10px",fontSize:10,fontWeight:700,color:"#94a3b8",textTransform:"uppercase" as const,letterSpacing:.4}}>Bantuan</div>
          <button onClick={()=>{setShowShortcutModal(true);setCtxMenu(null);}}
            style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left" as const,padding:"8px 10px",border:"none",background:"none",cursor:"pointer",borderRadius:6,color:"#1e293b",fontFamily:"inherit",fontSize:13}}
            onMouseEnter={(e:any)=>e.currentTarget.style.background="#f1f5f9"}
            onMouseLeave={(e:any)=>e.currentTarget.style.background="none"}>
            <span>⌨️</span><span>Pintasan Keyboard</span>
          </button>
          <button onClick={()=>{setShowAboutModal(true);setCtxMenu(null);}}
            style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left" as const,padding:"8px 10px",border:"none",background:"none",cursor:"pointer",borderRadius:6,color:"#1e293b",fontFamily:"inherit",fontSize:13}}
            onMouseEnter={(e:any)=>e.currentTarget.style.background="#f1f5f9"}
            onMouseLeave={(e:any)=>e.currentTarget.style.background="none"}>
            <span>ℹ️</span><span>Tentang Vista Teknik</span>
          </button>
        </div>
      )}
      {showShortcutModal&&(
        <div onClick={()=>setShowShortcutModal(false)}
          style={{position:"fixed",inset:0,background:"#00000050",zIndex:9998,display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div onClick={(e:any)=>e.stopPropagation()}
            style={{background:"#fff",borderRadius:12,padding:24,width:360,boxShadow:"0 12px 32px #00000033"}}>
            <div style={{fontWeight:700,fontSize:15,color:"#1e293b",marginBottom:16}}>⌨️ Pintasan Keyboard</div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderBottom:"1px solid #f1f5f9"}}>
              <span style={{fontSize:13,color:"#64748b"}}>Cari work order, panel...</span>
              <span style={{background:"#f1f5f9",borderRadius:6,padding:"3px 8px",fontSize:11,fontWeight:700,color:"#475569",fontFamily:"monospace"}}>Ctrl+K</span>
            </div>
            <button onClick={()=>setShowShortcutModal(false)}
              style={{marginTop:16,width:"100%",padding:"8px",borderRadius:7,border:"none",background:"#1d4ed8",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
              Tutup
            </button>
          </div>
        </div>
      )}
      {showAboutModal&&(
        <div onClick={()=>setShowAboutModal(false)}
          style={{position:"fixed",inset:0,background:"#00000050",zIndex:9998,display:"flex",alignItems:"center",justifyContent:"center"}}>
          <div onClick={(e:any)=>e.stopPropagation()}
            style={{background:"#fff",borderRadius:12,padding:24,width:360,textAlign:"center" as const,boxShadow:"0 12px 32px #00000033"}}>
            <div className="erp-logo" style={{margin:"0 auto 12px",width:48,height:48,fontSize:22}}>V</div>
            <div style={{fontWeight:700,fontSize:16,color:"#1e293b"}}>Vista Teknik</div>
            <div style={{fontSize:12,color:"#94a3b8",marginTop:2}}>Electrical Switchboard Manufacturing</div>
            <div style={{fontSize:12,color:"#64748b",marginTop:12}}>Versi 1.0 — 25 Juni 2026</div>
            <button onClick={()=>setShowAboutModal(false)}
              style={{marginTop:16,width:"100%",padding:"8px",borderRadius:7,border:"none",background:"#1d4ed8",color:"#fff",fontSize:13,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
              Tutup
            </button>
          </div>
        </div>
      )}
        <div className="erp-wrap">
          {laciBuka&&<div className="erp-laci-latar" onClick={()=>setLaciUntukTab(null)}/>}
          <div className={"erp-sb"+(sbCiut?" col":"")+(laciBuka?" buka":"")}>
            <div className="erp-sb-head">
              {sbCiut?(
                <img src={LOGO_JRENG_HEADER} alt={ALT_LOGO_JRENG} className="erp-sb-jreng ciut" width={42} height={42}/>
              ):(
                <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
                  <img src={LOGO_JRENG_HEADER} alt={ALT_LOGO_JRENG} className="erp-sb-jreng" width={62} height={62}/>
                  <span style={{fontSize:9,fontWeight:600,color:"#93c5fd",letterSpacing:1.5,textTransform:"uppercase",lineHeight:1}}>ERP Manufacture</span>
                </div>
              )}
            </div>
            <div className="erp-nav">
              {SIDEBAR_MENUS.map(group=>(
                <div key={group.group}>
                  <div className="erp-nav-grp">{group.group}</div>
                  {group.items.map((item:any)=>item.children?(
                    <div key={item.id}>
                      <button
                        className={"erp-nav-item"+((tab===item.id||item.children.some((c:any)=>c.id===tab))&&!expandedNav[item.id]?" active":"")}
                        onClick={()=>{
                          setExpandedNav(prev=>({...prev,[item.id]:!prev[item.id]}));
                          // item.navigable (REVISI 4 Sep 2026, WO Digital > Arsip) - parent yang
                          // JUGA punya tab sendiri (beda dari Report Produksi yang parent-nya
                          // murni header pengelompokan, gak navigable). Klik = expand DAN pindah
                          // tab sekaligus.
                          if(item.navigable)setTab(item.id);
                        }}
                        onMouseEnter={(e:any)=>showTooltip(e,item.label)}
                        onMouseLeave={hideTooltip}>
                        <i className={item.icon} style={{fontSize:18,flexShrink:0,width:20,display:"flex",alignItems:"center",justifyContent:"center",lineHeight:1}}/>
                        <span className="erp-nav-label">{item.label}</span>
                        {!expandedNav[item.id]&&(()=>{const n=item.children.reduce((t:number,c:any)=>t+(typeof c.badge==="number"?c.badge:0),0);return n>0?<span className="erp-nav-badge">{n}</span>:null;})()}
                        <i className={"ti "+(expandedNav[item.id]?"ti-chevron-up":"ti-chevron-down")} style={{fontSize:13,flexShrink:0,marginLeft:"auto"}}/>
                      </button>
                      {expandedNav[item.id]&&!sbCiut&&item.children.map((child:any)=>(
                        <button key={child.id}
                          className={"erp-nav-item erp-nav-sub"+(tab===child.id?" active":"")}
                          onClick={()=>{setTab(child.id);setLaciUntukTab(null);}}
                          onMouseEnter={(e:any)=>showTooltip(e,child.label)}
                          onMouseLeave={hideTooltip}>
                          <i className={child.icon} style={{fontSize:16,flexShrink:0,width:20,display:"flex",alignItems:"center",justifyContent:"center",lineHeight:1}}/>
                          <span className="erp-nav-label">{child.label}</span>
                          {child.badge&&<span className="erp-nav-badge">{child.badge}</span>}
                        </button>
                      ))}
                    </div>
                  ):(
                    <button key={item.id}
                      className={"erp-nav-item"+(tab===item.id?" active":"")}
                      onClick={()=>{setTab(item.id);setLaciUntukTab(null);}}
                      onMouseEnter={(e:any)=>showTooltip(e,item.label)}
                      onMouseLeave={hideTooltip}>
                      <i className={item.icon} style={{fontSize:18,flexShrink:0,width:20,display:"flex",alignItems:"center",justifyContent:"center",lineHeight:1}}/>
                      <span className="erp-nav-label">{item.label}</span>
                      {item.badge&&<span className="erp-nav-badge">{item.badge}</span>}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="erp-sb-foot">
              <div className="erp-foot-av">{(user?.name||user?.nama||"A").slice(0,2).toUpperCase()}</div>
              <div className="erp-foot-info">
                <div className="erp-foot-name">{user?.name||user?.nama}</div>
                <div className="erp-foot-role">{cfg?.label||"Admin"}</div>
              </div>
              {!sbCiut&&<button onClick={()=>{setUser(null);setPage("landing");localStorage.removeItem("vista_admin_session");sessionStorage.removeItem("vista_admin_tab_session_id");}} style={{background:"none",border:"none",cursor:"pointer",color:"#94a3b8",flexShrink:0,padding:2,display:"flex",alignItems:"center",justifyContent:"center"}} title="Keluar"><i className="ti ti-logout" style={{fontSize:16}}/></button>}
            </div>
          </div>
          <div className="erp-main">
            {!isHrga&&<GlobalSearch show={showSearch} onClose={()=>setShowSearch(false)}
            query={searchQuery} setQuery={setSearchQuery}
            woData={woData} pekerja={pekerja} setTab={setTab}/>}
          <div className="erp-topbar">
              <button className="erp-toggle" onClick={()=>modeMobile?setLaciUntukTab(laciBuka?null:tab):setSidebarCollapsed((p:boolean)=>!p)}
                aria-label={modeMobile?(laciBuka?"Tutup menu":"Buka menu"):undefined}>
                {modeMobile?"☰":sidebarCollapsed?"▶":"◀"}
              </button>
              {!isHrga&&<input className="erp-search" placeholder="Cari work order, panel..." readOnly onClick={()=>setShowSearch(true)} style={{cursor:"pointer"}} onFocus={()=>setShowSearch(true)}/>}
              <div className="erp-topbar-right">
                {/* Refresh global */}
                <button onClick={()=>window.location.reload()}
                  title="Hard refresh (muat ulang halaman)"
                  style={{width:26,height:26,border:"1px solid var(--border-color,#e5e8ed)",
                    borderRadius:5,background:"var(--bg-secondary,#f8f9fb)",
                    display:"flex",alignItems:"center",justifyContent:"center",
                    cursor:"pointer",color:"var(--text-secondary,#64748b)"}}>
                  <i className="ti ti-refresh" style={{fontSize:13,display:"inline-block"}}/>
                </button>

                {/* Toggle push notification (5 Sep 2026) - status live dari Push API browser,
                    disembunyikan total kalau browser gak dukung sama sekali. Kalau diblokir user
                    di setting browser (denied) - BUG FIX 5 Sep 2026: tombol TETAP bisa di-tap
                    (dulu disabled HTML-native, penjelasannya cuma nyampe lewat title/tooltip yang
                    gak pernah kelihatan di tablet/layar sentuh) - togglePush() sendiri yang
                    nampilin alert penjelasan begitu di-tap, biar user tablet juga kebagian info,
                    bukan cuma diem liat ikon abu-abu tanpa tahu kenapa. Style tetap dibikin
                    keliatan "gak aktif" (opacity/cursor) buat sinyal visual. */}
                {pushStatus!=="unsupported"&&(
                  <button onClick={togglePush} disabled={pushLoading||pushStatus==="checking"}
                    title={pushStatus==="denied"?"Notifikasi diblokir di setting browser - tap buat lihat cara benerin":pushStatus==="active"?"Notifikasi Push Aktif (klik untuk nonaktifkan)":"Notifikasi Push Nonaktif (klik untuk aktifkan)"}
                    style={{width:26,height:26,border:`1px solid ${pushStatus==="active"?"#16a34a":"var(--border-color,#e5e8ed)"}`,
                      borderRadius:5,background:pushStatus==="active"?"#f0fdf4":"var(--bg-secondary,#f8f9fb)",
                      display:"flex",alignItems:"center",justifyContent:"center",
                      cursor:pushStatus==="denied"?"not-allowed":"pointer",
                      color:pushStatus==="active"?"#16a34a":"var(--text-secondary,#64748b)",
                      opacity:pushStatus==="denied"?0.6:1}}>
                    <i className={pushStatus==="active"?"ti ti-bell-ringing":"ti ti-bell-off"} style={{fontSize:13}}/>
                  </button>
                )}

                {/* Dark mode toggle */}
                {/* Tombol tampilan mobile (12 Nov 2026, T0): Otomatis -> Mobile -> Desktop, disimpan per perangkat. */}
                <button onClick={()=>{setLaciUntukTab(null);modeTampilan.gantiPilihan();}}
                  title={teksTombolTampilan(modeTampilan.pilihan,modeMobile)} aria-label={teksTombolTampilan(modeTampilan.pilihan,modeMobile)}
                  aria-pressed={modeTampilan.pilihan==="otomatis"?"mixed":modeMobile}
                  style={{width:26,height:26,border:`1px solid ${modeTampilan.pilihan==="otomatis"?"var(--border-color,#e5e8ed)":"#2563eb"}`,borderRadius:5,
                    background:modeTampilan.pilihan==="otomatis"?"var(--bg-tertiary,#f8f9fb)":"#eff6ff",color:modeTampilan.pilihan==="otomatis"?"var(--text-secondary,#6b7280)":"#2563eb",
                    display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",position:"relative",padding:0}}>
                  <i className={modeTampilan.pilihan==="desktop"?"ti ti-device-desktop":"ti ti-device-mobile"} style={{fontSize:13}}/>
                  {modeTampilan.pilihan==="otomatis"&&<span style={{position:"absolute",bottom:-2,right:-1,fontSize:9,fontWeight:800,lineHeight:1}}>A</span>}
                </button>
                {/* Gaya tampilan (15 Des 2026, T1): Klasik <-> Kaca biru, disimpan per browser. */}
                <button className="vkb-gaya" onClick={()=>{const b:GayaTampilan=gaya==="kaca"?"klasik":"kaca";simpanGaya(b);setGaya(b);}}
                  title={gaya==="kaca"?"Gaya: Kaca biru (klik untuk Klasik)":"Gaya: Klasik (klik untuk Kaca biru)"}
                  aria-label="Gaya Kaca biru"
                  aria-pressed={gaya==="kaca"}
                  style={{width:26,height:26,border:`1px solid ${gaya==="kaca"?"#2563eb":"var(--border-color,#e5e8ed)"}`,borderRadius:5,
                    background:gaya==="kaca"?"#eff6ff":"var(--bg-secondary,#f8f9fb)",color:gaya==="kaca"?"#2563eb":"var(--text-secondary,#64748b)",
                    display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",padding:0}}>
                  <i className="ti ti-palette" style={{fontSize:13}}/>
                </button>
                <button onClick={()=>setDarkMode(p=>!p)}
                  title={darkMode?"Light Mode":"Dark Mode"}
                  style={{width:26,height:26,border:"1px solid var(--border-color,#e5e8ed)",
                    borderRadius:5,background:"var(--bg-secondary,#f8f9fb)",
                    display:"flex",alignItems:"center",justifyContent:"center",
                    cursor:"pointer",color:"var(--text-secondary,#64748b)"}}>
                  <i className={darkMode?"ti ti-sun":"ti ti-moon"} style={{fontSize:13}}/>
                </button>

                {!isHrga&&<div style={{position:"relative"}}>
                  <div className="erp-bell" onClick={()=>setShowNotif(p=>!p)}
                    style={{cursor:"pointer",position:"relative"}}>
                    <i className="ti ti-bell" style={{fontSize:14}}/>
                    {(alerts>0||kendalaNotif.length>0||notifQcGagal.length>0)&&(
                      <div className="erp-bell-dot" style={{top:2,right:2}}/>
                    )}
                  </div>
                  {showNotif&&(
                    <div className="erp-notif-pop" style={{position:"absolute",top:34,right:0,width:320,background:"#fff",
                      borderRadius:12,boxShadow:"0 8px 32px #00000018",border:"1px solid #e2e8f0",
                      zIndex:999,overflow:"hidden"}}>
                      {/* Header */}
                      <div style={{padding:"12px 16px",borderBottom:"1px solid #f1f5f9",display:"flex",
                        justifyContent:"space-between",alignItems:"center"}}>
                        <span style={{fontWeight:700,fontSize:13,color:"#1e293b"}}>Notifikasi</span>
                        <div style={{display:"flex",gap:8,alignItems:"center"}}>
                          {(alerts+kendalaNotif.length)>0&&(
                            <span style={{background:"#dc2626",color:"#fff",borderRadius:20,
                              padding:"1px 8px",fontSize:10,fontWeight:700}}>
                              {alerts+kendalaNotif.length}
                            </span>
                          )}
                          <button onClick={()=>setShowNotif(false)}
                            style={{background:"none",border:"none",cursor:"pointer",color:"#94a3b8",fontSize:14}}>✕</button>
                        </div>
                      </div>
                      {/* Notif list */}
                      <div style={{maxHeight:360,overflowY:"auto" as const}}>
                        {notifItems.length===0&&kendalaNotif.length===0&&notifQcGagal.length===0?(
                          <div style={{padding:"32px",textAlign:"center",color:"#94a3b8",fontSize:12}}>
                            <div style={{fontSize:24,marginBottom:8}}>✅</div>
                            Semua WO on track!
                          </div>
                        ):(
                          <>
                            {notifQcGagal.map((n:any)=>(
                              <div key={n.id} style={{padding:"10px 16px",borderBottom:"1px solid #f8fafc",background:"#fef2f2"}}>
                                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                                  <div style={{flex:1}}>
                                    <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                                      <span style={{background:"#dc2626",color:"#fff",borderRadius:20,padding:"1px 7px",fontSize:9,fontWeight:700}}>QC GAGAL</span>
                                      <span style={{fontSize:12,fontWeight:700,color:"#1e293b"}}>{n.panel_nama}</span>
                                    </div>
                                    <div style={{fontSize:11,color:"#475569"}}>{n.nama_komponen} — oleh {n.pekerja_nama}</div>
                                    {n.catatan&&<div style={{fontSize:10,color:"#7f1d1d",marginTop:3,fontStyle:"italic" as const}}>"{n.catatan}"</div>}
                                  </div>
                                  <button onClick={()=>tandaiQcGagalDibaca(n.id)}
                                    style={{background:"#fff",border:"1px solid #fecaca",borderRadius:6,padding:"4px 10px",fontSize:10,fontWeight:700,color:"#dc2626",cursor:"pointer",whiteSpace:"nowrap" as const}}>
                                    OK
                                  </button>
                                </div>
                              </div>
                            ))}
                            {notifItems.map((n:any)=>(
                              <div key={n.id} onClick={()=>{setTab("wo");setShowNotif(false);}}
                                style={{padding:"10px 16px",borderBottom:"1px solid #f8fafc",cursor:"pointer",
                                  background:"#fff",transition:"background .1s"}}
                                onMouseEnter={e=>(e.currentTarget.style.background="#f8fafc")}
                                onMouseLeave={e=>(e.currentTarget.style.background="#fff")}>
                                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                                  <div style={{flex:1}}>
                                    <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                                      <span style={{fontSize:12,fontWeight:700,color:"#1e293b"}}>WO {n.wo}</span>
                                      <span style={{background:n.isDelayed?"#fef2f2":"#fffbeb",
                                        color:n.isDelayed?"#dc2626":"#d97706",
                                        borderRadius:20,padding:"1px 7px",fontSize:9,fontWeight:700}}>
                                        {n.isDelayed?"TERLAMBAT":"MENDESAK"}
                                      </span>
                                    </div>
                                    <div style={{fontSize:11,color:"#475569"}}>{n.proyek}</div>
                                    <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4}}>
                                      <div style={{flex:1,height:3,background:"#e2e8f0",borderRadius:99,overflow:"hidden"}}>
                                        <div style={{width:n.pct+"%",height:"100%",
                                          background:n.pct>=75?"#16a34a":n.pct>=50?"#f59e0b":"#ef4444",
                                          borderRadius:99}}/>
                                      </div>
                                      <span style={{fontSize:10,fontWeight:700,color:"#64748b"}}>{n.pct}%</span>
                                    </div>
                                  </div>
                                  <div style={{textAlign:"right" as const,flexShrink:0}}>
                                    <div style={{fontSize:11,fontWeight:700,
                                      color:n.isDelayed?"#dc2626":n.daysLeft<=3?"#ef4444":"#d97706"}}>
                                      {n.isDelayed?`H+${Math.abs(n.daysLeft)}`:`H-${n.daysLeft}`}
                                    </div>
                                    <div style={{fontSize:9,color:"#94a3b8",marginTop:2}}>{n.target}</div>
                                  </div>
                                </div>
                              </div>
                            ))}
                            {kendalaNotif.map((k:any)=>(
                              <div key={k.id} onClick={()=>{setTab("kendala");setShowNotif(false);}}
                                style={{padding:"10px 16px",borderBottom:"1px solid #f8fafc",cursor:"pointer",
                                  background:"#fff"}}
                                onMouseEnter={e=>(e.currentTarget.style.background="#f8fafc")}
                                onMouseLeave={e=>(e.currentTarget.style.background="#fff")}>
                                <div style={{display:"flex",alignItems:"center",gap:8}}>
                                  <span style={{background:"#fef2f2",color:"#dc2626",borderRadius:20,
                                    padding:"1px 7px",fontSize:9,fontWeight:700}}>KENDALA</span>
                                  <span style={{fontSize:11,color:"#475569",flex:1}}>{k.proyek} · {k.panel_nama||"Umum"}: {k.teks}</span>
                                </div>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                      {/* Footer */}
                      {(notifItems.length>0||kendalaNotif.length>0||notifQcGagal.length>0)&&(
                        <div style={{padding:"8px 16px",borderTop:"1px solid #f1f5f9",textAlign:"center" as const}}>
                          <button onClick={()=>{setTab("wo");setShowNotif(false);}}
                            style={{background:"none",border:"none",cursor:"pointer",
                              fontSize:11,color:"#2563eb",fontWeight:600}}>
                            Lihat semua WO →
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>}
                <span style={{background:"#f1f5f9",color:"#475569",borderRadius:5,padding:"2px 9px",fontSize:10,fontWeight:600}}>{cfg?.label||"Admin"}</span>
                <div className="erp-foot-av">{(user?.name||user?.nama||"A").slice(0,2).toUpperCase()}</div>
              </div>
            </div>
            <div className={"erp-body"+(gaya!=="kaca"?"":(tab==="rencana"?"":" vkb-jaring")+(Object.prototype.hasOwnProperty.call(KELAS_TAMPIL_PENUH,tab)?KELAS_TAMPIL_PENUH[tab]:""))}>
              {modeMobile&&TAB_KELOMPOK_C.has(tab)&&!bannerDesktopTutup.includes(tab)&&(
                <div className="vt-banner-desktop" role="note">
                  <i className="ti ti-device-desktop"/>Tab ini paling nyaman dibuka di desktop.
                  <button onClick={()=>tutupBannerDesktop(tab)} aria-label="Tutup pemberitahuan">✕</button>
                </div>
              )}
              {!isHrga&&notifQcGagal.length>0&&(
                <div style={{position:"sticky" as const,top:0,zIndex:50,background:"#fef2f2",borderBottom:"1px solid #fecaca",padding:"10px 16px",marginBottom:12}}>
                  <div style={{display:"flex",flexDirection:"column" as const,gap:6,maxHeight:160,overflowY:"auto" as const}}>
                    {notifQcGagal.map((n:any)=>(
                      <div key={n.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,background:"#fff",borderRadius:6,padding:"6px 10px",border:"1px solid #fecaca"}}>
                        <div style={{display:"flex",alignItems:"center",gap:8,flex:1,minWidth:0}}>
                          <span style={{background:"#dc2626",color:"#fff",borderRadius:20,padding:"1px 7px",fontSize:9,fontWeight:700,whiteSpace:"nowrap" as const}}>QC GAGAL</span>
                          <span style={{fontSize:11.5,color:"#1e293b",fontWeight:600,whiteSpace:"nowrap" as const}}>{n.panel_nama}</span>
                          <span style={{fontSize:11,color:"#7f1d1d",whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis"}}>{n.nama_komponen} oleh {n.pekerja_nama}{n.catatan?` — "${n.catatan}"`:""}</span>
                        </div>
                        <button onClick={()=>tandaiQcGagalDibaca(n.id)}
                          style={{background:"#fff",border:"1px solid #fecaca",borderRadius:5,padding:"3px 10px",fontSize:10,fontWeight:700,color:"#dc2626",cursor:"pointer",whiteSpace:"nowrap" as const,flexShrink:0}}>
                          OK
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {visitedTabs.includes("dashboard")&&<div style={{display:tab==="dashboard"?"block":"none"}}><Suspense fallback={TabFallback}><Dashboard woData={woData} pekerja={pekerja} aktif={tab==="dashboard"}/></Suspense></div>}
              {visitedTabs.includes("ai_assistant")&&<div style={{display:tab==="ai_assistant"?"block":"none"}}><Suspense fallback={TabFallback}><AiAssistantChat/></Suspense></div>}
              {visitedTabs.includes("arsip")&&<div style={{display:tab==="arsip"?"block":"none"}}><Suspense fallback={TabFallback}><ArsipTab woData={woData} pekerja={pekerja} logActivity={logActivity} user={user} refetchWO={refetchWO}/></Suspense></div>}
              {visitedTabs.includes("stok")&&<div style={{display:tab==="stok"?"block":"none"}}><Suspense fallback={TabFallback}><StokMonitoringTab user={user} activityLog={activityLog}/></Suspense></div>}
              {visitedTabs.includes("permintaan_admin")&&<div style={{display:tab==="permintaan_admin"?"block":"none"}}><Suspense fallback={TabFallback}><PermintaanAdminTab user={user} woData={woData}/></Suspense></div>}
              {visitedTabs.includes("summary")&&<div style={{display:tab==="summary"?"block":"none"}}><TabKeepAlive aktif={tab==="summary"}><Suspense fallback={TabFallback}><SummaryProgress woData={woData}/></Suspense></TabKeepAlive></div>}
              {visitedTabs.includes("taskmonitoring")&&<div style={{display:tab==="taskmonitoring"?"block":"none"}}><Suspense fallback={TabFallback}><TaskMonitoring woData={woData} rawData={rawData} livePanelTypes={livePanelTypes}/></Suspense></div>}
              {visitedTabs.includes("detail")&&<div style={{display:tab==="detail"?"block":"none"}}><TabKeepAlive aktif={tab==="detail"}><Suspense fallback={TabFallback}><DetailProgress woData={woData} rawData={rawData} livePanelTypes={livePanelTypes} user={user} renhar={renhar} pekerja={pekerja}/></Suspense></TabKeepAlive></div>}
              {visitedTabs.includes("raw_lama")&&<div style={{display:tab==="raw_lama"?"block":"none"}}><TabKeepAlive aktif={tab==="raw_lama"}><Suspense fallback={TabFallback}><RawSchedule woData={woData} rawData={rawDataWoAktif} setRawData={setRawData} renhar={renhar} setRenhar={setRenhar} pekerja={pekerja} createRaw={createRaw} updateRaw={updateRaw} removeRaw={removeRaw} refetchRaw={refetchRaw} createRenhar={createRenhar} updateRenhar={updateRenhar} removeRenhar={removeRenhar} refetchRenhar={refetchRenhar} withRenharQueue={withRenharQueue} logActivity={logActivity} logAct={logAct} log={log} user={user} livePanelTypes={livePanelTypes}/></Suspense></TabKeepAlive></div>}
              {visitedTabs.includes("raw")&&<div style={{display:tab==="raw"?"block":"none"}}><TabKeepAlive aktif={tab==="raw"}><Suspense fallback={TabFallback}><RawScheduleAccordion woData={woData} rawData={rawDataWoAktif} setRawData={setRawData} updateRaw={updateRaw} createRaw={createRaw} refetchRaw={refetchRaw} renhar={renhar} setRenhar={setRenhar} createRenhar={createRenhar} updateRenhar={updateRenhar} removeRenhar={removeRenhar} refetchRenhar={refetchRenhar} withRenharQueue={withRenharQueue} log={log} pekerja={pekerja} livePanelTypes={livePanelTypes} user={user}/></Suspense></TabKeepAlive></div>}
              {visitedTabs.includes("outstanding")&&<div style={{display:tab==="outstanding"?"block":"none"}}><Suspense fallback={TabFallback}><OutstandingView woData={woData} rawData={rawDataWoAktif} setRawData={setRawData} renhar={renhar} setRenhar={setRenhar} updateRaw={updateRaw} refetchRaw={refetchRaw} createRenhar={createRenhar} updateRenhar={updateRenhar} withRenharQueue={withRenharQueue} user={user} livePanelTypes={livePanelTypes}/></Suspense></div>}
              {visitedTabs.includes("rencana")&&<div style={{display:tab==="rencana"?"block":"none"}}><Suspense fallback={TabFallback}><RencanaHarian rawData={rawDataWoAktif} woData={woData} renhar={renhar} setRenhar={setRenhar} pekerja={pekerja} createRenhar={createRenhar} updateRenhar={updateRenhar} removeRenhar={removeRenhar} refetchRaw={refetchRaw} withRenharQueue={withRenharQueue} logActivity={logActivity} logAct={logAct} log={log} user={user} livePanelTypes={livePanelTypes}/></Suspense></div>}
              {visitedTabs.includes("wo")&&<div style={{display:tab==="wo"?"block":"none"}}><Suspense fallback={TabFallback}><ManajemenWO woDilihat={woDilihat} bukaWo={bukaWo} woData={woData} setWoData={setWoData} createWO={createWO} updateWO={updateWO} logActivity={logActivity} logAct={logAct} log={log} user={user} refetchWO={refetchWO} highlightWoId={highlightWoId} livePanelTypes={livePanelTypes}/></Suspense></div>}
              {visitedTabs.includes("tracking")&&<div style={{display:tab==="tracking"?"block":"none"}}><Suspense fallback={TabFallback}><TrackingPekerja pekerja={pekerja} renhar={renhar} setRenhar={setRenhar} removeRenhar={removeRenhar} woData={woData} livePanelTypes={livePanelTypes}/></Suspense></div>}
              {visitedTabs.includes("tracking_report")&&<div style={{display:tab==="tracking_report"?"block":"none"}}><Suspense fallback={TabFallback}><TrackingView woData={woData}/></Suspense></div>}
              {visitedTabs.includes("inventaris")&&<div style={{display:tab==="inventaris"?"block":"none"}}><Suspense fallback={TabFallback}><InventarisMaintenanceTab user={user}/></Suspense></div>}
              {visitedTabs.includes("kendala")&&<div style={{display:tab==="kendala"?"block":"none"}}><Suspense fallback={TabFallback}><KendalaDanCatatan db={supabase} user={user} jumlahKendala={kendalaTerbuka.length} woData={woData}/></Suspense></div>}
              {visitedTabs.includes("laporan_outstanding")&&<div style={{display:tab==="laporan_outstanding"?"block":"none"}}><Suspense fallback={TabFallback}><LaporanOutstanding db={supabase} user={user}/></Suspense></div>}
              {visitedTabs.includes("activity")&&<div style={{display:tab==="activity"?"block":"none"}}><Suspense fallback={TabFallback}><ActivityLogView activityLog={activityLog} user={user}/></Suspense></div>}
              {visitedTabs.includes("proyekluar")&&<div style={{display:tab==="proyekluar"?"block":"none"}}><Suspense fallback={TabFallback}><ProyekLuarTab pantau={pantauPL} namaAdmin={namaAdminWo}/></Suspense></div>}
              {visitedTabs.includes("momfat")&&<div style={{display:tab==="momfat"?"block":"none"}}><Suspense fallback={TabFallback}><MomFatTab user={user}/></Suspense></div>}
              {visitedTabs.includes("wodigital")&&<div style={{display:tab==="wodigital"?"block":"none"}}><Suspense fallback={TabFallback}><WoDigitalTab user={user} livePanelTypes={livePanelTypes}/></Suspense></div>}
              {visitedTabs.includes("masteruser")&&<div style={{display:tab==="masteruser"?"block":"none"}}><Suspense fallback={TabFallback}><SystemTab user={user} woData={woData} logActivity={logActivity} activityLog={activityLog} activityLogSiap={activityLogSiap} muatActivityLog={refetchActivityLog} pekerja={pekerja} setPekerja={setPekerja} createPekerja={createPekerja} updatePekerja={updatePekerja} removePekerja={removePekerja}/></Suspense></div>}
            </div>
          </div>
        </div>
    </>
  );
}
