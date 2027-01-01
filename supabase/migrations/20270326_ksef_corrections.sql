alter table public.ksef_invoices
  add column if not exists invoice_kind text not null default 'VAT' check (invoice_kind in ('VAT', 'KOR')),
  add column if not exists original_invoice_id uuid references public.ksef_invoices (id) on delete set null,
  add column if not exists original_ksef_number text,
  add column if not exists original_invoice_number text,
  add column if not exists original_issue_date date,
  add column if not exists correction_reason text;

notify pgrst, 'reload schema';
