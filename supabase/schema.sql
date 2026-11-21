-- Ejecutar en Supabase > SQL Editor.
create table if not exists public.production (
  production_date date primary key,
  liters numeric(12,2) not null check (liters > 0),
  created_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.siglea_prices (
  month date primary key,
  price numeric(14,4) not null check (price > 0),
  source text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint siglea_month_first_day check (extract(day from month) = 1)
);

alter table public.production enable row level security;
alter table public.siglea_prices enable row level security;

-- Consulta pública del tablero.
create policy "Public can read production" on public.production
  for select to anon, authenticated using (true);
create policy "Public can read SIGLEA prices" on public.siglea_prices
  for select to anon, authenticated using (true);

-- Según la decisión del proyecto: cualquier cuenta autenticada con Google puede escribir.
create policy "Authenticated users can insert production" on public.production
  for insert to authenticated with check (auth.uid() = created_by);
create policy "Authenticated users can update production" on public.production
  for update to authenticated using (true) with check (true);
create policy "Authenticated users can delete production" on public.production
  for delete to authenticated using (true);

create policy "Authenticated users can insert prices" on public.siglea_prices
  for insert to authenticated with check (auth.uid() = updated_by);
create policy "Authenticated users can update prices" on public.siglea_prices
  for update to authenticated using (true) with check (true);
create policy "Authenticated users can delete prices" on public.siglea_prices
  for delete to authenticated using (true);
