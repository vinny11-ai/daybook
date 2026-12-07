create table if not exists public.daybook_ledgers (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version integer not null check (version > 0),
  data jsonb not null check (
    jsonb_typeof(data) = 'object'
    and pg_column_size(data) <= 6000000
    and data ?& array['jobs', 'entries', 'subscriptions']
    and jsonb_typeof(data->'jobs') = 'array'
    and jsonb_typeof(data->'entries') = 'array'
    and jsonb_typeof(data->'subscriptions') = 'array'
  )
);
alter table public.daybook_ledgers enable row level security;
revoke all on public.daybook_ledgers from anon, authenticated;
grant select, insert, update on public.daybook_ledgers to authenticated;
create policy "Read own ledger" on public.daybook_ledgers for select to authenticated using (owner_id = (select auth.uid()));
create policy "Create own ledger" on public.daybook_ledgers for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Update own ledger" on public.daybook_ledgers for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('daybook-statements', 'daybook-statements', false, 10485760, array['application/pdf', 'text/csv'])
on conflict (id) do nothing;
create policy "Read own statements" on storage.objects for select to authenticated
  using (bucket_id = 'daybook-statements' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Upload own statements" on storage.objects for insert to authenticated
  with check (bucket_id = 'daybook-statements' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own statements" on storage.objects for delete to authenticated
  using (bucket_id = 'daybook-statements' and (storage.foldername(name))[1] = (select auth.uid())::text);
