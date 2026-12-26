-- Only devices signed in to the same account can exchange WebRTC descriptions.
create policy "ZSend receive" on realtime.messages for select to authenticated
using ((select realtime.topic()) = 'zsend:' || (select auth.uid()::text)
  and extension in ('broadcast','presence'));
create policy "ZSend publish" on realtime.messages for insert to authenticated
with check ((select realtime.topic()) = 'zsend:' || (select auth.uid()::text)
  and extension in ('broadcast','presence'));
