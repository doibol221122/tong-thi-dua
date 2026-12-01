-- Bảng tạm chứa thông tin cờ đỏ gửi qua form (Họ và tên, Lớp, Gmail,
-- Mật khẩu). Chỉ máy chủ (khóa service-role) đọc/ghi; Ban thi đua bấm
-- Thêm tài khoản xong dòng này bị xóa ngay. Chạy một lần trong
-- Supabase Dashboard -> SQL Editor.

create table if not exists public.codo_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  class_name text not null,
  email text not null,
  password text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists codo_requests_email_unique
  on public.codo_requests (lower(email));

alter table public.codo_requests enable row level security;
-- Không tạo policy cho anon/authenticated: chỉ khóa service-role
-- phía máy chủ mới chạm được bảng này.
