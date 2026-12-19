-- 0005: real storage for admin uploads (product images, pricelists) and
-- an audit trail for catalog price changes. Idempotent — safe to re-run.
-- Files are stored in Postgres (bytea) because the Render web service's
-- disk is wiped on every deploy; nothing uploaded may live only on disk.

DO $$ BEGIN
  create type upload_purpose as enum ('product_image', 'pricelist');
EXCEPTION WHEN duplicate_object THEN null; END $$;

create table if not exists uploaded_files (
  id uuid primary key default gen_random_uuid(),
  purpose upload_purpose not null,
  original_filename text not null,       -- shown to admins only; never used as a storage key
  mime_type text not null,               -- detected from file content, not the browser's claim
  size_bytes integer not null check (size_bytes > 0),
  sha256 text not null,
  data bytea not null,
  label text,                            -- pricelists: which list this is (Tires, Mags, 4x4, Other)
  uploaded_by uuid references agents(id),
  uploaded_at timestamptz not null default now(),
  archived_at timestamptz,               -- replaced or removed; kept for history, not served publicly
  archived_by uuid references agents(id)
);
create index if not exists uploaded_files_purpose_label_idx on uploaded_files (purpose, label, uploaded_at desc);

-- One row per catalog price change (admin edits). Mirrors
-- inventory_change_history for the website catalog.
create table if not exists catalog_price_history (
  id bigserial primary key,
  item_id text not null,
  kind text not null,
  old_price numeric(12,2),
  new_price numeric(12,2),
  changed_by uuid references agents(id),
  changed_at timestamptz not null default now()
);
create index if not exists catalog_price_history_item_idx on catalog_price_history (kind, item_id, changed_at desc);
