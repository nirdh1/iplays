\set ON_ERROR_STOP on
insert into auth.users (id, email) values
 ('a0000000-0000-4000-8000-0000000000c1','coach@qa.invalid'),
 ('a0000000-0000-4000-8000-0000000000a1','parent1@qa.invalid'),
 ('a0000000-0000-4000-8000-0000000000a2','parent2@qa.invalid'),
 ('a0000000-0000-4000-8000-0000000000e1','newbie@qa.invalid');
insert into profiles (id, full_name, phone) values
 ('a0000000-0000-4000-8000-0000000000c1','דני כהן','050-1234567'),
 ('a0000000-0000-4000-8000-0000000000a1','מיכל לוי','050-1111111'),
 ('a0000000-0000-4000-8000-0000000000a2','רונית ברק','050-2222222'),
 ('a0000000-0000-4000-8000-0000000000e1','חדש בדיקה',null)
on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone;
insert into coaching_businesses (id, owner_id, name, sport) values ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-0000000000c1','דני כהן · אימוני כדורגל','football');
-- the QA coach is open (in the free trial, two months with VIPCO; flows-plan.cjs tests the trial and the lock)
update coaching_businesses set coupon_code = 'vipco', coupon_at = now() where id = 'b0000000-0000-4000-8000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-0000000000c1',false);
select set_config('qa.p1', studio_add_trainee('b0000000-0000-4000-8000-000000000001','נועם','לוי',2013)::text, false);
select set_config('qa.p2', studio_add_trainee('b0000000-0000-4000-8000-000000000001','יעל','ברק',2014)::text, false);
select set_config('qa.p3', studio_add_trainee('b0000000-0000-4000-8000-000000000001','איתי','מזרחי',2013)::text, false);
insert into coaching_sessions (id,business_id,title,starts_at,ends_at,venue,capacity,price) values
 ('c0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','קבוצת חלוצים', date_trunc('hour',now())+interval '26 hours', date_trunc('hour',now())+interval '27 hours','מגרש הדר יוסף',2,120),
 ('c0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000001','טכניקה', date_trunc('hour',now())+interval '3 days', date_trunc('hour',now())+interval '3 days 1 hour','מגרש הדר יוסף',8,120),
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000001','אימון עבר', date_trunc('hour',now())-interval '2 days', date_trunc('hour',now())-interval '47 hours','פארק',8,150);
reset role;
insert into player_guardians (player_id,user_id,relation) values
 (current_setting('qa.p1')::uuid,'a0000000-0000-4000-8000-0000000000a1','parent'),
 (current_setting('qa.p2')::uuid,'a0000000-0000-4000-8000-0000000000a2','parent'),
 (current_setting('qa.p3')::uuid,'a0000000-0000-4000-8000-0000000000a2','parent');
insert into coaching_bookings (session_id,business_id,player_id) values
 ('c0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001',current_setting('qa.p2')::uuid),
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000001',current_setting('qa.p1')::uuid),
 ('c0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000001',current_setting('qa.p2')::uuid);
select current_setting('qa.p1'), current_setting('qa.p2'), current_setting('qa.p3');
