// One-off script: seeds a couple of realistic checklist templates, a mix of
// completed submissions (pass / fail-still-open / fail-resolved), and a
// couple of incident/near-miss reports — so the Safety dashboard has
// something real to show, not just the two test rows created by hand while
// building this feature.
//
// Run with: npx tsx scripts/seed-safety-demo.ts

import { config } from "dotenv";
config({ path: ".env.local" });

import { createAdminClient } from "../src/lib/supabase/admin";

const supabase = createAdminClient();

function hoursAgo(n: number): string {
  const d = new Date();
  d.setUTCHours(d.getUTCHours() - n);
  return d.toISOString();
}

async function main() {
  const { data: org } = await supabase.from("organisations").select("id").limit(1).maybeSingle();
  if (!org) throw new Error("No organisation found — run `npm run seed` first.");

  const { data: profiles } = await supabase.from("profiles").select("id, display_name, role").eq("org_id", org.id);
  const sarah = profiles?.find((p) => p.role === "manager");
  const dave = profiles?.find((p) => p.role === "worker");
  if (!sarah || !dave) throw new Error("Expected a manager and a worker demo profile to exist.");

  const { data: jobs } = await supabase.from("jobs").select("id, reference_number").eq("org_id", org.id);
  const jobByRef = (ref: string) => jobs?.find((j) => j.reference_number === ref)?.id;

  console.log("Clearing any previously seeded safety data...");
  await supabase.from("incident_report_photos").delete().eq("org_id", org.id);
  await supabase.from("incident_reports").delete().eq("org_id", org.id);
  await supabase.from("checklist_actions").delete().eq("org_id", org.id);
  await supabase.from("checklist_answers").delete().eq("org_id", org.id);
  await supabase.from("checklist_submissions").delete().eq("org_id", org.id);
  await supabase.from("checklist_template_questions").delete().eq("org_id", org.id);
  await supabase.from("checklist_templates").delete().eq("org_id", org.id);

  console.log("Creating checklist templates...");
  const { data: templates, error: templatesError } = await supabase
    .from("checklist_templates")
    .insert([
      {
        org_id: org.id,
        name: "Daily Vehicle Walkaround",
        description: "Pre-use check before a van leaves the yard",
        created_by: sarah.id,
      },
      {
        org_id: org.id,
        name: "Workshop Floor Safety Check",
        description: "Start-of-shift check of the workshop floor",
        created_by: sarah.id,
      },
    ])
    .select("id, name");
  if (templatesError || !templates) throw templatesError ?? new Error("Failed to insert checklist templates");

  const vehicleTemplateId = templates.find((t) => t.name === "Daily Vehicle Walkaround")!.id;
  const workshopTemplateId = templates.find((t) => t.name === "Workshop Floor Safety Check")!.id;

  console.log("Adding questions...");
  const { data: questions, error: questionsError } = await supabase
    .from("checklist_template_questions")
    .insert([
      { org_id: org.id, template_id: vehicleTemplateId, position: 0, question_text: "Are the tyres free of visible damage and correctly inflated?", question_type: "yes_no", fail_value: "no", is_required: true },
      { org_id: org.id, template_id: vehicleTemplateId, position: 1, question_text: "Are all lights and indicators working?", question_type: "yes_no", fail_value: "no", is_required: true },
      { org_id: org.id, template_id: vehicleTemplateId, position: 2, question_text: "Note the current mileage", question_type: "text", fail_value: null, is_required: true },
      { org_id: org.id, template_id: vehicleTemplateId, position: 3, question_text: "Photo of the front of the vehicle", question_type: "photo", fail_value: null, is_required: true },
      { org_id: org.id, template_id: vehicleTemplateId, position: 4, question_text: "Driver confirms vehicle is safe to use", question_type: "signature", fail_value: null, is_required: true },
      { org_id: org.id, template_id: workshopTemplateId, position: 0, question_text: "Are all fire exits clear and unobstructed?", question_type: "yes_no", fail_value: "no", is_required: true },
      { org_id: org.id, template_id: workshopTemplateId, position: 1, question_text: "Is the first aid box fully stocked?", question_type: "yes_no", fail_value: "no", is_required: true },
      { org_id: org.id, template_id: workshopTemplateId, position: 2, question_text: "Any spills or trip hazards on the floor?", question_type: "yes_no", fail_value: "yes", is_required: true },
      { org_id: org.id, template_id: workshopTemplateId, position: 3, question_text: "Supervisor sign-off", question_type: "signature", fail_value: null, is_required: true },
    ])
    .select("id, template_id, question_text, position");
  if (questionsError || !questions) throw questionsError ?? new Error("Failed to insert questions");

  const vehicleQ = (pos: number) => questions.find((q) => q.template_id === vehicleTemplateId && q.position === pos)!;
  const workshopQ = (pos: number) => questions.find((q) => q.template_id === workshopTemplateId && q.position === pos)!;

  console.log("Seeding three completed submissions (one clean pass, one failed+resolved, one failed+still open)...");

  // Submission 1: vehicle walkaround, all clear, a week ago.
  const { data: sub1 } = await supabase
    .from("checklist_submissions")
    .insert({ org_id: org.id, template_id: vehicleTemplateId, job_id: jobByRef("NES-0006"), submitted_by: dave.id, submitted_at: hoursAgo(168) })
    .select("id")
    .single();

  // Submission 2: workshop check, a spill found (failed) — resolved already.
  const { data: sub2 } = await supabase
    .from("checklist_submissions")
    .insert({ org_id: org.id, template_id: workshopTemplateId, job_id: jobByRef("NES-0004"), submitted_by: dave.id, submitted_at: hoursAgo(48) })
    .select("id")
    .single();

  // Submission 3: vehicle walkaround, lights failed — still open.
  const { data: sub3 } = await supabase
    .from("checklist_submissions")
    .insert({ org_id: org.id, template_id: vehicleTemplateId, job_id: jobByRef("NES-0008"), submitted_by: dave.id, submitted_at: hoursAgo(6) })
    .select("id")
    .single();

  if (!sub1 || !sub2 || !sub3) throw new Error("Failed to insert checklist submissions");

  type AnswerRow = {
    org_id: string;
    submission_id: string;
    question_id: string;
    answer_yes_no: string | null;
    answer_text: string | null;
    file_path: string | null;
    signature_name: string | null;
    is_fail: boolean;
  };

  const answerRows: AnswerRow[] = [
    // Submission 1 — all clear
    { org_id: org.id, submission_id: sub1.id, question_id: vehicleQ(0).id, answer_yes_no: "yes", answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub1.id, question_id: vehicleQ(1).id, answer_yes_no: "yes", answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub1.id, question_id: vehicleQ(2).id, answer_yes_no: null, answer_text: "41,820", file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub1.id, question_id: vehicleQ(3).id, answer_yes_no: null, answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub1.id, question_id: vehicleQ(4).id, answer_yes_no: null, answer_text: null, file_path: null, signature_name: "Dave Patterson", is_fail: false },
    // Submission 2 — spill found, failed
    { org_id: org.id, submission_id: sub2.id, question_id: workshopQ(0).id, answer_yes_no: "yes", answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub2.id, question_id: workshopQ(1).id, answer_yes_no: "yes", answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub2.id, question_id: workshopQ(2).id, answer_yes_no: "yes", answer_text: null, file_path: null, signature_name: null, is_fail: true },
    { org_id: org.id, submission_id: sub2.id, question_id: workshopQ(3).id, answer_yes_no: null, answer_text: null, file_path: null, signature_name: "Sarah Hughes", is_fail: false },
    // Submission 3 — lights failed, still open
    { org_id: org.id, submission_id: sub3.id, question_id: vehicleQ(0).id, answer_yes_no: "yes", answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub3.id, question_id: vehicleQ(1).id, answer_yes_no: "no", answer_text: null, file_path: null, signature_name: null, is_fail: true },
    { org_id: org.id, submission_id: sub3.id, question_id: vehicleQ(2).id, answer_yes_no: null, answer_text: "42,055", file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub3.id, question_id: vehicleQ(3).id, answer_yes_no: null, answer_text: null, file_path: null, signature_name: null, is_fail: false },
    { org_id: org.id, submission_id: sub3.id, question_id: vehicleQ(4).id, answer_yes_no: null, answer_text: null, file_path: null, signature_name: "Dave Patterson", is_fail: false },
  ];

  const { data: insertedAnswers, error: answersError } = await supabase.from("checklist_answers").insert(answerRows).select("id, submission_id, question_id, is_fail");
  if (answersError || !insertedAnswers) throw answersError ?? new Error("Failed to insert answers");

  console.log("Raising actions for the two failed answers (one resolved, one still open)...");
  const failedInSub2 = insertedAnswers.find((a) => a.submission_id === sub2.id && a.is_fail)!;
  const failedInSub3 = insertedAnswers.find((a) => a.submission_id === sub3.id && a.is_fail)!;

  await supabase.from("checklist_actions").insert([
    {
      org_id: org.id,
      submission_id: sub2.id,
      answer_id: failedInSub2.id,
      job_id: jobByRef("NES-0004"),
      description: "Failed: Any spills or trip hazards on the floor?",
      status: "resolved",
      resolved_by: sarah.id,
      resolved_at: hoursAgo(40),
      resolution_note: "Spill mopped up and hazard cone placed until dry.",
    },
    {
      org_id: org.id,
      submission_id: sub3.id,
      answer_id: failedInSub3.id,
      job_id: jobByRef("NES-0008"),
      description: "Failed: Are all lights and indicators working?",
      status: "open",
      resolved_by: null,
      resolved_at: null,
      resolution_note: null,
    },
  ]);

  console.log("Seeding incident/near-miss reports (one resolved, one open)...");
  await supabase.from("incident_reports").insert([
    {
      org_id: org.id,
      job_id: jobByRef("NES-0003"),
      reported_by: dave.id,
      report_type: "near_miss",
      occurred_at: hoursAgo(96),
      description: "Trailing extension lead across the workshop floor — tripped over it but no fall.",
      status: "resolved",
      resolved_by: sarah.id,
      resolved_at: hoursAgo(90),
      resolution_note: "Lead re-routed along the wall and taped down.",
    },
    {
      org_id: org.id,
      job_id: jobByRef("NES-0001"),
      reported_by: dave.id,
      report_type: "incident",
      occurred_at: hoursAgo(3),
      description: "Minor cut to hand while removing a worn impeller — treated with first aid kit on site, no further action needed.",
      status: "open",
      resolved_by: null,
      resolved_at: null,
      resolution_note: null,
    },
  ]);

  console.log("\nDone. Two templates (Daily Vehicle Walkaround, Workshop Floor Safety Check),");
  console.log("three completed submissions (one clean pass, one fixed fail, one still-open fail),");
  console.log("and two incident reports (one resolved near miss, one open incident).");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Safety demo seed failed:", err);
    process.exit(1);
  });
