// One-off script: seeds a realistic vehicle & equipment register — a mix of
// green/amber/red MOT/service/insurance/tax/inspection dates — plus one
// completed daily walkaround check, so the Fleet page and the Vehicles &
// equipment section on the Compliance dashboard have something real to show.
//
// Run with: npx tsx scripts/seed-fleet-demo.ts

import { config } from "dotenv";
config({ path: ".env.local" });

import { createAdminClient } from "../src/lib/supabase/admin";

const supabase = createAdminClient();

function daysFromNow(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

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

  console.log("Clearing any previously seeded fleet data...");
  // checklist_submissions/checklist_answers/checklist_actions all cascade
  // from fleet_assets, so removing the assets is enough on its own.
  await supabase.from("fleet_assets").delete().eq("org_id", org.id);

  console.log("Registering vehicles and equipment...");
  const { data: assets, error: assetsError } = await supabase
    .from("fleet_assets")
    .insert([
      {
        org_id: org.id,
        asset_type: "vehicle",
        name: "Transit Van 1",
        registration_number: "NE21 ENG",
        assigned_to: dave.id,
        mot_due: daysFromNow(-12), // overdue — red
        service_due: daysFromNow(18), // amber
        insurance_due: daysFromNow(210),
        tax_due: daysFromNow(260),
        inspection_due: null,
      },
      {
        org_id: org.id,
        asset_type: "vehicle",
        name: "Transit Van 2",
        registration_number: "NE22 ENG",
        assigned_to: sarah.id,
        mot_due: daysFromNow(140),
        service_due: daysFromNow(90),
        insurance_due: daysFromNow(210),
        tax_due: daysFromNow(260),
        inspection_due: null,
      },
      {
        org_id: org.id,
        asset_type: "equipment",
        name: "SDS Drill #2",
        registration_number: "TAG-0042",
        assigned_to: dave.id,
        mot_due: null,
        service_due: null,
        insurance_due: null,
        tax_due: null,
        inspection_due: daysFromNow(-5), // overdue PAT — red
      },
      {
        org_id: org.id,
        asset_type: "equipment",
        name: "Angle Grinder #1",
        registration_number: "TAG-0017",
        assigned_to: sarah.id,
        mot_due: null,
        service_due: null,
        insurance_due: null,
        tax_due: null,
        inspection_due: daysFromNow(300),
      },
    ])
    .select("id, name");
  if (assetsError || !assets) throw assetsError ?? new Error("Failed to insert fleet assets");

  const van2Id = assets.find((a) => a.name === "Transit Van 2")!.id;

  console.log("Seeding one clean walkaround check against Transit Van 2...");
  const { data: template } = await supabase.from("checklist_templates").select("id").eq("org_id", org.id).eq("name", "Daily Vehicle Walkaround").maybeSingle();

  if (template) {
    const { data: questions } = await supabase
      .from("checklist_template_questions")
      .select("id, question_type, fail_value")
      .eq("template_id", template.id)
      .order("position");

    const { data: submission } = await supabase
      .from("checklist_submissions")
      .insert({ org_id: org.id, template_id: template.id, asset_id: van2Id, submitted_by: sarah.id, submitted_at: hoursAgo(14) })
      .select("id")
      .single();

    if (submission && questions) {
      const answerRows = questions.map((q) => ({
        org_id: org.id,
        submission_id: submission.id,
        question_id: q.id,
        answer_yes_no: q.question_type === "yes_no" ? "yes" : null,
        answer_text: q.question_type === "text" ? "38,402" : null,
        file_path: null,
        signature_name: q.question_type === "signature" ? "Sarah Hughes" : null,
        is_fail: false,
      }));
      await supabase.from("checklist_answers").insert(answerRows);
    }
  } else {
    console.log("(Skipped — no \"Daily Vehicle Walkaround\" checklist template found; run `npx tsx scripts/seed-safety-demo.ts` first if you want one.)");
  }

  console.log("\nDone. 2 vehicles (one overdue MOT, one all clear-ish) and 2 pieces of equipment");
  console.log("(one overdue PAT test, one fine), plus one clean walkaround check on Transit Van 2.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Fleet demo seed failed:", err);
    process.exit(1);
  });
