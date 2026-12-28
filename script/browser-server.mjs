// Browser tests always use an isolated, empty in-memory application. Never load .env.
for (const key of ['DATABASE_URL', 'POSTGRES_URL', 'NEON_DATABASE_URL', 'POSTGRES_PRISMA_URL', 'RESEND_API_KEY', 'ADMIN_PASSWORD', 'CRON_SECRET', 'VERCEL', 'SEED_DEMO_DATA', 'APP_ORIGIN', 'TRUST_PROXY']) delete process.env[key];
process.env.NODE_ENV = 'test';
process.env.GAME_ANALYTICS_ENABLED = 'false';
const { default: express } = await import('express');
const { createServer } = await import('node:http');
const { setupSecurity, hashPassword, establishSession } = await import('../server/security.ts');
const { setupRequestBodyParsers } = await import('../server/request-body.ts');
const { storage, MemStorage } = await import('../server/storage.ts');
const { getCurrentOrNextEdition } = await import('../shared/schedule.ts');
if (!(storage instanceof MemStorage)) throw new Error('Browser tests require in-memory storage');
await storage.setAdminPasswordHash(await hashPassword('browser-test-admin'));
const { registerRoutes } = await import('../server/routes.ts');
const { serveStatic } = await import('../server/static.ts');
const app = express();
setupSecurity(app);
// This loopback-only fixture server lets browser suites simulate separate clients.
// Production proxy trust and rate limits remain governed by setupSecurity.
app.set('trust proxy', 'loopback');
setupRequestBodyParsers(app);
const server = createServer(app);
await registerRoutes(server, app);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: 'memory' }));
// Only this disposable instance intercepts weekly mail. No third-party transport.
const { notifications } = await import('../server/notifications.ts');
const intercepted = [];
notifications.sender = async payload => {
  if (payload.text.includes('Flow-')) {
    intercepted.push(payload);
    return { success: true };
  }
  return { success: false, skipped: true };
};
app.post('/__test/mail', (req, res) => {
  const name = req.body.name;
  if (!/^Flow-[a-z0-9-]+$/.test(name)) return res.sendStatus(400);
  res.json(intercepted.filter(p => p.text.includes(name) && p.to.endsWith('@example.test')));
});
// Keep the full-season import independent of the partial-import scenarios.
let savedBoard;
app.post('/__test/board', (req, res) => {
  if (req.body.restore) {
    if (!savedBoard) return res.sendStatus(409);
    Object.assign(storage, savedBoard);
    savedBoard = undefined;
  } else {
    if (savedBoard) return res.sendStatus(409);
    const {leaderboardIdentities, leaderboardSeasons} = storage;
    savedBoard = {leaderboardIdentities, leaderboardSeasons};
    storage.leaderboardIdentities = new Map();
    storage.leaderboardSeasons = new Map();
  }
  res.json({ok:true});
});
// Fixtures exist only in this test entry point, never in the production API.
app.post('/__test/team', async (req, res) => {
  const { randomUUID } = await import('node:crypto');
  const user = await storage.createUser({ name: req.body.userName || 'Fixture Captain', email: `${randomUUID()}@example.test`, role: 'MEMBER' });
  const team = req.body.withoutTeam ? null : await storage.createTeam({ name: req.body.name, leaderId: user.id, inviteCode: randomUUID().replaceAll('-', '').slice(0, 12) });
  await establishSession(req, (await storage.getUser(user.id)));
  res.json(team || { user });
});
app.post('/__test/reset-code', async (req, res) => {
  const user = await storage.getUserByEmail(req.body.email);
  if (!user) return res.sendStatus(404);
  await storage.createResetCode(user.email, '123456', new Date(Date.now() + 60000), user.id);
  res.json({ ok: true });
});
// Exercise real weekly signups over multiple editions without moving the system clock.
let originalCalendar;
app.post('/__test/acquisition-edition', async (req, res) => {
  const { number, series } = req.body;
  if (number === 0) {
    if (originalCalendar) await storage.writeContent('calendar', originalCalendar);
    else await storage.deleteContent('calendar');
    return res.json({ ok: true });
  }
  if (number === 1) originalCalendar = await storage.readContent('calendar');
  const { currentEdition } = getCurrentOrNextEdition();
  const seasonNumber = number < 3 ? 91 : 92;
  const edition = { ...currentEdition, id: series + '-e' + number, seasonNumber, editionNumber: number,
    instant: new Date(Date.now() + 7 * 86400000).toISOString() };
  if (number === 1 && req.body.historicalUniversity) {
    await storage.addAcquisition({
      registrationId: series + '-legacy', editionId: edition.id, normalizedName: series + ' campus',
      teamName: series + ' Campus', source: 'university', sourceDetails: null, referrer: null, answeredAt: new Date(),
    });
  }
  await storage.writeContent('calendar', {
    seasons: [{ number: seasonNumber, startYear: 2026, name: 'Test' }], editions: [edition],
  });
  res.json({ ok: true });
});
app.post('/__test/capacity', async (req, res) => {
  const { currentEdition, eventDate } = getCurrentOrNextEdition();
  for (const item of await storage.getRegistrations(currentEdition.id)) await storage.deleteRegistration(item.id);
  await storage.setEditionCapacityOverride(currentEdition.id, 15);
  for (let i = 0; i < (req.body.full ? 15 : 0); i++) await storage.createRegistration({
    editionId: currentEdition.id, eventDate, teamName: `Capacity fixture ${i}`,
    captainName: 'Test captain', email: `capacity${i}@example.test`, memberCount: 4,
  });
  res.json({ ok: true });
});
// Save and restore only the disposable calendar and override used by game tests.
let gameFixture;
app.post('/__test/games', async (req, res) => {
  process.env.GAME_ANALYTICS_ENABLED = req.body.analytics ? 'true' : 'false';
  if (req.body.restore) {
    for (const [key, value] of gameFixture ?? []) {
      if (value) await storage.writeContent(key, value);
      else await storage.deleteContent(key);
    }
    gameFixture = undefined;
    return res.json({ ok: true });
  }
  const { activeGameWeek, calendar } = await import('../server/calendar.ts');
  const week = await activeGameWeek(storage);
  const keys = ['calendar', 'games:' + week.weekIndex + ':ro'];
  gameFixture = await Promise.all(keys.map(async key => [key, await storage.readContent(key)]));
  const { editions } = await calendar(storage);
  const edition = { ...editions[0], id:'game-test', seasonNumber:1, editionNumber:1,
    instant:new Date(+week.nextResetAt-4*3600000).toISOString(), secretClue:'Secret din test' };
  const future = { ...edition, id:'later-test', editionNumber:2, instant:new Date(+week.nextResetAt+20*86400000).toISOString(), secretClue:'Secret din viitor' };
  await storage.writeContent('calendar', { seasons:[{number:1,name:'Test',startYear:2026}], editions:[edition,future] });
  res.json({ index:week.weekIndex, weekId:week.weekId });
});
// Only synthetic reservations created here may expose their intercepted test URL.
app.post("/__test/booking",async(req,res)=>{
  const { randomUUID }=await import("node:crypto");
  const { eventHour }=await import("../server/booking-mail.ts");
  const { saveCustomEvent }=await import("../server/custom-events.ts");
  const { customEventInputSchema }=await import("../shared/custom-events.ts");
  const { NotificationService }=await import("../server/notifications.ts");
  const event=await saveCustomEvent(storage,customEventInputSchema.parse({name:"Quiz test",title:"Quiz test",
    slug:"fixture-"+randomUUID(),venue:"CinCin",eventDate:eventHour(new Date(Date.now()+4*86400000),req.body.early?17:20).toISOString(),isPublished:true,maxTeams:1}));
  const book=teamName=>storage.createRegistrationWithinCapacity({teamName,email:randomUUID()+"@example.test",
    captainName:"Ana",memberCount:1,editionId:"event:"+event.id},1);
  if(req.body.waiting) await book("Prima echipă");
  const row=await book("Echipa <Test> "+randomUUID());
  let token;
  const mail=new NotificationService(storage,async payload=>{
    if(payload.to===row.email) token=payload.text.split("/api/rezervare#")[1]?.split(/\s/)[0];
    return {success:true};
  },null);
  await mail.deliver(row.id);
  res.json({token});
});
// Do not request hosted fonts in offline browser tests.
const { readFile } = await import('node:fs/promises');
const html = (await readFile('dist/public/index.html', 'utf8')).replace(/<link [^>]*https:\/\/fonts\.[^>]*>/g, '');
app.get(/^(?!\/api\/|\/assets\/)(?!.*\.[a-z0-9]+$).*/, (_req, res) => res.type('html').send(html));
serveStatic(app);
server.listen(4177, '127.0.0.1', () => console.log('Isolated browser test server: http://127.0.0.1:4177'));
