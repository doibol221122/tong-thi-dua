// Ban thi đua thêm tài khoản cờ đỏ từ thông tin đã gửi qua form.
// Máy chủ kiểm tra vai trò admin, tạo tài khoản đăng nhập bằng khóa
// service-role (email đã xác nhận sẵn), tạo hồ sơ cờ đỏ active đúng
// lớp, rồi xóa thông tin đã gửi (kèm mật khẩu) khỏi bảng tạm.

function json(status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

async function requireAdmin(request) {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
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
  if (!profile || profile.status !== 'active' || profile.role !== 'admin') return { error: 'Chỉ Ban thi đua mới thêm tài khoản cờ đỏ được.' };
  return { url };
}

export async function POST(request) {
  const gate = await requireAdmin(request);
  if (gate.error) return json(403, { error: gate.error });
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!key) return json(501, { error: 'Máy chủ chưa đặt khóa tạo tài khoản (SUPABASE_SERVICE_ROLE_KEY).' });
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'Dữ liệu gửi lên không đúng định dạng.' }); }
  const requestId = String(body?.requestId || '').trim();
  const classId = String(body?.classId || '').trim().slice(0, 80);
  if (!requestId || !classId) return json(400, { error: 'Thiếu thông tin cờ đỏ hoặc lớp.' });

  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const reqRes = await fetch(`${gate.url}/rest/v1/codo_requests?id=eq.${encodeURIComponent(requestId)}&select=*`, { headers });
  if (!reqRes.ok) return json(502, { error: 'Không đọc được thông tin cờ đỏ gửi.' });
  const rows = await reqRes.json();
  const info = Array.isArray(rows) ? rows[0] : null;
  if (!info) return json(404, { error: 'Thông tin này không còn nữa.' });

  const createRes = await fetch(`${gate.url}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: info.email,
      password: info.password,
      email_confirm: true,
      user_metadata: { full_name: info.full_name, requested_role: 'codo', requested_class: info.class_name },
    }),
  });
  const created = await createRes.json().catch(() => null);
  if (!createRes.ok || !created?.id) {
    const msg = String(created?.msg || created?.message || '');
    if (/already|exists|registered/i.test(msg)) return json(409, { error: 'Gmail này đã có tài khoản rồi.' });
    return json(502, { error: 'Không tạo được tài khoản đăng nhập. Thử lại nhé.' });
  }

  const profileRes = await fetch(`${gate.url}/rest/v1/profiles`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({
      id: created.id,
      email: info.email,
      full_name: info.full_name,
      role: 'codo',
      status: 'active',
      assigned_class_id: classId,
      assigned_week_id: null,
    }),
  });
  if (!profileRes.ok) {
    await fetch(`${gate.url}/auth/v1/admin/users/${encodeURIComponent(created.id)}`, { method: 'DELETE', headers }).catch(() => {});
    return json(502, { error: 'Tạo đăng nhập xong nhưng không tạo được hồ sơ cờ đỏ. Thử lại nhé.' });
  }
  await fetch(`${gate.url}/rest/v1/codo_requests?id=eq.${encodeURIComponent(requestId)}`, { method: 'DELETE', headers }).catch(() => {});
  return json(200, { ok: true, email: info.email, fullName: info.full_name, className: info.class_name });
}
