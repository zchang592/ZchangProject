-- Create a private bucket named private-transfers via the Storage API before use.
-- Each item is one immutable object. Its name is <user UUID>/<random UUID>,
-- never a user-supplied filename. All writes go through the Storage API.
create policy "Transfer uploads in own folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'private-transfers'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
);

create policy "Read own transfers"
on storage.objects for select to authenticated
using (
  bucket_id = 'private-transfers'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and owner_id = (select auth.uid()::text)
);

create policy "Delete own transfers"
on storage.objects for delete to authenticated
using (
  bucket_id = 'private-transfers'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and owner_id = (select auth.uid()::text)
);

-- Keep the list and downloads consistent without a second copy of the data.
create view public.transfer_items with (security_invoker = true) as
select id, name as path, created_at, metadata->>'size' as bytes,
       user_metadata->>'kind' as kind, user_metadata->>'title' as title,
       user_metadata->>'count' as item_count
from storage.objects
where bucket_id = 'private-transfers' and owner_id = (select auth.uid()::text);

revoke all on public.transfer_items from public, anon, authenticated;
grant select on public.transfer_items to authenticated;
