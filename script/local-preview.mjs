// Owner testing uses disposable data and never loads .env or starts the mail scheduler.
for (const key of ['DATABASE_URL', 'POSTGRES_URL', 'NEON_DATABASE_URL', 'POSTGRES_PRISMA_URL', 'RESEND_API_KEY', 'ADMIN_PASSWORD', 'CRON_SECRET', 'VERCEL', 'SEED_DEMO_DATA', 'APP_ORIGIN', 'TRUST_PROXY', 'SESSION_SECRET']) delete process.env[key];
process.env.NODE_ENV = 'development';

const { default: express } = await import('express');
const { createServer } = await import('node:http');
const { readFile } = await import('node:fs/promises');
const { setupSecurity, hashPassword } = await import('../server/security.ts');
const { setupRequestBodyParsers } = await import('../server/request-body.ts');
const { storage, MemStorage } = await import('../server/storage.ts');
const { parseLeaderboard, planLeaderboardImport } = await import('../server/leaderboard.ts');
const { saveCustomEvent } = await import('../server/custom-events.ts');
const { customEventInputSchema, bucharestDateTimeInput, bucharestInputToISO } = await import('../shared/custom-events.ts');
const { registerRoutes } = await import('../server/routes.ts');
const { setupVite } = await import('../server/vite.ts');

if (!(storage instanceof MemStorage)) throw new Error('Local preview requires in-memory storage');
await storage.setAdminPasswordHash(await hashPassword('local-trivia-admin'));
const sample = await readFile(new URL('../tests/fixtures/leaderboard-example.xlsx', import.meta.url));
const plan = await planLeaderboardImport(storage, await parseLeaderboard(sample), 2026, 1);
for (const identity of plan.changed) await storage.saveLeaderboardIdentity(identity);
await storage.saveLeaderboardSeason(plan.season);

const sampleDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
const eventDate = bucharestInputToISO(`${bucharestDateTimeInput(sampleDate).slice(0, 10)}T19:30`);
await saveCustomEvent(storage, customEventInputSchema.parse({
  name: 'Hermes — exemplu local', slug: 'hermes',
  title: 'Hermes — Quiz special',
  subtitle: 'O seară de trivia pentru prieteni și colegi.',
  eventDate, maxTeams: 3, isPublished: true,
}));

const app = express();
setupSecurity(app);
setupRequestBodyParsers(app);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: 'memory', preview: true }));
const server = createServer(app);
// This loopback-only process owns the simulated clock and a fresh, disposable database.
// Production calls registerRoutes without an override and always uses the database clock.
async function openLocalChristmas() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { Christmas } = await import('../server/christmas.ts');
  const { opens } = await import('../shared/christmas.ts');
  const pg = new PGlite();
  await pg.exec(await readFile(new URL('../migrations/0001_christmas_2026.sql', import.meta.url), 'utf8'));
  let offset = opens - 60_000 - Date.now();
  const campaign = new Christmas(fn => pg.transaction(fn), () => Date.now() + offset);
  await campaign.change({ action: 'enable', revision: 0, reference: '1000', confirmed: true });
  offset = opens + 10 * 60_000 - Date.now();
  return campaign;
}

const campaign = process.argv.includes('--christmas') ? await openLocalChristmas() : undefined;
await registerRoutes(server, app, campaign);
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.status ? error.message : 'Internal Server Error' }));
await setupVite(server, app);
const port = Number(process.env.PORT || 3333);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local preview port');
server.listen(port, '127.0.0.1', () => {
  if (campaign) console.log('Christmas simulation open at 18:00 Bucharest time. Only fictional data should be used.');
  console.log(`Local preview: http://localhost:${port}`);
  console.log(`Admin: http://localhost:${port}/admin — password: local-trivia-admin`);
  console.log(`Sample custom event: http://localhost:${port}/hermes — fixed capacity: 3 teams`);
  console.log('Sample leaderboard loaded. Test data resets on restart; live data and emails are untouched.');
});
