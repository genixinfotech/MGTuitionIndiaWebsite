-- Allow superadmins to delete unwanted website assessment requests.

drop policy if exists "web_assessment_requests_delete_superadmin" on public.web_assessment_requests;
create policy "web_assessment_requests_delete_superadmin"
  on public.web_assessment_requests
  for delete
  to authenticated
  using (private.is_superadmin());

grant delete on table public.web_assessment_requests to authenticated;
