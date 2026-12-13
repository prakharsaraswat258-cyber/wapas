// Demo data for the CP7 showcase and live demo. NOT research or usage data.
// Usage: npm run demo:seed -- --yes   (re-run it on the morning of the demo)
//
// Clears earlier demo data first, then plays the app's real flows as demo
// accounts (create_found_post, submit_claim, approve_claim, chat messages,
// mark_returned, confirm_return, send_thank_you, save_lost_report), and finally
// moves the timestamps back so the posts look added over the last days.
// Everything is relative to the moment the script runs:
//   * open found posts: created 3 hours to 6 days ago, so they stay in the
//     7-day home feed (RECENT_FEED_DAYS in lib/rules/time.ts);
//   * the three owner-confirmed returns: 8 to 12 days ago (off the feed, as returned
//     posts are anyway).
// Every row belongs to a demo account (see scripts/lib/demo.ts); npm run demo:clear
// removes it all. Demo posts never get a posting time (seconds_to_post stays null),
// so no "Posted in N seconds" number is invented.
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";
import { loadEnvFiles, requireEnv } from "./lib/env";
import { adminClient, clearDemo, demoTarget, DEMO_FLAG, type Admin } from "./lib/demo";
import { fetchWithRetry } from "./lib/seed-sample";

loadEnvFiles([".env.local"]);

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN = 60 * 1000;

type Client = SupabaseClient<Database>;
type Person = { key: string; email: string; firstName: string; id: string; client: Client };

const PEOPLE = [
  { key: "finder1", email: "demo-finder-1@example.test", firstName: "Demo Finder 1", returners: true },
  { key: "finder2", email: "demo-finder-2@example.test", firstName: "Demo Finder 2", returners: true },
  { key: "finder3", email: "demo-finder-3@example.test", firstName: "Demo Finder 3", returners: true },
  { key: "owner1", email: "demo-owner-1@example.test", firstName: "Demo Owner 1", returners: false },
  { key: "owner2", email: "demo-owner-2@example.test", firstName: "Demo Owner 2", returners: false },
  { key: "owner3", email: "demo-owner-3@example.test", firstName: "Demo Owner 3", returners: false },
  { key: "owner4", email: "demo-owner-4@example.test", firstName: "Demo Owner 4", returners: false },
] as const;

type Claim =
  | { kind: "pending"; owner: string; answer: string; note: string; afterHours: number }
  | { kind: "approved"; owner: string; answer: string; note: string; afterHours: number; chat: [string, string][] }
  | {
      kind: "returned";
      owner: string;
      answer: string;
      note: string;
      afterHours: number;
      chat: [string, string][];
      returnedAfterHours: number;
      thanks: string;
    };

type DemoPost = {
  key: string;
  finder: string;
  category: string;
  block: string; // block slug (the app's real block list)
  spot: string;
  status: "with_finder" | "at_desk";
  desk?: string; // desk name, for at_desk
  question?: string;
  answer?: string;
  idInitial?: string;
  photo: string; // demo-photos/<photo>.jpg
  hoursAgo: number;
  claim?: Claim;
};

// The app's blocks are Block 32 to 36, Library and Hostel BH-1, so places from the
// suggested list that aren't blocks in the app use the nearest listed block.
const POSTS: DemoPost[] = [
  { key: "steel-bottle", finder: "finder1", category: "water-bottle", block: "block-34", spot: "Room 304, back row", status: "with_finder",
    question: "What sticker is on it?", answer: "A green leaf", photo: "steel-bottle", hoursAgo: 3 },
  { key: "earbuds", finder: "finder2", category: "earphones", block: "library", spot: "Reading hall, 2nd floor", status: "with_finder",
    question: "What brand?", answer: "boAt", photo: "earbuds-case", hoursAgo: 22,
    claim: { kind: "approved", owner: "owner1", answer: "boAt, white case", note: "Lost it yesterday afternoon in the reading hall.", afterHours: 3,
      chat: [
        ["owner1", "Hi! I think that's my earbuds case. I sat in the reading hall yesterday."],
        ["finder2", "Hi, it's with me. I'm at the Library till 5 pm, by the issue counter."],
        ["owner1", "Great, I can come at 4:30. Thank you!"],
      ] } },
  { key: "keys", finder: "finder1", category: "wallet-keys", block: "bh-1", spot: "Ground floor common room", status: "with_finder",
    question: "How many keys?", answer: "3 keys", photo: "keys-lanyard", hoursAgo: 44,
    claim: { kind: "pending", owner: "owner2", answer: "Three keys, one is brass", note: "Red lanyard, I lost it near the common room.", afterHours: 20 } },
  { key: "id-card", finder: "finder3", category: "id-card", block: "block-35", spot: "Stairs near the lift", status: "with_finder",
    idInitial: "R", photo: "id-card", hoursAgo: 30 },
  { key: "hoodie", finder: "finder2", category: "umbrella-clothing", block: "block-33", spot: "Room 210", status: "with_finder",
    question: "What is written on the back?", answer: "Robotics club", photo: "hoodie-grey", hoursAgo: 9 },
  { key: "calculator", finder: "finder3", category: "other", block: "block-32", spot: "Exam hall, row C", status: "at_desk",
    desk: "Block 32 front counter", question: "What name is scratched on the back?", answer: "AK", photo: "calculator", hoursAgo: 62 },
  { key: "spectacles", finder: "finder2", category: "other", block: "block-35", spot: "Stairs, 1st floor landing", status: "with_finder",
    question: "Colour of the frame?", answer: "Black", photo: "spectacles-case", hoursAgo: 96 },
  { key: "umbrella", finder: "finder1", category: "umbrella-clothing", block: "block-36", spot: "Seminar hall entrance", status: "with_finder",
    question: "Any mark on the handle?", answer: "A small cut near the top", photo: "umbrella-black", hoursAgo: 132 },
  // Returned: owner-confirmed, with a thank-you. Off the feed like any returned post.
  { key: "sipper", finder: "finder1", category: "water-bottle", block: "block-34", spot: "Room 112", status: "with_finder",
    question: "What colour is the lid?", answer: "White", photo: "sipper-pink", hoursAgo: 24 * 10,
    claim: { kind: "returned", owner: "owner1", answer: "White lid with a straw", note: "", afterHours: 4, returnedAfterHours: 26,
      chat: [["finder1", "Hi, I can hand it over at Block 34 at 1 pm."], ["owner1", "Perfect, see you there."]],
      thanks: "Thank you so much for posting it!" } },
  { key: "earphones", finder: "finder2", category: "earphones", block: "library", spot: "Computer section", status: "with_finder",
    question: "Anything stuck on the case?", answer: "No case, a knot near the jack", photo: "earphones-wired", hoursAgo: 24 * 12,
    claim: { kind: "returned", owner: "owner2", answer: "No case, there's a knot near the jack", note: "", afterHours: 6, returnedAfterHours: 30,
      chat: [["finder2", "Hi, I'm at the Library entrance at 11."], ["owner2", "On my way, thanks!"]],
      thanks: "Thanks a lot, I use these every day." } },
  { key: "id-card-returned", finder: "finder1", category: "id-card", block: "block-32", spot: "Near the entrance gate", status: "with_finder",
    idInitial: "S", photo: "id-card", hoursAgo: 24 * 13,
    claim: { kind: "returned", owner: "owner3", answer: "It's my card, the initial is S", note: "", afterHours: 2, returnedAfterHours: 20,
      chat: [["finder1", "Hi, your card is with me. Block 32 at 10 am?"], ["owner3", "Yes please, thank you!"]],
      thanks: "You saved me a lot of trouble. Thank you!" } },
];

// Private lost reports, as owners save them on "Lost something?".
const LOST = [
  { owner: "owner4", category: "laptop-charger", blocks: ["block-36"], daysAgo: 2, description: "65 W laptop charger, black, left in the lab" },
  { owner: "owner3", category: "other", blocks: ["block-35"], daysAgo: 1, description: "Analog watch with a black strap" },
  { owner: "owner2", category: "phone", blocks: ["bh-1"], daysAgo: 0, description: "Phone in a black case, near the hostel mess" },
  { owner: "owner1", category: "wallet-keys", blocks: ["block-32"], daysAgo: 3, description: "Brown wallet" },
];

const kolkataDay = (d: Date) => new Date(d.getTime() + 330 * MIN).toISOString().slice(0, 10);
const iso = (ms: number) => new Date(ms).toISOString();

function must<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data as T;
}

async function makePerson(admin: Admin, p: (typeof PEOPLE)[number]): Promise<Person> {
  const created = await admin.auth.admin.createUser({
    email: p.email,
    email_confirm: true,
    app_metadata: { [DEMO_FLAG]: true },
    user_metadata: { first_name: p.firstName },
  });
  if (created.error) throw new Error(`create ${p.email}: ${created.error.message}`);
  const id = created.data.user.id;
  // Finished profile; alerts off so nothing is ever pushed or emailed to a demo address.
  must(
    await admin
      .from("profiles")
      .update({ first_name: p.firstName, age_ok_at: new Date().toISOString(), email_on: false, push_on: false, on_returners_list: p.returners })
      .eq("id", id),
    `profile ${p.key}`,
  );
  // Sign in with a code from the admin API: no email is sent.
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email: p.email });
  if (link.error) throw new Error(`code for ${p.key}: ${link.error.message}`);
  const client = createClient<Database>(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithRetry },
  });
  const signed = await client.auth.verifyOtp({ email: p.email, token: link.data.properties.email_otp, type: "email" });
  if (signed.error) throw new Error(`sign in ${p.key}: ${signed.error.message}`);
  return { key: p.key, email: p.email, firstName: p.firstName, id, client };
}

function photoFile(name: string, thumb: boolean) {
  const own = `demo-photos/${name}${thumb ? "-thumb" : ""}.jpg`;
  if (existsSync(own)) return readFileSync(own);
  if (thumb && existsSync(`demo-photos/${name}.jpg`)) return readFileSync(`demo-photos/${name}.jpg`);
  throw new Error(`Missing ${own}. Run npm run demo:photos first, or drop your own photo there.`);
}

async function main() {
  const { url } = demoTarget("Seeding demo data");
  const admin = adminClient(url);
  const start = Date.now();

  const cleared = await clearDemo(admin);
  if (cleared.users > 0) console.log(`Cleared earlier demo data (${cleared.users} accounts, ${cleared.posts} posts).`);

  // Reference data: the app's real blocks, categories and desks.
  const blocks = must(await admin.from("blocks").select("id, slug").eq("active", true), "blocks");
  const blockId = new Map(blocks.map((b) => [b.slug, b.id]));
  const categories = must(await admin.from("categories").select("id, slug"), "categories");
  const categoryId = new Map(categories.map((c) => [c.slug, c.id]));
  const desks = must(await admin.from("desks").select("id, name").eq("active", true).not("permission_noted_on", "is", null), "desks");
  for (const p of POSTS) {
    if (!blockId.has(p.block)) throw new Error(`The app has no active block "${p.block}".`);
    if (!categoryId.has(p.category)) throw new Error(`The app has no category "${p.category}".`);
    if (p.desk && !desks.some((d) => d.name === p.desk)) throw new Error(`The app has no listed desk "${p.desk}".`);
  }

  // Never alert a real person: a new found post alerts owners of open lost reports
  // in the same category. Skip any demo post whose category a real owner is looking for.
  const people = new Map<string, Person>();
  for (const p of PEOPLE) people.set(p.key, await makePerson(admin, p));
  const demoIds = [...people.values()].map((p) => p.id);
  const realOpen = must(
    await admin
      .from("lost_reports")
      .select("category_id, owner_id")
      .eq("status", "open")
      .gt("expires_at", new Date().toISOString()),
    "open lost reports",
  ).filter((r) => !demoIds.includes(r.owner_id));
  const busyCategories = new Set(realOpen.map((r) => r.category_id));

  const made: { post: DemoPost; id: string; shortId: string; claimId?: string }[] = [];
  for (const post of POSTS) {
    if (busyCategories.has(categoryId.get(post.category)!)) {
      console.warn(`Skipped "${post.key}": a real person has an open lost report in that category, and posting would alert them.`);
      continue;
    }
    const finder = people.get(post.finder)!;
    const id = randomUUID();
    const bucket = post.category === "id-card" ? "found-photos-private" : "found-photos";
    for (const thumb of [false, true]) {
      const path = `${finder.id}/${id}${thumb ? "-thumb" : ""}.jpg`;
      must(await admin.storage.from(bucket).upload(path, photoFile(post.photo, thumb), { contentType: "image/jpeg", upsert: true }), `photo ${post.key}`);
    }
    const desk = post.desk ? desks.find((d) => d.name === post.desk)!.id : null;
    const rows = must(
      await finder.client.rpc("create_found_post", {
        p_id: id,
        p_category_id: categoryId.get(post.category)!,
        p_block_id: blockId.get(post.block)!,
        p_room_spot: post.spot,
        p_status: post.status,
        p_desk_id: desk as string,
        p_hidden_question: (post.question ?? null) as string,
        p_answer: (post.answer ?? null) as string,
        p_id_initial: (post.idInitial ?? null) as string,
        p_seconds_to_post: 0, // replaced by null below: demo posts have no posting time
      }),
      `post ${post.key}`,
    );
    made.push({ post, id, shortId: rows[0].post_short_id });
  }

  // Claims, approvals, chats and returns, through the same functions the app calls.
  for (const m of made) {
    const c = m.post.claim;
    if (!c) continue;
    const owner = people.get(c.owner)!;
    const finder = people.get(m.post.finder)!;
    const claim = must(await owner.client.rpc("submit_claim", { p_short_id: m.shortId, p_answer: c.answer, p_note: c.note }), `claim ${m.post.key}`)[0];
    if (!claim?.claim_id) throw new Error(`claim ${m.post.key}: ${claim?.outcome ?? "no claim made"}`);
    m.claimId = claim.claim_id;
    if (c.kind === "pending") continue;
    must(await finder.client.rpc("approve_claim", { p_claim_id: claim.claim_id }), `approve ${m.post.key}`);
    for (const [who, body] of c.chat) {
      must(await people.get(who)!.client.from("messages").insert({ claim_id: claim.claim_id, body }), `message ${m.post.key}`);
    }
    if (c.kind !== "returned") continue;
    must(await finder.client.rpc("mark_returned", { p_claim_id: claim.claim_id }), `mark returned ${m.post.key}`);
    must(await owner.client.rpc("confirm_return", { p_claim_id: claim.claim_id }), `confirm return ${m.post.key}`);
    must(await owner.client.rpc("send_thank_you", { p_claim_id: claim.claim_id, p_text: c.thanks }), `thank you ${m.post.key}`);
  }

  // Move every timestamp back to the story's times (relative to now).
  const now = Date.now();
  for (const m of made) {
    const created = now - m.post.hoursAgo * HOUR;
    must(
      await admin
        .from("found_posts")
        .update({
          created_at: iso(created),
          found_at: iso(created - 12 * MIN),
          closes_at: iso(created + 60 * DAY),
          seconds_to_post: null,
          last_nudged_at: null,
        })
        .eq("id", m.id),
      `dates ${m.post.key}`,
    );
    const c = m.post.claim;
    if (!c || !m.claimId) continue;
    const claimedAt = created + c.afterHours * HOUR;
    const decidedAt = claimedAt + 50 * MIN;
    must(
      await admin
        .from("claims")
        .update(
          c.kind === "pending"
            ? { created_at: iso(claimedAt) }
            : { created_at: iso(claimedAt), decided_at: iso(decidedAt), approved_at: iso(decidedAt) },
        )
        .eq("id", m.claimId),
      `claim dates ${m.post.key}`,
    );
    if (c.kind === "pending") continue;
    const messages = must(await admin.from("messages").select("id").eq("claim_id", m.claimId).order("created_at"), "messages");
    for (const [i, msg] of messages.entries()) {
      must(await admin.from("messages").update({ created_at: iso(decidedAt + (i + 1) * 7 * MIN) }).eq("id", msg.id), "message dates");
    }
    if (c.kind !== "returned") continue;
    const returnedAt = created + c.returnedAfterHours * HOUR;
    must(
      await admin
        .from("returns")
        .update({ marked_at: iso(returnedAt), owner_confirmed_at: iso(returnedAt + 20 * MIN) })
        .eq("claim_id", m.claimId),
      `return dates ${m.post.key}`,
    );
  }
  // Badges carry the time of the return that earned them.
  for (const key of ["finder1", "finder2", "finder3"]) {
    const finder = people.get(key)!;
    const first = must(
      await admin.from("returns").select("owner_confirmed_at").eq("finder_id", finder.id).order("owner_confirmed_at").limit(1),
      "first return",
    )[0];
    if (first?.owner_confirmed_at) {
      must(await admin.from("badges").update({ earned_at: first.owner_confirmed_at }).eq("person_id", finder.id), "badge dates");
    }
  }
  // No founder emails about demo posts.
  must(
    await admin
      .from("founder_alerts")
      .update({ emailed_at: new Date().toISOString(), resolved_at: new Date().toISOString() })
      .in("found_post_id", made.map((m) => m.id)),
    "founder alerts",
  );

  // Private lost reports, saved after the posts' times moved back, so they don't
  // match today's dates by accident.
  for (const l of LOST) {
    const owner = people.get(l.owner)!;
    const day = kolkataDay(new Date(now - l.daysAgo * DAY));
    must(
      await owner.client.rpc("save_lost_report", {
        p_block_ids: l.blocks.map((b) => blockId.get(b)!),
        p_category_id: categoryId.get(l.category)!,
        p_description: l.description,
        p_lost_from: day,
        p_lost_to: day,
      }),
      `lost report ${l.description}`,
    );
  }
  const reports = must(await admin.from("lost_reports").select("id, description").in("owner_id", demoIds), "lost reports");
  for (const [i, r] of reports.entries()) {
    const l = LOST.find((x) => x.description === r.description);
    if (!l) continue;
    must(await admin.from("lost_reports").update({ created_at: iso(now - l.daysAgo * DAY + (i + 1) * HOUR) }).eq("id", r.id), "report dates");
  }

  for (const person of people.values()) await person.client.auth.signOut();

  console.log(`Seeded ${made.length} demo found posts, ${made.filter((m) => m.post.claim).length} claims, ` +
    `${made.filter((m) => m.post.claim?.kind === "returned").length} owner-confirmed returns and ${LOST.length} private lost reports ` +
    `for ${people.size} demo accounts in ${Math.round((Date.now() - start) / 1000)} s.`);
  console.log("Item links:");
  for (const m of made) console.log(`  ${m.post.key.padEnd(18)} /item/${m.shortId}${m.claimId ? `   claim ${m.claimId}` : ""}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  console.error("Stopped part-way. Run npm run demo:clear -- --yes to remove what was added.");
  process.exit(1);
});
