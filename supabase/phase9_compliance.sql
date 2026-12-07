-- Phase 9 (Compliance & Safety, Phase 1): staff compliance & certificates.
-- Applied directly via the Supabase MCP connection — kept here too as a
-- readable record of what changed and for anyone restoring from scratch.

-- ============================================================================
-- CERTIFICATE TYPES
-- One row per kind of certificate/licence an org tracks. "right_to_work" and
-- "driving_licence" are universal categories created for every org; anything
-- with category = 'training' comes from the active industry template's own
-- list (e.g. Gas Safe for plumbing, Coded Welder for engineering), and admins
-- can add more of their own on top.
-- ============================================================================
create table certificate_types (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  key text not null,
  label text not null,
  category text not null check (category in ('right_to_work', 'driving_licence', 'training')),
  created_at timestamptz not null default now(),
  unique (org_id, key)
);

-- ============================================================================
-- CERTIFICATES
-- Every submission (first upload or renewal) is its own row, so there's a
-- full history. The "current" status for a worker is worked out from the
-- most recent APPROVED row per (profile, certificate_type) — never stored,
-- always computed fresh so it can't go stale.
-- ============================================================================
create table certificates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  certificate_type_id uuid not null references certificate_types(id) on delete cascade,
  certificate_number text,
  issue_date date,
  expiry_date date,
  details jsonb not null default '{}'::jsonb, -- e.g. driving licence categories/points
  document_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_by uuid references profiles(id) on delete set null,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- JOB REQUIRED CERTIFICATE TYPES
-- Tags which certificate types a job needs — used to warn if whoever's
-- assigned isn't currently compliant for one of them.
-- ============================================================================
create table job_required_certificate_types (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  certificate_type_id uuid not null references certificate_types(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (job_id, certificate_type_id)
);

-- ============================================================================
-- COMPLIANCE AUDIT LOG
-- The app didn't have a general activity log for every kind of edit — only
-- the AI action log and job timelines. Compliance is the one place a proper
-- paper trail genuinely matters (who approved what, when), so this is scoped
-- to compliance actions specifically rather than becoming an app-wide log.
-- ============================================================================
create table compliance_audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  action_type text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- ROW LEVEL SECURITY
-- Customers get no access to any of this — compliance is an internal
-- staff-only concern. Workers can see and submit their own records; only
-- managers can approve/reject, add certificate types, or set job
-- requirements.
-- ============================================================================
alter table certificate_types enable row level security;
alter table certificates enable row level security;
alter table job_required_certificate_types enable row level security;
alter table compliance_audit_log enable row level security;

create policy "certificate_types: staff read" on certificate_types
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "certificate_types: manager insert" on certificate_types
  for insert with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "certificates: manager read all" on certificates
  for select using (profile_role() = 'manager' and org_id = profile_org_id());

create policy "certificates: worker read own" on certificates
  for select using (profile_id = auth.uid());

create policy "certificates: worker insert own pending" on certificates
  for insert with check (
    profile_role() = 'worker' and profile_id = auth.uid() and org_id = profile_org_id() and status = 'pending'
  );

create policy "certificates: manager insert any" on certificates
  for insert with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "certificates: manager review" on certificates
  for update using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "jrct: staff read" on job_required_certificate_types
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "jrct: manager write" on job_required_certificate_types
  for all using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "compliance_audit_log: staff read" on compliance_audit_log
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "compliance_audit_log: staff insert" on compliance_audit_log
  for insert with check (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

-- ============================================================================
-- STORAGE: private bucket for compliance documents
-- Path convention: "<org_id>/<profile_id>/<filename>" — a worker can only
-- reach their own folder, a manager can reach anyone's in their org.
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('compliance-docs', 'compliance-docs', false)
on conflict (id) do nothing;

create policy "compliance-docs: worker own read" on storage.objects
  for select using (
    bucket_id = 'compliance-docs'
    and profile_role() = 'worker'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "compliance-docs: manager read" on storage.objects
  for select using (
    bucket_id = 'compliance-docs'
    and profile_role() = 'manager'
    and (storage.foldername(name))[1] = profile_org_id()::text
  );

create policy "compliance-docs: worker own write" on storage.objects
  for insert with check (
    bucket_id = 'compliance-docs'
    and profile_role() = 'worker'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "compliance-docs: manager write" on storage.objects
  for insert with check (
    bucket_id = 'compliance-docs'
    and profile_role() = 'manager'
    and (storage.foldername(name))[1] = profile_org_id()::text
  );
