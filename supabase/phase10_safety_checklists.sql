-- Phase 10 (Compliance & Safety, Phase 2): health & safety checklists and
-- incident/near-miss reporting. Applied directly via the Supabase MCP
-- connection — kept here too as a readable record of what changed.

-- ============================================================================
-- CHECKLIST TEMPLATES
-- Admin-built, e.g. "Daily Vehicle Walkaround" or "Site Safety Checklist".
-- Not tied to an industry template in code — any admin can build their own,
-- per the brief ("admin-built checklist templates").
-- ============================================================================
create table checklist_templates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table checklist_template_questions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  template_id uuid not null references checklist_templates(id) on delete cascade,
  position int not null default 0,
  question_text text not null,
  question_type text not null check (question_type in ('yes_no', 'text', 'photo', 'signature')),
  fail_value text, -- for yes_no questions: the answer that counts as a fail (usually 'no')
  is_required boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- CHECKLIST SUBMISSIONS
-- One row per time a worker fills in a template against a job. submitted_by
-- + submitted_at is the "timestamp/name" the brief asks for.
-- ============================================================================
create table checklist_submissions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  template_id uuid not null references checklist_templates(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  submitted_by uuid references profiles(id) on delete set null,
  submitted_at timestamptz not null default now()
);

create table checklist_answers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  submission_id uuid not null references checklist_submissions(id) on delete cascade,
  question_id uuid not null references checklist_template_questions(id) on delete cascade,
  answer_yes_no text check (answer_yes_no in ('yes', 'no')),
  answer_text text,
  file_path text, -- photo or signature image, private storage
  signature_name text, -- typed name confirming a signature
  is_fail boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- CHECKLIST ACTIONS
-- A failed answer automatically creates one of these — the "failed items
-- become issues/actions" requirement. Resolved by a manager.
-- ============================================================================
create table checklist_actions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  submission_id uuid not null references checklist_submissions(id) on delete cascade,
  answer_id uuid not null references checklist_answers(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  description text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- INCIDENT / NEAR-MISS REPORTS
-- ============================================================================
create table incident_reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  reported_by uuid references profiles(id) on delete set null,
  report_type text not null check (report_type in ('near_miss', 'incident')),
  occurred_at timestamptz not null default now(),
  description text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now()
);

create table incident_report_photos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  incident_id uuid not null references incident_reports(id) on delete cascade,
  file_path text not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- SAFETY AUDIT LOG — same idea as compliance_audit_log, scoped to this module.
-- ============================================================================
create table safety_audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  action_type text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- ROW LEVEL SECURITY
-- Customers get no access. Managers build templates and resolve actions/
-- incidents; workers fill in checklists and raise incidents against jobs
-- they own (or any job, if they're a manager), and can see their own.
-- ============================================================================
alter table checklist_templates enable row level security;
alter table checklist_template_questions enable row level security;
alter table checklist_submissions enable row level security;
alter table checklist_answers enable row level security;
alter table checklist_actions enable row level security;
alter table incident_reports enable row level security;
alter table incident_report_photos enable row level security;
alter table safety_audit_log enable row level security;

create policy "checklist_templates: staff read" on checklist_templates
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "checklist_templates: manager write" on checklist_templates
  for all using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "checklist_template_questions: staff read" on checklist_template_questions
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "checklist_template_questions: manager write" on checklist_template_questions
  for all using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "checklist_submissions: manager read all" on checklist_submissions
  for select using (profile_role() = 'manager' and org_id = profile_org_id());

create policy "checklist_submissions: worker read own" on checklist_submissions
  for select using (submitted_by = auth.uid());

create policy "checklist_submissions: staff insert" on checklist_submissions
  for insert with check (
    org_id = profile_org_id()
    and submitted_by = auth.uid()
    and exists (
      select 1 from jobs j
      where j.id = job_id and j.org_id = profile_org_id()
        and (profile_role() = 'manager' or j.owner_id = auth.uid())
    )
  );

create policy "checklist_answers: manager read all" on checklist_answers
  for select using (profile_role() = 'manager' and org_id = profile_org_id());

create policy "checklist_answers: worker read own submission" on checklist_answers
  for select using (
    exists (select 1 from checklist_submissions s where s.id = submission_id and s.submitted_by = auth.uid())
  );

create policy "checklist_answers: staff insert own submission" on checklist_answers
  for insert with check (
    org_id = profile_org_id()
    and exists (select 1 from checklist_submissions s where s.id = submission_id and s.submitted_by = auth.uid())
  );

create policy "checklist_actions: staff read" on checklist_actions
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "checklist_actions: staff insert" on checklist_actions
  for insert with check (org_id = profile_org_id() and profile_role() in ('manager', 'worker'));

create policy "checklist_actions: manager resolve" on checklist_actions
  for update using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "incident_reports: manager read all" on incident_reports
  for select using (profile_role() = 'manager' and org_id = profile_org_id());

create policy "incident_reports: worker read own" on incident_reports
  for select using (reported_by = auth.uid());

create policy "incident_reports: staff insert" on incident_reports
  for insert with check (
    org_id = profile_org_id() and reported_by = auth.uid() and profile_role() in ('manager', 'worker')
  );

create policy "incident_reports: manager resolve" on incident_reports
  for update using (profile_role() = 'manager' and org_id = profile_org_id())
  with check (profile_role() = 'manager' and org_id = profile_org_id());

create policy "incident_report_photos: manager read all" on incident_report_photos
  for select using (profile_role() = 'manager' and org_id = profile_org_id());

create policy "incident_report_photos: worker read own" on incident_report_photos
  for select using (
    exists (select 1 from incident_reports r where r.id = incident_id and r.reported_by = auth.uid())
  );

create policy "incident_report_photos: staff insert own" on incident_report_photos
  for insert with check (
    org_id = profile_org_id()
    and exists (select 1 from incident_reports r where r.id = incident_id and r.reported_by = auth.uid())
  );

create policy "safety_audit_log: staff read" on safety_audit_log
  for select using (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

create policy "safety_audit_log: staff insert" on safety_audit_log
  for insert with check (profile_role() in ('manager', 'worker') and org_id = profile_org_id());

-- ============================================================================
-- STORAGE: private bucket for checklist/incident photos and signatures
-- Path convention: "<org_id>/checklists/<submission_id>/<filename>" or
-- "<org_id>/incidents/<incident_id>/<filename>" — any staff member in the
-- org can read/write, since these are shared safety records, not personal
-- documents like compliance certificates.
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('safety-docs', 'safety-docs', false)
on conflict (id) do nothing;

create policy "safety-docs: staff read" on storage.objects
  for select using (
    bucket_id = 'safety-docs'
    and profile_role() in ('manager', 'worker')
    and (storage.foldername(name))[1] = profile_org_id()::text
  );

create policy "safety-docs: staff write" on storage.objects
  for insert with check (
    bucket_id = 'safety-docs'
    and profile_role() in ('manager', 'worker')
    and (storage.foldername(name))[1] = profile_org_id()::text
  );
