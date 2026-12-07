// One-off script: seeds certificate types + a realistic mix of compliance
// records (green/amber/red/pending/missing) for the two demo staff, plus
// tags a couple of jobs as requiring a certificate — so the compliance
// dashboard and job warnings have something real to show.
//
// Run with: npx tsx scripts/seed-compliance-demo.ts

import { config } from "dotenv";
config({ path: ".env.local" });

import { createAdminClient } from "../src/lib/supabase/admin";
import { engineeringTemplate } from "../src/lib/templates/engineering";

const supabase = createAdminClient();

function daysFromNow(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const { data: org } = await supabase.from("organisations").select("id").limit(1).maybeSingle();
  if (!org) throw new Error("No organisation found — run `npm run seed` first.");

  const { data: profiles } = await supabase.from("profiles").select("id, display_name, role").eq("org_id", org.id);
  const sarah = profiles?.find((p) => p.role === "manager");
  const dave = profiles?.find((p) => p.role === "worker");
  if (!sarah || !dave) throw new Error("Expected a manager and a worker demo profile to exist.");

  console.log("Clearing any previously seeded compliance data...");
  await supabase.from("job_required_certificate_types").delete().eq("org_id", org.id);
  await supabase.from("certificates").delete().eq("org_id", org.id);
  await supabase.from("certificate_types").delete().eq("org_id", org.id);

  console.log("Creating certificate types (universal + from the Engineering template)...");
  const typeDefs = [
    { key: "right_to_work", label: "Right to Work", category: "right_to_work" },
    { key: "driving_licence", label: "Driving Licence", category: "driving_licence" },
    ...engineeringTemplate.config.certificateTypes.map((ct) => ({ ...ct, category: "training" })),
  ];
  const { data: types } = await supabase
    .from("certificate_types")
    .insert(typeDefs.map((t) => ({ org_id: org.id, key: t.key, label: t.label, category: t.category })))
    .select("id, key");
  if (!types) throw new Error("Failed to insert certificate types");
  const typeId = (key: string) => types.find((t) => t.key === key)!.id;

  console.log("Seeding Sarah's compliance (fully green)...");
  const sarahResult = await supabase.from("certificates").insert([
    {
      org_id: org.id,
      profile_id: sarah.id,
      certificate_type_id: typeId("right_to_work"),
      details: { document_type: "British Passport" },
      status: "approved",
      submitted_by: sarah.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      org_id: org.id,
      profile_id: sarah.id,
      certificate_type_id: typeId("driving_licence"),
      expiry_date: daysFromNow(900),
      details: { categories: "B", points: 0 },
      status: "approved",
      submitted_by: sarah.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      org_id: org.id,
      profile_id: sarah.id,
      certificate_type_id: typeId("first_aid"),
      certificate_number: "FA-22841",
      issue_date: daysFromNow(-200),
      expiry_date: daysFromNow(165),
      details: {},
      status: "approved",
      submitted_by: sarah.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      org_id: org.id,
      profile_id: sarah.id,
      certificate_type_id: typeId("manual_handling"),
      issue_date: daysFromNow(-100),
      expiry_date: daysFromNow(265),
      details: {},
      status: "approved",
      submitted_by: sarah.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
  ]);

  console.log("Sarah insert result:", JSON.stringify(sarahResult.error ?? "ok"));

  console.log("Seeding Dave's compliance (mixed — green, amber, expired, pending, missing)...");
  const daveResult = await supabase.from("certificates").insert([
    {
      org_id: org.id,
      profile_id: dave.id,
      certificate_type_id: typeId("right_to_work"),
      details: { document_type: "British Passport" },
      status: "approved",
      submitted_by: dave.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      // Amber: expires within 30 days
      org_id: org.id,
      profile_id: dave.id,
      certificate_type_id: typeId("driving_licence"),
      expiry_date: daysFromNow(18),
      details: { categories: "B, C1", points: 3 },
      status: "approved",
      submitted_by: dave.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      // Red: expired
      org_id: org.id,
      profile_id: dave.id,
      certificate_type_id: typeId("first_aid"),
      certificate_number: "FA-19207",
      issue_date: daysFromNow(-740),
      expiry_date: daysFromNow(-10),
      details: {},
      status: "approved",
      submitted_by: dave.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      // Green: forklift, fine for a while
      org_id: org.id,
      profile_id: dave.id,
      certificate_type_id: typeId("forklift"),
      certificate_number: "FLT-5521",
      issue_date: daysFromNow(-300),
      expiry_date: daysFromNow(400),
      details: {},
      status: "approved",
      submitted_by: dave.id,
      reviewed_by: sarah.id,
      reviewed_at: new Date().toISOString(),
    },
    {
      // Pending: Dave has just submitted a renewal, awaiting Sarah's review
      org_id: org.id,
      profile_id: dave.id,
      certificate_type_id: typeId("coded_welder"),
      certificate_number: "CW-8810",
      issue_date: daysFromNow(-5),
      expiry_date: daysFromNow(1090),
      details: {},
      status: "pending",
      submitted_by: dave.id,
    },
    // manual_handling and 18th_edition and overhead_crane deliberately have
    // no record at all for Dave — shows as "missing" (red) on the dashboard.
  ]);

  console.log("Dave insert result:", JSON.stringify(daveResult.error ?? "ok"));

  console.log("Tagging required certificates on a couple of jobs...");
  const { data: jobs } = await supabase.from("jobs").select("id, reference_number").eq("org_id", org.id);
  const nes0003 = jobs?.find((j) => j.reference_number === "NES-0003");
  const nes0004 = jobs?.find((j) => j.reference_number === "NES-0004");
  if (nes0003) {
    await supabase.from("job_required_certificate_types").insert({
      org_id: org.id,
      job_id: nes0003.id,
      certificate_type_id: typeId("coded_welder"),
    });
  }
  if (nes0004) {
    await supabase.from("job_required_certificate_types").insert({
      org_id: org.id,
      job_id: nes0004.id,
      certificate_type_id: typeId("first_aid"),
    });
  }

  console.log("\nDone. Sarah is fully green; Dave is green (right to work), amber (driving licence,");
  console.log("expires in 18 days), red (First Aid, expired), green (forklift), pending review");
  console.log("(Coded Welder), and missing (manual handling, 18th edition, overhead crane).");
  console.log("NES-0003 now requires Coded Welder (pending); NES-0004 now requires First Aid (expired) —");
  console.log("both should show a compliance warning on the job page since Dave owns both.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Compliance demo seed failed:", err);
    process.exit(1);
  });
