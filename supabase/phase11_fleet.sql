-- Phase 11 (Compliance & Safety, Phase 3): vehicle & equipment register,
-- plus daily walkaround/defect checks against a vehicle instead of a job.
-- Applied directly via the Supabase MCP connection — kept here too as a
-- readable record of what changed.

-- ============================================================================
-- FLEET ASSETS
-- One row per vehicle or piece of equipment. The due-date columns that
-- don't apply to an asset's type are simply left null (e.g. a drill has no
-- mot_due). Status (green/amber/red) is worked out the same way as a
-- certificate's — see lib/compliance.ts's certificateStatus(), reused here.
-- ============================================================================
create table fleet_assets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  asset_type text not null check (asset_type in ('vehicle', 'equipment')),
  name text not null,
  registration_number text, -- vehicle reg plate, or an equipment asset tag/serial
  assigned_to uuid references profiles(id) on delete set null,
  mot_due date,
  service_due date,
  insurance_due date,
  tax_due date,
  inspection_due date, -- equipment: PAT/tool inspection. Vehicles can use this too (e.g. tail-lift inspection).
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Checklists can now be filled in against a vehicle/equipment asset instead
-- of a job (a daily walkaround isn't tied to a specific job) — exactly one
-- of job_id/asset_id must be set.
-- ============================================================================
alter table checklist_submissions alter column job_id drop not null;
alter table checklist_submissions add column asset_id uuid references fleet_assets(id) on delete cascade;
alter table checklist_submissions add constraint checklist_submissions_job_or_asset
  check (num_nonnulls(job_id, asset_id) = 1);

alter table checklist_actions alter column job_id drop not null;
alter table checklist_actions add column asset_id uuid references fleet_assets(id) on delete cascade;
alter table checklist_actions add constraint checklist_actions_job_or_asset
  check (num_nonnulls(job_id, asset_id) = 1);

-- ============================================================================
-- ROW LEVEL SECURITY
-- fleet_assets: staff can read every active asset in their org (any driver
-- might use any van); only managers register/edit/retire assets.
-- ============================================================================
alter table fleet_assets enable row level security;

create policy "fleet_assets: staff read" on fleet_assets
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "fleet_assets: manager write" on fleet_assets
  for all using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

-- Replace the submissions insert policy so it also covers an asset-based
-- walkaround check: a worker can submit against an asset assigned to them,
-- or a manager against anything in their org.
drop policy "checklist_submissions: staff insert" on checklist_submissions;

create policy "checklist_submissions: staff insert" on checklist_submissions
  for insert with check (
    org_id = profile_org_id()
    and submitted_by = auth.uid()
    and (
      (job_id is not null and exists (
        select 1 from jobs j
        where j.id = job_id and j.org_id = profile_org_id()
          and (profile_role() = 'manager' or j.owner_id = auth.uid())
      ))
      or
      (asset_id is not null and exists (
        select 1 from fleet_assets a
        where a.id = asset_id and a.org_id = profile_org_id()
          and (profile_role() = 'manager' or a.assigned_to = auth.uid())
      ))
    )
  );
