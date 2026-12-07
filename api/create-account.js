// Tạo tài khoản trong app (Vercel Function): chỉ Ban thi đua đang hoạt
// động mới gọi được. Máy chủ kiểm tra phiên + vai trò admin trong bảng
// profiles, dùng khóa service role (chỉ ở biến môi trường máy chủ) để
// tạo auth user và hồ sơ, rồi đặt vai trò/trạng thái/lớp bằng chính
// phiên admin đã xác thực để trigger enforce_profile_update_columns
// cho qua. Tài khoản tạo xong đăng nhập được ngay bằng mật khẩu tạm.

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
  if (!profile || profile.status !== 'active' || profile.role !== 'admin') return { error: 'Chỉ Ban thi đua mới tạo được tài khoản.' };
  return { url, anon, token, userId: user.id };
}

export async function POST(request) {
  const gate = await requireAdmin(request);
  if (gate.error) return json(403, { error: gate.error });
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!service) return json(501, { error: 'Máy chủ chưa đặt khóa tạo tài khoản (SUPABASE_SERVICE_ROLE_KEY).', code: 'missing_service_key' });
  const { url, anon, token } = gate;

  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'Dữ liệu gửi lên không đúng định dạng.' }); }
  const fullName = String(body?.fullName || '').trim().slice(0, 120);
  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');
  const role = ['admin', 'codo', 'viewer'].includes(body?.role) ? body.role : '';
  const classId = typeof body?.classId === 'string' && body.classId ? body.classId : null;
  const className = String(body?.className || '').trim().slice(0, 20);
  if (!fullName) return json(400, { error: 'Nhập họ và tên nhé.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { error: 'Email chưa đúng định dạng.' });
  if (password.length < 6) return json(400, { error: 'Mật khẩu tạm cần ít nhất 6 ký tự.' });
  if (!role) return json(400, { error: 'Chưa chọn vai trò.' });
  if ((role === 'codo' || role === 'viewer') && !classId) return json(400, { error: 'Chọn lớp cho tài khoản này nhé.' });

  const svcHeaders = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' };
  let newId = null;
  const createRes = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: svcHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, requested_role: role === 'admin' ? 'viewer' : role, requested_class: className || undefined },
    }),
  });
  const created = await createRes.json().catch(() => null);
  if (createRes.ok && created?.id) {
    newId = created.id;
  } else {
    const msg = String(created?.msg || created?.message || '');
    if (/already|exists|registered/i.test(msg)) {
      // Email đã có tài khoản đăng nhập nhưng chưa có hồ sơ (lần tạo
      // trước dở dang): tìm lại id để tạo tiếp hồ sơ, không bắt nhập lại.
      const listRes = await fetch(`${url}/auth/v1/admin/users?per_page=200`, { headers: svcHeaders });
      const list = await listRes.json().catch(() => null);
      const found = Array.isArray(list?.users) ? list.users.find(u => String(u.email || '').toLowerCase() === email) : null;
      if (!found?.id) return json(409, { error: 'Email này đã có tài khoản rồi.' });
      newId = found.id;
    } else {
      return json(502, { error: 'Chưa tạo được tài khoản đăng nhập. Thử lại nhé.' });
    }
  }

  // Hồ sơ: chèn bằng service role (trigger clamp_new_profile có thể ép
  // vai trò/trạng thái), rồi đặt lại đúng vai trò/trạng thái/lớp bằng
  // phiên admin — enforce_profile_update_columns cho admin qua.
  const insertBody = { id: newId, email, full_name: fullName, role, status: 'active', assigned_class_id: classId, assigned_week_id: null };
  let insertRes = await fetch(`${url}/rest/v1/profiles`, {
    method: 'POST',
    headers: { ...svcHeaders, Prefer: 'return=representation' },
    body: JSON.stringify(insertBody),
  });
  let inserted = await insertRes.json().catch(() => null);
  if (!insertRes.ok) {
    // Ghi lại lý do thật của máy chủ để Ban thi đua thấy, rồi thử chèn
    // tối giản (không kèm lớp) — lớp sẽ gán lại bằng phiên admin ở dưới.
    const detail = String(inserted?.message || inserted?.msg || '');
    insertRes = await fetch(`${url}/rest/v1/profiles`, {
      method: 'POST',
      headers: { ...svcHeaders, Prefer: 'return=representation' },
      body: JSON.stringify({ id: newId, email, full_name: fullName, role, status: 'active' }),
    });
    inserted = await insertRes.json().catch(() => null);
    if (!insertRes.ok) return json(502, { error: 'Đã tạo đăng nhập nhưng chưa tạo được hồ sơ. Thử lại nhé.' + (detail ? ` (Máy chủ báo: ${detail})` : '') });
  }

  const patchRes = await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(newId)}`, {
    method: 'PATCH',
    headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ full_name: fullName, role, status: 'active', assigned_class_id: classId }),
  });
  const patched = await patchRes.json().catch(() => null);
  const profile = Array.isArray(patched) ? patched[0] : null;
  if (profile) return json(200, { profile: { id: profile.id, email: profile.email, full_name: profile.full_name, role: profile.role, status: profile.status, assigned_class_id: profile.assigned_class_id } });
  // Hồ sơ đã có (từ bước chèn), chỉ chưa đặt được vai trò/lớp bằng
  // phiên admin: trả về hồ sơ để Ban thi đua gán lớp/duyệt trong Quản lý.
  const row = Array.isArray(inserted) ? inserted[0] : null;
  if (row) return json(200, { profile: { id: row.id, email: row.email, full_name: row.full_name, role: row.role, status: row.status, assigned_class_id: row.assigned_class_id }, note: 'Chưa đặt được lớp — gán lớp trong Quản lý nhé.' });
  return json(502, { error: 'Đã tạo tài khoản nhưng chưa đặt được vai trò/lớp. Kiểm tra lại trong Quản lý nhé.' });
}
