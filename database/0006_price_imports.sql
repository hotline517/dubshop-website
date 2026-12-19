-- 0006: price-list imports with manual approval, history and rollback.
-- Additive and idempotent: only new tables / new nullable columns. Nothing is
-- dropped, renamed or rewritten, and no product price changes here.

create table if not exists price_import_batches (
  id uuid primary key default gen_random_uuid(),
  source_filename text not null,             -- cleaned original name, for display only
  file_id uuid references uploaded_files(id), -- the uploaded file itself (kept for audit)
  file_sha256 text not null,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'partially_approved', 'rejected', 'rolled_back', 'partially_rolled_back')),
  row_count integer not null default 0,
  summary jsonb not null default '{}'::jsonb, -- counts per validation status
  uploaded_by uuid references agents(id),
  uploaded_at timestamptz not null default now(),
  decided_by uuid references agents(id),      -- approved or rejected by
  decided_at timestamptz,
  rolled_back_by uuid references agents(id),
  rolled_back_at timestamptz
);
create index if not exists price_import_batches_uploaded_idx on price_import_batches (uploaded_at desc);

create table if not exists price_import_rows (
  id bigserial primary key,
  batch_id uuid not null references price_import_batches(id),
  row_number integer not null,                -- line in the uploaded file (header = 1)
  raw jsonb not null,                         -- the row exactly as read (text only, never evaluated)
  sku text,
  kind text,                                  -- matched catalog kind
  item_id text,                               -- matched catalog item id
  product_label text,                         -- matched product, for display
  old_price numeric(12,2),                    -- website price when the file was checked
  new_price numeric(12,2),
  old_price_verified boolean,
  status text not null,                       -- READY FOR APPROVAL, PRICE CHANGE DETECTED, SKU NOT FOUND, ...
  message text,
  approvable boolean not null default false,
  decision text check (decision in ('approved', 'rejected', 'conflict')),
  applied_at timestamptz,
  rolled_back_at timestamptz,
  rollback_note text
);
create index if not exists price_import_rows_batch_idx on price_import_rows (batch_id, row_number);
create index if not exists price_import_rows_item_idx on price_import_rows (kind, item_id);

-- Tie every price change to its source (admin edit, import batch, rollback).
alter table catalog_price_history add column if not exists import_batch_id uuid references price_import_batches(id);
alter table catalog_price_history add column if not exists sku text;
alter table catalog_price_history add column if not exists source text;   -- 'admin-edit' | 'import' | 'import-rollback'
alter table catalog_price_history add column if not exists status text;   -- e.g. 'applied', 'rolled-back'
