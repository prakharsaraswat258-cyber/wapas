// Loads sample data into the dev project (npm run seed:dev). Refuses to run
// unless NEXT_PUBLIC_SUPABASE_URL's host contains SEED_ALLOWED_PROJECT_REF.
import { loadEnvFiles } from "./lib/env";
import { createSeedClient, seedSampleData } from "./lib/seed-sample";

loadEnvFiles([".env.local"]);

seedSampleData(createSeedClient())
  .then(({ blocks, desks, posts }) => {
    console.log(`Seeded ${blocks} blocks, ${desks} desks and ${posts} found posts (all is_sample).`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
