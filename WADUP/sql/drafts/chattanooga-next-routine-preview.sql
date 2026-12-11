-- Review-only. WADUP-DEV (abershsbvasnmexgaeje). No write path.
with reviewed(id,k,expected) as (values
  ('e6744785-52e5-48eb-b5e1-7011df7d1f42'::uuid,'address','1f42d74f2c212b04ada3755131f8a3ed'),
  ('e6744785-52e5-48eb-b5e1-7011df7d1f42'::uuid,'phone','ac29a1c292d13adec86a9d59b9d115a2'),
  ('e6744785-52e5-48eb-b5e1-7011df7d1f42'::uuid,'website','61a51a062f18470e50cfec5faf8d86ea'),
  ('643c5aad-e8b5-4325-a733-4368d0cd08b7'::uuid,'address','cca27255db87b14ee93ffd968d993a3c'),
  ('643c5aad-e8b5-4325-a733-4368d0cd08b7'::uuid,'phone','aadbfb0e13af5b12a3553c6ae38d8807'),
  ('643c5aad-e8b5-4325-a733-4368d0cd08b7'::uuid,'website','c5844cccc41a7d80983c7b2f51177095'),
  ('79d9775c-adfd-4e96-8da6-a5b52e8b255b'::uuid,'address','e83b2ca279e2978e9167488b6c455cff'),
  ('79d9775c-adfd-4e96-8da6-a5b52e8b255b'::uuid,'phone','97ab1dfe05309614c30ed59f42051b57'),
  ('79d9775c-adfd-4e96-8da6-a5b52e8b255b'::uuid,'website','3e610a957efd6c65fe887208469a1087'),
  ('a9ab6046-0ba1-4627-8238-b9768dfdebe4'::uuid,'address','73bed367d7e1025869df39c7bced7d3b'),
  ('a9ab6046-0ba1-4627-8238-b9768dfdebe4'::uuid,'phone','133ce2ea2d178e9f4454ba2af746fbcf'),
  ('a9ab6046-0ba1-4627-8238-b9768dfdebe4'::uuid,'website','6ac7738cf9e32bea3525420f88891ca9')
), request as (
  select jsonb_agg(jsonb_build_object('id',id,'k',k,'expected',expected)) as items from reviewed
)
select v.name,v.city,p.*
from request r cross join lateral wadup_private.supervised_venue_publication(r.items,false) p
join public.venues v on v.id=p.venue_id
order by v.city,v.name,p.field;
