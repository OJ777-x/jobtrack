// One-off script: populates realistic UK engineering demo data (sites,
// contacts, enquiries, quotes, jobs with full stage history/tasks/notes/
// parts) on top of whatever organisation/customers already exist. Not part
// of the Phase-1 reset flow — this is for thorough screen-by-screen testing.
//
// Run with: npx tsx scripts/seed-rich-demo.ts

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

function timestampDaysAgo(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString();
}

function defaultTasksFor(jobTypeKey: string, stageKey: string): string[] {
  const jt = engineeringTemplate.config.jobTypes.find((j) => j.key === jobTypeKey);
  return jt?.defaultTasks[stageKey] ?? [];
}

async function main() {
  const { data: org } = await supabase.from("organisations").select("id, name").limit(1).maybeSingle();
  if (!org) throw new Error("No organisation found — run `npm run seed` first.");

  const { data: customers } = await supabase
    .from("customers")
    .select("id, name")
    .eq("org_id", org.id)
    .in("name", ["Severn Trent Pumping Station", "Acme Fabrication Ltd", "Midlands Water Treatment"]);
  if (!customers || customers.length !== 3) throw new Error("Expected the 3 Engineering demo customers to exist.");

  const severnTrent = customers.find((c) => c.name === "Severn Trent Pumping Station")!;
  const acme = customers.find((c) => c.name === "Acme Fabrication Ltd")!;
  const midlandsWater = customers.find((c) => c.name === "Midlands Water Treatment")!;

  const { data: profiles } = await supabase.from("profiles").select("id, display_name, role").eq("org_id", org.id);
  const sarah = profiles!.find((p) => p.role === "manager")!;
  const dave = profiles!.find((p) => p.role === "worker")!;

  // Remove any leftover test customers from manual testing so the dataset reads cleanly.
  await supabase.from("customers").delete().eq("org_id", org.id).eq("name", "Vercel Test Customer");

  console.log("Clearing any previously seeded sites/contacts/enquiries/quotes/jobs...");
  await supabase.from("sites").delete().in("customer_id", [severnTrent.id, acme.id, midlandsWater.id]);
  await supabase.from("contacts").delete().in("customer_id", [severnTrent.id, acme.id, midlandsWater.id]);
  const { data: existingJobs } = await supabase.from("jobs").select("id").eq("org_id", org.id);
  const existingJobIds = (existingJobs ?? []).map((j) => j.id);
  if (existingJobIds.length) {
    await supabase.from("job_stage_history").delete().in("job_id", existingJobIds);
    await supabase.from("job_tasks").delete().in("job_id", existingJobIds);
    await supabase.from("job_notes").delete().in("job_id", existingJobIds);
    await supabase.from("job_photos").delete().in("job_id", existingJobIds);
    await supabase.from("parts_awaited").delete().in("job_id", existingJobIds);
  }
  await supabase.from("jobs").delete().eq("org_id", org.id);
  await supabase.from("quotes").delete().eq("org_id", org.id);
  await supabase.from("enquiries").delete().eq("org_id", org.id);

  console.log("Creating sites...");
  const sites = [
    { customer_id: severnTrent.id, address_line1: "Strensham Pumping Station", address_line2: "Netherton Lane", city: "Worcester", postcode: "WR8 9JB" },
    { customer_id: severnTrent.id, address_line1: "Lickhill Road Treatment Works", address_line2: "Lickhill Road", city: "Stourport-on-Severn", postcode: "DY13 8RN" },
    { customer_id: severnTrent.id, address_line1: "Diglis Pumping Station", address_line2: "Diglis Road", city: "Worcester", postcode: "WR5 3DU" },
    { customer_id: acme.id, address_line1: "Unit 7, Brookside Industrial Estate", address_line2: null, city: "Dudley", postcode: "DY2 7BA" },
    { customer_id: acme.id, address_line1: "Fabrication Hall 2, Pensnett Trading Estate", address_line2: null, city: "Kingswinford", postcode: "DY6 7FA" },
    { customer_id: acme.id, address_line1: "Warehouse B, Hartlebury Trading Estate", address_line2: null, city: "Kidderminster", postcode: "DY11 7YL" },
    { customer_id: midlandsWater.id, address_line1: "Frankley Water Treatment Works", address_line2: "Frankley Beeches Road", city: "Birmingham", postcode: "B45 0EB" },
    { customer_id: midlandsWater.id, address_line1: "Bromford Treatment Works", address_line2: "Bromford Lane", city: "Birmingham", postcode: "B36 8AE" },
    { customer_id: midlandsWater.id, address_line1: "Shustoke Treatment Works", address_line2: "Shustoke Lane", city: "Coleshill", postcode: "B46 2LA" },
  ].map((s) => ({ ...s, org_id: org.id }));
  await supabase.from("sites").insert(sites);

  console.log("Creating contacts...");
  const contacts = [
    { customer_id: severnTrent.id, name: "James Whitfield", role_title: "Site Manager", email: "j.whitfield@severntrent.demo", phone: "01902 555 0111" },
    { customer_id: severnTrent.id, name: "Priya Anand", role_title: "Maintenance Supervisor", email: "p.anand@severntrent.demo", phone: "01902 555 0112" },
    { customer_id: severnTrent.id, name: "Colin Marsh", role_title: "Procurement Lead", email: "c.marsh@severntrent.demo", phone: "01902 555 0113" },
    { customer_id: acme.id, name: "Lisa Chambers", role_title: "Operations Director", email: "l.chambers@acmefab.demo", phone: "0121 555 0122" },
    { customer_id: acme.id, name: "Grant Oakley", role_title: "Workshop Foreman", email: "g.oakley@acmefab.demo", phone: "0121 555 0123" },
    { customer_id: acme.id, name: "Natalie Burrows", role_title: "Accounts", email: "n.burrows@acmefab.demo", phone: "0121 555 0124" },
    { customer_id: midlandsWater.id, name: "Imran Saeed", role_title: "Facilities Manager", email: "i.saeed@midlandswater.demo", phone: "01743 555 0131" },
    { customer_id: midlandsWater.id, name: "Helen Vance", role_title: "Compliance Officer", email: "h.vance@midlandswater.demo", phone: "01743 555 0132" },
    { customer_id: midlandsWater.id, name: "Barry Nixon", role_title: "Site Engineer", email: "b.nixon@midlandswater.demo", phone: "01743 555 0133" },
  ].map((c) => ({ ...c, org_id: org.id }));
  await supabase.from("contacts").insert(contacts);

  console.log("Creating enquiries & quotes...");
  const enquiryDefs = [
    { customer_id: severnTrent.id, job_type: "repair", description: "Submersible pump at Strensham losing suction, suspect worn impeller.", status: "converted" },
    { customer_id: acme.id, job_type: "fabrication", description: "Replacement guttering bracket set, fabricated to match existing drawing ACM-DWG-2291.", status: "quoted" },
    { customer_id: midlandsWater.id, job_type: "overhaul", description: "Gearbox on sludge mixer drive making grinding noise, requesting full overhaul.", status: "converted" },
    { customer_id: severnTrent.id, job_type: "overhaul", description: "Annual overhaul due on standby pump motor ahead of winter season.", status: "new" },
    { customer_id: acme.id, job_type: "repair", description: "Conveyor drive motor tripping on overload, intermittent fault.", status: "rejected" },
  ];
  const { data: enquiries } = await supabase.from("enquiries").insert(enquiryDefs.map((e) => ({ ...e, org_id: org.id }))).select("id, job_type, status");
  if (!enquiries) throw new Error("Failed to insert enquiries");

  const quoteDefs = [
    { enquiry_id: enquiries[0].id, amount: 1450, status: "approved", customer_po_number: "ST-PO-88214" },
    { enquiry_id: enquiries[1].id, amount: 950, status: "sent", customer_po_number: null },
    { enquiry_id: enquiries[2].id, amount: 3200, status: "approved", customer_po_number: "MWT-PO-55210" },
    { enquiry_id: enquiries[4].id, amount: 540, status: "rejected", customer_po_number: null },
  ];
  const { data: quotes } = await supabase.from("quotes").insert(quoteDefs.map((q) => ({ ...q, org_id: org.id }))).select("id, enquiry_id");
  if (!quotes) throw new Error("Failed to insert quotes");
  const quoteForEnquiry = (enquiryId: string) => quotes.find((q) => q.enquiry_id === enquiryId)?.id ?? null;

  console.log("Creating jobs with stage history, tasks, notes & parts...");

  type JobPlan = {
    ref: string;
    customerId: string;
    jobType: string;
    customFields: Record<string, string | number | boolean>;
    owner: string;
    dueOffsetDays: number;
    priority: string;
    value: number;
    description: string;
    quoteId?: string | null;
    history: { stage: string; daysAgo: number; note?: string }[];
    taskDoneCount: number; // how many of the current stage's default tasks are marked done
    notes: { body: string; daysAgo: number; visible: boolean; author: string }[];
    parts?: { description: string; expectedOffsetDays: number; received: boolean }[];
  };

  const jobPlans: JobPlan[] = [
    {
      ref: "NES-0001",
      customerId: severnTrent.id,
      jobType: "repair",
      customFields: { equipment_type: "Pump", serial_number: "SP77-5-2291", manufacturer: "Grundfos", condition_on_arrival: "Heavy corrosion on housing, impeller worn" },
      owner: dave.id,
      dueOffsetDays: -5,
      priority: "high",
      value: 1450,
      description: "Submersible pump losing suction, worn impeller suspected.",
      quoteId: quoteForEnquiry(enquiries[0].id),
      history: [{ stage: "received", daysAgo: 18 }],
      taskDoneCount: 1,
      notes: [
        { body: "Pump collected from Strensham site, logged into workshop.", daysAgo: 18, visible: true, author: dave.id },
        { body: "Awaiting inspection slot — workshop backlog from half-term.", daysAgo: 12, visible: false, author: sarah.id },
      ],
      parts: [{ description: "Replacement impeller (SP77 series)", expectedOffsetDays: -8, received: false }],
    },
    {
      ref: "NES-0002",
      customerId: acme.id,
      jobType: "repair",
      customFields: { equipment_type: "Motor", serial_number: "M3BP-100L-0472", manufacturer: "ABB", condition_on_arrival: "Overheating under load, bearing noise" },
      owner: sarah.id,
      dueOffsetDays: 9,
      priority: "normal",
      value: 620,
      description: "Conveyor drive motor overheating, bearing noise under load.",
      history: [{ stage: "received", daysAgo: 10 }, { stage: "inspection", daysAgo: 6 }],
      taskDoneCount: 1,
      notes: [{ body: "Strip-down shows DE bearing worn, ordering replacement set.", daysAgo: 5, visible: true, author: sarah.id }],
    },
    {
      ref: "NES-0003",
      customerId: midlandsWater.id,
      jobType: "overhaul",
      customFields: { equipment_type: "Gearbox", serial_number: "K97-DRV-1183", manufacturer: "SEW-Eurodrive", condition_on_arrival: "Grinding noise, output shaft bearing failure" },
      owner: dave.id,
      dueOffsetDays: 5,
      priority: "urgent",
      value: 3200,
      description: "Sludge mixer drive gearbox overhaul — bearing failure.",
      quoteId: quoteForEnquiry(enquiries[2].id),
      history: [
        { stage: "received", daysAgo: 15 },
        { stage: "inspection", daysAgo: 13 },
        { stage: "quote_approved", daysAgo: 10, note: "Customer PO confirmed, parts ordered" },
        { stage: "awaiting_parts", daysAgo: 7 },
      ],
      taskDoneCount: 0,
      notes: [
        { body: "Full strip-down confirms output shaft bearing seized. Housing otherwise sound.", daysAgo: 13, visible: false, author: dave.id },
        { body: "Supplier quoted 2 weeks on the bearing kit — chasing for an earlier slot.", daysAgo: 6, visible: true, author: sarah.id },
      ],
      parts: [
        { description: "Output shaft bearing kit", expectedOffsetDays: -4, received: false },
        { description: "Input shaft seal kit", expectedOffsetDays: 4, received: false },
      ],
    },
    {
      ref: "NES-0004",
      customerId: severnTrent.id,
      jobType: "overhaul",
      customFields: { equipment_type: "Pump", serial_number: "CR64-2-7701", manufacturer: "Grundfos", condition_on_arrival: "Routine annual overhaul, no faults reported" },
      owner: dave.id,
      dueOffsetDays: 17,
      priority: "normal",
      value: 1800,
      description: "Standby pump — scheduled annual overhaul.",
      history: [
        { stage: "received", daysAgo: 20 },
        { stage: "inspection", daysAgo: 17 },
        { stage: "quote_approved", daysAgo: 14 },
        { stage: "awaiting_parts", daysAgo: 10 },
        { stage: "in_work", daysAgo: 3 },
      ],
      taskDoneCount: 1,
      notes: [{ body: "Seal kit fitted, now running full rebuild of the wet end.", daysAgo: 2, visible: true, author: dave.id }],
      parts: [{ description: "Mechanical seal kit", expectedOffsetDays: -11, received: true }],
    },
    {
      ref: "NES-0005",
      customerId: acme.id,
      jobType: "fabrication",
      customFields: { drawing_reference: "ACM-DWG-2291", material_spec: "6mm mild steel plate", quantity: 4 },
      owner: sarah.id,
      dueOffsetDays: 12,
      priority: "normal",
      value: 950,
      description: "Replacement guttering bracket set to existing drawing.",
      history: [
        { stage: "enquiry_received", daysAgo: 12 },
        { stage: "drawing_approved", daysAgo: 9 },
        { stage: "materials_ordered", daysAgo: 6 },
        { stage: "in_fabrication", daysAgo: 2 },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Plate cut to size, moving to welding this week.", daysAgo: 1, visible: false, author: sarah.id }],
    },
    {
      ref: "NES-0006",
      customerId: midlandsWater.id,
      jobType: "repair",
      customFields: { equipment_type: "Fan", serial_number: "AF-630-3302", manufacturer: "Woods", condition_on_arrival: "Bearing failure, excessive vibration" },
      owner: dave.id,
      dueOffsetDays: 2,
      priority: "normal",
      value: 540,
      description: "Extraction fan bearing replacement.",
      history: [
        { stage: "received", daysAgo: 25 },
        { stage: "inspection", daysAgo: 21 },
        { stage: "quote_approved", daysAgo: 18 },
        { stage: "awaiting_parts", daysAgo: 14 },
        { stage: "in_work", daysAgo: 9 },
        { stage: "testing", daysAgo: 4 },
        { stage: "qa_sign_off", daysAgo: 1 },
      ],
      taskDoneCount: 1,
      notes: [{ body: "Bearings replaced and balanced, ran 2hr test with no vibration. Ready for QA sign-off.", daysAgo: 1, visible: true, author: dave.id }],
    },
    {
      ref: "NES-0007",
      customerId: severnTrent.id,
      jobType: "overhaul",
      customFields: { equipment_type: "Motor", serial_number: "BA180L-9042", manufacturer: "Brook Crompton", condition_on_arrival: "Winding failure, full rewind required" },
      owner: sarah.id,
      dueOffsetDays: 0,
      priority: "normal",
      value: 1100,
      description: "Motor rewind following winding failure.",
      history: [
        { stage: "received", daysAgo: 30 },
        { stage: "inspection", daysAgo: 27 },
        { stage: "quote_approved", daysAgo: 24 },
        { stage: "awaiting_parts", daysAgo: 20 },
        { stage: "in_work", daysAgo: 12 },
        { stage: "testing", daysAgo: 5 },
        { stage: "qa_sign_off", daysAgo: 3 },
        { stage: "ready_to_dispatch", daysAgo: 2 },
        { stage: "dispatched", daysAgo: 1, note: "Collected by customer's own transport" },
      ],
      taskDoneCount: 2,
      notes: [{ body: "Rewind tested to spec, signed off and collected by site transport.", daysAgo: 1, visible: true, author: sarah.id }],
    },
    {
      ref: "NES-0008",
      customerId: acme.id,
      jobType: "repair",
      customFields: { equipment_type: "Pump", serial_number: "CRN-32-5519", manufacturer: "Grundfos", condition_on_arrival: "Mechanical seal leaking" },
      owner: dave.id,
      dueOffsetDays: -5,
      priority: "low",
      value: 480,
      description: "Mechanical seal replacement on process pump.",
      history: [
        { stage: "received", daysAgo: 35 },
        { stage: "inspection", daysAgo: 32 },
        { stage: "quote_approved", daysAgo: 29 },
        { stage: "awaiting_parts", daysAgo: 25 },
        { stage: "in_work", daysAgo: 18 },
        { stage: "testing", daysAgo: 10 },
        { stage: "qa_sign_off", daysAgo: 6 },
        { stage: "ready_to_dispatch", daysAgo: 3 },
        { stage: "dispatched", daysAgo: 2 },
        { stage: "invoiced", daysAgo: 1, note: "Invoice INV-2291 raised" },
      ],
      taskDoneCount: 2,
      notes: [{ body: "Job complete and invoiced. Customer confirmed pump running well.", daysAgo: 1, visible: true, author: dave.id }],
    },
    // Completed, on-time jobs so the dashboard's on-time completion figure looks realistic.
    {
      ref: "NES-0009",
      customerId: severnTrent.id,
      jobType: "repair",
      customFields: { equipment_type: "Motor", serial_number: "WEG-W22-4471", manufacturer: "WEG", condition_on_arrival: "Noisy non-drive-end bearing" },
      owner: dave.id,
      dueOffsetDays: -2,
      priority: "high",
      value: 720,
      description: "Pump motor bearing replacement.",
      history: [
        { stage: "received", daysAgo: 18 },
        { stage: "inspection", daysAgo: 16 },
        { stage: "quote_approved", daysAgo: 15 },
        { stage: "awaiting_parts", daysAgo: 13 },
        { stage: "in_work", daysAgo: 12 },
        { stage: "testing", daysAgo: 10 },
        { stage: "qa_sign_off", daysAgo: 9 },
        { stage: "ready_to_dispatch", daysAgo: 7 },
        { stage: "dispatched", daysAgo: 6 },
        { stage: "invoiced", daysAgo: 4, note: "Invoice INV-2284 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Bearings replaced, motor run-tested and returned to site.", daysAgo: 4, visible: true, author: dave.id }],
    },
    {
      ref: "NES-0010",
      customerId: midlandsWater.id,
      jobType: "overhaul",
      customFields: { equipment_type: "Gearbox", serial_number: "FL-K87-1190", manufacturer: "Flender", condition_on_arrival: "Oil contaminated, gear teeth pitting" },
      owner: sarah.id,
      dueOffsetDays: -6,
      priority: "normal",
      value: 2650,
      description: "Aerator drive gearbox full overhaul.",
      history: [
        { stage: "received", daysAgo: 38 },
        { stage: "inspection", daysAgo: 35 },
        { stage: "quote_approved", daysAgo: 31 },
        { stage: "awaiting_parts", daysAgo: 28 },
        { stage: "in_work", daysAgo: 25 },
        { stage: "testing", daysAgo: 21 },
        { stage: "qa_sign_off", daysAgo: 18 },
        { stage: "ready_to_dispatch", daysAgo: 15 },
        { stage: "dispatched", daysAgo: 11 },
        { stage: "invoiced", daysAgo: 8, note: "Invoice INV-2279 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Overhaul complete, new gear set fitted and load tested.", daysAgo: 8, visible: true, author: sarah.id }],
    },
    {
      ref: "NES-0011",
      customerId: acme.id,
      jobType: "fabrication",
      customFields: { drawing_reference: "ACM-DWG-2240", material_spec: "2mm 304 stainless", quantity: 6 },
      owner: dave.id,
      dueOffsetDays: -9,
      priority: "normal",
      value: 1180,
      description: "Stainless steel guard covers for conveyor line.",
      history: [
        { stage: "enquiry_received", daysAgo: 31 },
        { stage: "drawing_approved", daysAgo: 28 },
        { stage: "materials_ordered", daysAgo: 26 },
        { stage: "in_fabrication", daysAgo: 24 },
        { stage: "welding_assembly", daysAgo: 21 },
        { stage: "qa_inspection", daysAgo: 18 },
        { stage: "ready_to_dispatch", daysAgo: 16 },
        { stage: "dispatched", daysAgo: 14 },
        { stage: "invoiced", daysAgo: 11, note: "Invoice INV-2271 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Guards fitted on site by customer, all six signed off.", daysAgo: 11, visible: true, author: dave.id }],
    },
    {
      ref: "NES-0012",
      customerId: midlandsWater.id,
      jobType: "repair",
      customFields: { equipment_type: "Fan", serial_number: "ZA-FN063-882", manufacturer: "Ziehl-Abegg", condition_on_arrival: "Vibration at full speed" },
      owner: dave.id,
      dueOffsetDays: -12,
      priority: "normal",
      value: 390,
      description: "Odour control fan impeller rebalance.",
      history: [
        { stage: "received", daysAgo: 27 },
        { stage: "inspection", daysAgo: 26 },
        { stage: "quote_approved", daysAgo: 24 },
        { stage: "awaiting_parts", daysAgo: 23 },
        { stage: "in_work", daysAgo: 22 },
        { stage: "testing", daysAgo: 20 },
        { stage: "qa_sign_off", daysAgo: 19 },
        { stage: "ready_to_dispatch", daysAgo: 18 },
        { stage: "dispatched", daysAgo: 16 },
        { stage: "invoiced", daysAgo: 15, note: "Invoice INV-2266 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Impeller rebalanced, vibration now within spec.", daysAgo: 15, visible: true, author: dave.id }],
    },
    {
      ref: "NES-0013",
      customerId: severnTrent.id,
      jobType: "overhaul",
      customFields: { equipment_type: "Pump", serial_number: "KSB-UPA-3302", manufacturer: "KSB", condition_on_arrival: "Reduced flow, worn wear rings" },
      owner: sarah.id,
      dueOffsetDays: -16,
      priority: "high",
      value: 2100,
      description: "Borehole pump refurbishment.",
      history: [
        { stage: "received", daysAgo: 51 },
        { stage: "inspection", daysAgo: 47 },
        { stage: "quote_approved", daysAgo: 44 },
        { stage: "awaiting_parts", daysAgo: 40 },
        { stage: "in_work", daysAgo: 37 },
        { stage: "testing", daysAgo: 33 },
        { stage: "qa_sign_off", daysAgo: 30 },
        { stage: "ready_to_dispatch", daysAgo: 26 },
        { stage: "dispatched", daysAgo: 23 },
        { stage: "invoiced", daysAgo: 19, note: "Invoice INV-2258 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Refurbished to as-new, flow test passed at 98% of rated.", daysAgo: 19, visible: true, author: sarah.id }],
    },
    {
      ref: "NES-0014",
      customerId: acme.id,
      jobType: "repair",
      customFields: { equipment_type: "Motor", serial_number: "ABB-M3BP-7716", manufacturer: "ABB", condition_on_arrival: "Burnt winding smell, tripping" },
      owner: dave.id,
      dueOffsetDays: -20,
      priority: "urgent",
      value: 860,
      description: "Hydraulic press motor rewind.",
      history: [
        { stage: "received", daysAgo: 42 },
        { stage: "inspection", daysAgo: 40 },
        { stage: "quote_approved", daysAgo: 38 },
        { stage: "awaiting_parts", daysAgo: 36 },
        { stage: "in_work", daysAgo: 34 },
        { stage: "testing", daysAgo: 32 },
        { stage: "qa_sign_off", daysAgo: 30 },
        { stage: "ready_to_dispatch", daysAgo: 28 },
        { stage: "dispatched", daysAgo: 26 },
        { stage: "invoiced", daysAgo: 24, note: "Invoice INV-2249 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "Rewound and tested, press back in production.", daysAgo: 24, visible: true, author: dave.id }],
    },
    {
      ref: "NES-0015",
      customerId: midlandsWater.id,
      jobType: "fabrication",
      customFields: { drawing_reference: "MWT-DWG-0418", material_spec: "Galvanised 48mm tube", quantity: 12 },
      owner: sarah.id,
      dueOffsetDays: -25,
      priority: "normal",
      value: 1540,
      description: "Access platform handrail sections.",
      history: [
        { stage: "enquiry_received", daysAgo: 50 },
        { stage: "drawing_approved", daysAgo: 47 },
        { stage: "materials_ordered", daysAgo: 44 },
        { stage: "in_fabrication", daysAgo: 42 },
        { stage: "welding_assembly", daysAgo: 39 },
        { stage: "qa_inspection", daysAgo: 36 },
        { stage: "ready_to_dispatch", daysAgo: 34 },
        { stage: "dispatched", daysAgo: 31 },
        { stage: "invoiced", daysAgo: 28, note: "Invoice INV-2240 raised" },
      ],
      taskDoneCount: 0,
      notes: [{ body: "All 12 sections delivered and installed.", daysAgo: 28, visible: true, author: sarah.id }],
    },
  ];

  for (const plan of jobPlans) {
    const currentStage = plan.history[plan.history.length - 1].stage;

    const { data: job, error: jobError } = await supabase
      .from("jobs")
      .insert({
        org_id: org.id,
        customer_id: plan.customerId,
        quote_id: plan.quoteId ?? null,
        reference_number: plan.ref,
        job_type: plan.jobType,
        description: plan.description,
        stage: currentStage,
        owner_id: plan.owner,
        due_date: daysFromNow(plan.dueOffsetDays),
        priority: plan.priority,
        value: plan.value,
        custom_fields: plan.customFields,
        created_at: timestampDaysAgo(plan.history[0].daysAgo),
        updated_at: timestampDaysAgo(plan.history[plan.history.length - 1].daysAgo),
      })
      .select("id")
      .single();
    if (jobError || !job) throw jobError ?? new Error("job insert failed");

    // Stage history
    let fromStage: string | null = null;
    const historyRows = plan.history.map((h) => {
      const row = { job_id: job.id, from_stage: fromStage, to_stage: h.stage, changed_by: plan.owner, note: h.note ?? null, changed_at: timestampDaysAgo(h.daysAgo) };
      fromStage = h.stage;
      return row;
    });
    await supabase.from("job_stage_history").insert(historyRows);

    // Tasks for the current stage only (matches what the app itself seeds on a stage change)
    const taskTitles = defaultTasksFor(plan.jobType, currentStage);
    if (taskTitles.length > 0) {
      const taskRows = taskTitles.map((title, i) => ({
        job_id: job.id,
        stage: currentStage,
        title,
        is_done: i < plan.taskDoneCount,
        done_by: i < plan.taskDoneCount ? plan.owner : null,
        done_at: i < plan.taskDoneCount ? timestampDaysAgo(plan.history[plan.history.length - 1].daysAgo) : null,
      }));
      await supabase.from("job_tasks").insert(taskRows);
    }

    // Notes
    if (plan.notes.length > 0) {
      await supabase.from("job_notes").insert(
        plan.notes.map((n) => ({ job_id: job.id, author_id: n.author, body: n.body, visible_to_customer: n.visible, created_at: timestampDaysAgo(n.daysAgo) }))
      );
    }

    // Parts awaited
    if (plan.parts && plan.parts.length > 0) {
      await supabase.from("parts_awaited").insert(
        plan.parts.map((p) => ({ job_id: job.id, description: p.description, expected_date: daysFromNow(p.expectedOffsetDays), received: p.received }))
      );
    }

    console.log(`  ${plan.ref} created at stage "${currentStage}"`);
  }

  console.log("\nDone. Seeded 9 sites, 9 contacts, 5 enquiries, 4 quotes, 15 jobs (with history/tasks/notes/parts).");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Rich demo seed failed:", err);
    process.exit(1);
  });
