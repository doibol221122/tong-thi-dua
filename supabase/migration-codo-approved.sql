-- Cờ đỏ nộp phiếu tính ngay (status = 'approved'): cho phép cờ đỏ ghi
-- phiếu ở trạng thái approved khi nộp (trước đây chỉ draft/submitted
-- nên nộp phiếu mới bị máy chủ chặn, báo lỗi đồng bộ).
drop policy if exists "scores_insert_admin_or_duty" on public.scores;
create policy "scores_insert_admin_or_duty" on public.scores
  for insert with check (
    public.is_admin()
    or (
      public.profile_is_active() and public.my_role() = 'codo'
      and status in ('draft', 'submitted', 'approved')
      and exists (
        select 1 from public.roster r
        where r.name = public.my_full_name() and r.class_id = scores.class_id and r.week_id = scores.week_id and r.active
      )
      and not exists (
        select 1 from public.weeks w where w.id = scores.week_id and w.submitted_at is not null
      )
    )
  );
drop policy if exists "scores_update_admin_or_duty" on public.scores;
create policy "scores_update_admin_or_duty" on public.scores
  for update using (
    public.is_admin()
    or (
      public.profile_is_active() and public.my_role() = 'codo'
      and status in ('draft', 'returned')
      and exists (
        select 1 from public.roster r
        where r.name = public.my_full_name() and r.class_id = scores.class_id and r.week_id = scores.week_id and r.active
      )
      and not exists (
        select 1 from public.weeks w where w.id = scores.week_id and w.submitted_at is not null
      )
    )
  ) with check (
    public.is_admin()
    or (
      public.profile_is_active() and public.my_role() = 'codo'
      and status in ('draft', 'submitted', 'approved')
      and exists (
        select 1 from public.roster r
        where r.name = public.my_full_name() and r.class_id = scores.class_id and r.week_id = scores.week_id and r.active
      )
      and not exists (
        select 1 from public.weeks w where w.id = scores.week_id and w.submitted_at is not null
      )
    )
  );
