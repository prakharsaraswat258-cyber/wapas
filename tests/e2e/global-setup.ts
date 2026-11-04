// Seeds the dev project before the end-to-end run, with the same function as
// `npm run seed:dev`. Uses .env.local first: the dev server reads that file, so
// the tests must seed the same project the app shows.
import { loadEnvFiles } from '../../scripts/lib/env'
import { createSeedClient, seedSampleData } from '../../scripts/lib/seed-sample'

export default async function globalSetup() {
  loadEnvFiles(['.env.local', '.env.test'])
  await seedSampleData(createSeedClient())
}
