import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, ClassGroup, ClassItem, DailyEntry, Details, ExtraLine, Role, Score, Week } from './lib';
import { applyDailyToDetails, assignedClassName, autoGeneralComment, DAILY_FIELDS, dailyLines, dailyTotals, calcScore, classAvg, classCoverage, classFacts, classGroup, classIdFromAssigned, cleanLogDetail, clsOf, decliningClasses, knownStudentNames, schoolTrend, studentViolationStats, commentFacts, compareAvg, deadlineInfo, detailsDiff, downloadBlob, dropLegacyWhenSplit, dutyMonitored, BAN_THI_DUA_ZALO_URL, DUTY_CLASSES, DUTY_WEEKS, emptyDetails, emptyState, findDutyHolder, gateDuty, groupLabel, hocTapLines, legacyMixedClusters, logScoreIds, monthBlockOf, monthLabel, neNepLines, notSubmittedClasses, nowStr, safeFilename, sectionSums, stamp, toCsv, uid, validateDetails, validateImportedState, violationStats, weekDeadline, weekNumberOf } from './lib';
const LOGO_SRC = `${import.meta.env.BASE_URL}logo-192.png`;
import AuthScreen from './AuthScreen';
import { addCodoFromRequest, deleteCodoRequest, deleteProfile, ensureProfile, fetchHistory, fetchHistoryData, fetchSharedState, getAccessToken, isSupabaseConfigured, listCodoRequests, listProfiles, saveSharedState, submitCodoForm, supabase, updateProfile, type CodoRequest } from './supabase';
import type { HistoryVersion, Profile } from './supabase';

// Sự kiện trình duyệt báo app web cài được (beforeinstallprompt).
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const LS_KEY = 'tong-thi-dua-v1';
const LS_SESSION = 'tong-thi-dua-session-v1';
// Ban thi dua: tab rieng Phieu co do de quan li va sua diem.
const STATUS_LABEL: Record<string, string> = { draft: 'Nháp', submitted: 'Đã gửi', approved: 'Đã duyệt', returned: 'Bị trả lại' };

// Lỗi đọc dữ liệu local lần khởi động (để hiện ở đầu app, không lặng lẽ mất dữ liệu).
let loadStateError = '';
function loadState(): AppState {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as AppState;
      if (p.settings && typeof p.settings === 'object' && Array.isArray(p.weeks) && Array.isArray(p.classes) && Array.isArray(p.roster) && Array.isArray(p.scores) && Array.isArray(p.logs)) return p;
      loadStateError = 'Dữ liệu lưu trên máy này bị lỗi định dạng — đã bắt đầu lại từ dữ liệu trống. Nếu có file sao lưu JSON, nhập lại ở tab Quản lý.';
    }
  } catch { loadStateError = 'Dữ liệu lưu trên máy này bị lỗi — đã bắt đầu lại từ dữ liệu trống.'; }
  return emptyState();
}

function Stepper({ label, pts, value, onChange, disabled }: { label: string; pts: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const timer = useRef<number | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  // Ô gõ tay: giữ nguyên nội dung người dùng gõ (kể cả rỗng/không hợp lệ)
  // để hiện "nhập số" thay vì lặng lẽ thành 0 — chỉ lưu 0 khi gõ số 0.
  const [raw, setRaw] = useState<string | null>(null);
  // Khi phiếu đang mở đổi giá trị từ bên ngoài (đổi lớp/tuần, chép tuần
  // trước, đồng bộ từ xa) mà ô đang gõ dở: bỏ chữ cũ, hiện đúng số mới.
  // Nếu không, ô vẫn hiện số cũ và lần gõ tiếp theo ghi sai mục.
  useEffect(() => { valueRef.current = value; setRaw(null); }, [value]);
  // Giữ callback mới nhất cho interval giữ nút: interval tạo lúc bấm sẽ
  // đóng kín callback cũ — nếu bản nháp đổi giữa chừng, tick sau ghi đè
  // toàn bộ bản nháp cũ lên, xóa mất các lần sửa khác (gõ tên HS, bấm nút
  // khác) — chính là lỗi "đang nhập mà tự điền lỗi khác".
  useEffect(() => { onChangeRef.current = onChange; });
  // Dừng hẳn interval khi ô bị gỡ khỏi màn hình (đổi tab giữa lúc giữ
  // nút): nếu không, interval chạy mãi và tiếp tục ghi vào bản nháp.
  useEffect(() => () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } }, []);
  // Một lần bấm chỉ tính một lần: dùng pointer event (chuột hay cảm ứng
  // đều chỉ bắn một lần) thay cho cặp mousedown + touchstart trước đây —
  // trên điện thoại hai sự kiện đó bắn chồng nhau nên mỗi lần bấm nhảy 2.
  // Giữ nút để tăng/giảm liên tục: interval đọc giá trị mới nhất qua ref
  // (callback cũ đóng kín giá trị lúc bấm nên giữ nút chỉ nhảy 1 rồi đứng).
  const start = (dir: number) => {
    if (disabled) return;
    setRaw(null);
    const step = () => {
      const next = Math.max(0, valueRef.current + dir);
      valueRef.current = next;
      onChangeRef.current(next);
    };
    step();
    timer.current = window.setInterval(step, 120);
  };
  const stop = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };
  const onInput = (text: string) => {
    setRaw(text);
    const n = Number(text);
    if (text.trim() !== '' && Number.isFinite(n) && Number.isInteger(n) && n >= 0) {
      setRaw(null);
      valueRef.current = n;
      onChange(n);
    }
  };
  const rawInvalid = raw !== null && (raw.trim() === '' || !Number.isFinite(Number(raw)) || !Number.isInteger(Number(raw)) || Number(raw) < 0);
  return (
    <div className="field">
      <div className="nm">{label}<div className="pts">{pts}</div></div>
      <div className="stepper">
        <button type="button" disabled={disabled} onPointerDown={() => start(-1)} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} aria-label="Giảm">−</button>
        <input type="number" min={0} value={raw ?? value} disabled={disabled} onChange={e => onInput(e.target.value)} onBlur={() => setRaw(null)} aria-label={label} />
        <button type="button" disabled={disabled} onPointerDown={() => start(1)} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} aria-label="Tăng">+</button>
        {rawInvalid && <span className="num-hint">nhập số</span>}
      </div>
    </div>
  );
}

// Chân trang dùng chung mọi màn hình của app.
function AppFooter() {
  return <footer className="app-footer">© 2026 Bản quyền thuộc về<br /><strong>Đoàn Trường THPT Hùng Vương - Quảng Phú</strong></footer>;
}

// Hộp thoại xác nhận trong app (P2-05, thay window.confirm): tiêu đề, nội
// dung, danh sách hệ quả, nút Huỷ / Xác nhận (đỏ cho thao tác phá hủy).
// Bấm nền mờ ngoài hộp cũng là Hủy.
export interface ConfirmOpts {
  title: string; body: string; consequences?: string[];
  confirmLabel?: string; danger?: boolean;
  onConfirm: () => void; onCancel?: () => void;
}
function ConfirmDialog({ dlg, onClose }: { dlg: ConfirmOpts; onClose: () => void }) {
  const cancel = () => { dlg.onCancel?.(); onClose(); };
  // Chống bấm nhầm 2 lần: nút xóa (danger) chỉ bấm được sau khi hộp đã mở 1 giây,
  // để cái chạm thứ hai (lỡ tay chạm 2 lần liên tiếp trên điện thoại) không xác nhận luôn.
  const [armed, setArmed] = useState(!dlg.danger);
  useEffect(() => {
    if (!dlg.danger) return;
    const t = setTimeout(() => setArmed(true), 1000);
    return () => clearTimeout(t);
  }, [dlg.danger]);
  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={dlg.title} onClick={e => { if (e.target === e.currentTarget) cancel(); }}>
      <div className="card confirm-box">
        <h2>{dlg.title}</h2>
        <p>{dlg.body}</p>
        {dlg.consequences && dlg.consequences.length > 0 && (
          <ul>{dlg.consequences.map((c, i) => <li key={i}>{c}</li>)}</ul>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn grey" type="button" data-testid="confirm-cancel" onClick={cancel}>Hủy</button>
          <button className={dlg.danger ? 'btn danger' : 'btn'} type="button" data-testid="confirm-ok" disabled={dlg.danger && !armed} onClick={() => { onClose(); dlg.onConfirm(); }}>{dlg.confirmLabel ?? 'Xác nhận'}</button>
        </div>
        {dlg.danger && !armed && <p style={{ color: '#6b7280', fontSize: 13, marginTop: 8 }}>Nút xóa bấm được sau 1 giây — tránh bấm nhầm 2 lần.</p>}
      </div>
    </div>
  );
}

// Một mục trong phiếu nhập điểm: tiêu đề gọn kèm tổng điểm của mục,
// bấm để thu gọn / mở ra.
function Section({ title, sum, children }: { title: string; sum: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <button type="button" className="sec-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{title}</span><span className="sec-sum">{sum}</span><span aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="sec-body">{children}</div>}
    </div>
  );
}

// Màn hình hẹp (≤760px) hay không — dùng để chỉ render một bản nhật ký
// (bảng ở màn rộng, danh sách ở màn hẹp) thay vì render cả hai rồi ẩn bằng CSS.
function useIsNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width:760px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width:760px)');
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

// Đồng hồ ngày/giờ hiện tại ở header, tự chạy từng giây. Chỉ render lại
// chính nó (state riêng), không làm cả App render lại theo từng giây.
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const weekday = now.toLocaleDateString('vi-VN', { weekday: 'long' });
  const wd = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const date = now.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const time = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return <p className="clock">{wd}, {date} • {time}</p>;
}

export default function App() {
  const [initial] = useState(() => { const s = loadState(); return { state: s, error: loadStateError }; });
  const [state, setState] = useState<AppState>(initial.state);
  const [bootErr, setBootErr] = useState(initial.error);
  // --- Đồng bộ Supabase (P0-03/04/05) ---
  // Trạng thái đồng bộ chỉ hiện khi có việc cần chú ý: Đang lưu… trong lúc
  // ghi, Lỗi đồng bộ — Thử lại khi lưu lỗi. Khi đã đồng bộ xong thì không
  // hiện gì — đồng bộ chạy ngầm. Lỗi mạng tự thử lại tối đa 3 lần rồi mới
  // báo lỗi.
  type SyncStatus = 'idle' | 'saving' | 'synced' | 'error';
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncErr, setSyncErr] = useState('');
  const [conflict, setConflict] = useState(false);
  const [syncRetry, setSyncRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [useLocalOnly, setUseLocalOnly] = useState(false);
  const [authErr, setAuthErr] = useState('');
  const [authRetry, setAuthRetry] = useState(0);
  const [profileRetry, setProfileRetry] = useState(0);
  const [recoveryMode, setRecoveryMode] = useState(() => new URLSearchParams(window.location.search).get('code') !== null || /type=recovery/.test(window.location.hash));
  const remoteVersionRef = useRef<number | null>(null);
  const savePendingRef = useRef(false);
  const saveSeqRef = useRef(0);
  const syncedStateJsonRef = useRef('');
  const lastSaveNoteRef = useRef('');
  // Tuần đã xóa ở máy khác mà người dùng chọn ở lại (Hủy ở hộp thoại):
  // nhớ cặp (tuần, bản máy chủ) để không hỏi lại/nảy tuần lặng lẽ ở chu
  // kỳ làm mới sau; có bản máy chủ mới hơn thì hỏi lại.
  const weekGoneDeclinedRef = useRef<{ weekId: string; updatedAt: string } | null>(null);
  // Hộp thoại xác nhận trong app (P2-05). confirmOpenRef để vòng làm mới
  // 45 giây tạm dừng khi hộp thoại đang mở (tránh dữ liệu đổi ngay dưới
  // hộp thoại đang chờ người dùng bấm).
  const [confirmDlg, setConfirmDlg] = useState<ConfirmOpts | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const isNarrow = useIsNarrow();
  const confirmOpenRef = useRef(false);
  function askConfirm(opts: ConfirmOpts) { confirmOpenRef.current = true; setConfirmDlg(opts); }
  function closeConfirm() { confirmOpenRef.current = false; setConfirmDlg(null); }
  const stateRef = useRef(state);
  stateRef.current = state;
  const profileRef = useRef<Profile | null>(null);
  const weekIdRef = useRef('');
  const dirtyRef = useRef(false);
  const [session, setSession] = useState<{ role: Role; name: string; id?: string; email?: string } | null>(() => {
    if (isSupabaseConfigured) return null; // Chế độ Supabase: phiên do Supabase + hồ sơ quyết định, không dùng vai trò chọn tay.
    try { const raw = localStorage.getItem(LS_SESSION); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  // --- Supabase: tài khoản dùng chung ---
  const [authUser, setAuthUser] = useState<{ id: string; email: string; user_metadata?: Record<string, unknown> } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  profileRef.current = profile;
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [profileErr, setProfileErr] = useState('');
  const [remoteLoaded, setRemoteLoaded] = useState(!isSupabaseConfigured);
  const remoteUpdatedAtRef = useRef<string | null>(null);
  const lastSavedAtRef = useRef<string | null>(null);
  const remoteLoadingRef = useRef(false);
  const [tab, setTab] = useState('tong-quan');
  // Thanh tab theo vai trò — ĐẶT TRƯỚC mọi return sớm (màn chờ, màn chọn vai
  // trò...): hook bên dưới phải chạy đủ mọi lần render, nếu không React báo
  // lỗi "rendered fewer hooks" khi đổi vai trò/đăng xuất.
  // Cờ đỏ chỉ thấy Nhập điểm + Xếp hạng; Chỉ xem không thấy Quản lý lẫn Lịch
  // sử; Quản lý chỉ Ban thi đua.
  const allTabs: [string, string][] = [['tong-quan', 'Tổng quan'], ['nhap-diem', 'Nhập điểm'], ['phieu-co-do', 'Phiếu cờ đỏ'], ['xep-hang', 'Xếp hạng'], ['tong-hop', 'Tổng hợp'], ['quan-ly', 'Quản lý'], ['lich-su', 'Lịch sử']];
  const tabs: [string, string][] = session ? allTabs.filter(([k]) => {
    if (session.role === 'codo') return k === 'nhap-diem' || k === 'xep-hang';
    if (k === 'quan-ly' || k === 'phieu-co-do') return session.role === 'admin';
    if (k === 'lich-su') return session.role !== 'viewer';
    return true;
  }) : [];
  // Guard: tab hiện tại không còn trong danh sách hiển thị của vai trò (vd
  // trạng thái cũ còn 'tong-quan' sau khi đổi sang cờ đỏ) thì về tab đầu
  // tiên hiển thị, không để trang trắng.
  const visibleKeys = tabs.map(([k]) => k).join('|');
  useEffect(() => {
    if (!session) return;
    const keys = visibleKeys.split('|');
    if (!keys.includes(tab)) setTab(keys[0]);
  }, [tab, visibleKeys, session]);
  const [weekId, setWeekId] = useState('');
  weekIdRef.current = weekId;
  const [classId, setClassId] = useState('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Details | null>(null);
  const [dirty, setDirty] = useState(false);
  dirtyRef.current = dirty;
  const [msg, setMsg] = useState('');
  const [errs, setErrs] = useState<string[]>([]);
  const [returnReason, setReturnReason] = useState('');
  const [showPhieu, setShowPhieu] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [pcdFilter, setPcdFilter] = useState('all');
  const [pcdSearch, setPcdSearch] = useState('');
  const [logAction, setLogAction] = useState('');
  const [rankGroup, setRankGroup] = useState<'all' | ClassGroup>('all');
  // Chế độ xếp hạng: theo tuần hay theo tháng (điểm trung bình tháng).
  const [rankMode, setRankMode] = useState<'week' | 'month'>('week');
  const [rankMonthSel, setRankMonthSel] = useState<number | ''>('');
  // Cờ đỏ tự chọn lớp trực: đang mở ô chọn lớp thì true.
  const [showDutyPicker, setShowDutyPicker] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  // Cài đặt app (PWA): trình duyệt báo khi app cài được.
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  // Học sinh đang chờ duyệt: chọn lớp của mình ở màn hình chờ duyệt.
  const [pendingClassId, setPendingClassId] = useState('');
  const [pendingBusy, setPendingBusy] = useState(false);
  const [pendingMsg, setPendingMsg] = useState('');
  const [pendingErr, setPendingErr] = useState('');
  const [pendingRetry, setPendingRetry] = useState(0);

  // Lưu dữ liệu trên máy này (localStorage) — lỗi (đầy bộ nhớ...) thì báo
  // rõ chứ không lặng lẽ mất dữ liệu.
  useEffect(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); }
    catch { setSyncStatus('error'); setSyncErr('Không lưu được dữ liệu trên máy này (trình duyệt đầy bộ nhớ?).'); }
  }, [state]);
  useEffect(() => { if (session) localStorage.setItem(LS_SESSION, JSON.stringify(session)); else localStorage.removeItem(LS_SESSION); }, [session]);

  // Tự kiểm tra bản mới: khi mở app, mỗi lần quay lại app và mỗi 5 phút,
  // so version.json trên máy chủ với số hiệu bản đang chạy (__BUILD_V__).
  // Chỉ hiện thông báo, không tự tải lại để không mất phiếu đang nhập dở.
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (!navigator.onLine) return;
      try {
        const r = await fetch('/version.json', { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json() as { v?: number };
        if (typeof j.v !== 'number' || j.v === 0) return;
        if (__BUILD_V__ !== 0 && j.v !== __BUILD_V__ && !stopped) setUpdateAvailable(true);
      } catch { /* ngoại tuyến hoặc chưa có version.json: bỏ qua */ }
    };
    check();
    const id = window.setInterval(check, 5 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stopped = true; window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  // Nghe sự kiện "cài được app": trình duyệt chỉ báo khi app đủ điều kiện
  // (đã có manifest + icon + service worker). Đã cài rồi thì không hiện.
  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallPrompt(e as BeforeInstallPromptEvent); };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  // Theo dõi phiên Supabase (đăng nhập / đăng xuất / làm mới token).
  // Lỗi lấy phiên (mạng...) thì báo rõ + có nút thử lại, không kẹt ở
  // màn hình "Đang kiểm tra..." mãi. Link đặt lại mật khẩu trong email
  // mở ra sự kiện PASSWORD_RECOVERY -> mở form đặt mật khẩu mới.
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession()
      .then(({ data }) => {
        const u = data.session?.user;
        setAuthUser(u ? { id: u.id, email: u.email ?? '', user_metadata: (u.user_metadata ?? {}) as Record<string, unknown> } : null);
        setAuthReady(true);
      })
      .catch(() => { setAuthErr('Không kiểm tra được phiên đăng nhập (lỗi mạng?). Bạn thử lại nhé.'); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      const u = sess?.user;
      if (event === 'PASSWORD_RECOVERY') { setRecoveryMode(true); setAuthReady(true); return; }
      // Đăng nhập tài khoản (mới): xóa thông báo của phiên trước
      // (vd: "Đã đăng xuất." sau khi đăng xuất) để không hiện sang tài khoản khác,
      // và đưa về tab Tổng quan thay vì ở lại tab của tài khoản trước.
      if (event === 'SIGNED_IN' && u) { setMsg(''); setErrs([]); setTab('tong-quan'); }
      setAuthUser(u ? { id: u.id, email: u.email ?? '', user_metadata: (u.user_metadata ?? {}) as Record<string, unknown> } : null);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, [authRetry]);

  // Từ tài khoản Supabase -> hồ sơ (profiles) -> vai trò trong app.
  // Hồ sơ chưa có (đăng ký / đăng nhập lần đầu) thì tự tạo theo quy tắc
  // khởi tạo trong ensureProfile: hồ sơ đầu tiên thành admin, còn lại chờ duyệt.
  // Chỉ tài khoản đã duyệt mới có phiên làm việc (session); tài khoản
  // đang chờ duyệt / bị khóa thì session = null để hiện màn hình chờ duyệt.
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    if (!authUser) { setProfile(null); setSession(null); setProfileErr(''); return; }
    let alive = true;
    ensureProfile(authUser as never)
      .then(p => {
        if (!alive) return;
        setProfile(p);
        if (p.status === 'active') setSession({ role: p.role, name: p.full_name, id: p.id, email: p.email });
        else setSession(null);
        setProfileErr('');
      })
      .catch(e => { if (alive) setProfileErr(`Không tải được hồ sơ: ${e instanceof Error ? e.message : 'lỗi không rõ'}. Kiểm tra xem đã chạy supabase/schema.sql chưa.`); });
    return () => { alive = false; };
  }, [authUser, profileRetry]);

  // Ban thi đua tải danh sách tài khoản để duyệt / quản lý.
  useEffect(() => {
    if (!isSupabaseConfigured || profile?.role !== 'admin') return;
    listProfiles().then(setProfiles).catch(() => { /* hiển thị trống, lỗi sẽ thấy khi thao tác */ });
  }, [profile]);

  // Tải dữ liệu dùng chung từ Supabase sau khi đăng nhập.
  // Chỉ tài khoản đã duyệt mới tải; tài khoản chờ duyệt chỉ thấy danh
  // sách lớp cố định ở màn hình chờ (P1-13).
  // Tải lỗi (mạng, hoặc dữ liệu chung sai định dạng) thì KHÔNG đặt
  // remoteLoaded — effect ghi sẽ không chạy, không đẩy dữ liệu máy này
  // lên ghi đè dữ liệu chung. Hiện màn hình lỗi có nút thử lại.
  useEffect(() => {
    if (!isSupabaseConfigured || !profile || remoteLoaded || remoteLoadingRef.current) return;
    if (profile.status !== 'active') { setRemoteLoaded(true); return; }
    remoteLoadingRef.current = true;
    fetchSharedState()
      .then(async row => {
        if (row.data) {
          setState(row.data);
          remoteUpdatedAtRef.current = row.updatedAt;
          remoteVersionRef.current = row.version;
          lastSavedAtRef.current = row.updatedAt;
          syncedStateJsonRef.current = JSON.stringify(row.data);
        } else {
          // Chưa có dòng dữ liệu trên máy chủ: đẩy dữ liệu máy này lên làm bản đầu.
          const res = await saveSharedState(loadState(), profile.full_name, {});
          remoteUpdatedAtRef.current = res.updatedAt;
          remoteVersionRef.current = res.version;
          lastSavedAtRef.current = res.updatedAt;
          syncedStateJsonRef.current = JSON.stringify(loadState());
        }
        setRemoteLoaded(true);
        setSyncStatus('synced');
      })
      .catch((e) => {
        setLoadFailed(true);
        setSyncStatus('error');
        setSyncErr(e instanceof Error ? e.message : 'Chưa tải được dữ liệu dùng chung từ Supabase.');
      })
      .finally(() => { remoteLoadingRef.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, remoteLoaded, loadAttempt]);

  // Ghi dữ liệu lên Supabase sau mỗi thay đổi (debounce ~1s, ghi có điều
  // kiện — máy khác đã lưu mới hơn thì báo xung đột, không ghi đè lén).
  // Lỗi mạng tự thử lại tối đa 3 lần rồi mới báo lỗi đồng bộ.
  useEffect(() => {
    if (!isSupabaseConfigured || !remoteLoaded || profile?.status !== 'active' || useLocalOnly) return;
    if (JSON.stringify(state) === syncedStateJsonRef.current) return;
    setSyncStatus('saving');
    savePendingRef.current = true;
    const seq = ++saveSeqRef.current;
    const timer = window.setTimeout(() => { void doSave(seq, 0); }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, remoteLoaded, profile, syncRetry, useLocalOnly]);

  // Tự làm mới dữ liệu dùng chung: máy khác nộp/duyệt phiếu thì máy này
  // tự thấy sau tối đa ~45 giây mà không cần tải lại trang. Chỉ đọc,
  // không ghi; phiếu đang nhập dở không bị mất vì bản nháp nằm riêng.
  // Tạm dừng khi đang lưu hoặc đang lỗi đồng bộ (tránh ghi đè bản local
  // chưa lưu được); chỉ chạy với tài khoản đã duyệt.
  useEffect(() => {
    if (!isSupabaseConfigured || !remoteLoaded || !profile || profile.status !== 'active' || useLocalOnly) return;
    const id = window.setInterval(async () => {
      if (document.hidden || !navigator.onLine) return;
      if (savePendingRef.current || syncStatus === 'error' || confirmOpenRef.current) return;
      try {
        const remote = await fetchSharedState();
        if (remote.data && remote.updatedAt && remote.updatedAt !== lastSavedAtRef.current && (!remoteUpdatedAtRef.current || remote.updatedAt > remoteUpdatedAtRef.current)) {
          const data = remote.data;
          const updatedAt = remote.updatedAt;
          const applyRemote = () => {
            setState(data);
            remoteUpdatedAtRef.current = updatedAt;
            remoteVersionRef.current = remote.version;
            syncedStateJsonRef.current = JSON.stringify(data);
          };
          // Tuần đang xem bị xóa ở máy khác thì hỏi trước khi nhảy tuần;
          // giữ bản nháp nếu người dùng chọn ở lại (ghi nhớ lựa chọn cho
          // đúng bản máy chủ này — có bản mới hơn thì hỏi lại).
          const curWeekId = weekIdRef.current;
          const declined = weekGoneDeclinedRef.current;
          if (curWeekId && !data.weeks.some(w => w.id === curWeekId)) {
            if (declined && declined.weekId === curWeekId && declined.updatedAt === updatedAt) return;
            const label = stateRef.current.weeks.find(w => w.id === curWeekId)?.label ?? curWeekId;
            if (dirtyRef.current) {
              askConfirm({
                title: `Tuần ${label} đã bị xóa ở máy khác`,
                body: 'Chuyển sang tuần mới nhất? Bản nháp đang sửa sẽ được giữ lại nếu bạn chọn Hủy.',
                confirmLabel: 'Chuyển sang tuần mới nhất',
                onConfirm: () => { weekGoneDeclinedRef.current = null; applyRemote(); },
                onCancel: () => { weekGoneDeclinedRef.current = { weekId: curWeekId, updatedAt }; },
              });
              return;
            }
            setMsg(`Tuần ${label} đã bị xóa ở máy khác, đã chuyển sang tuần mới nhất.`);
          }
          applyRemote();
        }
      } catch { /* ngoại tuyến / lỗi mạng: lần sau thử lại */ }
    }, 45000);
    return () => window.clearInterval(id);
  }, [remoteLoaded, profile, syncStatus, useLocalOnly]);

  // Ghi dữ liệu hiện tại lên Supabase, có điều kiện (không ghi đè bản mới
  // hơn từ máy khác). Lỗi mạng thì tự thử lại tối đa 3 lần rồi báo lỗi.
  async function doSave(seq: number, attempt: number): Promise<void> {
    const prof = profileRef.current;
    if (!isSupabaseConfigured || !prof || prof.status !== 'active') { savePendingRef.current = false; return; }
    try {
      const res = await saveSharedState(stateRef.current, prof.full_name, { expectedUpdatedAt: remoteUpdatedAtRef.current, expectedVersion: remoteVersionRef.current });
      if (seq !== saveSeqRef.current) return; // đã có lần ghi mới hơn
      if (res.conflict) {
        savePendingRef.current = false;
        setConflict(true);
        setSyncStatus('error');
        setSyncErr('Có máy khác vừa lưu mới hơn. Bản của bạn chưa bị ghi đè.');
        return;
      }
      remoteUpdatedAtRef.current = res.updatedAt;
      remoteVersionRef.current = res.version;
      lastSavedAtRef.current = res.updatedAt;
      syncedStateJsonRef.current = JSON.stringify(stateRef.current);
      savePendingRef.current = false;
      setSyncStatus('synced');
      if (lastSaveNoteRef.current) { setMsg(lastSaveNoteRef.current); lastSaveNoteRef.current = ''; }
    } catch {
      if (seq !== saveSeqRef.current) return;
      if (attempt < 3) {
        window.setTimeout(() => { void doSave(seq, attempt + 1); }, 2000 * (attempt + 1));
      } else {
        savePendingRef.current = false;
        setSyncStatus('error');
        setSyncErr('Chưa đồng bộ được lên Supabase — dữ liệu vẫn lưu trên máy này.');
      }
    }
  }

  // Xử lý xung đột ghi: "Xem bản mới" lấy bản trên máy chủ (hỏi trước nếu
  // đang sửa dở), "Giữ bản của tôi" ghi đè có xác nhận.
  async function resolveConflict(keepMine: boolean) {
    const prof = profileRef.current;
    if (!prof) return;
    const run = () => { void runResolve(keepMine); };
    if (!keepMine && dirtyRef.current) {
      askConfirm({
        title: 'Tải bản mới từ máy chủ?',
        body: 'Phiếu đang sửa chưa lưu sẽ bị thay bằng bản trên máy chủ.',
        confirmLabel: 'Tải bản mới',
        danger: true,
        onConfirm: run,
      });
      return;
    }
    if (keepMine) {
      askConfirm({
        title: 'Ghi đè dữ liệu trên máy chủ?',
        body: 'Bản trên máy chủ sẽ mất (vẫn còn trong lịch sử sao lưu nếu đã bật sao lưu tự động).',
        confirmLabel: 'Ghi đè',
        danger: true,
        onConfirm: run,
      });
      return;
    }
    await runResolve(keepMine);
  }
  async function runResolve(keepMine: boolean) {
    const prof = profileRef.current;
    if (!prof) return;
    setSyncStatus('saving');
    try {
      if (keepMine) {
        const res = await saveSharedState(stateRef.current, prof.full_name, { force: true });
        remoteUpdatedAtRef.current = res.updatedAt;
        remoteVersionRef.current = res.version;
        lastSavedAtRef.current = res.updatedAt;
        syncedStateJsonRef.current = JSON.stringify(stateRef.current);
        setConflict(false);
        setSyncStatus('synced');
        setMsg('Đã ghi đè dữ liệu trên máy chủ bằng bản của bạn.');
      } else {
        const row = await fetchSharedState();
        if (row.data) {
          setState(row.data);
          remoteUpdatedAtRef.current = row.updatedAt;
          remoteVersionRef.current = row.version;
          lastSavedAtRef.current = row.updatedAt;
          syncedStateJsonRef.current = JSON.stringify(row.data);
          setConflict(false);
          setSyncStatus('synced');
          setMsg('Đã tải bản mới nhất từ máy chủ.');
        }
      }
    } catch {
      setSyncStatus('error');
      setSyncErr('Chưa xử lý được xung đột — thử lại sau.');
    }
  }

  // Thông báo xanh (đã lưu, đã duyệt...) tự ẩn sau 5 giây cho gọn.
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(''), 5000);
    return () => window.clearTimeout(t);
  }, [msg]);

  // Nút "Cài app": chỉ hiện khi app chưa được cài (chưa chạy standalone)
  // và trình duyệt báo cài được, hoặc đang dùng iPhone (hướng dẫn thủ công).
  const isStandalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
  const showInstall = !isStandalone && (installPrompt !== null || /iPad|iPhone|iPod/.test(navigator.userAgent));

  const week: Week | undefined = state.weeks.find(w => w.id === weekId) ?? state.weeks[state.weeks.length - 1];
  const effectiveWeekId = week?.id ?? '';
  const currentScore: Score | undefined = state.scores.find(s => s.weekId === effectiveWeekId && s.classId === classId);
  // Phân công của cờ đỏ — lớp của cờ đỏ (hồ sơ, cố định) KHÁC lớp trực:
  // lớp trong hồ sơ chỉ để biết "cờ đỏ này thuộc lớp nào" (vd Đỗ Thuỳ
  // Dương — Cờ đỏ lớp 10B1) và để tính lớp trực theo lịch; nó KHÔNG phải
  // lớp trực. Lớp trực chỉ lấy từ roster (Ban thi đua gán theo lịch trực
  // hoặc "Gán cả tuần theo lịch trực"); chưa có roster thì cờ đỏ tự chọn
  // lớp trực ở DutyPicker khi vào Nhập điểm.
  // homeClassId = lớp của chính cờ đỏ (để hiển thị + gợi ý lịch trực).
  const assignment = useMemo(() => {
    if (session?.role !== 'codo') return undefined;
    const homeClassId = profile?.assigned_class_id ?? null;
    const curWeek = state.weeks[state.weeks.length - 1];
    if (curWeek) {
      const r = state.roster.find(x => x.name === session.name && x.active && x.weekId === curWeek.id);
      if (r) return { ...r, homeClassId, source: 'roster' as const };
    }
    const r = state.roster.find(x => x.name === session.name && x.active);
    return r ? { ...r, homeClassId, source: 'roster' as const } : undefined;
  }, [session, profile, state.roster, state.weeks]);

  // Lớp đăng ký trước đó (requested_class) mà hồ sơ chưa gán được (vd lớp
  // chưa có trong hệ thống lúc đăng ký) thì gợi ý sẵn ở màn hình chờ duyệt.
  // Tài khoản chờ duyệt không tải dữ liệu chung nên danh sách lớp có thể
  // chỉ là danh sách cố định — lúc đó gợi ý theo tên lớp ("name:10B1").
  // Tra không ra lớp thì báo rõ + có nút Thử lại ở màn hình chờ.
  useEffect(() => {
    if (!profile || profile.status !== 'pending' || (profile.role !== 'codo' && profile.role !== 'viewer')) return;
    if (profile.assigned_class_id || pendingClassId) return;
    const rc = authUser?.user_metadata?.requested_class;
    if (typeof rc !== 'string' || !rc.trim()) return;
    const nm = rc.trim().toUpperCase();
    const c = state.classes.find(x => x.name.toUpperCase() === nm);
    if (c) setPendingClassId(c.id);
    else if (DUTY_CLASSES.includes(nm)) setPendingClassId(`name:${nm}`);
    else setPendingErr(`Không tìm thấy lớp “${rc.trim()}” trong hệ thống — chọn lại lớp bên dưới nhé.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, authUser, state.classes, pendingRetry]);

  // Lớp đăng ký tạm lưu dạng "name:10B1" (tài khoản mới chưa đọc được
  // danh sách lớp thật) thì tự đổi thành id lớp thật ngay khi danh sách
  // lớp tải được — cả hồ sơ của chính mình lẫn mọi hồ sơ Ban thi đua
  // đang xem. Nhờ vậy Ban thi đua không phải gán lớp tay nữa.
  const normalizedClassRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!profile || !state.classes.length) return;
    const resolved = classIdFromAssigned(profile.assigned_class_id, state.classes);
    if (!resolved || resolved === profile.assigned_class_id) return;
    const key = `self:${profile.id}:${profile.assigned_class_id}`;
    if (normalizedClassRef.current.has(key)) return;
    normalizedClassRef.current.add(key);
    updateProfile(profile.id, profile.role === 'codo' && profile.status === 'pending' ? { assigned_class_id: resolved, status: 'active' } : { assigned_class_id: resolved })
      .then(() => setProfile(prev => (prev && prev.id === profile.id ? { ...prev, assigned_class_id: resolved, status: prev.role === 'codo' && prev.status === 'pending' ? 'active' : prev.status } : prev)))
      .catch(() => { /* chưa đổi được: lần tải sau thử lại */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, state.classes]);
  useEffect(() => {
    if (session?.role !== 'admin' || !state.classes.length) return;
    for (const p of profiles) {
      if (p.role !== 'codo' && p.role !== 'viewer') continue;
      const resolved = classIdFromAssigned(p.assigned_class_id, state.classes);
      if (!resolved || resolved === p.assigned_class_id) continue;
      const key = `admin:${p.id}:${p.assigned_class_id}`;
      if (normalizedClassRef.current.has(key)) continue;
      normalizedClassRef.current.add(key);
      updateProfile(p.id, p.role === 'codo' && p.status === 'pending' ? { assigned_class_id: resolved, status: 'active' } : { assigned_class_id: resolved })
        .then(() => setProfiles(prev => prev.map(pp => (pp.id === p.id ? { ...pp, assigned_class_id: resolved, status: pp.role === 'codo' && pp.status === 'pending' ? 'active' : pp.status } : pp))))
        .catch(() => { /* chưa đổi được: lần tải sau thử lại */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, profiles, state.classes]);

  // Cờ đỏ vào là tự mở đúng lớp được phân công — chỉ mở một lần cho mỗi
  // phân công. Trước đây effect chạy lại mỗi khi object session đổi (kể
  // cả khi Supabase làm mới token), kéo người dùng về đúng lớp/tuần đang
  // phân công giữa lúc đang nhập ở chỗ khác.
  const autoOpenedRef = useRef('');
  useEffect(() => {
    if (session?.role === 'codo' && assignment) {
      const key = `${session.id || session.name}|${assignment.weekId}|${assignment.classId}`;
      if (autoOpenedRef.current === key) return;
      autoOpenedRef.current = key;
      setWeekId(assignment.weekId); setClassId(assignment.classId); setTab('nhap-diem');
    }
    // Deps gồm assignment: ở chế độ Supabase, session về TRƯỚC khi hồ sơ/
    // phân công tải xong — chỉ deps [session] thì effect chạy lúc assignment
    // còn null rồi không chạy lại, cờ đỏ không được mở lớp trực (mất cả
    // banner trả phiếu). Khóa key vẫn chặn chạy lại khi Supabase làm mới
    // token (cùng phân công -> cùng key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, assignment]);

  useEffect(() => {
    if (currentScore) setDraft(currentScore.details);
    else setDraft(emptyDetails());
    setDirty(false); setErrs([]); setShowPhieu(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveWeekId, classId]);

  const calc = useMemo(() => calcScore(draft ?? emptyDetails()), [draft]);
  const roleLabel = session?.role === 'admin' ? 'Ban thi đua' : session?.role === 'codo' ? 'Cờ đỏ' : 'Chỉ xem';
  // P1-08 (sửa 25/11): cờ đỏ khác đang giữ (lớp, tuần) này — CHỈ qua
  // roster (lịch trực). Lớp trong hồ sơ chỉ là lớp của cờ đỏ, không giữ
  // lớp trực. Người giữ chính mình thì không tính (findDutyHolder loại self).
  const dutyHolder = useMemo(() => {
    if (session?.role !== 'codo') return null;
    return findDutyHolder(state.roster, classId, effectiveWeekId, { id: session.id, name: session.name });
  }, [session, state.roster, classId, effectiveWeekId]);
  const canEdit = useMemo(() => {
    if (!session || session.role === 'viewer' || !draft) return false;
    if (week?.submittedAt) return false;
    if (currentScore && currentScore.status === 'approved') return false;
    if (currentScore && currentScore.status === 'submitted') return false;
    if (session.role === 'codo') {
      if (assignment?.classId !== classId || assignment?.weekId !== effectiveWeekId) return false;
      if (dutyHolder) return false;
      return true;
    }
    return true;
  }, [session, week, currentScore, assignment, classId, effectiveWeekId, draft, dutyHolder]);

  // Bấm "Cài app": Android mở hộp thoại cài đặt của trình duyệt;
  // iPhone không có hộp thoại này nên hiện hướng dẫn thêm thủ công.
  async function installApp() {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice.catch(() => undefined);
      setInstallPrompt(null);
      return;
    }
    if (/iPad|iPhone|iPod/.test(navigator.userAgent)) setMsg('Trên iPhone: bấm nút Chia sẻ (hình vuông có mũi tên lên) rồi chọn "Thêm vào Màn hình chính" nhé.');
  }

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
    setRemoteLoaded(false);
    remoteUpdatedAtRef.current = null;
    remoteVersionRef.current = null;
    lastSavedAtRef.current = null;
    syncedStateJsonRef.current = '';
    savePendingRef.current = false;
    weekGoneDeclinedRef.current = null;
    setSyncStatus('idle'); setSyncErr(''); setConflict(false); setLoadFailed(false); setUseLocalOnly(false);
    setDraft(null); setDirty(false); setWeekId(''); setClassId(''); setTab('tong-quan'); setShowPhieu(false); setReturnReason('');
    setMsg('Đã đăng xuất.');
  }

  // Ban thi đua cập nhật tài khoản (duyệt / đổi vai trò / gán lớp-tuần / khóa / mở lại / từ chối).
  // - Không bao giờ hạ/khóa/xóa tài khoản Ban thi đua đang dùng duy nhất.
  // - Đổi vai trò, khóa tài khoản đều hỏi xác nhận trước.
  async function patchProfile(id: string, patch: Partial<Pick<Profile, 'full_name' | 'role' | 'status' | 'reject_reason' | 'assigned_class_id' | 'assigned_week_id'>>) {
    if (!supabase) { setErrs(['Chưa cấu hình Supabase nên chưa quản lý được tài khoản.']); return; }
    const p = profiles.find(x => x.id === id);
    const isLastAdmin = p?.role === 'admin' && p.status === 'active' && profiles.filter(x => x.role === 'admin' && x.status === 'active').length <= 1;
    if (isLastAdmin && ((patch.role !== undefined && patch.role !== 'admin') || patch.status === 'disabled' || patch.status === 'rejected')) {
      setErrs(['Không thể làm vậy vì đây là tài khoản Ban thi đua đang dùng duy nhất. Cần có ít nhất một tài khoản Ban thi đua khác đang dùng trước.']);
      return;
    }
    // Lớp là bắt buộc: không duyệt/mở lại/đổi sang Cờ đỏ hoặc Chỉ xem
    // khi tài khoản chưa có lớp (kể cả tài khoản cũ đăng ký thiếu lớp).
    const effectiveRole = patch.role ?? p?.role;
    const effectiveStatus = patch.status ?? p?.status;
    const effectiveClassId = patch.assigned_class_id !== undefined ? patch.assigned_class_id : p?.assigned_class_id;
    const resolvedClassId = classIdFromAssigned(effectiveClassId, state.classes);
    if (resolvedClassId && resolvedClassId !== effectiveClassId) patch.assigned_class_id = resolvedClassId;
    if (p && (patch.status === 'active' || patch.role !== undefined) && (effectiveRole === 'codo' || effectiveRole === 'viewer') && effectiveStatus === 'active' && !resolvedClassId) {
      setErrs([`Chưa duyệt được: tài khoản ${p.full_name} chưa có lớp. Gán lớp trước rồi duyệt nhé.`]);
      return;
    }
    const runPatch = async () => {
      try {
        await updateProfile(id, patch);
        setProfiles(prev => prev.map(pp => (pp.id === id ? { ...pp, ...patch } : pp)));
        update(s => s, 'Quản lý tài khoản', `${p?.full_name ?? ''} (${p?.email ?? ''})`);
        setMsg('Đã cập nhật tài khoản.');
      } catch {
        setErrs(['Không cập nhật được tài khoản. Kiểm tra lại Supabase (đã chạy schema.sql chưa).']);
      }
    };
    if (patch.role !== undefined && p && patch.role !== p.role) {
      askConfirm({
        title: `Đổi vai trò của ${p.full_name}?`,
        body: `Vai trò mới: ${patch.role === 'admin' ? 'Ban thi đua' : patch.role === 'codo' ? 'Cờ đỏ trực' : 'Chỉ xem'}.`,
        confirmLabel: 'Đổi vai trò',
        onConfirm: () => { void runPatch(); },
      });
      return;
    }
    if (patch.status === 'disabled' && p) {
      askConfirm({
        title: `Khóa tài khoản ${p.full_name}?`,
        body: `Tài khoản ${p.email} sẽ không vào hệ thống được nữa.`,
        confirmLabel: 'Khóa tài khoản',
        danger: true,
        onConfirm: () => { void runPatch(); },
      });
      return;
    }
    await runPatch();
  }

  // Học sinh đang chờ duyệt tự lưu lớp của mình (màn hình chờ duyệt).
  // pendingClassId có thể là id lớp thật, hoặc "name:TÊN LỚP" khi hệ thống
  // chưa tải được danh sách lớp (màn hình chờ chỉ có danh sách cố định) —
  // lúc đó khớp tên với lớp thật, chưa có lớp thì báo rõ, không lưu sai.
  async function savePendingClass() {
    if (!profile) return;
    let cid = pendingClassId || profile.assigned_class_id || '';
    if (cid.startsWith('name:')) {
      const nm = cid.slice(5);
      const found = state.classes.find(c => c.name.toUpperCase() === nm.toUpperCase());
      if (!found) {
        // Chưa tải được danh sách lớp thật: lưu tạm dạng tên, app tự đổi
        // thành id lớp thật khi Ban thi đua mở app (không phải gán tay).
        if (profile.assigned_class_id === cid) { setPendingMsg(`Đã lưu lớp của bạn: ${nm}. Bạn tải lại trang là vào được ngay.`); return; }
        setPendingBusy(true); setPendingErr(''); setPendingMsg('');
        try {
          await updateProfile(profile.id, { assigned_class_id: cid });
          setProfile({ ...profile, assigned_class_id: cid });
          setPendingClassId(cid);
          setPendingMsg(`Đã lưu lớp của bạn: ${nm}. Bạn tải lại trang là vào được ngay.`);
        } catch (e) {
          setPendingErr(`Chưa lưu được: ${e instanceof Error ? e.message : 'lỗi không rõ'}. Bạn thử lại nhé.`);
        }
        setPendingBusy(false);
        return;
      }
      cid = found.id;
    }
    if (!cid) { setPendingErr('Bạn chọn lớp của mình trước nhé.'); return; }
    setPendingBusy(true); setPendingErr(''); setPendingMsg('');
    try {
      await updateProfile(profile.id, { assigned_class_id: cid });
      setProfile({ ...profile, assigned_class_id: cid });
      setPendingClassId(cid);
      setPendingMsg(`Đã lưu lớp của bạn: ${state.classes.find(c => c.id === cid)?.name ?? ''}. Bạn tải lại trang là vào được ngay.`);
    } catch (e) {
      setPendingErr(`Chưa lưu được: ${e instanceof Error ? e.message : 'lỗi không rõ'}. Bạn thử lại nhé.`);
    }
    setPendingBusy(false);
  }

  // Ban thi đua xóa tài khoản: gỡ hồ sơ khỏi bảng profiles, người đó không vào app được nữa.
  // Không xóa được tài khoản của chính mình (báo rõ thay vì lặng lẽ bỏ qua),
  // không xóa tài khoản Ban thi đua đang dùng duy nhất. Phân công trực
  // mang tên tài khoản này cũng được xóa theo. Phiếu đã nhập vẫn giữ lại.
  async function removeProfile(id: string) {
    if (!supabase) { setErrs(['Chưa cấu hình Supabase nên chưa quản lý được tài khoản.']); return; }
    const p = profiles.find(x => x.id === id);
    if (!p) return;
    if (session?.id === id) { setErrs(['Không xóa được tài khoản của chính mình.']); return; }
    const isLastAdmin = p.role === 'admin' && p.status === 'active' && profiles.filter(x => x.role === 'admin' && x.status === 'active').length <= 1;
    if (isLastAdmin) { setErrs(['Không xóa được vì đây là tài khoản Ban thi đua đang dùng duy nhất. Cần có ít nhất một tài khoản Ban thi đua khác đang dùng trước.']); return; }
    askConfirm({
      title: `Xóa tài khoản ${p.full_name}?`,
      body: `Người này (${p.email}) sẽ không đăng nhập vào hệ thống được nữa. Phiếu đã nhập vẫn giữ lại.`,
      consequences: ['Phân công trực theo tên người này cũng bị xóa.'],
      confirmLabel: 'Xóa tài khoản',
      danger: true,
      onConfirm: () => { void (async () => {
        try {
          await deleteProfile(id);
          setProfiles(prev => prev.filter(x => x.id !== id));
          update(s => ({ ...s, roster: s.roster.filter(r => r.name !== p.full_name) }), 'Xóa tài khoản', `${p.full_name} (${p.email})`);
          setMsg('Đã xóa tài khoản.');
        } catch {
          setErrs(['Không xóa được tài khoản. Kiểm tra lại Supabase (đã chạy dòng chính sách xóa trong schema.sql chưa).']);
        }
      })(); },
    });
  }

  function update(fn: (s: AppState) => AppState, logAction?: string, logDetail?: string, logScoreRefs?: string | string[]) {
    setState(prev => {
      const next = fn(prev);
      // Nhật ký giữ tối đa 300 dòng gần nhất (tránh phình bộ nhớ local).
      if (logAction) {
        const refs = (Array.isArray(logScoreRefs) ? logScoreRefs : logScoreRefs ? [logScoreRefs] : []).map(id => `[score:${id}]`).join(' ');
        next.logs = [...next.logs, { id: uid(), time: nowStr(), actor: session?.name ?? 'Hệ thống', role: roleLabel, action: logAction, detail: `${logDetail ?? ''}${refs ? ` ${refs}` : ''}` }].slice(-300);
      }
      return next;
    });
  }
  function setD<K extends keyof Details>(key: K, v: Details[K]) {
    if (!draft) return;
    // Cập nhật theo hàm (functional update): các lần sửa liên tiếp nhanh
    // (giữ nút +/− trong khi gõ tên HS, bấm hai nút gần nhau) không được
    // dùng bản nháp cũ đóng kín trong closure — nếu không, lần sửa sau
    // ghi đè toàn bộ bản nháp cũ lên và xóa mất lần sửa trước đó.
    setDraft(prev => prev ? { ...prev, [key]: v } : prev); setDirty(true);
  }
  // Chuyển đi khi đang sửa dở: hỏi trong app thay vì window.confirm.
  // Chưa sửa gì thì chạy ngay; đang sửa dở thì hiện hộp thoại, bấm Xác
  // nhận mới chạy tiếp (Hủy thì ở lại, bản nháp còn nguyên).
  function confirmDirtyAsync(action: () => void) {
    if (!dirty) { action(); return; }
    askConfirm({
      title: 'Chưa lưu phiếu đang sửa',
      body: 'Phiếu đang sửa chưa lưu & nộp. Chuyển đi sẽ mất số liệu chưa lưu.',
      confirmLabel: 'Chuyển đi (mất bản nháp)',
      danger: true,
      onConfirm: action,
    });
  }
  function switchTab(t: string) { confirmDirtyAsync(() => { setTab(t); setDirty(false); }); }
  function switchClass(id: string) { confirmDirtyAsync(() => setClassId(id)); }

  function saveScore(status: 'draft' | 'submitted') {
    if (!draft || !week || !classId) return;
    // P1-08: kiểm tra lại với dữ liệu MỚI NHẤT ngay trước khi lưu — phiếu
    // có thể đã được nộp/duyệt, tuần đã chốt, hoặc lớp đã có cờ đỏ khác
    // giữ trong lúc mình đang sửa (đồng bộ 45 giây chưa kịp về máy này).
    // Dùng stateRef, không dùng bản render cũ (canEdit).
    const latest = stateRef.current;
    const latestScore = latest.scores.find(s => s.weekId === week.id && s.classId === classId);
    if (latestScore && (latestScore.status === 'submitted' || latestScore.status === 'approved')) { setErrs(['Phiếu này vừa được nộp/duyệt (có thể từ máy khác) nên không ghi đè được. Tải lại trang để xem bản mới nhất nhé.']); return; }
    if (latest.weeks.find(w => w.id === week.id)?.submittedAt) { setErrs(['Tuần này vừa được chốt (có thể từ máy khác) nên không lưu được nữa.']); return; }
    if (session?.role === 'codo') {
      const holder = findDutyHolder(latest.roster, classId, week.id, { id: session.id, name: session.name });
      if (holder) { setErrs([`Lớp này đã có cờ đỏ ${holder.name} trực ${week.label} — phiếu đang do bạn ấy giữ, bạn không lưu đè được. Liên hệ Ban thi đua nếu trực thay nhé.`]); return; }
    }
    // Chốt khóa: phiếu đã nộp/duyệt hoặc tuần đã chốt thì không ai lưu đè
    // được nữa (kể cả cờ đỏ tự chọn lại lớp) — Ban thi đua phải mở lại trước.
    if (!canEdit) { setErrs(['Phiếu này không sửa được nữa (đã nộp, đã duyệt hoặc tuần đã chốt). Ban thi đua mở lại thì mới sửa được.']); return; }
    const errors = status === 'submitted' ? validateDetails(draft) : [];
    if (errors.length) { setErrs(errors); setMsg(''); return; }
    setErrs([]);
    const clsName = state.classes.find(c => c.id === classId)?.name ?? classId;
    const c = calcScore(draft);
    const scoreId = latestScore?.id ?? uid();
    const diff = detailsDiff(latestScore?.details, draft);
    update(prev => {
      const ex = prev.scores.find(s => s.weekId === week.id && s.classId === classId);
      const base: Score = ex ?? { id: scoreId, weekId: week.id, classId, details: draft, status: 'draft' };
      const ns: Score = { ...base, details: draft, status: status === 'submitted' ? 'approved' : status, updatedBy: session?.name, updatedAt: nowStr(),
        submittedBy: status === 'submitted' ? session?.name : base.submittedBy,
        submittedAt: status === 'submitted' ? nowStr() : base.submittedAt,
        approvedBy: status === 'submitted' ? session?.name : base.approvedBy,
        approvedAt: status === 'submitted' ? nowStr() : base.approvedAt,
        returnReason: status === 'submitted' ? undefined : base.returnReason };
      return { ...prev, scores: ex ? prev.scores.map(s => s.id === ex.id ? ns : s) : [...prev.scores, ns] };
    }, status === 'submitted' ? 'Nộp phiếu' : 'Lưu nháp', `${clsName} — ${week.label}: ${c.final}đ-${c.cls}${diff.length ? `; thay đổi: ${diff.join('; ')}` : '; không thay đổi số liệu'}`, scoreId);
    setDirty(false);
    // "Đã lưu" chỉ hiện sau khi máy chủ xác nhận (đồng bộ xong) — trước
    // đó chỉ báo "đang đồng bộ". Chế độ máy này (không Supabase) thì lưu
    // trên máy là xong ngay.
    const doneMsg = status === 'submitted' ? `Đã gửi phiếu lớp ${clsName}: ${c.final}đ, loại ${c.cls}. Phiếu tính vào xếp hạng ngay, không cần duyệt.` : `Đã lưu nháp phiếu lớp ${clsName}.`;
    if (isSupabaseConfigured) {
      lastSaveNoteRef.current = doneMsg;
      setMsg(`Đã ghi phiếu lớp ${clsName}${status === 'submitted' ? ` (${c.final}đ, loại ${c.cls})` : ' (nháp)'} — đang đồng bộ lên máy chủ…`);
    } else setMsg(doneMsg);
  }
  function approveScore() {
    if (!currentScore || session?.role !== 'admin') return;
    // Chỉ duyệt phiếu đang Chờ duyệt và đủ điều kiện nộp (đủ giờ, số liệu hợp lệ).
    if (currentScore.status !== 'submitted') { setErrs(['Chỉ duyệt được phiếu đang ở trạng thái Chờ duyệt.']); return; }
    const errors = validateDetails(currentScore.details);
    if (errors.length) { setErrs([`Phiếu chưa đủ điều kiện duyệt: ${errors[0]}`]); return; }
    const clsName = state.classes.find(c => c.id === currentScore.classId)?.name ?? '';
    const c = calcScore(currentScore.details);
    askConfirm({
      title: `Duyệt phiếu lớp ${clsName}?`,
      body: `Phiếu ${c.final}đ, loại ${c.cls}. Phiếu đã duyệt sẽ vào xếp hạng chính thức.`,
      confirmLabel: 'Duyệt phiếu',
      onConfirm: () => {
        update(prev => ({ ...prev, scores: prev.scores.map(s => s.id === currentScore.id ? { ...s, status: 'approved', approvedBy: session?.name, approvedAt: nowStr() } : s) }), 'Duyệt phiếu', `${clsName} — ${week?.label}: ${c.final}đ-${c.cls}`, currentScore.id);
        setMsg(`Đã duyệt phiếu lớp ${clsName}.`); setDraft(currentScore.details);
      },
    });
  }
  // Cờ đỏ tự chọn lớp trực tuần hiện tại: ghi thành phân công (roster) để
  // Ban thi đua thấy trong Quản lý; chọn lại thì cập nhật dòng cũ, không
  // nhân đôi. Sau khi chọn, phân công này được ưu tiên như gán tay.
  function confirmDutyPick(classId: string) {
    if (!week || session?.role !== 'codo' || !classId) return;
    confirmDirtyAsync(() => {
    // P1-08: kiểm tra lại trước khi ghi phân công — lớp có thể vừa có cờ
    // đỏ khác giữ hoặc vừa có phiếu đã nộp/duyệt trong lúc mình đang chọn.
    const pickHolder = findDutyHolder(stateRef.current.roster, classId, week.id, { id: session.id, name: session.name });
    if (pickHolder) { setErrs([`Lớp ${state.classes.find(c => c.id === classId)?.name ?? ''} đã có cờ đỏ ${pickHolder.name} trực ${week.label} — bạn liên hệ Ban thi đua nếu trực thay nhé.`]); setShowDutyPicker(false); return; }
    const pickScore = stateRef.current.scores.find(s => s.weekId === week.id && s.classId === classId);
    if (pickScore && (pickScore.status === 'submitted' || pickScore.status === 'approved')) { setErrs([`Lớp ${state.classes.find(c => c.id === classId)?.name ?? ''} đã có phiếu ${STATUS_LABEL[pickScore.status]} — phiếu đã khóa, không nhập lại được.`]); setShowDutyPicker(false); return; }
    const clsName = state.classes.find(c => c.id === classId)?.name ?? '';
    update(prev => {
      const roster = [...prev.roster];
      const i = roster.findIndex(r => r.name === session.name && r.weekId === week.id);
      if (i >= 0) roster[i] = { ...roster[i], classId, active: true };
      else roster.push({ id: uid(), name: session.name, classId, weekId: week.id, active: true });
      return { ...prev, roster };
    }, 'Tự chọn lớp trực', `${session.name} — ${clsName} — ${week.label}`);
    setShowDutyPicker(false);
    setWeekId(week.id); setClassId(classId);
    });
  }
  function returnScore() {
    if (!currentScore || session?.role !== 'admin' || !returnReason.trim()) { setErrs(['Trả lại phiếu phải ghi rõ lý do.']); return; }
    if (currentScore.status !== 'submitted' && currentScore.status !== 'approved') { setErrs(['Chỉ trả lại được phiếu đã gửi.']); return; }
    const clsName = state.classes.find(c => c.id === currentScore.classId)?.name ?? '';
    askConfirm({
      title: `Trả lại phiếu lớp ${clsName}?`,
      body: `Lý do: “${returnReason.trim()}”. Cờ đỏ sẽ sửa lại rồi nộp lại.`,
      confirmLabel: 'Trả lại phiếu',
      onConfirm: () => {
        update(prev => ({ ...prev, scores: prev.scores.map(s => s.id === currentScore.id ? { ...s, status: 'returned', returnReason: returnReason.trim(), approvedBy: undefined, approvedAt: undefined } : s), weeks: week?.submittedAt ? prev.weeks.map(w => w.id === week.id ? { ...w, submittedAt: null, submittedBy: null } : w) : prev.weeks }), 'Trả lại phiếu', `${clsName} — ${week?.label} — Lý do: ${returnReason.trim()}`, currentScore.id);
        setMsg(`Đã trả lại phiếu lớp ${clsName}.`); setReturnReason(''); setDraft(currentScore.details);
      },
    });
  }
  // Hủy duyệt khi Ban thi đua lỡ duyệt nhầm: phiếu trở về nháp để sửa
  // lại (xóa cả người/giờ duyệt cũ và người/giờ nộp cũ). Nếu tuần đã chốt
  // thì mở lại luôn tuần — không thì phiếu thành nháp mà tuần vẫn khóa,
  // không sửa được.
  function reopenScore() {
    if (!currentScore || session?.role !== 'admin') return;
    const clsName = state.classes.find(c => c.id === currentScore.classId)?.name ?? '';
    const weekClosed = !!week?.submittedAt;
    const isApproved = currentScore.status === 'approved';
    askConfirm({
      title: isApproved ? `Hủy duyệt phiếu lớp ${clsName}?` : `Mở lại phiếu lớp ${clsName}?`,
      body: isApproved
        ? (weekClosed ? `Tuần đang chốt — hủy duyệt sẽ mở lại cả ${week?.label} cho tất cả các lớp.` : 'Phiếu trở về bản nháp để sửa lại.')
        : 'Phiếu trở về bản nháp để sửa lại.',
      confirmLabel: isApproved ? 'Hủy duyệt' : 'Mở lại phiếu',
      onConfirm: () => {
        update(prev => ({
          ...prev,
          scores: prev.scores.map(s => s.id === currentScore.id ? { ...s, status: 'draft', returnReason: undefined, approvedBy: undefined, approvedAt: undefined, submittedBy: undefined, submittedAt: undefined } : s),
          weeks: weekClosed && week ? prev.weeks.map(w => w.id === week.id ? { ...w, submittedAt: null, submittedBy: null } : w) : prev.weeks,
        }), weekClosed ? 'Hủy duyệt phiếu + mở lại tuần' : 'Hủy duyệt phiếu', `${clsName} — ${week?.label}${weekClosed ? ' (tuần đã chốt nên mở lại luôn tuần)' : ''}`, currentScore.id);
        setMsg(weekClosed ? `Đã hủy duyệt phiếu lớp ${clsName} và mở lại ${week?.label} để sửa.` : `Đã hủy duyệt phiếu lớp ${clsName}. Phiếu trở về nháp để sửa lại.`);
      },
    });
  }
  function closeWeek() {
    if (!week || session?.role !== 'admin') return;
    const missing = state.classes.filter(c => !state.scores.some(s => s.weekId === week.id && s.classId === c.id && s.status === 'approved'));
    if (missing.length) { setErrs([`Chưa chốt được tuần: còn ${missing.length} lớp chưa gửi phiếu (${missing.map(c => c.name).join(', ')}).`]); return; }
    askConfirm({
      title: `Nộp & chốt ${week.label}?`,
      body: 'Sau khi chốt, các lớp không sửa phiếu được nữa (Ban thi đua vẫn mở lại được).',
      confirmLabel: 'Nộp & chốt tuần',
      onConfirm: () => {
        setErrs([]);
        update(prev => ({ ...prev, weeks: prev.weeks.map(w => w.id === week.id ? { ...w, submittedAt: nowStr(), submittedBy: session?.name } : w) }), 'Nộp & chốt tuần', week.label);
        setMsg(`Đã nộp & chốt ${week.label}.`);
      },
    });
  }
  function reopenWeek() {
    if (!week || session?.role !== 'admin') return;
    askConfirm({
      title: `Mở lại ${week.label}?`,
      body: 'Các lớp sẽ sửa được phiếu trở lại.',
      confirmLabel: 'Mở lại tuần',
      onConfirm: () => {
        update(prev => ({ ...prev, weeks: prev.weeks.map(w => w.id === week.id ? { ...w, submittedAt: null, submittedBy: null } : w) }), 'Mở lại tuần', week.label);
        setMsg(`Đã mở lại ${week.label}.`);
      },
    });
  }
  function deleteScore() {
    if (!currentScore || session?.role !== 'admin') return;
    const clsName = state.classes.find(c => c.id === currentScore.classId)?.name ?? '';
    askConfirm({
      title: `Xóa phiếu lớp ${clsName}?`,
      body: 'Phiếu sẽ bị xóa khỏi hệ thống. Cờ đỏ cần nhập lại từ đầu nếu lớp này vẫn phải có phiếu.',
      confirmLabel: 'Xóa phiếu',
      danger: true,
      onConfirm: () => {
        update(prev => ({ ...prev, scores: prev.scores.filter(s => s.id !== currentScore.id) }), 'Xóa phiếu', `${clsName} — ${week?.label}`, currentScore.id);
        setMsg(`Đã xóa phiếu lớp ${clsName}.`); setDraft(emptyDetails()); setDirty(false); setReturnReason('');
      },
    });
  }
  function reopenScoreById(score: Score) {
    if (session?.role !== 'admin') return;
    const clsName = state.classes.find(c => c.id === score.classId)?.name ?? '';
    askConfirm({
      title: `Sửa lại phiếu lớp ${clsName}?`,
      body: 'Phiếu sẽ về trạng thái Nháp để Ban thi đua chỉnh sửa điểm số ngay. Sửa xong bấm Lưu & nộp phiếu để tính lại.',
      confirmLabel: 'Sửa lại phiếu',
      onConfirm: () => {
        update(prev => ({ ...prev, weeks: prev.weeks.map(w => w.id === score.weekId ? { ...w, submittedAt: null, submittedBy: null } : w), scores: prev.scores.map(x => x.id === score.id ? { ...x, status: 'draft', approvedBy: undefined, approvedAt: undefined, submittedBy: undefined, submittedAt: undefined, returnReason: undefined } : x) }), 'Sửa lại phiếu', `${clsName} — ${week?.label}`, score.id);
        setClassId(score.classId); setDraft(score.details); setDirty(false); setReturnReason(''); setTab('nhap-diem'); setMsg(`Đã mở phiếu lớp ${clsName} để sửa điểm.`);
      },
    });
  }
  function deleteScoreById(score: Score) {
    if (session?.role !== 'admin') return;
    const clsName = state.classes.find(c => c.id === score.classId)?.name ?? '';
    askConfirm({
      title: `Xóa phiếu lớp ${clsName}?`,
      body: 'Phiếu sẽ bị xóa khỏi hệ thống. Cờ đỏ cần nhập lại từ đầu nếu lớp này vẫn phải có phiếu.',
      confirmLabel: 'Xóa phiếu',
      danger: true,
      onConfirm: () => {
        update(prev => ({ ...prev, scores: prev.scores.filter(x => x.id !== score.id) }), 'Xóa phiếu', `${clsName} — ${week?.label}`, score.id);
        if (classId === score.classId) { setDraft(emptyDetails()); setDirty(false); }
        setMsg(`Đã xóa phiếu lớp ${clsName}.`);
      },
    });
  }
  function copyPrevWeek() {
    if (!draft || !classId) return;
    if (state.weeks.length < 2) { setMsg('Chưa có tuần trước để chép.'); return; }
    // Tuần trước = tuần có số tuần lớn nhất mà nhỏ hơn tuần hiện tại
    // (không dùng vị trí trong mảng — mảng có thể không theo thứ tự).
    const curIdx = state.weeks.findIndex(w => w.id === effectiveWeekId);
    const curNum = curIdx >= 0 ? weekNumberOf(state.weeks[curIdx], curIdx + 1) : 0;
    const prevWeek = state.weeks
      .map((w, i) => ({ w, n: weekNumberOf(w, i + 1) }))
      .filter(x => x.n < curNum)
      .sort((a, b) => b.n - a.n)[0]?.w;
    if (!prevWeek) { setMsg('Chưa có tuần trước để chép.'); return; }
    const doCopy = () => {
      const prevScore = state.scores.find(s => s.weekId === prevWeek.id && s.classId === classId);
      if (!prevScore) { setMsg(`Lớp này chưa có phiếu ở ${prevWeek.label}.`); return; }
      setDraft(dropLegacyWhenSplit(prevScore.details)); setDirty(true); setMsg(`Đã chép số liệu từ ${prevWeek.label}. Nhớ kiểm tra rồi Lưu & nộp.`);
    };
    if (dirty) {
      askConfirm({
        title: 'Chép đè bản nháp đang sửa?',
        body: `Phiếu đang sửa chưa lưu sẽ bị thay bằng số liệu ${prevWeek.label}.`,
        confirmLabel: 'Chép đè',
        danger: true,
        onConfirm: doCopy,
      });
      return;
    }
    doCopy();
  }
  async function doExportDocxWeek() {
    if (!week) return;
    // File xếp hạng chỉ gồm phiếu đã duyệt (D2).
    try { const { exportWeekDocx } = await import('./docxExport'); const blob = await exportWeekDocx(state, week, true); downloadBlob(blob, safeFilename(`TONG_HOP_THI_DUA_${week.label}_${stamp()}.docx`)); update(s => s, 'Xuất file .docx', week.label); setMsg('Đã tải file .docx tổng hợp tuần.'); }
    catch { setErrs(['Không xuất được file .docx. Thử lại sau.']); }
  }
  async function doExportDocxWeekNoRank() {
    if (!week) return;
    try { const { exportWeekDocxNoRank } = await import('./docxExport'); const blob = await exportWeekDocxNoRank(state, week); downloadBlob(blob, safeFilename(`TONG_HOP_THI_DUA_${week.label}_KHONG_XEP_HANG_${stamp()}.docx`)); update(s => s, 'Xuất file .docx (không xếp hạng)', week.label); setMsg('Đã tải file .docx tổng hợp tuần (không xếp hạng).'); }
    catch { setErrs(['Không xuất được file .docx. Thử lại sau.']); }
  }
  async function doExportDocxMonth(weeks: Week[], monthName: string) {
    try { const { exportMonthDocx } = await import('./docxExport'); const blob = await exportMonthDocx(state, weeks, monthName); downloadBlob(blob, safeFilename(`TONG_HOP_THI_DUA_${monthName}_${stamp()}.docx`)); update(s => s, 'Xuất file .docx tổng hợp tháng', monthName); setMsg(`Đã tải file .docx tổng hợp ${monthName}.`); }
    catch { setErrs(['Không xuất được file .docx tổng hợp tháng. Thử lại sau.']); }
  }
  async function doExportDocxClass() {
    if (!currentScore) return;
    try { const { exportClassDocx } = await import('./docxExport'); const blob = await exportClassDocx(state, currentScore); downloadBlob(blob, safeFilename(`PHIEU_${state.classes.find(c => c.id === currentScore.classId)?.name ?? ''}_${week?.label ?? ''}_${stamp()}.docx`)); setMsg('Đã tải file .docx phiếu lớp.'); }
    catch { setErrs(['Không xuất được file .docx phiếu lớp.']); }
  }
  function exportCsv() {
    if (!week) return;
    const rows = state.scores.filter(s => s.weekId === week.id && s.status === 'approved')
      .sort((a, b) => calcScore(b.details).final - calcScore(a.details).final)
      .map((s, i) => { const c = calcScore(s.details); return [String(i + 1), state.classes.find(cl => cl.id === s.classId)?.name ?? '', hocTapLines(s.details).join('; '), neNepLines(s.details).join('; '), `${c.final}đ-${c.cls}`, STATUS_LABEL[s.status]]; });
    downloadBlob(new Blob([toCsv([['TT', 'Lớp', 'Học tập', 'Nề nếp', 'Tổng điểm - Xếp loại', 'Trạng thái'], ...rows])], { type: 'text/csv;charset=utf-8' }), safeFilename(`XEP_HANG_${week.label}_${stamp()}.csv`));
    update(s => s, 'Xuất file CSV', week.label);
  }
  function exportJson() {
    downloadBlob(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `tong-thi-dua-sao-luu_${stamp()}.json`);
    setMsg('Đã tải file sao lưu JSON. Giữ file này để khôi phục dữ liệu khi cần.');
  }
  // Nhập JSON sao lưu: hỏi xác nhận, tải bản sao lưu hiện tại trước,
  // kiểm tra toàn bộ file rồi mới nhập; file lỗi thì từ chối toàn bộ,
  // dữ liệu hiện tại giữ nguyên.
  function importJson(file: File) {
    askConfirm({
      title: 'Nhập file sao lưu?',
      body: 'Nhập file sao lưu sẽ THAY TOÀN BỘ dữ liệu hiện tại (tuần, lớp, phiếu, phân công, nhật ký).',
      consequences: ['Trước khi nhập, hệ thống sẽ tải về một bản sao lưu JSON của dữ liệu hiện tại.'],
      confirmLabel: 'Nhập file',
      danger: true,
      onConfirm: () => {
        exportJson();
        const reader = new FileReader();
        reader.onload = () => {
          let parsed: unknown;
          try { parsed = JSON.parse(String(reader.result)); }
          catch { setErrs(['File sao lưu không đúng định dạng JSON.']); return; }
          const res = validateImportedState(parsed);
          if (!res.ok) { setErrs([`Không nhập được file sao lưu: ${res.error} Dữ liệu hiện tại vẫn giữ nguyên.`]); return; }
          setState(res.state);
          update(s => s, 'Nhập JSON sao lưu', file.name);
          setMsg('Đã nhập dữ liệu sao lưu thành công.');
        };
        reader.readAsText(file);
      },
    });
  }
  function copyZalo() {
    if (!week) return;
    const rows = state.scores.filter(s => s.weekId === week.id && s.status === 'approved').map(s => ({ s, c: calcScore(s.details) })).sort((a, b) => b.c.final - a.c.final);
    const text = `TỔNG HỢP THI ĐUA ${week.label.toUpperCase()}\n` + rows.map(({ s, c }, i) => `${i + 1}. ${state.classes.find(x => x.id === s.classId)?.name}: ${c.final}đ-${c.cls}`).join('\n');
    navigator.clipboard?.writeText(text).then(() => setMsg('Đã chép bảng xếp hạng để gửi Zalo.')).catch(() => setErrs(['Không chép được, trình duyệt chặn clipboard.']));
  }
  function downloadRankingImage() {
    if (!week || !rankedScores.length) { setErrs(['Chưa có lớp nào được duyệt để tạo ảnh xếp hạng.']); return; }
    const W = 1080;
    const rowH = 72;
    const H = 300 + rankedScores.length * rowH + 110;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) { setErrs(['Trình duyệt chưa tạo được ảnh xếp hạng.']); return; }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#166534'; ctx.fillRect(0, 0, W, 190);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
    ctx.font = '700 34px Arial, sans-serif'; ctx.fillText('ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ', W / 2, 62);
    ctx.font = '800 52px Arial, sans-serif'; ctx.fillText(`XẾP HẠNG THI ĐUA — ${week.label.toUpperCase()}`, W / 2, 128);
    ctx.font = '400 28px Arial, sans-serif'; ctx.fillText('Chỉ tính phiếu đã duyệt', W / 2, 166);
    const clsColor: Record<string, string> = { A: '#15803d', B: '#2563eb', C: '#d97706', D: '#dc2626' };
    rankedScores.forEach((sc, i) => {
      const y = 230 + i * rowH;
      const c = calcScore(sc.details);
      const clsName = state.classes.find(x => x.id === sc.classId)?.name ?? sc.classId;
      ctx.fillStyle = i % 2 ? '#f8fafc' : '#ffffff'; ctx.fillRect(40, y, W - 80, rowH - 8);
      ctx.fillStyle = i === 0 ? '#f59e0b' : i === 1 ? '#9ca3af' : i === 2 ? '#d97706' : '#e5e7eb';
      ctx.beginPath(); ctx.arc(95, y + 32, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = i < 3 ? '#ffffff' : '#374151'; ctx.font = '800 28px Arial, sans-serif'; ctx.fillText(String(i + 1), 95, y + 42);
      ctx.fillStyle = '#111827'; ctx.textAlign = 'left'; ctx.font = '800 36px Arial, sans-serif'; ctx.fillText(clsName, 150, y + 44);
      ctx.textAlign = 'right'; ctx.fillText(`${c.final}đ`, W - 190, y + 44);
      ctx.fillStyle = clsColor[c.cls] ?? '#374151'; ctx.font = '800 32px Arial, sans-serif'; ctx.fillText(c.cls, W - 95, y + 44);
      ctx.textAlign = 'center';
    });
    ctx.fillStyle = '#6b7280'; ctx.font = '400 24px Arial, sans-serif';
    ctx.fillText('Hệ thống thi đua cờ đỏ — THPT Hùng Vương - Quảng Phú', W / 2, H - 42);
    canvas.toBlob(blob => {
      if (!blob) { setErrs(['Chưa tạo được ảnh xếp hạng.']); return; }
      downloadBlob(blob, safeFilename(`XEP_HANG_${week.label}_${stamp()}.png`));
      setMsg('Đã tải ảnh xếp hạng để gửi Zalo.');
    }, 'image/png');
  }
  // Chép tin nhắn nhắc các lớp chưa nộp phiếu (để gửi Zalo).
  function copyReminder() {
    if (!week) return;
    const missingNames = notSubmittedClasses(state, week.id).map(c => c.name);
    if (!missingNames.length) { setMsg('Tất cả các lớp đã nộp phiếu.'); return; }
    const dl = deadlineInfo(weekDeadline(state.settings, week.id));
    const text = `Nhắc nộp phiếu thi đua ${week.label.toUpperCase()}${week.dateRange ? ` (${week.dateRange})` : ''}${dl ? `\nHạn nộp: ${dl.label}${dl.overdue ? ' — đã quá hạn' : ''}.` : ''}\nCác lớp chưa nộp phiếu: ${missingNames.join(', ')}.\nNhờ các lớp nộp phiếu đúng hạn nhé. Cảm ơn các lớp!`;
    navigator.clipboard?.writeText(text).then(() => setMsg('Đã chép tin nhắc để gửi Zalo.')).catch(() => setErrs(['Không chép được, trình duyệt chặn clipboard.']));
  }

  const approvedScores = useMemo(() => week ? state.scores.filter(s => s.weekId === week.id && s.status === 'approved').sort((a, b) => calcScore(b.details).final - calcScore(a.details).final) : [], [state.scores, week]);
  const rankedScores = useMemo(() => rankGroup === 'all' ? approvedScores : approvedScores.filter(s => classGroup(state.classes.find(c => c.id === s.classId)?.name ?? '') === rankGroup), [approvedScores, rankGroup, state.classes]);
  // Các tháng có tuần (khối 4 tuần, như tab Tổng hợp) + xếp hạng tháng theo
  // điểm trung bình các phiếu đã duyệt — chỉ tính phiếu đã duyệt.
  const rankMonths = useMemo(() => {
    const map = new Map<number, Week[]>();
    state.weeks.forEach((w, i) => { const b = monthBlockOf(w, i + 1); const arr = map.get(b) ?? []; arr.push(w); map.set(b, arr); });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [state.weeks]);
  const selRankMonth = rankMonthSel === '' ? (rankMonths.length ? rankMonths[rankMonths.length - 1][0] : 0) : rankMonthSel;
  const rankMonthWeeks = rankMonths.find(([m]) => m === selRankMonth)?.[1] ?? [];
  const monthRanked = useMemo(() => {
    let r = 0;
    return [...state.classes]
      .map(c => ({ c, a: classAvg(state, c.id, rankMonthWeeks.map(w => w.id)), cov: classCoverage(state, c.id, rankMonthWeeks.map(w => w.id)) }))
      .sort((x, y) => compareAvg(x.a, y.a))
      .filter(x => rankGroup === 'all' || classGroup(x.c.name) === rankGroup)
      .map(x => ({ ...x, rank: x.a === null ? null : ++r }));
  }, [state.classes, rankMonthWeeks, rankGroup]);
  // Cờ đỏ chỉ xem được hoạt động của chính mình trong nhật ký.
  const myLogs = useMemo(() => [...state.logs].reverse().filter(l => l.actor === session?.name), [state.logs, session?.name]);
  const logQuery = logSearch.trim().toLocaleLowerCase('vi-VN');
  const logMatches = (l: { action: string; detail: string; actor: string; role: string; time: string }) => (!logAction || l.action === logAction) && (!logQuery || `${l.action} ${cleanLogDetail(l.detail)} ${l.actor} ${l.role} ${l.time}`.toLocaleLowerCase('vi-VN').includes(logQuery));
  const visibleLogs = [...state.logs].reverse().filter(logMatches);
  const visibleMyLogs = myLogs.filter(logMatches);
  const filteredClasses = state.classes.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));
  const visibleClasses = session?.role === 'codo' && assignment ? state.classes.filter(c => c.id === assignment.classId) : filteredClasses;

  if (!session) {
    // --- Chế độ Supabase: đăng nhập bằng email + mật khẩu ---
    if (isSupabaseConfigured) {
      if (!authReady) {
        return (<div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header><main className="wrap"><div className="card"><p>Đang kiểm tra phiên đăng nhập…</p>{authErr && <><div className="err">{authErr}</div><div className="row"><button className="btn" type="button" onClick={() => { setAuthErr(''); setAuthRetry(r => r + 1); }}>Thử lại</button></div></>}</div></main><AppFooter /></div>);
      }
      if (authUser && profile && profile.status === 'rejected') {
        return (
          <div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header>
          <main className="wrap"><div className="card"><h2>Tài khoản của bạn đã bị từ chối</h2>
          <p>Xin chào <b>{profile.full_name}</b> ({profile.email}). Ban thi đua đã từ chối tài khoản này{profile.reject_reason ? ` — lý do: ${profile.reject_reason}` : ''}. Bạn liên hệ Ban thi đua để biết thêm nhé.</p>
          <div className="row"><a className="btn zalo" href={BAN_THI_DUA_ZALO_URL} target="_blank" rel="noreferrer">Liên hệ Ban thi đua qua Zalo</a><button className="btn grey" type="button" onClick={handleSignOut}>Đăng xuất</button></div></div></main><AppFooter /></div>
        );
      }
      if (authUser && profile && (profile.status === 'pending' || profile.status === 'disabled')) {
        const pendingClasses = state.classes.length > 0 ? state.classes.map(c => ({ id: c.id, name: c.name })) : DUTY_CLASSES.map(c => ({ id: `name:${c}`, name: c }));
        const assignedName = assignedClassName(profile.assigned_class_id, state.classes);
        return (
          <div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header>
          <main className="wrap"><div className="card"><h2>{profile.status === 'pending' ? 'Tài khoản đang chờ Ban thi đua duyệt' : 'Tài khoản đã bị khóa'}</h2>
          <p>Xin chào <b>{profile.full_name}</b> ({profile.email}). {profile.status === 'pending' ? 'Tài khoản của bạn đang chờ Ban thi đua duyệt. Sau khi được duyệt, bạn đăng nhập lại là vào được hệ thống.' : 'Tài khoản của bạn đã bị Ban thi đua khóa. Bạn liên hệ Ban thi đua để được mở lại.'}</p>
          <div className="row"><a className="btn zalo" href={BAN_THI_DUA_ZALO_URL} target="_blank" rel="noreferrer">Liên hệ Ban thi đua qua Zalo</a><button className="btn grey" type="button" onClick={handleSignOut}>Đăng xuất</button></div></div>
          {profile.status === 'pending' && (profile.role === 'codo' || profile.role === 'viewer') && (
            <div className="card"><h2>Hoàn thiện thông tin của bạn</h2>
            <p>{!profile.assigned_class_id
              ? (profile.role === 'codo' ? 'Tài khoản của bạn chưa có lớp. Bạn chọn lớp mình đang học và bấm “Lưu lớp của tôi” để Ban thi đua duyệt nhé. Lớp trực thì theo lịch trực, hoặc bạn tự chọn khi vào nhập điểm.' : 'Tài khoản của bạn chưa có lớp chủ nhiệm. Bạn chọn lớp mình chủ nhiệm và bấm “Lưu lớp của tôi” để Ban thi đua duyệt nhé.')
              : (profile.role === 'codo' ? 'Trong lúc chờ duyệt, bạn chọn sẵn lớp mình đang học để Ban thi đua khỏi phải hỏi lại nhé. Lớp trực thì theo lịch trực, hoặc bạn tự chọn khi vào nhập điểm.' : 'Trong lúc chờ duyệt, bạn chọn sẵn lớp mình chủ nhiệm để Ban thi đua khỏi phải hỏi lại nhé.')}</p>
            <label>{profile.role === 'codo' ? 'Lớp của bạn' : 'Lớp chủ nhiệm'}</label>
            {state.classes.length === 0 && <p>Danh sách lớp chưa tải được — chọn theo danh sách cố định bên dưới, hệ thống sẽ khớp lớp khi có dữ liệu.</p>}
            {profile.assigned_class_id && !assignedName && <p>Đã gán lớp cho bạn rồi (đang chờ tải danh sách lớp để hiện tên).</p>}
            <select value={pendingClassId || (assignedName ? (classIdFromAssigned(profile.assigned_class_id, state.classes) ?? profile.assigned_class_id ?? '') : '')} onChange={e => setPendingClassId(e.target.value)}>
              <option value="">— Chọn lớp —</option>
              {pendingClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" type="button" disabled={pendingBusy} onClick={savePendingClass}>{pendingBusy ? 'Đang lưu…' : 'Lưu lớp của tôi'}</button>
              <button className="btn ghost" type="button" onClick={() => { setPendingErr(''); setPendingRetry(r => r + 1); }}>Thử lại tra lớp</button>
            </div>
            {pendingMsg && <div className="ok">{pendingMsg}</div>}
            {pendingErr && <div className="err">{pendingErr}</div>}
            </div>
          )}
          </main><AppFooter /></div>
        );
      }
      if (authUser && !profile) {
        return (<div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header><main className="wrap"><div className="card"><p>Đang tải hồ sơ tài khoản…</p>{profileErr && <><div className="err">{profileErr}</div><div className="row"><button className="btn" type="button" onClick={() => { setProfileErr(''); setProfileRetry(r => r + 1); }}>Thử lại</button></div></>}<div className="row"><button className="btn grey" type="button" onClick={handleSignOut}>Đăng xuất</button></div></div></main><AppFooter /></div>);
      }
      return (
        <div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header>
        <main className="wrap">{new URLSearchParams(window.location.search).get('form') === 'co-do' ? <CodoForm /> : <AuthScreen initialMode={recoveryMode ? 'reset' : undefined} onRecoveryDone={() => setRecoveryMode(false)} onNotice={setMsg} />}{profileErr && <div className="err">{profileErr}</div>}{authErr && <div className="err">{authErr}</div>}{msg && <div className="ok">{msg}</div>}</main><AppFooter /></div>
      );
    }
    // --- Chế độ cũ (chưa cấu hình Supabase): chọn vai trò, dữ liệu trên máy này ---
    return (
      <div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header>
      <main className="wrap"><div className="card"><h2>Chọn vai trò để vào hệ thống</h2><p>Ban thi đua quản lý toàn bộ. Cờ đỏ chỉ nhập lớp được phân công. Chỉ xem không được nhập hay sửa.</p>
      <p><b>CHƯA CẤU HÌNH SUPABASE — dữ liệu chỉ lưu trên máy này, không đồng bộ.</b> Dữ liệu và vai trò chỉ lưu trên trình duyệt này; muốn đăng nhập dùng chung cho mọi máy, cấu hình Supabase theo hướng dẫn trong README.</p>
      <div className="rolecard">
        <button type="button" onClick={() => askConfirm({
          title: 'Vào với vai trò Ban thi đua?',
          body: 'Chế độ trên máy này chưa cấu hình Supabase. Vai trò Ban thi đua tự chọn chỉ dùng để thử trên máy này, không đồng bộ với ai.',
          confirmLabel: 'Vào với vai trò Ban thi đua',
          onConfirm: () => setSession({ role: 'admin', name: state.settings.signer }),
        })}><b>Ban thi đua</b><br />{state.settings.signer} — toàn quyền: tạo tuần/lớp, phân công cờ đỏ, duyệt, chốt tuần, xuất file.</button>
        <button type="button" onClick={() => { const names = state.roster.filter(r => r.active).map(r => r.name); if (!names.length) { setMsg('Chưa có cờ đỏ nào được phân công. Nhờ Ban thi đua thêm ở tab Quản lý.'); return; } const n = window.prompt('Nhập đúng tên cờ đỏ của bạn:\n' + names.join(', ')); if (n && names.includes(n.trim())) setSession({ role: 'codo', name: n.trim() }); else if (n) setMsg('Tên này không có trong danh sách phân công.'); }}><b>Cờ đỏ trực</b><br />Chọn đúng tên được phân công, hệ thống tự mở lớp của bạn để nhập trực tiếp.</button>
        <button type="button" onClick={() => setSession({ role: 'viewer', name: 'Khách xem' })}><b>Chỉ xem (GVCN / BGH)</b><br />Chỉ xem xếp hạng, phiếu và tổng hợp, không nhập, không sửa.</button>
      </div>{msg && <div className="warn">{msg}</div>}</div></main><AppFooter />{confirmDlg && <ConfirmDialog dlg={confirmDlg} onClose={closeConfirm} />}</div>
    );
  }

  // Phiên khôi phục mật khẩu (bấm link trong email): hiện form đặt mật
  // khẩu mới thay vì app chính, kể cả khi hồ sơ đã duyệt.
  if (recoveryMode && isSupabaseConfigured) {
    return (
      <div><header className="top"><div className="top-inner"><div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div></div></header>
      <main className="wrap"><AuthScreen initialMode="reset" onRecoveryDone={() => setRecoveryMode(false)} onNotice={setMsg} />{msg && <div className="ok">{msg}</div>}</main><AppFooter /></div>
    );
  }

  // Thanh tab theo vai trò (định nghĩa + guard ở trên, trước mọi return sớm).
  return (
    <div>
      <div className="top-sticky">
      {!isSupabaseConfigured && <div className="local-banner">CHƯA CẤU HÌNH SUPABASE — dữ liệu chỉ lưu trên máy này, không đồng bộ</div>}
      {updateAvailable && !updateDismissed && (
        <div className="update-banner">
          <span>Đã có bản cập nhật mới của app.</span>
          <button type="button" onClick={() => {
            if (dirty) {
              askConfirm({
                title: 'Cập nhật ngay?',
                body: 'Phiếu đang nhập dở chưa lưu — cập nhật ngay sẽ mất phần chưa lưu.',
                confirmLabel: 'Cập nhật luôn',
                danger: true,
                onConfirm: () => window.location.reload(),
              });
              return;
            }
            window.location.reload();
          }}>Cập nhật ngay</button>
          <button type="button" className="ghost" onClick={() => setUpdateDismissed(true)}>Để sau</button>
        </div>
      )}
      <header className="top"><div className="top-inner">
        <div className="brand"><img src={LOGO_SRC} width={56} height={56} alt="Logo Đoàn trường THPT Hùng Vương" className="logo" /><div className="brand-text"><p className="school">ĐOÀN TRƯỜNG THPT HÙNG VƯƠNG - QUẢNG PHÚ</p><h1>HỆ THỐNG THI ĐUA CỜ ĐỎ</h1><Clock /></div></div>
        <div className="userbox">
          <span className="chip hide-m">{week ? week.label : 'Chưa có tuần'}</span>
          {isSupabaseConfigured ? (
            conflict ? <span className="chip sync-err">Có bản mới hơn — xem banner bên dưới</span>
            : syncStatus === 'error' ? <button type="button" className="chip sync-err" title={syncErr} onClick={() => { setSyncErr(''); setSyncStatus('saving'); setSyncRetry(r => r + 1); }}>Lỗi đồng bộ — Thử lại</button>
            : syncStatus === 'saving' ? <span className="chip sync-saving">Đang lưu…</span>
            : syncStatus === 'synced' ? null
            : <span className="chip hide-m">Chưa đồng bộ</span>
          ) : (
            syncStatus === 'error' ? <span className="chip sync-err" title={syncErr}>Lỗi lưu trên máy này</span> : <span className="chip hide-m">Chỉ lưu trên máy này</span>
          )}
          {session.role === 'codo' && assignment?.classId && <span className="chip hide-m">Trực lớp {state.classes.find(c => c.id === assignment.classId)?.name}</span>}
          <span className="chip rolebadge hide-m">{roleLabel}</span>
          <span className="chip hide-m"><span className="who">{session.name}</span></span>
          {showInstall && <button type="button" className="btn logout hide-m" onClick={installApp}>Cài app</button>}
          <button type="button" className="btn logout hide-m" onClick={handleSignOut}>{isSupabaseConfigured ? 'Đăng xuất' : 'Đổi vai trò'}</button>
          <span className="header-chips"><span className="chip">{week ? week.label : 'Chưa có tuần'}</span>{session.role === 'codo' && assignment?.classId && <span className="chip">Trực lớp {state.classes.find(c => c.id === assignment.classId)?.name}</span>}<span className="chip rolebadge">{roleLabel}</span><span className="chip"><span className="who">{session.name}</span></span></span>
          <button type="button" className="btn logout menu-btn" aria-label="Mở menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>⋮</button>
        </div>
        {menuOpen && (<>
          <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
          <div className="header-menu" role="menu">
            <div className="menu-who"><b>{session.name}</b><span>{roleLabel}</span></div>
            {showInstall && <button type="button" onClick={() => { setMenuOpen(false); installApp(); }}>Cài app</button>}
            <button type="button" onClick={() => { setMenuOpen(false); window.open(BAN_THI_DUA_ZALO_URL, '_blank', 'noopener,noreferrer'); }}>Liên hệ Ban thi đua qua Zalo</button>
            <button type="button" onClick={() => { setMenuOpen(false); handleSignOut(); }}>{isSupabaseConfigured ? 'Đăng xuất' : 'Đổi vai trò'}</button>
          </div>
        </>)}
      </div></header>
      </div>
      <main className="wrap">
        <div className="tabs">{tabs.map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => switchTab(k)}>{l}</button>)}</div>
        {msg && <div className="ok">{msg}</div>}
        {errs.length > 0 && <div className="err">{errs.map((e, i) => <div key={i}>• {e}</div>)}</div>}
        {bootErr && <div className="err">{bootErr} <button type="button" className="btn ghost" onClick={() => setBootErr('')}>Đã hiểu</button></div>}
        {conflict && (
          <div className="warn" style={{ borderColor: '#dc2626', background: '#fef2f2' }}>
            <b>Có máy khác vừa lưu mới hơn.</b> Bản của bạn chưa bị ghi đè — chọn một trong hai cách xử lý:
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" type="button" onClick={() => void resolveConflict(false)}>Xem bản mới</button>
              <button className="btn grey" type="button" onClick={() => void resolveConflict(true)}>Giữ bản của tôi (ghi đè, có xác nhận)</button>
            </div>
          </div>
        )}
        {session.role === 'codo' && assignment && <div className="warn">Bạn đang nhập cho lớp {state.classes.find(c => c.id === assignment.classId)?.name} (lớp bạn trực) — {state.weeks.find(w => w.id === assignment.weekId)?.label}. Chỉ nhập và nộp được lớp này.</div>}
        {currentScore?.status === 'returned' && <div className="err">Phiếu bị trả lại — lý do: {currentScore.returnReason}. Sửa lại rồi nộp lại nhé.</div>}

        {loadFailed ? (
          <div className="card"><h2>Chưa tải được dữ liệu dùng chung</h2>
            <p>{syncErr || 'Chưa tải được dữ liệu dùng chung từ Supabase.'}</p>
            <p>Để tránh ghi đè mất dữ liệu chung, app chưa đẩy dữ liệu trên máy này lên. Bạn thử tải lại, hoặc dùng tạm dữ liệu trên máy này (không đồng bộ) rồi báo Ban thi đua kiểm tra Supabase.</p>
            <div className="row">
              <button className="btn" type="button" onClick={() => { setLoadFailed(false); setLoadAttempt(a => a + 1); }}>Thử lại</button>
              <button className="btn grey" type="button" onClick={() => { setUseLocalOnly(true); setLoadFailed(false); setMsg('Đang dùng dữ liệu trên máy này (không đồng bộ).'); }}>Dùng dữ liệu trên máy này</button>
            </div>
          </div>
        ) : (<>

        {tab === 'tong-quan' && <Overview state={state} week={week} role={session.role} assignment={assignment?.classId && assignment?.weekId ? { classId: assignment.classId, weekId: assignment.weekId, homeClassId: assignment.homeClassId ?? undefined, source: assignment.source } : undefined} homeClassId={classIdFromAssigned(profile?.assigned_class_id, state.classes) ?? undefined} onEnterScores={() => { if (assignment) { confirmDirtyAsync(() => { setWeekId(assignment.weekId); setClassId(assignment.classId); setTab('nhap-diem'); setDirty(false); }); } }} onGoTab={switchTab} onCopyReminder={copyReminder} onOpenClass={(cid: string) => { confirmDirtyAsync(() => { setWeekId(effectiveWeekId); setClassId(cid); setTab('nhap-diem'); setDirty(false); }); }} />}
        {tab === 'nhap-diem' && (!week ? (
          <div className="card"><h2>Nhập điểm</h2><p>Chưa có tuần nào nên chưa nhập điểm được.</p>{session.role === 'admin' ? <><p>Tạo tuần đầu tiên để bắt đầu chấm thi đua nhé.</p><div className="row"><button className="btn" type="button" onClick={() => setTab('quan-ly')}>Sang tab Quản lý tạo tuần</button></div></> : <p>Nhờ Ban thi đua tạo tuần nhé.</p>}</div>
        ) : session.role === 'codo' && (!assignment || showDutyPicker) ? (
          <DutyPicker state={state} week={week} homeName={assignedClassName(profile?.assigned_class_id, state.classes)} myName={session.name} initialClassId={assignment?.classId} onConfirm={confirmDutyPick} onCancel={assignment ? () => setShowDutyPicker(false) : undefined} />
        ) : draft && (
          <>
            {session.role === 'codo' && assignment && (
              <div className="row" style={{ marginBottom: 10 }}><button className="btn ghost" type="button" onClick={() => setShowDutyPicker(true)}>Đổi lớp trực</button><span>Bạn đang trực lớp {state.classes.find(c => c.id === assignment.classId)?.name} — {week.label}.</span></div>
            )}
            <ScoreForm state={state} week={week} draft={draft} calc={calc} canEdit={canEdit} lockHolder={dutyHolder?.name ?? null} classId={classId} setClassId={switchClass} weekId={effectiveWeekId} setWeekId={(id: string) => confirmDirtyAsync(() => setWeekId(id))} search={search} setSearch={setSearch} classes={visibleClasses} currentScore={currentScore} setD={setD} dirty={dirty} onSaveDraft={() => saveScore('draft')} onSubmit={() => saveScore('submitted')} onApprove={approveScore} onReturn={returnScore} returnReason={returnReason} setReturnReason={setReturnReason} onReopen={reopenScore} onDeleteScore={deleteScore} onCopyPrev={copyPrevWeek} onShowPhieu={() => setShowPhieu(true)} showPhieu={showPhieu} onExportClass={doExportDocxClass} sessionRole={session.role} />
          </>
        ))}
        {tab === 'phieu-co-do' && session.role === 'admin' && (week ? (() => {
          const weekScores = state.scores.filter(sc => sc.weekId === week.id);
          const sent = weekScores.filter(sc => sc.status === 'approved' || sc.status === 'submitted').length;
          const drafts = weekScores.filter(sc => sc.status === 'draft').length;
          const returned = weekScores.filter(sc => sc.status === 'returned').length;
          const missing = state.classes.length - weekScores.length;
          const rows = state.classes.map(cls => ({ cls, sc: weekScores.find(x => x.classId === cls.id) })).filter(({ cls, sc }) => {
            const q = pcdSearch.trim().toLocaleLowerCase('vi-VN');
            if (q && !`${cls.name} ${sc?.submittedBy ?? ''}`.toLocaleLowerCase('vi-VN').includes(q)) return false;
            if (pcdFilter === 'sent') return sc?.status === 'approved' || sc?.status === 'submitted';
            if (pcdFilter === 'draft') return sc?.status === 'draft';
            if (pcdFilter === 'returned') return sc?.status === 'returned';
            if (pcdFilter === 'missing') return !sc;
            return true;
          });
          return (
          <div className="card pcd-card">
            <div className="pcd-head">
              <div><h2>Phiếu cờ đỏ</h2><p>Quản lí phiếu cờ đỏ đã nhập, sửa lỗi và chỉnh sửa điểm số.</p></div>
              <select aria-label="Chọn tuần phiếu cờ đỏ" value={effectiveWeekId} onChange={e => confirmDirtyAsync(() => setWeekId(e.target.value))}>{state.weeks.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}</select>
            </div>
            <div className="pcd-stats">
              <div><b>{sent}</b><span>Đã gửi</span></div><div><b>{drafts}</b><span>Nháp</span></div><div><b>{returned}</b><span>Bị trả lại</span></div><div><b>{missing}</b><span>Chưa nhập</span></div>
            </div>
            <div className="pcd-tools">
              <div className="seg">{[['all','Tất cả'],['sent','Đã gửi'],['draft','Nháp'],['returned','Bị trả lại'],['missing','Chưa nhập']].map(([k,l]) => <button key={k} type="button" className={pcdFilter === k ? 'on' : ''} onClick={() => setPcdFilter(k)}>{l}</button>)}</div>
              <input aria-label="Tìm lớp hoặc người gửi" placeholder="Tìm lớp, người gửi…" value={pcdSearch} onChange={e => setPcdSearch(e.target.value)} />
            </div>
            {rows.length === 0 ? <p className="pcd-empty">Không có phiếu phù hợp.</p> : <div className="pcd-list">{rows.map(({ cls, sc }) => {
              const c = sc ? calcScore(sc.details) : null;
              return <div className="pcd-row" key={cls.id}>
                <div className="pcd-class"><b>{cls.name}</b><span>{sc ? (sc.submittedBy ? `Người gửi: ${sc.submittedBy}` : 'Chưa gửi') : 'Chưa có phiếu'}</span></div>
                <div className="pcd-score">{c ? <><b>{c.final}đ</b><span>Loại {c.cls}</span></> : <span>—</span>}</div>
                <span className={`badge ${sc?.status ?? 'draft'}`}>{sc ? STATUS_LABEL[sc.status] : 'Chưa nhập'}</span>
                <div className="pcd-actions">
                  <button className="btn ghost" type="button" onClick={() => confirmDirtyAsync(() => { setClassId(cls.id); setTab('nhap-diem'); })}>{sc ? 'Mở phiếu' : 'Nhập phiếu'}</button>
                  {sc && (sc.status === 'approved' || sc.status === 'submitted') && <button className="btn grey" type="button" onClick={() => reopenScoreById(sc)}>Sửa điểm</button>}
                  {sc && <button className="btn" type="button" onClick={() => deleteScoreById(sc)}>Xóa</button>}
                </div>
              </div>;
            })}</div>}
          </div>);
        })() : <div className="card"><h2>Phiếu cờ đỏ</h2><p>Chưa có tuần nào nên chưa có phiếu cờ đỏ.</p></div>)}
        {tab === 'xep-hang' && (week ? (
          <div className="card print-area"><h2>Xếp hạng — {week.label} {week.submittedAt ? <span className="badge approved">Đã nộp {week.submittedAt}</span> : <span className="badge draft">Chưa chốt tuần</span>}</h2>
            {rankMode === 'week' ? (
              <p>Phiếu gửi lên tính vào xếp hạng ngay. Còn {state.classes.length - approvedScores.length} lớp chưa gửi phiếu.</p>
            ) : (
              <p>Điểm trung bình tháng của các phiếu <b>đã duyệt</b>. Cứ 4 tuần là 1 tháng (tuần 1–4 là Tháng 9, tuần 5–8 là Tháng 10…).</p>
            )}
            <div className="rank-tools">
              <div className="row">
                <button type="button" className={rankMode === 'week' ? 'seg on' : 'seg'} onClick={() => setRankMode('week')}>Theo tuần</button>
                <button type="button" className={rankMode === 'month' ? 'seg on' : 'seg'} onClick={() => setRankMode('month')}>Theo tháng</button>
              </div>
              <div className="row">{(['all', 'tu-nhien', 'xa-hoi'] as const).map(g => <button key={g} type="button" className={rankGroup === g ? 'seg on' : 'seg'} onClick={() => setRankGroup(g)}>{g === 'all' ? 'Tất cả' : groupLabel(g)}</button>)}</div>
            </div>
            {rankMode === 'week' ? (<>
            <ol className="ranklist">
              {rankedScores.map((s, i) => { const c = calcScore(s.details); const clsName = state.classes.find(x => x.id === s.classId)?.name ?? s.classId; return (
                <li key={s.id} className={i === 0 ? 'top1' : i === 1 ? 'top2' : i === 2 ? 'top3' : ''}>
                  <span className="rank">{i + 1}</span>
                  <span className="rclass"><b>{clsName}</b></span>
                  <span className="rscore"><b>{c.final}đ</b><span className={`badge ${c.cls}`}>{c.cls}</span></span>
                </li>); })}
              {rankedScores.length === 0 && <li>Chưa có lớp nào được duyệt trong tuần này{rankGroup === 'all' ? '' : ` ở ${groupLabel(rankGroup)}`}.</li>}
            </ol>
            <div className="exportgrid"><button className="btn ghost" type="button" onClick={doExportDocxWeek}>Xuất Word (.docx)</button><button className="btn ghost" type="button" onClick={doExportDocxWeekNoRank}>Xuất .docx (không xếp hạng)</button><button className="btn ghost" type="button" onClick={exportCsv}>Tải CSV</button><button className="btn ghost" type="button" onClick={copyZalo}>Chép gửi Zalo</button><button className="btn ghost" type="button" onClick={downloadRankingImage}>Tải ảnh xếp hạng</button><button className="btn ghost" type="button" onClick={() => window.print()}>In bảng xếp hạng</button></div>
            <GeneralCommentCard key={`${week.id}-${state.settings.generalPros}-${state.settings.generalCons}`} state={state} weekId={week.id} weekLabel={week.label} isAdmin={session.role === 'admin'} onSave={(pros, cons) => { update(prev => ({ ...prev, settings: { ...prev.settings, generalPros: pros, generalCons: cons } }), 'Lưu nhận xét chung', week.label); setMsg('Đã lưu nhận xét chung. File .docx sẽ dùng bản này.'); }} />
            {session.role === 'admin' && <div className="divider">{week.submittedAt ? <button className="btn grey" type="button" onClick={reopenWeek}>Mở lại tuần</button> : <button className="btn green" type="button" onClick={closeWeek}>Nộp &amp; chốt tuần này</button>}</div>}
            </>) : (<>
            <div className="row" style={{ marginTop: 8 }}><label style={{ margin: 0 }}>Tháng</label><select value={selRankMonth} onChange={e => setRankMonthSel(Number(e.target.value))} style={{ maxWidth: 200 }}>{rankMonths.map(([m]) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select><span>{rankMonthWeeks.map(w => w.label).join(', ')}</span></div>
            <ol className="ranklist">
              {monthRanked.map(({ c, a, cov: cv, rank }) => (
                <li key={c.id} className={rank === 1 ? 'top1' : rank === 2 ? 'top2' : rank === 3 ? 'top3' : ''}>
                  <span className="rank">{rank ?? '—'}</span>
                  <span className="rclass"><b>{c.name}</b><small>nộp {cv.approved}/{cv.total} tuần</small></span>
                  <span className="rscore"><b>{a === null ? '—' : `${a.toFixed(1)}đ`}</b>{a !== null && <span className={`badge ${clsOf(a)}`}>{clsOf(a)}</span>}</span>
                </li>))}
              {monthRanked.length === 0 && <li>Chưa có lớp nào trong khối này.</li>}
            </ol>
            </>)}
          </div>
        ) : (
          <div className="card"><h2>Xếp hạng</h2><p>Chưa có tuần nào nên chưa có bảng xếp hạng.</p>{session.role === 'admin' ? <><p>Tạo tuần đầu tiên để bắt đầu chấm thi đua nhé.</p><div className="row"><button className="btn" type="button" onClick={() => setTab('quan-ly')}>Sang tab Quản lý tạo tuần</button></div></> : <p>Nhờ Ban thi đua tạo tuần nhé.</p>}</div>
        ))}
        {tab === 'tong-hop' && <SummaryTab state={state} onExportMonth={doExportDocxMonth} />}
        {tab === 'quan-ly' && <ManageTab state={state} setState={setState} session={session} onLog={(a: string, d: string) => update(s => s, a, d)} onExportJson={exportJson} onImportJson={importJson} profiles={profiles} onProfilePatch={patchProfile} onProfileDelete={removeProfile} onConfirm={askConfirm} onRefreshProfiles={() => { if (isSupabaseConfigured) listProfiles().then(setProfiles).catch(() => undefined); }} />}
        {tab === 'lich-su' && (
          <div className="card"><h2>Lịch sử hoạt động</h2>
          {(session.role === 'admin' || session.role === 'codo') && <div className="row"><input type="text" placeholder="Tìm nhanh lớp, tuần, người làm hoặc việc làm…" value={logSearch} onChange={e => setLogSearch(e.target.value)} aria-label="Tìm nhanh trong lịch sử" style={{ flex: 1, minWidth: 180 }} /><select aria-label="Lọc theo việc làm" value={logAction} onChange={e => setLogAction(e.target.value)} style={{ maxWidth: 220 }}><option value="">Tất cả việc làm</option>{[...new Set(state.logs.map(l => l.action))].sort((a, b) => a.localeCompare(b, 'vi')).map(a => <option key={a} value={a}>{a}</option>)}</select></div>}
          {session.role === 'admin' ? (state.logs.length === 0 ? <p>Chưa có hoạt động nào.</p> : visibleLogs.length === 0 ? <p>Không tìm thấy hoạt động phù hợp.</p> : <>
            {isNarrow ? (
              <div className="log-list">{visibleLogs.map(l => <div key={l.id} className="log-item"><b>{l.action}</b>{cleanLogDetail(l.detail) ? ` — ${cleanLogDetail(l.detail)}` : ''}<div className="meta">{l.actor} • {l.role} • {l.time}</div></div>)}</div>
            ) : (
              <div className="tablewrap log-table-wrap"><table className="log-table"><thead><tr><th>Thời gian</th><th>Người làm</th><th>Vai trò</th><th>Việc làm</th><th>Chi tiết</th></tr></thead><tbody>{visibleLogs.map(l => <tr key={l.id}><td>{l.time}</td><td>{l.actor}</td><td>{l.role}</td><td>{l.action}</td><td>{cleanLogDetail(l.detail)}</td></tr>)}</tbody></table></div>
            )}
          </>) : session.role === 'codo' ? (
            myLogs.length === 0 ? <p>Bạn chưa có hoạt động nào được ghi lại.</p> : visibleMyLogs.length === 0 ? <p>Không tìm thấy hoạt động phù hợp.</p> : <div className="log-list always">{visibleMyLogs.map(l => <div key={l.id} className="log-item"><b>{l.action}</b>{cleanLogDetail(l.detail) ? ` — ${cleanLogDetail(l.detail)}` : ''}<div className="meta">{l.time}</div></div>)}</div>
          ) : <p>Vai trò Chỉ xem không xem được nhật ký chi tiết.</p>}
          </div>
        )}
        </>)}
      </main>
      <AppFooter />
      {confirmDlg && <ConfirmDialog dlg={confirmDlg} onClose={closeConfirm} />}
    </div>
  );
}

// Cờ đỏ tự chọn lớp mình trực trong tuần hiện tại. Lớp gợi ý lấy theo
// lịch trực từ lớp của chính cờ đỏ; chọn lớp khác vẫn được (vd trực thay).
// Chặn nhập thay: lớp đã có cờ đỏ khác trực, hoặc phiếu đã nộp/duyệt thì
// không chọn được nữa (phiếu đã duyệt là khóa hẳn, chỉ Ban thi đua mở lại).
function DutyPicker({ state, week, homeName, myName, initialClassId, onConfirm, onCancel }: {
  state: AppState; week: Week; homeName?: string; myName: string; initialClassId?: string;
  onConfirm: (classId: string) => void; onCancel?: () => void;
}) {
  const suggested = homeName ? dutyMonitored(homeName, weekNumberOf(week, state.weeks.indexOf(week) + 1)) : null;
  const [sel, setSel] = useState(initialClassId ?? state.classes.find(c => c.name === suggested)?.id ?? '');
  const existing = sel ? state.scores.find(s => s.weekId === week.id && s.classId === sel) : undefined;
  const otherDuty = sel ? state.roster.find(r => r.weekId === week.id && r.classId === sel && r.active && r.name !== myName) : undefined;
  // Chỉ roster giữ lớp trực (lớp trong hồ sơ chỉ là lớp của cờ đỏ).
  const otherHolder = otherDuty?.name;
  const locked = existing && (existing.status === 'submitted' || existing.status === 'approved');
  return (
    <div className="card"><h2>Chọn lớp trực — {week.label}</h2>
      <p>Tuần này bạn trực lớp nào? Chọn lớp rồi nhập điểm cho lớp đó nhé. Lớp đã chọn sẽ lưu lại để Ban thi đua thấy.</p>
      <label>Lớp trực</label>
      <select value={sel} onChange={e => setSel(e.target.value)}>
        <option value="">— Chọn lớp —</option>
        {state.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {otherHolder && <p>Lớp {state.classes.find(c => c.id === sel)?.name} đã có cờ đỏ {otherHolder} trực tuần này — bạn liên hệ Ban thi đua nếu trực thay nhé.</p>}
      {existing && locked && <p>Lớp {state.classes.find(c => c.id === sel)?.name} đã có phiếu {STATUS_LABEL[existing.status]} — phiếu đã khóa, không nhập lại được.</p>}
      {existing && !locked && <p>Lớp {state.classes.find(c => c.id === sel)?.name} đã có phiếu {STATUS_LABEL[existing.status]} — bấm vào để nhập tiếp.</p>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" type="button" disabled={!sel || !!otherHolder || !!locked} onClick={() => onConfirm(sel)}>Bắt đầu nhập điểm lớp này</button>
        {onCancel && <button className="btn grey" type="button" onClick={onCancel}>Hủy</button>}
      </div>
    </div>
  );
}

// Nhận xét chung của tuần: app tự soạn từ số liệu phiếu đã duyệt,
// Ban thi đua sửa lại rồi lưu; file .docx dùng bản đã lưu (chưa lưu
// thì dùng bản tự soạn).
function GeneralCommentCard({ state, weekId, weekLabel, isAdmin, onSave }: { state: AppState; weekId: string; weekLabel: string; isAdmin: boolean; onSave: (pros: string, cons: string) => void }) {
  const auto = autoGeneralComment(state, weekId);
  const [pros, setPros] = useState(state.settings.generalPros || auto.pros);
  const [cons, setCons] = useState(state.settings.generalCons || auto.cons);
  const [note, setNote] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  async function askAi() {
    setAiBusy(true); setNote('');
    try {
      const token = await getAccessToken();
      if (!token) { setNote('Chưa có phiên đăng nhập để gọi AI.'); return; }
      const res = await fetch('/api/ai-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ weekLabel, facts: commentFacts(state, weekId) }),
      });
      const data = await res.json().catch(() => ({})) as { pros?: string; cons?: string; error?: string; model?: string };
      if (!res.ok) { setNote(data.error || 'AI chưa trả lời được. App vẫn giữ nhận xét tự soạn từ số liệu.'); return; }
      if (data.pros) setPros(data.pros);
      if (data.cons) setCons(data.cons);
      setNote('AI đã soạn nhận xét từ số liệu tuần' + (data.model ? ` (model ${data.model})` : '') + '. Thầy sửa lại nếu cần rồi bấm Lưu.');
    } catch {
      setNote('Không gọi được AI lúc này. App vẫn giữ nhận xét tự soạn từ số liệu.');
    } finally { setAiBusy(false); }
  }
  return (
    <div className="general-comment" style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}><h3>Nhận xét chung — {weekLabel}</h3>
      <p>App tự soạn từ số liệu phiếu đã duyệt của tuần (lớp dẫn đầu, tiến bộ/tụt điểm, lỗi hay gặp). Ban thi đua sửa lại rồi lưu; file .docx sẽ dùng bản đã lưu.</p>
      <label>Ưu điểm</label>
      <textarea aria-label="Nhận xét chung — Ưu điểm" value={pros} disabled={!isAdmin} onChange={e => setPros(e.target.value)} rows={3} />
      <label>Nhược điểm</label>
      <textarea aria-label="Nhận xét chung — Nhược điểm" value={cons} disabled={!isAdmin} onChange={e => setCons(e.target.value)} rows={3} />
      {isAdmin && <div className="row" style={{ marginTop: 8 }}>
        <button className="btn ghost" type="button" onClick={() => { const a = autoGeneralComment(state, weekId); setPros(a.pros); setCons(a.cons); setNote('Đã tạo nhận xét tự động từ số liệu tuần. Sửa lại nếu cần rồi bấm Lưu.'); }}>Tạo nhận xét tự động</button>
        {isSupabaseConfigured && <button className="btn ghost" type="button" disabled={aiBusy} onClick={() => void askAi()}>{aiBusy ? 'AI đang soạn…' : 'Nhờ AI viết nhận xét'}</button>}
        <button className="btn" type="button" onClick={() => onSave(pros, cons)}>Lưu nhận xét chung</button>
      </div>}
      {note && <p className="ok">{note}</p>}
    </div>
  );
}

function ClassProgressChart({ state, defaultClassId }: { state: AppState; defaultClassId?: string }) {
  const firstWithData = state.classes.find(c => state.scores.some(s => s.classId === c.id && s.status === 'approved'))?.id;
  const [classId, setClassId] = useState(defaultClassId ?? firstWithData ?? state.classes[0]?.id ?? '');
  const selected = state.classes.find(c => c.id === classId) ?? state.classes[0];
  const points = state.weeks.map((w, i) => {
    const s = selected ? state.scores.find(x => x.weekId === w.id && x.classId === selected.id && x.status === 'approved') : undefined;
    if (!s) return { week: w, weekNo: weekNumberOf(w, i + 1), score: null as number | null, cls: '', rank: 0 };
    const c = calcScore(s.details);
    const rank = state.scores.filter(x => x.weekId === w.id && x.status === 'approved').sort((a, b) => calcScore(b.details).final - calcScore(a.details).final).findIndex(x => x.classId === selected!.id) + 1;
    return { week: w, weekNo: weekNumberOf(w, i + 1), score: c.final as number | null, cls: c.cls, rank };
  });
  const scored = points.filter(p => p.score !== null) as { week: Week; weekNo: number; score: number; cls: string; rank: number }[];
  const latest = scored[scored.length - 1];
  const prev = scored[scored.length - 2];
  const avg = selected ? classAvg(state, selected.id, state.weeks.map(w => w.id)) : null;
  const best = scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : undefined;
  const worst = scored.length ? scored.reduce((a, b) => (b.score < a.score ? b : a)) : undefined;
  const W = 640; const H = 260; const padL = 46; const padR = 18; const padT = 20; const padB = 36;
  const minScore = scored.length ? Math.min(...scored.map(p => p.score)) : 50;
  const maxScore = scored.length ? Math.max(...scored.map(p => p.score)) : 90;
  const minY = Math.floor(Math.min(50, minScore - 5) / 10) * 10;
  const maxY = Math.ceil(Math.max(90, maxScore + 5) / 10) * 10;
  const xOf = (i: number) => points.length <= 1 ? (padL + W - padR) / 2 : padL + (i * (W - padL - padR)) / (points.length - 1);
  const yOf = (v: number) => padT + ((maxY - v) * (H - padT - padB)) / (maxY - minY);
  const scoredLine = points.map((p, i) => p.score === null ? null : `${xOf(i)},${yOf(p.score)}`).filter(Boolean).join(' ');
  const labelEvery = points.length > 16 ? 4 : points.length > 10 ? 2 : 1;
  return (
    <div className="card progress-card">
      <h2>Biểu đồ tiến bộ từng lớp</h2>
      <div className="progress-head">
        <label>Chọn lớp <select aria-label="Chọn lớp xem biểu đồ tiến bộ" value={selected?.id ?? ''} onChange={e => setClassId(e.target.value)}>{state.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <span>Chỉ tính phiếu đã duyệt.</span>
      </div>
      {!selected || scored.length === 0 ? <p>Lớp này chưa có phiếu đã duyệt nên chưa có dữ liệu biểu đồ.</p> : (
        <>
          <div className="progress-stats">
            <span>Mới nhất: <b>{latest.week.label} — {latest.score}đ ({latest.cls})</b>{latest.rank > 0 ? `, hạng ${latest.rank}` : ''}</span>
            {prev && <span>So với tuần duyệt trước: <b>{latest.score - prev.score >= 0 ? '+' : ''}{latest.score - prev.score}đ</b></span>}
            {avg !== null && <span>Trung bình: <b>{avg.toFixed(1)}đ</b></span>}
            {best && worst && best.week.id !== worst.week.id && <span>Cao nhất {best.score}đ ({best.week.label}) · Thấp nhất {worst.score}đ ({worst.week.label})</span>}
          </div>
          <div className="progress-svg-wrap">
            <svg className="progress-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Biểu đồ điểm thi đua của lớp ${selected.name} qua các tuần`}>
              {[80, 65, 50].filter(v => v >= minY && v <= maxY).map(v => (
                <g key={v}>
                  <line className="pc-threshold" x1={padL} x2={W - padR} y1={yOf(v)} y2={yOf(v)} />
                  <text className="pc-axis" x={padL - 6} y={yOf(v) + 4} textAnchor="end">{v}</text>
                </g>
              ))}
              <line className="pc-axis-line" x1={padL} x2={padL} y1={padT} y2={H - padB} />
              <line className="pc-axis-line" x1={padL} x2={W - padR} y1={H - padB} y2={H - padB} />
              {scored.length > 1 && <polyline className="pc-line" points={scoredLine} />}
              {points.map((p, i) => p.score === null ? null : (
                <g key={p.week.id}>
                  <circle className="pc-point" cx={xOf(i)} cy={yOf(p.score)} r="5"><title>{p.week.label}: {p.score}đ, loại {p.cls}{p.rank > 0 ? `, hạng ${p.rank}` : ''}</title></circle>
                  <text className="pc-score" x={xOf(i)} y={yOf(p.score) - 10} textAnchor="middle">{p.score}đ</text>
                </g>
              ))}
              {points.map((p, i) => (i % labelEvery === 0 || i === points.length - 1) ? <text key={p.week.id} className="pc-axis" x={xOf(i)} y={H - 12} textAnchor="middle">T{p.weekNo}</text> : null)}
            </svg>
          </div>
          {scored.length === 1 && <p>Lớp này mới có 1 tuần đã duyệt; có từ 2 tuần trở lên sẽ thấy rõ xu hướng tăng/giảm.</p>}
          <div className="progress-points">{points.map(p => <span key={p.week.id} className="chip-mini">{p.week.label}: {p.score === null ? '—' : `${p.score}đ-${p.cls}${p.rank > 0 ? ` (#${p.rank})` : ''}`}</span>)}</div>
        </>
      )}
    </div>
  );
}

function Overview({ state, week, role, assignment, homeClassId, onEnterScores, onGoTab, onCopyReminder, onOpenClass }: {
  state: AppState; week?: Week;
  role: Role;
  assignment?: { classId: string; weekId: string; homeClassId?: string; source?: 'roster' | 'profile' };
  homeClassId?: string;
  onEnterScores: () => void;
  onGoTab?: (tab: string) => void;
  onCopyReminder?: () => void;
  onOpenClass?: (classId: string) => void;
}) {
  const [studentSearch, setStudentSearch] = useState('');
  // Cờ đỏ: chỉ thấy phần việc của mình — lớp, tuần, trạng thái phiếu và
  // vi phạm của chính lớp mình. Không thấy số liệu toàn trường, danh sách
  // lớp cần nhắc hay cảnh báo duyệt (việc của Ban thi đua).
  if (role === 'codo') {
    const clsName = assignment ? state.classes.find(c => c.id === assignment.classId)?.name : undefined;
    const homeName = assignment?.homeClassId ? state.classes.find(c => c.id === assignment.homeClassId)?.name : undefined;
    const wk = assignment ? state.weeks.find(w => w.id === assignment.weekId) : undefined;
    const myScore = assignment ? state.scores.find(s => s.weekId === assignment.weekId && s.classId === assignment.classId) : undefined;
    const myCalc = myScore ? calcScore(myScore.details) : undefined;
    const myViol = myScore ? violationStats([myScore], state.classes) : null;
    return (
      <div>
        <div className="card"><h2>Lớp của bạn</h2>
          {!assignment || !clsName || !wk ? (
            <>
              <p>Bạn chưa có phân công tuần này. Bạn tự chọn lớp mình trực ở tab Nhập điểm nhé.</p>
              <div className="row"><button className="btn" type="button" onClick={() => onGoTab?.('nhap-diem')}>Chọn lớp trực để nhập điểm</button></div>
            </>
          ) : (
            <>
              {homeName && homeName !== clsName ? (
                <p>Lớp của bạn: <b>{homeName}</b> — Tuần này bạn trực lớp <b>{clsName}</b> — {wk.label} {wk.dateRange}</p>
              ) : assignment?.source === 'roster' ? (
                <p>Tuần này bạn trực lớp <b>{clsName}</b> — {wk.label} {wk.dateRange}</p>
              ) : (
                <p><b>{clsName}</b> — {wk.label} {wk.dateRange}</p>
              )}
              {!myScore ? <p>Chưa nhập phiếu tuần này.</p> : (
                <p>Phiếu tuần này: <b>{STATUS_LABEL[myScore.status]}</b>{myScore.status === 'returned' && myScore.returnReason ? ` — lý do: ${myScore.returnReason}` : ''}{myCalc ? ` — ${myCalc.final}đ, loại ${myCalc.cls}` : ''}</p>
              )}
              <div className="row"><button className="btn" type="button" onClick={onEnterScores}>Nhập điểm lớp trực</button></div>
            </>
          )}
        </div>
        {myViol && (
          <div className="card"><h2>Vi phạm của lớp bạn{wk ? ` — ${wk.label}` : ''}</h2>
            {myViol.topViolations.length === 0 ? <p>Phiếu tuần này của lớp bạn chưa ghi nhận vi phạm nào.</p> : (
              <>
                <p>Tổng {myViol.totalCount} lượt vi phạm theo phiếu tuần này.</p>
                {myViol.topViolations.map(v => (
                  <div key={v.key} className="vbar-row"><span className="vbar-label">{v.label}</span><div className="vbar"><div style={{ width: `${Math.max(4, Math.round((v.count / myViol.topViolations[0].count) * 100))}%` }} /></div><b>{v.count} lượt</b></div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    );
  }
  // Ban thi đua / Chỉ xem: bảng tổng hợp toàn trường.
  const total = state.classes.length;
  const approved = week ? state.scores.filter(s => s.weekId === week.id && s.status === 'approved').length : 0;
  const submitted = week ? state.scores.filter(s => s.weekId === week.id && s.status === 'submitted').length : 0;
  const missing = state.classes.filter(c => !week || !state.scores.some(s => s.weekId === week.id && s.classId === c.id));
  const pending = week ? state.scores.filter(s => s.weekId === week.id && s.status === 'submitted') : [];
  const returned = week ? state.scores.filter(s => s.weekId === week.id && s.status === 'returned') : [];
  const anomalies = week ? state.scores.filter(s => s.weekId === week.id).map(s => ({ s, final: calcScore(s.details).final })).filter(x => x.final > 150 || x.final < 50) : [];
  const deadline = week && !week.submittedAt ? deadlineInfo(weekDeadline(state.settings, week.id)) : null;
  const notSubmitted = week ? notSubmittedClasses(state, week.id) : [];
  // Vi phạm: chỉ tính phiếu đã duyệt của tuần hiện tại.
  const approvedWeek = week ? state.scores.filter(s => s.weekId === week.id && s.status === 'approved') : [];
  // Lớp của tôi (GVCN): tài khoản Chỉ xem được gán lớp chủ nhiệm thì thấy
  // ngay điểm, hạng và vi phạm của lớp mình ở đầu trang.
  const myHomeClass = role === 'viewer' && homeClassId ? state.classes.find(c => c.id === homeClassId) : undefined;
  const myHomeScore = myHomeClass && week ? state.scores.find(s => s.weekId === week.id && s.classId === myHomeClass.id) : undefined;
  const myHomeCalc = myHomeScore ? calcScore(myHomeScore.details) : undefined;
  const myHomeRank = myHomeScore && approvedWeek.length ? [...approvedWeek].sort((a, b) => calcScore(b.details).final - calcScore(a.details).final).findIndex(s => s.classId === myHomeClass!.id) + 1 : 0;
  const myHomeViol = myHomeScore ? violationStats([myHomeScore], state.classes) : null;
  const viol = violationStats(approvedWeek, state.classes);
  const violMax = viol.topViolations.length ? viol.topViolations[0].count : 0;
  const declining = decliningClasses(state);
  const studentStatsAll = studentViolationStats(state);
  const studentQuery = studentSearch.trim().toLocaleLowerCase('vi-VN');
  const studentStats = studentStatsAll.filter(x => !studentQuery || `${x.name} ${x.className} ${x.top.map(t => t.label).join(' ')}`.toLocaleLowerCase('vi-VN').includes(studentQuery)).slice(0, 10);
  return (
    <div>
      {myHomeClass && (
        <div className="card"><h2>Lớp của tôi — {myHomeClass.name}</h2>
          {!week ? <p>Chưa có tuần nào.</p> : !myHomeScore ? <p>{week.label}: lớp bạn chưa có phiếu.</p> : (
            <p>{week.label}: <b>{myHomeCalc?.final}đ, loại {myHomeCalc?.cls}</b> — {STATUS_LABEL[myHomeScore.status]}{myHomeRank > 0 ? ` — hạng ${myHomeRank}/${approvedWeek.length}` : ''}</p>
          )}
          {myHomeViol && myHomeViol.topViolations.length > 0 && <p>Vi phạm thường gặp: {myHomeViol.topViolations.slice(0, 3).map(v => `${v.label} ×${v.count}`).join(', ')}.</p>}
          <div className="row"><button className="btn ghost" type="button" onClick={() => onGoTab?.('xep-hang')}>Xem xếp hạng</button></div>
        </div>
      )}
      <div className="kpi">
        <div><b>{state.weeks.length}</b>Tuần</div><div><b>{total}</b>Lớp</div>
        <button type="button" className="kpi-btn" onClick={() => onGoTab?.('xep-hang')}><b>{approved}/{total}</b>Đã duyệt</button>
        <button type="button" className="kpi-btn" onClick={() => onGoTab?.('nhap-diem')}><b>{submitted}</b>Chờ duyệt</button>
      </div>
      {week && <p>Tuần hiện tại: <b>{week.label}</b> {week.dateRange} {week.submittedAt ? `— Đã nộp ${week.submittedAt}` : '— Chưa chốt'}{deadline ? ` — Hạn nộp: ${deadline.label} (${deadline.overdue ? 'Đã quá hạn' : 'Còn hạn'})` : ''}</p>}
      <div className="card"><h2>Cần xử lý ngay{week ? ` — ${week.label}` : ''}</h2>
        {!week ? <p>Chưa có tuần nào.</p> : pending.length === 0 && returned.length === 0 && missing.length === 0 && !(deadline?.overdue && notSubmitted.length > 0) ? <p>Không có việc nào cần xử lý — tất cả các lớp đã được duyệt.</p> : (<div>
          {deadline?.overdue && notSubmitted.length > 0 && <><p><b>Quá hạn nộp ({notSubmitted.length}):</b> {notSubmitted.map(c => <span key={c.id} className="chip-mini">{c.name}</span>)}</p><div className="row"><button className="btn ghost" type="button" onClick={() => onCopyReminder?.()}>Chép tin nhắc Zalo</button></div></>}
          {pending.length > 0 && <><p><b>Chờ duyệt ({pending.length}):</b></p>{pending.map(s => (
            <div key={s.id} className="warn-row"><div><b>{state.classes.find(c => c.id === s.classId)?.name}</b> — {calcScore(s.details).final}đ, loại {calcScore(s.details).cls}</div><div className="row">{onOpenClass && <button className="btn ghost" type="button" onClick={() => onOpenClass(s.classId)}>Xem phiếu</button>}</div></div>
          ))}</>}
          {returned.length > 0 && <><p><b>Bị trả lại ({returned.length}):</b></p>{returned.map(s => (
            <div key={s.id} className="warn-row"><div><b>{state.classes.find(c => c.id === s.classId)?.name}</b>{s.returnReason ? ` — ${s.returnReason}` : ''}</div><div className="row">{onOpenClass && <button className="btn ghost" type="button" onClick={() => onOpenClass(s.classId)}>Xem phiếu</button>}</div></div>
          ))}</>}
          {missing.length > 0 && <><p><b>Chưa nộp phiếu ({missing.length}):</b> {missing.map(c => <span key={c.id} className="chip-mini">{c.name}</span>)}</p><div className="row"><button className="btn ghost" type="button" onClick={() => onCopyReminder?.()}>Chép tin nhắc Zalo</button></div></>}
        </div>)}
      </div>
      <ClassProgressChart state={state} defaultClassId={myHomeClass?.id} />
      {(() => { const trend = schoolTrend(state); return trend.length ? (
        <div className="card"><h2>Xu hướng điểm toàn trường</h2>
          <div className="trend-bars">{trend.map(p => (
            <div key={p.weekId} className="trend-col"><div className="trend-bar" style={{ height: `${Math.max(8, Math.min(100, (p.avg / 150) * 100))}%` }} /><span>{p.weekLabel.replace('Tuần ', 'T')}</span><b>{p.avg.toFixed(1)}đ</b><small>{p.count} lớp</small></div>
          ))}</div>
        </div>) : null; })()}
      {anomalies.length > 0 && <div className="card"><h2>Cảnh báo bất thường</h2>{anomalies.map(({ s, final }) => <p key={s.id}>Lớp {state.classes.find(c => c.id === s.classId)?.name}: {final}đ — kiểm tra lại số liệu trước khi duyệt.</p>)}</div>}
      <div className="card"><h2>Vi phạm thường gặp{week ? ` — ${week.label}` : ''}</h2>
        {!week ? <p>Chưa có tuần nào nên chưa có thống kê vi phạm. Tạo tuần ở tab Quản lý để bắt đầu.</p> : viol.topViolations.length === 0 ? <p>Chưa ghi nhận lượt vi phạm nào trong các phiếu đã duyệt của tuần này.</p> : (
          <>
            <p>Chỉ tính phiếu đã duyệt — tổng {viol.totalCount} lượt vi phạm.</p>
            {viol.topViolations.map(v => (
              <div key={v.key} className="vbar-row"><span className="vbar-label">{v.label}</span><div className="vbar"><div style={{ width: `${Math.max(4, Math.round((v.count / violMax) * 100))}%` }} /></div><b>{v.count} lượt</b></div>
            ))}
          </>
        )}
      </div>
      {declining.length > 0 && (
        <div className="card"><h2>Cảnh báo lớp tụt điểm</h2>
          {declining.map(x => (
            <div key={x.classId} className="warn-row"><div><b>{x.className}</b> — {x.points.map(p => `${p.weekLabel}: ${p.final}đ`).join(' → ')}</div><div className="row">{onOpenClass && <button className="btn ghost" type="button" onClick={() => onOpenClass(x.classId)}>Xem phiếu</button>}</div></div>
          ))}
        </div>
      )}
      <div className="card"><h2>Học sinh vi phạm nhiều lần</h2>
        <div className="row"><input type="text" placeholder="Tìm nhanh tên học sinh, lớp hoặc lỗi…" value={studentSearch} onChange={e => setStudentSearch(e.target.value)} aria-label="Tìm nhanh học sinh vi phạm" style={{ flex: 1, minWidth: 180 }} /></div>
        {studentStatsAll.length === 0 ? <p>Chưa có tên học sinh vi phạm nào trong các phiếu đã duyệt.</p> : studentStats.length === 0 ? <p>Không tìm thấy học sinh phù hợp.</p> : studentStats.map(x => (
          <div key={`${x.classId}-${x.name}`} className="warn-row"><div><b>{x.name}</b> — {x.className}: {x.count} lần ({x.weeks} tuần)</div><div>{x.top.map(t => `${t.label} ×${t.count}`).join(', ')}</div></div>
        ))}
      </div>
    </div>
  );
}

function SummaryTab({ state, onExportMonth }: { state: AppState; onExportMonth?: (weeks: Week[], monthName: string) => void }) {
  const [mode, setMode] = useState<'week' | 'month' | 'group'>('week');
  // Các tháng có tuần, xếp theo khối 4 tuần của năm học (Tháng 9 rồi tới Tháng 10...).
  const months = useMemo(() => {
    const map = new Map<number, Week[]>();
    state.weeks.forEach((w, i) => { const b = monthBlockOf(w, i + 1); const arr = map.get(b) ?? []; arr.push(w); map.set(b, arr); });
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [state.weeks]);
  const [monthSel, setMonthSel] = useState<number | ''>('');
  const selMonth = monthSel === '' ? (months.length ? months[months.length - 1][0] : 0) : monthSel;
  const monthWeeks = months.find(([m]) => m === selMonth)?.[1] ?? [];
  const avg = (classId: string, weekIds?: string[]) => classAvg(state, classId, weekIds ?? state.weeks.map(w => w.id));
  const cov = (classId: string, weekIds?: string[]) => classCoverage(state, classId, weekIds ?? state.weeks.map(w => w.id));
  const ranked = [...state.classes].map(c => ({ c, a: avg(c.id), cov: cov(c.id) })).sort((x, y) => compareAvg(x.a, y.a));
  const monthRows = [...state.classes].map(c => ({ c, a: avg(c.id, monthWeeks.map(w => w.id)), cov: cov(c.id, monthWeeks.map(w => w.id)) })).sort((x, y) => compareAvg(x.a, y.a));
  const groupRows = (g: ClassGroup | null) => [...state.classes].filter(c => classGroup(c.name) === g).map(c => ({ c, a: avg(c.id), cov: cov(c.id) })).sort((x, y) => compareAvg(x.a, y.a));
  const approvedByClassWeek = useMemo(() => new Map(state.scores.filter(s => s.status === 'approved').map(s => [`${s.weekId}:${s.classId}`, s])), [state.scores]);
  // Hạng chỉ đếm lớp có điểm trung bình (lớp chưa có phiếu duyệt: "—"),
  // kèm độ phủ nộp "nộp n/m tuần" để thấy lớp nào chưa nộp đủ.
  const groupTable = (title: string, rows: { c: ClassItem; a: number | null; cov: { approved: number; total: number } }[]) => {
    let rank = 0;
    return (
      <div className="card"><h2>{title}</h2>
        {rows.length === 0 ? <p>Chưa có lớp nào trong khối này.</p> : <div className="tablewrap slim"><table><thead><tr><th>Hạng</th><th>Lớp</th><th>Điểm TB</th><th>Loại</th><th>Nộp</th></tr></thead><tbody>
          {rows.map(({ c, a, cov: cv }) => <tr key={c.id}><td>{a === null ? '—' : ++rank}</td><td><b>{c.name}</b></td><td>{a === null ? '—' : `${a.toFixed(1)}đ`}</td><td>{a === null ? '—' : <span className={`badge ${clsOf(a)}`}>{clsOf(a)}</span>}</td><td>nộp {cv.approved}/{cv.total} tuần</td></tr>)}
        </tbody></table></div>}
      </div>
    );
  };
  let monthRank = 0;
  return (
    <div>
      <div className="tabs">
        <button type="button" className={mode === 'week' ? 'on' : ''} onClick={() => setMode('week')}>Theo tuần</button>
        <button type="button" className={mode === 'month' ? 'on' : ''} onClick={() => setMode('month')}>Theo tháng</button>
        <button type="button" className={mode === 'group' ? 'on' : ''} onClick={() => setMode('group')}>Theo khối</button>
      </div>
      {mode === 'week' && (
        <div className="card"><h2>Tổng hợp theo điểm trung bình qua các tuần</h2><p>Chỉ tính phiếu đã duyệt.</p>
          <div className="tablewrap"><table><thead><tr><th>Lớp</th><th>Điểm TB</th><th>Nộp</th>{state.weeks.map(w => <th key={w.id}>{w.label}</th>)}</tr></thead><tbody>
            {ranked.map(({ c, a, cov: cv }) => <tr key={c.id}><td><b>{c.name}</b></td><td>{a === null ? '—' : `${a.toFixed(1)}đ`}</td><td>nộp {cv.approved}/{cv.total} tuần</td>{state.weeks.map(w => { const s = approvedByClassWeek.get(`${w.id}:${c.id}`); const cc = s ? calcScore(s.details) : null; return <td key={w.id}>{cc ? `${cc.final}đ-${cc.cls}` : '—'}</td>; })}</tr>)}
          </tbody></table></div></div>
      )}
      {mode === 'month' && (
        <div className="card"><h2>Tổng hợp theo tháng</h2><p>Điểm trung bình của các phiếu đã duyệt trong các tuần thuộc tháng đã chọn. Cứ 4 tuần là 1 tháng (tuần 1–4 là Tháng 9, tuần 5–8 là Tháng 10…).</p>
          {months.length === 0 ? <p>Chưa có tuần nào. Tạo tuần ở tab Quản lý để xem tổng hợp theo tháng.</p> : <>
            <div className="row"><label style={{ margin: 0 }}>Tháng</label><select value={selMonth} onChange={e => setMonthSel(Number(e.target.value))} style={{ maxWidth: 200 }}>{months.map(([m]) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select><span>{monthWeeks.map(w => w.label).join(', ')}</span><button className="btn" type="button" onClick={() => onExportMonth?.(monthWeeks, monthLabel(selMonth))}>Xuất Word (.docx)</button></div>
            <div className="tablewrap"><table><thead><tr><th>Hạng</th><th>Lớp</th><th>Điểm TB</th><th>Loại</th><th>Nộp</th>{monthWeeks.map(w => <th key={w.id}>{w.label}</th>)}</tr></thead><tbody>
              {monthRows.map(({ c, a, cov: cv }) => <tr key={c.id}><td>{a === null ? '—' : ++monthRank}</td><td><b>{c.name}</b></td><td>{a === null ? '—' : `${a.toFixed(1)}đ`}</td><td>{a === null ? '—' : <span className={`badge ${clsOf(a)}`}>{clsOf(a)}</span>}</td><td>nộp {cv.approved}/{cv.total} tuần</td>{monthWeeks.map(w => { const s = approvedByClassWeek.get(`${w.id}:${c.id}`); const cc = s ? calcScore(s.details) : null; return <td key={w.id}>{cc ? `${cc.final}đ-${cc.cls}` : '—'}</td>; })}</tr>)}
            </tbody></table></div>
          </>}
        </div>
      )}
      {mode === 'group' && (
        <div><p>Điểm trung bình qua tất cả các tuần, chỉ tính phiếu đã duyệt.</p>
          {groupTable('Khối tự nhiên', groupRows('tu-nhien'))}
          {groupTable('Khối xã hội', groupRows('xa-hoi'))}
          {groupTable('Chưa phân khối', groupRows(null))}
        </div>
      )}
    </div>
  );
}

function ScoreForm(props: {
  state: AppState; week?: Week; draft: Details; calc: ReturnType<typeof calcScore>; canEdit: boolean;
  classId: string; setClassId: (id: string) => void; weekId: string; setWeekId: (id: string) => void;
  search: string; setSearch: (s: string) => void; classes: ClassItem[]; currentScore?: Score;
  setD: <K extends keyof Details>(k: K, v: Details[K]) => void; dirty: boolean;
  onSaveDraft: () => void; onSubmit: () => void; onApprove: () => void; onReturn: () => void;
  returnReason: string; setReturnReason: (s: string) => void; onReopen: () => void; onDeleteScore: () => void; onCopyPrev: () => void;
  onShowPhieu: () => void; showPhieu: boolean; onExportClass: () => void; sessionRole: Role;
  lockHolder?: string | null;
}) {
  const extraRow = (key: 'extraPlus' | 'extraMinus', i: number) => {
    const list = (props.draft[key] ?? []) as ExtraLine[];
    const row = list[i] ?? { points: 0, note: '' };
    const setRow = (patch: Partial<ExtraLine>) => {
      const next = [...list];
      while (next.length <= i) next.push({ points: 0, note: '' });
      next[i] = { ...row, ...patch };
      props.setD(key, next);
    };
    return (
      <div className="extra-row" key={i}>
        <input type="number" min={0} value={row.points || ''} placeholder={key === 'extraPlus' ? '+ Điểm' : '− Điểm'} disabled={!props.canEdit} onChange={e => setRow({ points: Math.max(0, Number(e.target.value) || 0) })} aria-label={`${key === 'extraPlus' ? 'Cộng' : 'Trừ'} khác ${i + 1} — điểm`} />
        <input type="text" value={row.note} placeholder={`Nội dung ${i + 1}...`} disabled={!props.canEdit} onChange={e => setRow({ note: e.target.value })} aria-label={`${key === 'extraPlus' ? 'Cộng' : 'Trừ'} khác ${i + 1} — nội dung`} />
      </div>
    );
  };
  const { state, week, draft, calc, canEdit } = props;
  const d = draft;
  const [aiNote, setAiNote] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  async function askAiOpinion() {
    setAiBusy(true); setAiNote('');
    try {
      const token = await getAccessToken();
      if (!token) { setAiNote('Chưa có phiên đăng nhập để gọi AI.'); return; }
      const tmp: Score = props.currentScore ?? { id: 'draft', classId: props.classId, weekId: props.weekId, details: d, status: 'draft', updatedAt: '', submittedBy: '', submittedAt: '', approvedBy: '', approvedAt: '', returnReason: '' };
      const res = await fetch('/api/ai-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mode: 'score', weekLabel: week?.label ?? '', facts: classFacts(state, { ...tmp, details: d }) }),
      });
      const data = await res.json().catch(() => ({})) as { text?: string; error?: string; model?: string };
      if (!res.ok || !data.text) { setAiNote(data.error || 'AI chưa soạn được ý kiến.'); return; }
      props.setD('opinionCodo', data.text);
      setAiNote('AI đã soạn ý kiến' + (data.model ? ` (model ${data.model})` : '') + '. Sửa lại nếu cần rồi lưu phiếu.');
    } catch {
      setAiNote('Không gọi được AI lúc này.');
    } finally { setAiBusy(false); }
  }
  const studentNames = useMemo(() => knownStudentNames(state), [state]);
  const sec = sectionSums(d);
  // Phiếu trộn cả số liệu cũ (gộp) và mới (tách nhỏ) thì đang tính cả hai
  // (trừ trùng) — chỉ cảnh báo, không tự sửa điểm phiếu đã duyệt.
  const mixedLegacy = legacyMixedClusters(d);
  const pm = (plus: number, minus: number) => [plus ? `+${plus}đ` : '', minus ? `−${minus}đ` : ''].filter(Boolean).join(' • ') || '0đ';
  const f = (key: keyof Details, label: string, pts: string, forceDisabled?: boolean) => <Stepper label={label} pts={pts} value={(d[key] as number) ?? 0} onChange={v => props.setD(key, v as never)} disabled={!canEdit || !!forceDisabled} />;
  // Hàng vi phạm: dưới ô đếm lượt luôn có ô ghi tên HS vi phạm đúng mục đó
  // (hiện cả khi chưa có lượt, để cờ đỏ thấy chỗ ghi ngay từ đầu).
  const fv = (key: keyof Details, label: string, pts: string) => {
    const v = (d[key] as number) ?? 0;
    return (
      <div key={key}>
        <Stepper label={label} pts={pts} value={v} onChange={n => props.setD(key, n as never)} disabled={!canEdit} />
        <input type="text" list="student-name-suggestions" placeholder={`HS vi phạm: ${label.toLowerCase()}…`} value={d.violNames?.[key as string] ?? ''} disabled={!canEdit} onChange={e => props.setD('violNames', { ...(d.violNames ?? {}), [key as string]: e.target.value })} aria-label={`HS vi phạm ${label}`} style={{ marginTop: -2, marginBottom: 8 }} />
      </div>
    );
  };
  return (
    <div>
      <div className="card">
        <div className="row stack-m">
          <div style={{ flex: 1, minWidth: 160 }}><label>Tuần</label><select value={props.weekId} onChange={e => props.setWeekId(e.target.value)}>{state.weeks.map(w => <option key={w.id} value={w.id}>{w.label} {w.dateRange}</option>)}</select></div>
          <div style={{ flex: 1, minWidth: 160 }}><label>Tìm lớp</label><input type="text" placeholder="Nhập tên lớp, vd 10B1" value={props.search} onChange={e => props.setSearch(e.target.value)} /></div>
        </div>
        <div className="class-select-wrap"><label>Lớp</label><select aria-label="Chọn lớp" value={props.classId} onChange={e => props.setClassId(e.target.value)}>{!props.classId && <option value="" disabled>Chọn lớp</option>}{props.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="row class-btns" style={{ marginTop: 8 }}>{props.classes.map(c => <button key={c.id} type="button" className={props.classId === c.id ? 'btn' : 'btn ghost'} onClick={() => props.setClassId(c.id)}>{c.name}</button>)}</div>
        {props.classes.length === 0 && <p>Chưa có lớp nào. Ban thi đua thêm lớp ở tab Quản lý.</p>}
      </div>
      {week && props.classId && (
        <div className="card">
          <h2>Phiếu tổng kết — Lớp {state.classes.find(c => c.id === props.classId)?.name} — {week.label} {props.currentScore && <span className={`badge ${props.currentScore.status}`}>{STATUS_LABEL[props.currentScore.status]}</span>} {props.dirty && <span className="badge">Chưa lưu</span>}</h2>
          {props.lockHolder && <div className="warn">Lớp này đang có cờ đỏ {props.lockHolder} trực {week.label} — phiếu đang do bạn ấy giữ, bạn không sửa được. Liên hệ Ban thi đua nếu trực thay nhé.</div>}
          {mixedLegacy.length > 0 && <div className="warn">Phiếu này có cả số liệu cũ (gộp) và mới (tách nhỏ) ở: {mixedLegacy.join('; ')} — đang tính cả hai, kiểm tra lại trước khi nộp nhé.</div>}
          <datalist id="student-name-suggestions">{studentNames.map(n => <option key={n} value={n} />)}</datalist>
          <div className="row"><button className="btn ghost" type="button" disabled={!canEdit} onClick={props.onCopyPrev}>Chép số liệu tuần trước</button><button className="btn ghost" type="button" onClick={props.onShowPhieu}>Xem phiếu tổng kết</button><button className="btn ghost" type="button" onClick={() => { props.onShowPhieu(); window.setTimeout(() => window.print(), 80); }}>In phiếu</button>{props.currentScore && <button className="btn ghost" type="button" onClick={props.onExportClass}>Xuất .docx phiếu này</button>}</div>
          <div className="grid2">
            <div>
              <div className="top100">
                <label><input type="checkbox" checked={calc.is100Tot} disabled={!canEdit} onChange={e => props.setD('allGood', e.target.checked)} style={{ width: 22, height: 22 }} /> 100% giờ Tốt (+20đ)</label>
                <p className="note">Tích rồi thì giờ Khá/Trung bình/Yếu lỡ nhập không bị trừ điểm.</p>
              </div>
              <Section title="Giờ học" sum={calc.totalHours > 0 ? `Tổng ${calc.totalHours} giờ${calc.is100Tot ? ' • +20đ' : ''}${sec.hoursMinus ? ` • −${sec.hoursMinus}đ` : ''}` : calc.is100Tot ? '+20đ' : '0đ'}>
              {f('hoursTot', 'Giờ Tốt', '', d.allGood === true)}
              {f('hoursKha', 'Giờ Khá', '-1đ/giờ', d.allGood === true)}
              {f('hoursTb', 'Giờ Trung bình', '-3đ/giờ', d.allGood === true)}
              {f('hoursYeu', 'Giờ Yếu', '-5đ/giờ', d.allGood === true)}
              {calc.is100Tot && calc.totalHours === 0
                ? <p>100% giờ Tốt — không cần nhập tổng số giờ.</p>
                : <p>Tổng giờ: {calc.totalHours} giờ.</p>}
              {calc.is100Tot && (d.hoursKha + d.hoursTb + d.hoursYeu > 0) && <p>Giờ Khá/Trung bình/Yếu đã nhập sẽ không bị trừ điểm vì đã tích 100% giờ Tốt.</p>}
              </Section>
              <Section title="Về học tập" sum={pm(sec.hocTapPlus, sec.hocTapMinus)}>
              {f('goodHigh', 'Tổng điểm tốt (≥5)', '+1đ/điểm')}
              {fv('goodLow', 'Tổng điểm tốt (<5)', '-1đ/điểm')}
              {fv('studyNoLearn', 'Không học bài', '-1đ/lượt')}
              {fv('studyNoPrepare', 'Không soạn bài', '-1đ/lượt')}
              {fv('studyNoMaterial', 'Không mang tài liệu, đồ dùng học tập', '-1đ/lượt')}
              {fv('cheating', 'Gian lận trong thi', '-10đ/lượt')}
              {f('bonusYouth', 'Công trình thanh niên', '+20đ/lần')}
              {f('bonusSweep', 'Quét sân', '+10đ/lần')}
              {f('bonusNtvt', 'NTVT', '+10đ/lần')}
              </Section>
            </div>
            <div>
              <div className="top100">
                <label><input type="checkbox" checked={calc.noAbsentLate} disabled={!canEdit} onChange={e => props.setD('noAbsLate', e.target.checked)} style={{ width: 22, height: 22 }} /> 100% không vắng, không đi muộn (+10đ)</label>
                <p className="note">Tích rồi thì vắng/đi muộn lỡ nhập không bị trừ điểm.</p>
              </div>
              <Section title="Về nề nếp" sum={pm(sec.neNepPlus, sec.neNepMinus)}>
              <p>Vắng học (tổng): <b>{d.absentPermit + d.absentNoPermit} buổi</b> — tự tính từ có phép + không phép.</p>
              {f('absentPermit', 'Trong đó: có phép', '')}
              {fv('absentNoPermit', 'Trong đó: không phép', '-5đ/lượt')}
              {fv('lateLate', 'Đi muộn', '-2đ/lượt')}
              {fv('lateOut', 'Tự ý ra ngoài trong sinh hoạt 15p', '-2đ/lượt')}
              {fv('noisy', 'Lớp ồn trong sinh hoạt 15p', '-5đ/lượt')}
              {fv('workPrivate', 'Làm việc riêng', '-2đ/lượt')}
              {fv('workNotSerious', 'Không nghiêm túc', '-2đ/lượt')}
              {fv('workSleep', 'Ngủ gục', '-2đ/lượt')}
              {fv('lateDuty', 'Trực nhật muộn', '-2đ/lượt')}
              {fv('dirty', 'Lớp bẩn', '-5đ/lượt')}
              {fv('trashDesk', 'Rác trong hộc bàn', '-2đ/lượt')}
              {fv('lightsLeftOn', 'Không tắt điện ra về', '-5đ/lượt')}
              {fv('binNotCleaned', 'Không lặn thùng', '-1đ/lượt')}
              {fv('foodEat', 'Ăn/mang đồ ăn vào lớp', '-2đ/lượt')}
              {fv('foodPhone', 'Không bỏ điện thoại vào tủ', '-2đ/lượt')}
              {fv('dressSlipper', 'Mang dép lê', '-1đ/lượt')}
              {fv('dressNoCard', 'Không đeo thẻ HS', '-1đ/lượt')}
              {fv('dressNoBadge', 'Không đeo huy hiệu đoàn', '-1đ/lượt')}
              {fv('dressHair', 'Nhuộm tóc', '-1đ/lượt')}
              {fv('dressEarring', 'Đeo bông tai (Nam)', '-1đ/lượt')}
              {fv('skip', 'Bỏ tiết', '-5đ/lượt')}
              {fv('dishonestLie', 'Không trung thực', '-5đ/lượt')}
              {fv('dishonestSwear', 'Nói tục, chửi thề', '-5đ/lượt')}
              {fv('parkingWrong', 'Để xe sai quy định', '-5đ/lượt')}
              {fv('parkingRev', 'Nẹt bô', '-5đ/lượt')}
              {fv('phone', 'Dùng điện thoại trong giờ học', '-10đ/lượt')}
              {fv('trafficHelmet', 'Không đội mũ bảo hiểm', '-10đ/lượt')}
              {fv('trafficMirror', 'Xe không có gương chiếu hậu', '-10đ/lượt')}
              {fv('trafficThree', 'Chở ba', '-10đ/lượt')}
              {fv('fightHit', 'Đánh nhau', '-20đ/lượt')}
              {fv('fightRude', 'Vô lễ với GV', '-20đ/lượt')}
              {fv('fightExplosive', 'Tàng trữ, sử dụng chất gây nổ', '-20đ/lượt')}
              {fv('fightDrug', 'Sử dụng thuốc lá, chất gây nghiện', '-20đ/lượt')}
              {calc.noAbsentLate && (d.absentNoPermit > 0 || (d.late ?? 0) > 0 || (d.lateLate ?? 0) > 0) && <p>Vắng không phép/đi muộn đã nhập sẽ không bị trừ điểm vì đã tích 100% không vắng, không đi muộn.</p>}
              </Section>
            </div>
          </div>
          <Section title="Cộng / trừ đột xuất" sum={pm(sec.extraPlus, sec.extraMinus)}>
          <div className="grid2">
            <div>
              <span className="extra-head plus">⊕ + CỘNG KHÁC</span>
              {[0, 1, 2, 3, 4].map(i => extraRow('extraPlus', i))}
            </div>
            <div>
              <span className="extra-head minus">⊖ − TRỪ KHÁC</span>
              {[0, 1, 2, 3, 4].map(i => extraRow('extraMinus', i))}
            </div>
          </div>
          </Section>
          <Section title="Theo dõi từng ngày (Thứ 2–6)" sum={(d.daily?.length ?? 0) ? `${d.daily!.length} dòng` : 'Chưa ghi'}>
            <p className="note">Ghi lỗi từng ngày như sổ giấy, rồi bấm “Cộng vào phiếu tuần” để app tự cộng số lượt và tên HS vào phiếu tuần.</p>
            {(d.daily ?? []).map((r, i) => (
              <div key={i} className="daily-row">
                <select aria-label={`Ngày dòng ${i + 1}`} value={r.day} disabled={!canEdit} onChange={e => { const next = [...(d.daily ?? [])]; next[i] = { ...r, day: Number(e.target.value) }; props.setD('daily', next); }}>
                  {[2, 3, 4, 5, 6].map(day => <option key={day} value={day}>Thứ {day}</option>)}
                </select>
                <select aria-label={`Lỗi dòng ${i + 1}`} value={r.field} disabled={!canEdit} onChange={e => { const next = [...(d.daily ?? [])]; next[i] = { ...r, field: e.target.value }; props.setD('daily', next); }}>
                  {DAILY_FIELDS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
                <input type="number" min={0} max={100} aria-label={`Số lượt dòng ${i + 1}`} value={r.count || ''} disabled={!canEdit} onChange={e => { const next = [...(d.daily ?? [])]; next[i] = { ...r, count: Math.max(0, Number(e.target.value) || 0) }; props.setD('daily', next); }} />
                <input type="text" list="student-name-suggestions" aria-label={`Tên HS dòng ${i + 1}`} placeholder="Tên HS…" value={r.names} disabled={!canEdit} onChange={e => { const next = [...(d.daily ?? [])]; next[i] = { ...r, names: e.target.value }; props.setD('daily', next); }} />
                <button className="btn ghost" type="button" disabled={!canEdit} onClick={() => props.setD('daily', (d.daily ?? []).filter((_, j) => j !== i))}>Xóa</button>
              </div>
            ))}
            <div className="row">
              <button className="btn ghost" type="button" disabled={!canEdit} onClick={() => props.setD('daily', [...(d.daily ?? []), { day: 2, field: 'lateLate', count: 0, names: '' } as DailyEntry])}>Thêm dòng ngày</button>
              <button className="btn" type="button" disabled={!canEdit || !(d.daily?.length)} onClick={() => { const applied = applyDailyToDetails(d); const { counts } = dailyTotals(d.daily); counts.forEach((_v, field) => props.setD(field as keyof Details, (applied as unknown as Record<string, unknown>)[field] as never)); props.setD('violNames', applied.violNames); if (counts.has('absentPermit')) props.setD('names', applied.names); }}>Cộng vào phiếu tuần</button>
            </div>
            {(d.daily?.length ?? 0) > 0 && <p className="note">Tổng theo ngày: {[...dailyTotals(d.daily).counts.entries()].map(([field, count]) => `${DAILY_FIELDS.find(f => f.key === field)?.label ?? field} ${count}`).join(' • ')}</p>}
          </Section>
          <label>Tên HS vi phạm (không bắt buộc)</label>
          <input type="text" list="student-name-suggestions" placeholder="Vd: Lan Anh, Sang, Ngân…" value={d.names} disabled={!canEdit} onChange={e => props.setD('names', e.target.value)} />
          <label>Ý kiến của lớp theo dõi</label>
          <textarea value={d.opinionClass} disabled={!canEdit} onChange={e => props.setD('opinionClass', e.target.value)} />
          <label>Ý kiến của cờ đỏ</label>
          <textarea value={d.opinionCodo} disabled={!canEdit} onChange={e => props.setD('opinionCodo', e.target.value)} />
          {canEdit && isSupabaseConfigured && <div className="row" style={{ marginTop: 6 }}>
            <button className="btn ghost" type="button" disabled={aiBusy} onClick={() => void askAiOpinion()}>{aiBusy ? 'AI đang soạn…' : 'Nhờ AI soạn ý kiến'}</button>
          </div>}
          {aiNote && <p className="ok">{aiNote}</p>}
          {week && !week.submittedAt && (() => { const dl = deadlineInfo(weekDeadline(state.settings, week.id)); return dl ? <div className={dl.overdue ? 'err' : 'warn'}>{dl.overdue ? `Đã quá hạn nộp (${dl.label}) — nộp phiếu ngay nhé.` : `Hạn nộp: ${dl.label}.`}</div> : null; })()}
          {week?.submittedAt ? <div className="err">Tuần này đã chốt sổ — cờ đỏ không nhập lại được. Ban thi đua mở lại sổ thì mới nhập tiếp được.</div> : !canEdit && <div className="warn">Phiếu này bạn không được sửa (xem phân quyền / phiếu đã nộp hoặc đã duyệt / tuần đã chốt).</div>}
          <div className="scorebar">
            <div className="scorebar-scores"><span>(1) Cộng: <b>+{calc.plus}đ</b></span><span>(2) Trừ: <b>-{calc.minus}đ</b></span><span>Điểm thi đua: <b>{calc.final}đ</b></span><span className={`badge ${calc.cls}`}>Loại {calc.cls}</span></div>
            <div className="scorebar-btns">
              <button className="btn ghost" type="button" disabled={!canEdit} onClick={props.onSaveDraft}>Lưu nháp</button>
              <button className="btn" type="button" disabled={!canEdit} onClick={props.onSubmit}>Lưu &amp; nộp phiếu từng lớp</button>
            </div>
          </div>
          {props.sessionRole === 'admin' && props.currentScore && (
            <div className="card" style={{ marginTop: 12 }}><h3>Xử lý phiếu (Ban thi đua)</h3>
              {props.currentScore.status === 'approved' ? (
                <>
                  <p><span className="badge approved">Đã duyệt</span> Phiếu này đã được duyệt{props.currentScore.approvedBy ? ` bởi ${props.currentScore.approvedBy}` : ''}{props.currentScore.approvedAt ? ` lúc ${props.currentScore.approvedAt}` : ''}.</p>
                  <div className="row"><button className="btn grey" type="button" onClick={props.onReopen}>Sửa lại phiếu</button><button className="btn" type="button" onClick={props.onDeleteScore}>Xóa phiếu</button></div>
                  <label>Lý do trả lại (bắt buộc khi trả)</label><input type="text" value={props.returnReason} onChange={e => props.setReturnReason(e.target.value)} placeholder="Vd: Cờ đỏ nhập sai số giờ Khá" />
                  <div className="row" style={{ marginTop: 8 }}><button className="btn" type="button" onClick={props.onReturn}>Trả lại phiếu</button></div>
                  <p>Phiếu gửi lên tính ngay. Nếu cờ đỏ nhập sai, Ban thi đua bấm “Sửa lại phiếu” để sửa trực tiếp, “Trả lại phiếu” để cờ đỏ sửa, hoặc “Xóa phiếu” để nhập lại từ đầu.</p>
                </>
              ) : props.currentScore.status === 'submitted' ? (
                <>
                  <div className="row"><button className="btn grey" type="button" onClick={props.onReopen}>Sửa lại phiếu</button><button className="btn" type="button" onClick={props.onDeleteScore}>Xóa phiếu</button></div>
                  <label>Lý do trả lại (bắt buộc khi trả)</label><input type="text" value={props.returnReason} onChange={e => props.setReturnReason(e.target.value)} placeholder="Vd: Thiếu tên HS đi muộn" />
                  <div className="row" style={{ marginTop: 8 }}><button className="btn" type="button" onClick={props.onReturn}>Trả lại phiếu</button></div>
                </>
              ) : props.currentScore.status === 'returned' ? (
                <p><span className="badge returned">Bị trả lại</span> Phiếu bị trả lại — cờ đỏ sửa lại rồi gửi lại.</p>
              ) : (
                <p>Phiếu đang ở trạng thái Nháp — cờ đỏ gửi phiếu là tính ngay.</p>
              )}
            </div>
          )}
          {props.currentScore && (() => {
            const clsName = state.classes.find(c => c.id === props.currentScore!.classId)?.name ?? '';
            const journal = [...state.logs].reverse().filter(l => logScoreIds(l.detail).includes(props.currentScore!.id) || cleanLogDetail(l.detail).includes(`${clsName} — ${week.label}`));
            return (
              <div className="card score-journal" style={{ marginTop: 12 }}><h3>Nhật ký thay đổi của phiếu này</h3>
                {journal.length === 0 ? <p>Chưa có thay đổi nào được ghi cho phiếu này.</p> : <div className="log-list always">{journal.map(l => <div key={l.id} className="log-item"><b>{l.action}</b>{cleanLogDetail(l.detail) ? ` — ${cleanLogDetail(l.detail)}` : ''}<div className="meta">{l.actor} • {l.role} • {l.time}</div></div>)}</div>}
              </div>
            );
          })()}
          {props.showPhieu && (
            <div className="card print-phieu"><h3>Phiếu tổng kết — in / chụp lưu hồ sơ</h3>
              <div className="row no-print"><button className="btn ghost" type="button" onClick={() => window.print()}>In phiếu này</button></div>
              <p><b>Tổng kết {week.label} — Lớp {state.classes.find(c => c.id === props.classId)?.name}</b></p>
              <p>(1) Tổng điểm cộng: {calc.plus}đ &nbsp; (2) Tổng điểm trừ: {calc.minus}đ</p>
              <p><b>3. Điểm thi đua của lớp [100 + (1) - (2)] = {calc.final}đ — Xếp loại: {calc.cls}</b></p>
              <p><b>Về học tập:</b></p>{hocTapLines(d).map((x, i) => <p key={i}>- {x}</p>)}
              <p><b>Về nề nếp:</b></p>{neNepLines(d).map((x, i) => <p key={i}>- {x}</p>)}
              {dailyLines(d).length > 0 && <><p><b>Theo dõi từng ngày:</b></p>{dailyLines(d).map((x, i) => <p key={i}>- {x}</p>)}</>}
              <p>BAN THI ĐUA — {state.settings.signer}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


function CodoForm() {
  const [name, setName] = useState(''); const [cls, setCls] = useState(() => (new URLSearchParams(window.location.search).get('lop') ?? '').trim().toUpperCase());
  const [email, setEmail] = useState(''); const [pass, setPass] = useState(''); const [note, setNote] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  async function submit() {
    if (!name.trim()) { setNote('Bạn nhập họ và tên nhé.'); return; }
    if (!cls) { setNote('Bạn chọn lớp của mình nhé.'); return; }
    if (!email.trim()) { setNote('Bạn nhập Gmail nhé.'); return; }
    if (pass.length < 6) { setNote('Mật khẩu cần ít nhất 6 ký tự.'); return; }
    setBusy(true); setNote('');
    try { await submitCodoForm({ fullName: name.trim(), className: cls, email: email.trim(), password: pass }); setDone(true); }
    catch (e) { setNote(e instanceof Error ? e.message : 'Chưa gửi được thông tin. Thử lại nhé.'); }
    finally { setBusy(false); }
  }
  return (
    <div className="card"><h2>Form thông tin cờ đỏ</h2>
      {done ? <><p>Đã gửi thông tin. Ban thi đua sẽ thêm tài khoản cho bạn; khi được báo xong, bạn đăng nhập bằng Gmail và mật khẩu vừa nhập nhé.</p><div className="row"><a className="btn zalo" href={BAN_THI_DUA_ZALO_URL} target="_blank" rel="noreferrer">Liên hệ Ban thi đua qua Zalo</a></div></> : <>
      <p>Bạn nhập thông tin để Ban thi đua thêm tài khoản cờ đỏ cho bạn. Không cần đăng ký hay xác nhận email.</p>
      <label>Họ và tên<input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Vd: Nguyễn Văn A" /></label>
      <label>Lớp<select value={cls} onChange={e => setCls(e.target.value)}><option value="">— Chọn lớp —</option>{DUTY_CLASSES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
      <label>Gmail<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="ten@gmail.com" /></label>
      <label>Mật khẩu<input type="password" value={pass} onChange={e => setPass(e.target.value)} placeholder="Ít nhất 6 ký tự" /></label>
      {note && <div className="err">{note}</div>}
      <div className="row" style={{ marginTop: 8 }}><button className="btn green" type="button" disabled={busy} onClick={() => void submit()}>{busy ? 'Đang gửi…' : 'Gửi thông tin'}</button><a className="btn zalo" href={BAN_THI_DUA_ZALO_URL} target="_blank" rel="noreferrer">Liên hệ Ban thi đua qua Zalo</a></div>
      </>}
    </div>
  );
}

function ManageTab({ state, setState, session, onLog, onExportJson, onImportJson, profiles, onProfilePatch, onProfileDelete, onRefreshProfiles, onConfirm }: {
  state: AppState; setState: (s: AppState) => void; session: { role: Role; name: string; id?: string; email?: string };
  onLog: (a: string, d: string) => void; onExportJson: () => void; onImportJson: (f: File) => void;
  profiles: Profile[]; onProfilePatch: (id: string, patch: Partial<Pick<Profile, 'full_name' | 'role' | 'status' | 'reject_reason' | 'assigned_class_id' | 'assigned_week_id'>>) => void; onProfileDelete: (id: string) => void; onRefreshProfiles: () => void;
  onConfirm: (opts: ConfirmOpts) => void;
}) {
  const [weekLabel, setWeekLabel] = useState(''); const [weekRange, setWeekRange] = useState('');
  const [className, setClassName] = useState('');
  const [editingClassId, setEditingClassId] = useState(''); const [editingClassName, setEditingClassName] = useState(''); const [classNote, setClassNote] = useState('');
  const [bulkBase, setBulkBase] = useState('10B'); const [bulkFrom, setBulkFrom] = useState(1); const [bulkTo, setBulkTo] = useState(5);
  const [codoName, setCodoName] = useState(''); const [codoClass, setCodoClass] = useState(''); const [codoWeek, setCodoWeek] = useState(''); const [codoNote, setCodoNote] = useState('');
  const [dutyWeekId, setDutyWeekId] = useState(''); const [dutyNote, setDutyNote] = useState('');
  // Sao lưu & khôi phục (bảng app_state_history, từ migration-pro.sql).
  const [history, setHistory] = useState<HistoryVersion[]>([]);
  const [historyNote, setHistoryNote] = useState('');
  const [historyLoaded, setHistoryLoaded] = useState(false);
  async function loadHistory() {
    const list = await fetchHistory();
    setHistory(list); setHistoryLoaded(true);
    if (!list.length) setHistoryNote('Chưa có bản sao lưu nào trong Supabase — chạy file supabase/migration-pro.sql trong Dashboard (SQL Editor) để bật sao lưu tự động: mỗi lần lưu sẽ giữ lại 30 bản gần nhất.');
    else setHistoryNote('');
  }
  async function restoreVersion(id: string, at: string) {
    onConfirm({
      title: `Khôi phục dữ liệu về bản sao lưu lúc ${at}?`,
      body: 'Dữ liệu hiện tại sẽ bị thay thế (bản hiện tại vẫn còn trong lịch sử sao lưu nếu đã bật).',
      confirmLabel: 'Khôi phục',
      danger: true,
      onConfirm: () => { void (async () => {
        const data = await fetchHistoryData(id);
        if (!data) { setHistoryNote('Không đọc được bản sao lưu này. Thử bản khác nhé.'); return; }
        setState(data);
        onLog('Khôi phục dữ liệu', `về bản ${at}`);
        setHistoryNote(`Đã khôi phục dữ liệu về bản ${at}.`);
      })(); },
    });
  }
  // Mời GVCN: chọn lớp rồi chép link mời (form đăng ký mở sẵn đúng lớp).
  const [inviteClass, setInviteClass] = useState(''); const [inviteNote, setInviteNote] = useState('');
  // Chia Quản lý thành mục: Tuần & lớp / Tài khoản cờ đỏ / Tài khoản GVCN / Tài khoản BTĐ / Cài đặt.
  const [section, setSection] = useState<'tuan' | 'codo' | 'gvcn' | 'btd' | 'caidat'>('tuan');
  // Sổ tuần đang mở: phải mở xem hết sổ tuần mới xóa được tuần đó.
  const [openWeekId, setOpenWeekId] = useState<string | null>(null);
  const [deadlineDraft, setDeadlineDraft] = useState(''); const [deadlineNote, setDeadlineNote] = useState('');
  const openWeek = state.weeks.find(w => w.id === openWeekId);
  // Hồ sơ của mục tài khoản đang mở (codo = cờ đỏ, viewer = GVCN, admin = Ban thi đua).
  const [profileSearch, setProfileSearch] = useState(''); const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [codoLinkClass, setCodoLinkClass] = useState(''); const [codoLinkNote, setCodoLinkNote] = useState('');
  function copyCodoLink() {
    const clsName = state.classes.find(c => c.id === codoLinkClass)?.name ?? '';
    const link = `${window.location.origin}/?form=co-do${clsName ? `&lop=${encodeURIComponent(clsName)}` : ''}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(() => setCodoLinkNote(`Đã chép link form cờ đỏ${clsName ? ` lớp ${clsName}` : ''}. Gửi link cho cờ đỏ, bạn ấy tự nhập Họ và tên, Lớp, Gmail, Mật khẩu; thầy bấm Thêm tài khoản ở dưới là xong, cờ đỏ không cần đăng ký.`)).catch(() => setCodoLinkNote(`Không chép được tự động — link form cờ đỏ: ${link}`));
    } else setCodoLinkNote(`Link form cờ đỏ: ${link}`);
  }
  const profileQuery = profileSearch.trim().toLocaleLowerCase('vi-VN');
  const sectionProfiles = profiles.filter(p => section === 'codo' ? p.role === 'codo' : section === 'gvcn' ? p.role === 'viewer' : p.role === 'admin').filter(p => !profileQuery || `${p.full_name} ${p.email} ${assignedClassName(p.assigned_class_id, state.classes) ?? ''}`.toLocaleLowerCase('vi-VN').includes(profileQuery));
  function copyInvite() {
    if (!inviteClass) return;
    const clsName = state.classes.find(c => c.id === inviteClass)?.name ?? '';
    const link = `${window.location.origin}/?lop=${encodeURIComponent(clsName)}&vai-tro=chi-xem&dang-ky=1`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(() => setInviteNote(`Đã chép link mời GVCN lớp ${clsName}. Gửi link cho GVCN, họ đăng ký rồi bạn bấm Duyệt ở mục Tài khoản là xong.`)).catch(() => setInviteNote(`Không chép được tự động — link mời lớp ${clsName}: ${link}`));
    } else setInviteNote(`Link mời lớp ${clsName}: ${link}`);
  }
  const [codoReqs, setCodoReqs] = useState<CodoRequest[]>([]); const [codoReqNote, setCodoReqNote] = useState('');
  async function loadCodoReqs(keepNote = false) {
    try { setCodoReqs(await listCodoRequests()); if (!keepNote) setCodoReqNote(''); }
    catch (e) { setCodoReqNote(e instanceof Error ? e.message : 'Không đọc được danh sách cờ đỏ gửi.'); }
  }
  useEffect(() => { if (section === 'codo' && isSupabaseConfigured) void loadCodoReqs(); }, [section]);
  async function addCodo(req: CodoRequest) {
    const cls = state.classes.find(c => c.name === req.class_name);
    if (!cls) { setCodoReqNote(`Không thấy lớp ${req.class_name} trong danh sách lớp.`); return; }
    try {
      await addCodoFromRequest(req.id, cls.id);
      onLog('Thêm tài khoản cờ đỏ', `${req.full_name} — Lớp ${req.class_name} (${req.email})`);
      setCodoReqNote(`Đã thêm tài khoản cờ đỏ ${req.full_name} — Lớp ${req.class_name}.`);
      await loadCodoReqs(true); onRefreshProfiles();
    } catch (e) { setCodoReqNote(e instanceof Error ? e.message : 'Không thêm được tài khoản cờ đỏ.'); }
  }
  const isAdmin = session.role === 'admin';
  if (!isAdmin) return <div className="card"><h2>Quản lý</h2><p>Chỉ Ban thi đua mới quản lý tuần, lớp, cờ đỏ và cài đặt.</p></div>;
  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        {([['tuan', 'Tuần & lớp'], ['codo', 'Tài khoản cờ đỏ'], ['gvcn', 'Tài khoản GVCN'], ['btd', 'Tài khoản BTĐ'], ['caidat', 'Cài đặt']] as const).map(([k, l]) => (
          <button key={k} type="button" className={section === k ? 'seg on' : 'seg'} onClick={() => setSection(k)}>{l}</button>
        ))}
      </div>
      {['codo', 'gvcn', 'btd'].includes(section) && <div className="card"><h2>{section === 'codo' ? 'Tài khoản cờ đỏ' : section === 'gvcn' ? 'Tài khoản GVCN' : 'Tài khoản Ban thi đua'}</h2>
        <div className="row"><input type="text" placeholder="Tìm tài khoản theo tên, email hoặc lớp…" value={profileSearch} onChange={e => setProfileSearch(e.target.value)} aria-label="Tìm tài khoản" style={{ flex: 1, minWidth: 180 }} /></div>
        {!isSupabaseConfigured && <p>Chưa cấu hình Supabase — quản lý tài khoản chỉ dùng được sau khi cấu hình Supabase (xem README).</p>}
        {profileQuery && sectionProfiles.length === 0 && <p>Không tìm thấy tài khoản phù hợp.</p>}
        {isSupabaseConfigured && (
          <>
            {section === 'codo' && <div className="card" style={{ marginTop: 10 }}><h3>Gửi form cho cờ đỏ</h3>
              <p>Chép link rồi gửi cho cờ đỏ: bạn ấy mở link là vào thẳng form để tự nhập Họ và tên, Lớp, Gmail, Mật khẩu. Thông tin gửi về hiện ở mục dưới, Ban thi đua bấm Thêm tài khoản là cờ đỏ đăng nhập được ngay.</p>
              <div className="row"><select value={codoLinkClass} onChange={e => setCodoLinkClass(e.target.value)}><option value="">— Mọi lớp —</option>{state.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="btn green" type="button" onClick={copyCodoLink}>Chép link form cờ đỏ</button></div>
              {codoLinkNote && <p>{codoLinkNote}</p>}
            </div>}
            {section === 'codo' && <div className="card" style={{ marginTop: 10 }}><h3>Thông tin cờ đỏ đã gửi ({codoReqs.length})</h3>
              {codoReqNote && <p>{codoReqNote}</p>}
              {codoReqs.length === 0 && <p>Chưa có cờ đỏ nào gửi thông tin.</p>}
              {codoReqs.map(r => <div key={r.id} className="row" style={{ justifyContent: 'space-between' }}><span><b>{r.full_name}</b> — Lớp {r.class_name} — {r.email}</span><span className="row"><button className="btn green" type="button" onClick={() => void addCodo(r)}>Thêm tài khoản</button><button className="btn grey" type="button" onClick={() => void deleteCodoRequest(r.id).then(() => loadCodoReqs())}>Xóa</button></span></div>)}
            </div>}
            <div className="row"><button className="btn ghost" type="button" onClick={onRefreshProfiles}>Làm mới danh sách</button></div>
            {sectionProfiles.length === 0 && !profileQuery && <p>Chưa có tài khoản nào trong mục này.</p>}
            {sectionProfiles.map(p => {
              const clsName = (p.role === 'codo' || p.role === 'viewer') ? assignedClassName(p.assigned_class_id, state.classes) : undefined;
              // Gợi ý lớp trực theo lịch cho tuần đã gán (hoặc tuần hiện tại).
              const dutyWk = p.role === 'codo' && clsName ? state.weeks[state.weeks.length - 1] : undefined;
              const dutyMon = dutyWk && clsName ? dutyMonitored(clsName, weekNumberOf(dutyWk, state.weeks.indexOf(dutyWk) + 1)) : null;
              return (
              <div key={p.id} className="card" style={{ marginTop: 10 }}>
                <p><b>{p.full_name}</b>{clsName ? (p.role === 'codo' ? ` — Cờ đỏ lớp ${clsName}` : ` — Lớp ${clsName}`) : (p.role === 'codo' || p.role === 'viewer') ? <span style={{ color: '#9ca3af' }}> — Chưa gán lớp</span> : ''} — {p.email} {session.id === p.id && <span className="badge">Tài khoản của bạn</span>}</p>
                {dutyMon && dutyWk && <p>Theo lịch trực: {dutyWk.label}, cờ đỏ lớp {clsName} trực lớp <b>{dutyMon}</b>.</p>}
                <div className="prof-grid">
                  <div><label>Họ và tên</label><input type="text" value={nameDrafts[p.id] ?? p.full_name} onChange={e => setNameDrafts(d => ({ ...d, [p.id]: e.target.value }))} placeholder="Nhập họ và tên" /></div>
                  <div><label>&nbsp;</label><button className="btn ghost" type="button" onClick={() => { const v = (nameDrafts[p.id] ?? p.full_name).trim(); if (v && v !== p.full_name) onProfilePatch(p.id, { full_name: v }); }}>Lưu tên</button></div>
                </div>
                <div className="prof-grid">
                  <div><label>Vai trò</label><select value={p.role} disabled={session.id === p.id} onChange={e => onProfilePatch(p.id, { role: e.target.value as Role })}><option value="admin">Ban thi đua</option><option value="codo">Cờ đỏ trực</option><option value="viewer">Chỉ xem</option></select></div>
                  <div><label>Trạng thái</label><span className={`badge ${p.status === 'active' ? 'approved' : p.status === 'pending' ? 'submitted' : 'returned'}`}>{p.status === 'active' ? 'Đang dùng' : p.status === 'pending' ? 'Chờ duyệt' : p.status === 'rejected' ? 'Đã từ chối' : 'Đã khóa'}</span></div>
                </div>
                {p.status === 'rejected' && p.reject_reason && <p>Lý do từ chối: {p.reject_reason}</p>}
                {(p.role === 'codo' || p.role === 'viewer') && (
                  <div className="prof-grid">
                    <div><label>{p.role === 'viewer' ? 'Lớp chủ nhiệm' : 'Lớp của cờ đỏ'}</label><select value={classIdFromAssigned(p.assigned_class_id, state.classes) ?? ''} onChange={e => onProfilePatch(p.id, { assigned_class_id: e.target.value || null })}><option value="" disabled>Chưa gán — chọn lớp</option>{state.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                  </div>
                )}
                {(p.role === 'codo' || p.role === 'viewer') && !classIdFromAssigned(p.assigned_class_id, state.classes) && <p>Chưa có lớp — gán lớp trước khi duyệt tài khoản này nhé.</p>}
                {p.role === 'codo' && <p>Lớp mà tài khoản cờ đỏ này thuộc về, cố định (vd Đỗ Thuỳ Dương — Cờ đỏ lớp 10B1). Lớp trực tuần này gán theo lịch trực hoặc cờ đỏ tự chọn khi nhập điểm.</p>}
                <div className="row" style={{ marginTop: 8 }}>
                  {p.status === 'pending' && <button className="btn green" type="button" onClick={() => onProfilePatch(p.id, { status: 'active' })}>Duyệt</button>}
                  {p.status === 'pending' && <button className="btn grey" type="button" onClick={() => { const reason = window.prompt(`Từ chối tài khoản ${p.full_name} (${p.email})? Ghi rõ lý do để người đó biết:`, ''); if (reason === null) return; onProfilePatch(p.id, { status: 'rejected', reject_reason: reason.trim() || 'Không đủ điều kiện.' }); }}>Từ chối</button>}
                  {p.status === 'active' && session.id !== p.id && <button className="btn grey" type="button" onClick={() => onProfilePatch(p.id, { status: 'disabled' })}>Khóa tài khoản</button>}
                  {p.status === 'disabled' && <button className="btn green" type="button" onClick={() => onProfilePatch(p.id, { status: 'active' })}>Mở lại tài khoản</button>}
                  {p.status === 'rejected' && <button className="btn green" type="button" onClick={() => onProfilePatch(p.id, { status: 'active', reject_reason: null })}>Mở lại tài khoản</button>}
                  {session.id !== p.id && <button className="btn" type="button" onClick={() => onProfileDelete(p.id)}>Xóa tài khoản</button>}
                </div>
              </div>
              );
            })}
          </>
        )}
      </div>}
      {section === 'gvcn' && <div className="card"><h2>Mời giáo viên chủ nhiệm</h2>
        <p>Gửi link mời cho GVCN theo từng lớp: họ mở link là form đăng ký đã chọn sẵn vai trò Chỉ xem và đúng lớp đó. Họ đăng ký xong, bạn bấm Duyệt ở mục Tài khoản là xong — GVCN vào app sẽ thấy ngay thẻ “Lớp của tôi” với điểm, hạng và vi phạm của lớp mình.</p>
        <div className="row"><select value={inviteClass} onChange={e => setInviteClass(e.target.value)}><option value="">— Chọn lớp —</option>{state.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="btn" type="button" disabled={!inviteClass} onClick={copyInvite}>Chép link mời GVCN</button></div>
        {inviteNote && <p>{inviteNote}</p>}
        <div style={{ marginTop: 10 }}>{state.classes.map(c => {
          const gvcn = profiles.find(p => p.role === 'viewer' && p.assigned_class_id === c.id);
          return <p key={c.id}>{c.name} — {gvcn ? <>GVCN: <b>{gvcn.full_name}</b> ({gvcn.status === 'active' ? 'đang dùng' : gvcn.status === 'pending' ? 'chờ duyệt' : 'đã khóa'})</> : <span style={{ color: '#9ca3af' }}>Chưa có GVCN</span>}</p>;
        })}</div>
      </div>}
      {section === 'tuan' && <div className="card"><h2>Tuần</h2>
        <div className="row"><input type="text" placeholder="Vd: Tuần 4" value={weekLabel} onChange={e => setWeekLabel(e.target.value)} style={{ maxWidth: 200 }} /><input type="text" placeholder="Vd: 17/11 – 22/11" value={weekRange} onChange={e => setWeekRange(e.target.value)} style={{ maxWidth: 220 }} /><button className="btn" type="button" onClick={() => { if (!weekLabel.trim()) return; const w: Week = { id: uid(), label: weekLabel.trim(), dateRange: weekRange.trim() }; setState({ ...state, weeks: [...state.weeks, w] }); onLog('Tạo tuần', `${w.label} — ${monthLabel(monthBlockOf(w, state.weeks.length + 1))}`); setWeekLabel(''); setWeekRange(''); }}>Thêm tuần</button></div>
        {state.weeks.map((w, i) => { const dl = deadlineInfo(weekDeadline(state.settings, w.id)); return <p key={w.id}>{w.label} {w.dateRange} — {monthLabel(monthBlockOf(w, i + 1))} {w.submittedAt ? `— Đã nộp ${w.submittedAt}` : '— Chưa chốt'}{dl ? ` — Hạn nộp: ${dl.label}${dl.overdue && !w.submittedAt ? ' (Đã quá hạn)' : ''}` : ''} <button className="btn grey" type="button" onClick={() => { setOpenWeekId(w.id); setDeadlineDraft(weekDeadline(state.settings, w.id) ?? ''); setDeadlineNote(''); }}>Mở sổ</button></p>; })}
      </div>}
      {section === 'tuan' && openWeek && <div className="card"><h2>Sổ tuần — {openWeek.label}{openWeek.dateRange ? ` (${openWeek.dateRange})` : ''}</h2>
        <p>Toàn bộ {state.classes.length} lớp của tuần này: {state.scores.filter(s => s.weekId === openWeek.id).length} phiếu đã nhập, {state.scores.filter(s => s.weekId === openWeek.id && s.status === 'approved').length} đã duyệt{openWeek.submittedAt ? ` — tuần đã chốt ${openWeek.submittedAt}` : ' — tuần chưa chốt'}.</p>
        <div className="row"><label>Hạn nộp <input type="datetime-local" aria-label="Hạn nộp của tuần" value={deadlineDraft} onChange={e => setDeadlineDraft(e.target.value)} /></label><button className="btn" type="button" onClick={() => { if (!deadlineDraft) { setDeadlineNote('Chọn ngày giờ hạn nộp trước nhé.'); return; } setState({ ...state, settings: { ...state.settings, deadlines: { ...(state.settings.deadlines ?? {}), [openWeek.id]: deadlineDraft } } }); onLog('Đặt hạn nộp', `${openWeek.label}: ${deadlineInfo(deadlineDraft)?.label ?? deadlineDraft}`); setDeadlineNote('Đã lưu hạn nộp.'); }}>Lưu hạn nộp</button>{weekDeadline(state.settings, openWeek.id) && <button className="btn grey" type="button" onClick={() => { const next = { ...(state.settings.deadlines ?? {}) }; delete next[openWeek.id]; setState({ ...state, settings: { ...state.settings, deadlines: next } }); onLog('Xóa hạn nộp', openWeek.label); setDeadlineDraft(''); setDeadlineNote('Đã xóa hạn nộp.'); }}>Xóa hạn</button>}</div>
        {deadlineNote && <p>{deadlineNote}</p>}
        <div className="tablewrap slim"><table>
          <thead><tr><th>Lớp</th><th>Trạng thái</th><th>Điểm</th><th>Loại</th></tr></thead>
          <tbody>{state.classes.map(c => { const s = state.scores.find(x => x.weekId === openWeek.id && x.classId === c.id); const cc = s ? calcScore(s.details) : null; return <tr key={c.id}><td>{c.name}</td><td>{s ? STATUS_LABEL[s.status] : 'Chưa nộp'}</td><td>{cc ? `${cc.final}đ` : '—'}</td><td>{cc ? cc.cls : '—'}</td></tr>; })}</tbody>
        </table></div>
        <p>Muốn xóa tuần này thì xem hết sổ trên rồi mới bấm xóa.</p>
        <div className="row">
          <button className="btn grey" type="button" onClick={() => setOpenWeekId(null)}>Đóng sổ</button>
          <button className="btn danger" type="button" onClick={() => {
            const n = state.scores.filter(s => s.weekId === openWeek.id).length;
            onConfirm({
              title: `Xóa ${openWeek.label}?`,
              body: 'Toàn bộ phiếu của tuần này sẽ bị xóa và không khôi phục được.',
              consequences: [`${n} phiếu sẽ bị xóa.`, 'Phân công trực của tuần này cũng bị xóa.', 'Tài khoản đang gán tuần này sẽ bị gỡ gán.'],
              confirmLabel: 'Xóa tuần',
              danger: true,
              onConfirm: () => {
                profiles.filter(p => p.assigned_week_id === openWeek.id).forEach(p => onProfilePatch(p.id, { assigned_week_id: null }));
                const nextDeadlines = { ...(state.settings.deadlines ?? {}) }; delete nextDeadlines[openWeek.id];
                setState({ ...state, settings: { ...state.settings, deadlines: nextDeadlines }, weeks: state.weeks.filter(x => x.id !== openWeek.id), scores: state.scores.filter(x => x.weekId !== openWeek.id), roster: state.roster.filter(r => r.weekId !== openWeek.id) });
                onLog('Xóa tuần', openWeek.label);
                setOpenWeekId(null);
              },
            });
          }}>Xóa tuần này</button>
        </div>
      </div>}
      {section === 'tuan' && <div className="card"><h2>Lớp</h2>
        <div className="row"><input type="text" placeholder="Vd: 10B1" value={className} onChange={e => setClassName(e.target.value)} style={{ maxWidth: 200 }} /><button className="btn" type="button" onClick={() => { if (!className.trim()) return; const nm = className.trim().toUpperCase(); if (state.classes.some(c => c.name.toUpperCase() === nm)) { setClassNote(`Đã có lớp ${nm} rồi.`); return; } const c: ClassItem = { id: uid(), name: nm }; setState({ ...state, classes: [...state.classes, c] }); onLog('Thêm lớp', c.name); setClassName(''); setClassNote(`Đã thêm lớp ${nm}.`); }}>Thêm lớp</button></div>
        <div className="row"><input type="text" value={bulkBase} onChange={e => setBulkBase(e.target.value)} style={{ maxWidth: 100 }} /><input type="number" value={bulkFrom} onChange={e => setBulkFrom(Number(e.target.value))} style={{ maxWidth: 80 }} /><span>đến</span><input type="number" value={bulkTo} onChange={e => setBulkTo(Number(e.target.value))} style={{ maxWidth: 80 }} /><button className="btn ghost" type="button" onClick={() => { const news: ClassItem[] = []; for (let i = bulkFrom; i <= bulkTo; i++) { const nm = `${bulkBase}${i}`; if (!state.classes.some(c => c.name === nm)) news.push({ id: uid(), name: nm }); } setState({ ...state, classes: [...state.classes, ...news] }); onLog('Thêm cả khối lớp', news.map(c => c.name).join(', ')); }}>Thêm cả khối (vd 10B1–10B5)</button></div>
        <p>{state.classes.length === 0 ? 'Chưa có lớp nào.' : ''}</p>
        {state.classes.map(c => {
          const hasScores = state.scores.some(s => s.classId === c.id);
          const editing = editingClassId === c.id;
          return (
            <div key={c.id} className="row" style={{ alignItems: 'center' }}>
              {editing ? (<>
                <input type="text" value={editingClassName} onChange={e => setEditingClassName(e.target.value)} style={{ maxWidth: 160 }} />
                <button className="btn" type="button" onClick={() => {
                  const nm = editingClassName.trim().toUpperCase();
                  if (!nm) { setClassNote('Tên lớp không được để trống.'); return; }
                  if (state.classes.some(x => x.id !== c.id && x.name.toUpperCase() === nm)) { setClassNote(`Đã có lớp ${nm} rồi.`); return; }
                  onConfirm({
                    title: `Đổi tên lớp ${c.name} thành ${nm}?`,
                    body: 'Tên lớp đổi ở mọi nơi (phiếu, xếp hạng, lịch trực). Số liệu các phiếu không đổi vì phiếu gắn theo mã lớp.',
                    confirmLabel: 'Đổi tên lớp',
                    onConfirm: () => {
                      setState({ ...state, classes: state.classes.map(x => x.id === c.id ? { ...x, name: nm } : x) });
                      onLog('Sửa tên lớp', `${c.name} → ${nm}`); setClassNote(`Đã đổi tên lớp ${c.name} thành ${nm}.`); setEditingClassId(''); setEditingClassName('');
                    },
                  });
                }}>Lưu</button>
                <button className="btn grey" type="button" onClick={() => { setEditingClassId(''); setEditingClassName(''); }}>Hủy</button>
              </>) : (<>
                <b>{c.name}</b>
                <button className="btn ghost" type="button" onClick={() => { setEditingClassId(c.id); setEditingClassName(c.name); setClassNote(''); }}>Sửa tên</button>
                {hasScores ? <span style={{ color: '#9ca3af' }}>đã có phiếu</span> : (
                  <button className="btn grey" type="button" onClick={() => {
                    onConfirm({
                      title: `Xóa lớp ${c.name}?`,
                      body: 'Lớp chưa có phiếu nào nên xóa được.',
                      consequences: ['Tài khoản đang gán lớp này sẽ bị gỡ gán.'],
                      confirmLabel: 'Xóa lớp',
                      danger: true,
                      onConfirm: () => {
                        profiles.filter(p => p.assigned_class_id === c.id).forEach(p => onProfilePatch(p.id, { assigned_class_id: null }));
                        setState({ ...state, classes: state.classes.filter(x => x.id !== c.id), roster: state.roster.filter(r => r.classId !== c.id) });
                        onLog('Xóa lớp', c.name); setClassNote(`Đã xóa lớp ${c.name}.`);
                      },
                    });
                  }}>Xóa</button>
                )}
              </>)}
            </div>
          );
        })}
        {classNote && <p>{classNote}</p>}
      </div>}
      {section === 'codo' && <div className="card"><h2>Cờ đỏ trực — phân công</h2>
        <div className="row"><input type="text" placeholder="Tên cờ đỏ" value={codoName} onChange={e => setCodoName(e.target.value)} style={{ maxWidth: 200 }} />
          <select value={codoClass} onChange={e => setCodoClass(e.target.value)} style={{ maxWidth: 160 }}><option value="">Chọn lớp</option>{state.classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select value={codoWeek} onChange={e => setCodoWeek(e.target.value)} style={{ maxWidth: 160 }}><option value="">Chọn tuần</option>{state.weeks.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}</select>
          <button className="btn" type="button" onClick={() => { if (!codoName.trim() || !codoClass || !codoWeek) return; const nm = codoName.trim(); if (state.roster.some(r => r.name.toUpperCase() === nm.toUpperCase() && r.weekId === codoWeek)) { setCodoNote(`Đã có phân công cho ${nm} trong tuần này rồi.`); return; } if (state.roster.some(r => r.classId === codoClass && r.weekId === codoWeek && r.active)) { setCodoNote(`Lớp ${state.classes.find(c => c.id === codoClass)?.name} đã có cờ đỏ trực tuần này rồi.`); return; } setState({ ...state, roster: [...state.roster, { id: uid(), name: nm, classId: codoClass, weekId: codoWeek, active: true }] }); onLog('Phân công cờ đỏ', `${nm} — ${state.classes.find(c => c.id === codoClass)?.name}`); setCodoName(''); setCodoNote(`Đã phân công ${nm} trực lớp ${state.classes.find(c => c.id === codoClass)?.name}.`); }}>Thêm cờ đỏ</button></div>
        {codoNote && <p>{codoNote}</p>}
        <div className="row" style={{ marginTop: 8 }}>
          <select value={dutyWeekId || state.weeks[state.weeks.length - 1]?.id || ''} onChange={e => setDutyWeekId(e.target.value)} style={{ maxWidth: 160 }}>{state.weeks.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}</select>
          <button className="btn" type="button" onClick={() => {
            const wk = state.weeks.find(w => w.id === (dutyWeekId || state.weeks[state.weeks.length - 1]?.id));
            if (!wk) { setDutyNote('Chưa có tuần nào để gán.'); return; }
            const targets = profiles.filter(x => x.role === 'codo' && x.status === 'active' && x.assigned_class_id);
            onConfirm({
              title: `Gán trực ${wk.label} theo lịch?`,
              body: `Sẽ gán ${targets.length} cờ đỏ trực ${wk.label} theo lịch (cờ đỏ chưa có lớp sẽ bỏ qua). Phân công cũ của tuần này sẽ được cập nhật theo lịch mới.`,
              confirmLabel: 'Gán cả tuần',
              onConfirm: () => {
                const wn = weekNumberOf(wk, state.weeks.indexOf(wk) + 1);
                let assigned = 0; const skipped: string[] = [];
                const roster = [...state.roster];
                for (const p of profiles.filter(x => x.role === 'codo' && x.status === 'active')) {
                  const home = state.classes.find(c => c.id === p.assigned_class_id)?.name;
                  const mon = home ? dutyMonitored(home, wn) : null;
                  const monId = mon ? state.classes.find(c => c.name.toUpperCase() === mon)?.id : undefined;
                  if (!monId) { skipped.push(p.full_name); continue; }
                  const ex = roster.findIndex(r => r.name === p.full_name && r.weekId === wk.id);
                  if (ex >= 0) roster[ex] = { ...roster[ex], classId: monId, active: true };
                  else roster.push({ id: uid(), name: p.full_name, classId: monId, weekId: wk.id, active: true });
                  assigned++;
                }
                setState({ ...state, roster });
                onLog('Gán trực theo lịch', `${wk.label}: ${assigned} cờ đỏ${skipped.length ? ` — chưa gán được: ${skipped.join(', ')}` : ''}`);
                setDutyNote(`Đã gán ${assigned} cờ đỏ trực ${wk.label} theo lịch.${skipped.length ? ` Chưa gán được: ${skipped.join(', ')} (chưa có lớp).` : ''}`);
              },
            });
          }}>Gán cả tuần theo lịch trực</button>
        </div>
        {dutyNote && <p>{dutyNote}</p>}
        {state.roster.map(r => <p key={r.id}>{r.name} — Lớp {state.classes.find(c => c.id === r.classId)?.name} — {state.weeks.find(w => w.id === r.weekId)?.label} — {r.active ? 'Đang trực' : 'Đã tắt'} <button className="btn grey" type="button" onClick={() => onConfirm({
          title: `${r.active ? 'Tắt' : 'Bật'} phân công trực?`,
          body: `${r.name} — Lớp ${state.classes.find(c => c.id === r.classId)?.name} — ${state.weeks.find(w => w.id === r.weekId)?.label}: ${r.active ? 'cờ đỏ này sẽ không trực tuần này nữa.' : 'cờ đỏ này sẽ trực lại tuần này.'}`,
          confirmLabel: r.active ? 'Tắt trực' : 'Bật trực',
          onConfirm: () => setState({ ...state, roster: state.roster.map(x => x.id === r.id ? { ...x, active: !x.active } : x) }),
        })}>{r.active ? 'Tắt' : 'Bật'}</button></p>)}
        {state.roster.length === 0 && <p>Chưa phân công cờ đỏ nào.</p>}
      </div>}
      {section === 'codo' && <div className="card"><h2>Lịch trực cờ đỏ — Học kì 1, năm học 2026–2027</h2>
        <p>Cột là lớp của cờ đỏ, ô là lớp cờ đỏ đó trực trong tuần. Tuần hiện tại được tô đậm. Hai cột cuối là lớp trực cổng chào cờ buổi sáng / chiều.</p>
        <div className="tablewrap"><table>
          <thead><tr><th>Tuần</th>{DUTY_CLASSES.map(c => <th key={c}>{c}</th>)}<th>Sáng</th><th>Chiều</th></tr></thead>
          <tbody>
            {Array.from({ length: DUTY_WEEKS }, (_, i) => i + 1).map(wn => {
              const wk = state.weeks.find((w, i) => weekNumberOf(w, i + 1) === wn);
              const g = gateDuty(wn);
              const isCur = wk?.id === state.weeks[state.weeks.length - 1]?.id;
              return (
                <tr key={wn} style={isCur ? { background: '#fef2f2', fontWeight: 700 } : undefined}>
                  <td style={{ whiteSpace: 'nowrap' }}>Tuần {wn}{wk?.dateRange ? <><br /><span style={{ fontWeight: 400, color: '#64748b' }}>{wk.dateRange}</span></> : ''}</td>
                  {DUTY_CLASSES.map(c => <td key={c}>{dutyMonitored(c, wn)}</td>)}
                  <td>{g.sang}</td><td>{g.chieu}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </div>}
      {section === 'caidat' && <div className="card"><h2>Cài đặt hệ thống</h2>
        <label>Tên trường</label><input type="text" value={state.settings.school} onChange={e => setState({ ...state, settings: { ...state.settings, school: e.target.value } })} />
        <label>Số văn bản (vd 04/TĐ-HV)</label><input type="text" value={state.settings.docNo} onChange={e => setState({ ...state, settings: { ...state.settings, docNo: e.target.value } })} />
        <label>Người ký</label><input type="text" value={state.settings.signer} onChange={e => setState({ ...state, settings: { ...state.settings, signer: e.target.value } })} />
        <label>Nhận xét chung — Ưu điểm (để trống sẽ tự gợi ý)</label><textarea value={state.settings.generalPros} onChange={e => setState({ ...state, settings: { ...state.settings, generalPros: e.target.value } })} />
        <label>Nhận xét chung — Nhược điểm (để trống sẽ tự gợi ý)</label><textarea value={state.settings.generalCons} onChange={e => setState({ ...state, settings: { ...state.settings, generalCons: e.target.value } })} />
      </div>}
      {section === 'caidat' && <div className="card"><h2>Sao lưu dữ liệu</h2><p>Dữ liệu dùng chung qua Supabase (và lưu dự phòng trên trình duyệt). Xuất file JSON để sao lưu, nhập lại khi cần khôi phục.</p>
        <div className="row"><button className="btn" type="button" onClick={onExportJson}>Xuất JSON sao lưu</button><label className="btn ghost" style={{ padding: '10px 14px' }}>Nhập JSON sao lưu<input type="file" accept="application/json" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) onImportJson(f); }} /></label></div>
      </div>}
      {section === 'caidat' && isSupabaseConfigured && (
        <div className="card"><h2>Sao lưu tự động (Supabase)</h2>
          <p>Mỗi lần dữ liệu chung được lưu, Supabase giữ lại một bản sao (tối đa 30 bản gần nhất). Lỡ nhập sai / xóa nhầm thì khôi phục lại bản trước đó.</p>
          <div className="row"><button className="btn" type="button" onClick={() => void loadHistory()}>Tải danh sách bản sao lưu</button></div>
          {historyNote && <p>{historyNote}</p>}
          {historyLoaded && history.length > 0 && (
            <div className="tablewrap slim"><table><thead><tr><th>Thời gian</th><th>Người lưu</th><th></th></tr></thead><tbody>
              {history.map(h => <tr key={h.id}><td>{h.updated_at}</td><td>{h.updated_by ?? '—'}</td><td><button className="btn ghost" type="button" onClick={() => void restoreVersion(h.id, h.updated_at)}>Khôi phục bản này</button></td></tr>)}
            </tbody></table></div>
          )}
        </div>
      )}
    </div>
  );
}
