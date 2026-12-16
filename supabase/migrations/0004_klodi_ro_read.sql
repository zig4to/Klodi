-- klodi_ro (SUPABASE_DB_URL_RO za Clauda v Actions): poleg sheme še branje podatkov v shemi public,
-- da Claude pred migracijo preveri podatke. Vloga ostane samo za branje (default_transaction_read_only,
-- statement_timeout 15s, max 5 povezav). bypassrls: RLS politike so vezane na auth.uid().
-- Izjeme: tabele cloud_* (Klodi sam) in stolpci z dostopnimi žetoni (token).
grant usage on schema public to klodi_ro;
grant select on all tables in schema public to klodi_ro;
alter default privileges for role postgres in schema public grant select on tables to klodi_ro;
alter role klodi_ro bypassrls;

do $$
declare t record; cols text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and c.relname like 'cloud\_%'
  loop
    execute format('revoke select on public.%I from klodi_ro', t.relname);
  end loop;

  for t in select distinct table_name from information_schema.columns
           where table_schema = 'public' and column_name = 'token' and table_name not like 'cloud\_%'
  loop
    select string_agg(format('%I', column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
    where table_schema = 'public' and table_name = t.table_name and column_name <> 'token';
    execute format('revoke select on public.%I from klodi_ro', t.table_name);
    execute format('grant select (%s) on public.%I to klodi_ro', cols, t.table_name);
  end loop;
end $$;
