-- Flow check order #0000 for aleksyberger@gmail.com. Run only once production hides is_test orders from non-admins.
-- Clean up afterwards with: delete from public.orders where is_test;
insert into public.orders (number, status, type, customer, phone, address, postcode, items, note, eta, subtotal, total, source, payment_method, customer_id, is_test)
overriding system value
select
  0,
  'new',
  'Dostawa',
  'TEST – Aleks',
  '000000000',
  'TEST – ul. Testowa 0, Testowo',
  '00-000',
  jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'name', 'TEST – pozycja testowa 1', 'station', 'kitchen', 'quantity', 1, 'unitPrice', 0, 'vat', 'B', 'done', false),
    jsonb_build_object('id', gen_random_uuid(), 'name', 'TEST – pozycja testowa 2', 'station', 'kitchen', 'quantity', 1, 'unitPrice', 0, 'vat', 'B', 'done', false)
  ),
  'ZAMÓWIENIE TESTOWE – NIE REALIZOWAĆ',
  '',
  0,
  0,
  'yummy',
  'cash',
  u.id,
  true
from auth.users u
where u.email = 'aleksyberger@gmail.com'
  and not exists (select 1 from public.orders where number = 0);
