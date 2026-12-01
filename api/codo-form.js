// Form thu thập thông tin cờ đỏ (Vercel Function).
// Cờ đỏ gửi Họ và tên / Lớp / Gmail / Mật khẩu; thông tin nằm trong
// bảng codo_requests (chỉ máy chủ đọc/ghi bằng khóa service-role).
// Ban thi đua xem danh sách rồi bấm Thêm tài khoản (api/create-codo.js)
// để tạo tài khoản luôn — cờ đỏ không cần đăng ký hay xác nhận email.

function json(status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

function service() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  return { url, anon, key };
}

async function requireAdmin(request) {
  const { url, anon } = service();
  if (!url || !anon) return { error: 'Máy chủ chưa có cấu hình Supabase.' };
  const auth = request.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return { error: 'Chưa đăng nhập.' };
  const userRes = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
  if (!userRes.ok) return { error: 'Phiên đăng nhập không hợp lệ.' };
  const user = await userRes.json();
  if (!user?.id) return { error: 'Phiên đăng nhập không hợp lệ.' };
  const profRes = await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,status`, {
    headers: { apikey: anon, Authorization: `Bearer ${token}` },
  });
  if (!profRes.ok) return { error: 'Không kiểm tra được vai trò tài khoản.' };
  const rows = await profRes.json();
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile || profile.status !== 'active' || profile.role !== 'admin') return { error: 'Chỉ Ban thi đua mới xem được thông tin cờ đỏ gửi.' };
  return { userId: user.id };
}

const CLASSES = ['10B1', '10B2', '10B3', '10B4', '10B5', '11A1', '11A2', '11A3', '11A4', '12C1', '12C2', '12C3', '12C4', '12C5'];

export async function POST(request) {
  const { url, key } = service();
  if (!url || !key) return json(501, { error: 'Máy chủ chưa sẵn sàng nhận form. Bạn báo Ban thi đua nhé.' });
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'Dữ liệu gửi lên không đúng định dạng.' }); }
  const fullName = String(body?.fullName || '').trim().slice(0, 120);
  const className = String(body?.className || '').trim().toUpperCase().slice(0, 40);
  const email = String(body?.email || '').trim().toLowerCase().slice(0, 160);
  const password = String(body?.password || '');
  if (!fullName) return json(400, { error: 'Bạn nhập họ và tên nhé.' });
  if (!CLASSES.includes(className)) return json(400, { error: 'Bạn chọn lớp của mình nhé.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: 'Gmail chưa đúng định dạng.' });
  if (password.length < 6) return json(400, { error: 'Mật khẩu cần ít nhất 6 ký tự.' });
  const res = await fetch(`${url}/rest/v1/codo_requests`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ full_name: fullName, class_name: className, email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    if (String(err?.code || '') === '23505') return json(409, { error: 'Gmail này đã gửi thông tin rồi. Bạn chờ Ban thi đua thêm tài khoản nhé.' });
    return json(502, { error: 'Chưa gửi được thông tin. Thử lại nhé.' });
  }
  return json(200, { ok: true });
}

export async function GET(request) {
  const gate = await requireAdmin(request);
  if (gate.error) return json(403, { error: gate.error });
  const { url, key } = service();
  if (!key) return json(501, { error: 'Máy chủ chưa đặt khóa tạo tài khoản (SUPABASE_SERVICE_ROLE_KEY).' });
  const res = await fetch(`${url}/rest/v1/codo_requests?select=id,full_name,class_name,email,created_at&order=created_at.asc`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return json(502, { error: 'Không đọc được danh sách cờ đỏ gửi.' });
  const rows = await res.json();
  return json(200, { requests: Array.isArray(rows) ? rows : [] });
}

export async function DELETE(request) {
  const gate = await requireAdmin(request);
  if (gate.error) return json(403, { error: gate.error });
  const { url, key } = service();
  if (!key) return json(501, { error: 'Máy chủ chưa đặt khóa tạo tài khoản (SUPABASE_SERVICE_ROLE_KEY).' });
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!id) return json(400, { error: 'Thiếu mã thông tin cần xóa.' });
  const res = await fetch(`${url}/rest/v1/codo_requests?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return json(502, { error: 'Không xóa được thông tin này.' });
  return json(200, { ok: true });
}
