begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('c6322f15-6489-4222-8808-aaa4bd43fef1','friend-a@example.test','{"username":"friend_a"}'),
 ('c6322f15-6489-4222-8808-aaa4bd43fef2','friend-b@example.test','{"username":"friend_b"}');
select set_config('request.jwt.claim.sub','c6322f15-6489-4222-8808-aaa4bd43fef1',true);
do $$
declare a uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef1';
declare b uuid := 'c6322f15-6489-4222-8808-aaa4bd43fef2';
begin
  perform public.wadup_change_connection(a,b,'follow');
  if wadup_private.mutual_friends(a,b) then raise exception 'One-way follows became mutual'; end if;
  if not exists(select from public.wadup_my_following() f where f=b) then raise exception 'Followed reviewer missing'; end if;
  perform public.wadup_change_connection(b,a,'follow');
  if not wadup_private.mutual_friends(a,b) then raise exception 'Mutual relationship missing'; end if;
  perform public.wadup_change_connection(a,b,'unfollow');
  if wadup_private.mutual_friends(a,b) then raise exception 'Unfollow retained the mutual relationship'; end if;
  perform public.wadup_change_connection(a,b,'follow');
  perform public.wadup_change_connection(a,b,'report','Fixture report');
  perform public.wadup_change_connection(a,b,'block');
  if wadup_private.mutual_friends(a,b) or exists(select from public.wadup_my_following()) then
    raise exception 'Block failed to clear the follow relationship';
  end if;
  begin
    perform public.wadup_change_connection(b,a,'follow');
    raise exception 'Blocked user re-followed';
  exception when invalid_parameter_value then null;
  end;
  perform public.wadup_change_connection(a,b,'unblock');
  if wadup_private.mutual_friends(a,b) then raise exception 'Unblock restored old follows'; end if;
end;
$$;
set local role authenticated;
do $$
begin
  begin
    perform * from wadup_private.member_reports;
    raise exception 'Ordinary user could read private reports';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.wadup_change_connection('c6322f15-6489-4222-8808-aaa4bd43fef2',
      'c6322f15-6489-4222-8808-aaa4bd43fef1','follow');
    raise exception 'Ordinary user could impersonate a follower';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
