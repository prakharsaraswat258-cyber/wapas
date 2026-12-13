// Removes every demo row added by seed-demo, and nothing else (see scripts/lib/demo.ts).
// Usage: npm run demo:clear -- --yes
import { loadEnvFiles } from "./lib/env";
import { adminClient, clearDemo, demoTarget } from "./lib/demo";

loadEnvFiles([".env.local"]);
const { url } = demoTarget("Clearing demo data");

clearDemo(adminClient(url))
  .then((n) => {
    console.log(`Removed ${n.users} demo accounts, ${n.posts} demo posts, ${n.returns} demo returns and ${n.photos} demo photos.`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
