import type { LeaderboardIdentity, LeaderboardSeason } from "../shared/leaderboard.js";
import type { CustomEvent } from "../shared/custom-events.js";
import type { Delivery } from "./booking-mail.js";
import { bookTeam, approveTeam } from "./booking.js";
import { 
  type GameActivity, gameActivity, type Acquisition, teamAcquisitions, type User, type InsertUser,
  type Team, type InsertTeam,
  type Registration, type InsertRegistration, 
  type WeeklyPuzzleProgress, type InsertPuzzleProgress,
  type PasswordResetCode,
  emailDeliveries, users, teams, registrations, weeklyPuzzleProgress, passwordResetCodes, adminCredentials, leaderboardIdentities, leaderboardSeasons, customEvents
} from "../shared/schema.js";
import { getCurrentOrNextEdition } from "../shared/schedule.js";
import { db, pool } from "./db.js";
import { randomUUID } from "crypto";
import { eq, and, gt, lte, sql, isNull } from "drizzle-orm";
import { ADMIN_CREDENTIAL_ID, INITIAL_ADMIN_PASSWORD_HASH } from "./admin-credential.js";

function solvedActivity(row: WeeklyPuzzleProgress, expiresAt: Date): GameActivity {
  return { weekId: row.editionId, actorId: row.teamId, kind: "team", gameType: row.gameType as GameActivity["gameType"],
    started: true, solved: true, solverId: row.solvedByUserId, expiresAt };
}

export class DuplicateEmailError extends Error {
  constructor() { super("EMAIL_ALREADY_EXISTS"); }
}
export type StoredCustomEvent = CustomEvent & { notificationRevision: number };

export interface IStorage {
  getAcquisitions(normalizedName?: string): Promise<Acquisition[]>;
  addAcquisition(row: Acquisition): Promise<boolean>;
  attachReferrer(registrationId: string, name: string): Promise<void>;
  attachSourceDetails(registrationId: string, details: string): Promise<void>;
  getCustomEvents(): Promise<StoredCustomEvent[]>;
  getCustomEvent(id: string): Promise<StoredCustomEvent | undefined>;
  getCustomEventBySlug(slug: string): Promise<StoredCustomEvent | undefined>;
  saveCustomEvent(event: StoredCustomEvent): Promise<void>;
  deleteCustomEvent(id: string): Promise<boolean>;
  rescheduleCustomRegistrations(editionId: string, eventDate: Date): Promise<void>;
  getLeaderboardIdentities(): Promise<LeaderboardIdentity[]>;
  getLeaderboardSeasons(): Promise<LeaderboardSeason[]>;
  saveLeaderboardIdentity(identity: LeaderboardIdentity): Promise<void>;
  saveLeaderboardSeason(season: LeaderboardSeason): Promise<void>;
  getAdminPasswordHash(): Promise<string | undefined>;
  setAdminPasswordHash(passwordHash: string): Promise<void>;
  withTeamMutation<T>(operation: (source: IStorage) => Promise<T>): Promise<T>;
  // User Operations
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, data: Partial<Pick<User, "name" | "email" | "phoneNumber" | "password">>): Promise<User | undefined>;
  deleteUser(id: string): Promise<boolean>;
  upgradeLegacyPassword(id: string, previous: string, hashed: string): Promise<User | undefined>;
  updateUserTeam(userId: string, teamId: string | null, role?: string): Promise<User | undefined>;
  getAllUsers(): Promise<User[]>;
  getUsersPendingWelcome(): Promise<User[]>;
  markWelcomeQueued(id: string): Promise<void>;

  // Team Operations
  getTeam(id: string): Promise<Team | undefined>;
  getTeamByInviteCode(code: string): Promise<Team | undefined>;
  createTeam(team: InsertTeam): Promise<Team>;
  getTeamMembers(teamId: string): Promise<User[]>;
  getAllTeams(): Promise<Team[]>;

  withEditionMutation<T>(editionId: string | string[], operation: (source: IStorage) => Promise<T>): Promise<T>;
  memoryMail?: Map<string, Delivery>;
  stageMail(item: Delivery): Promise<void>;
  invalidateMail(id: string, kinds?: string[]): Promise<void>;
  getRegistration(id: string): Promise<Registration | undefined>;
  confirmRegistration(id: string): Promise<Registration | undefined>;
  approveRegistration(id: string): Promise<Registration | undefined>;
  markWaitlistQueued(id: string): Promise<void>;
  readHomeContent(): Promise<{ logos?: import("../shared/logos.js").LogoSettings; calendar?: import("./calendar.js").Calendar; website?: import("../shared/website.js").Website }>;
  deleteContent(key: string): Promise<void>;
  readContent<T>(key: string): Promise<T | undefined>;
  writeContent(key: string, value: unknown): Promise<void>;
  getEditionClue(editionId: string): Promise<string | undefined>;
  getEditionClues(): Promise<Map<string, string>>;
  setEditionClue(editionId: string, clue: string): Promise<void>;
  // Registration Operations
  getRegistrations(editionId?: string): Promise<Registration[]>;
  createRegistration(registration: InsertRegistration): Promise<Registration>;
  createRegistrationWithinCapacity(registration: InsertRegistration, capacity: number): Promise<Registration>;
  markConfirmationQueued(id: string): Promise<void>;
  deleteRegistration(id: string): Promise<boolean>;
  markReminderSent(id: string): Promise<void>;

  recordActivity(row: GameActivity): Promise<void>;
  getActivity(weekId: string): Promise<GameActivity[]>;
  getSolvedGames(weekId: string): Promise<WeeklyPuzzleProgress[]>;
  expireActivity(now: Date): Promise<void>;

  // Weekly Mini-Games Progress
  getPuzzleProgress(teamId: string, editionId: string): Promise<WeeklyPuzzleProgress[]>;
  savePuzzleProgress(progress: InsertPuzzleProgress, trackUntil?: Date): Promise<WeeklyPuzzleProgress>;
  resetPuzzleProgress(teamId: string, editionId: string): Promise<void>;

  // ── Admin Operations ──────────────────────────────────────────────────────
  updateRegistration(id: string, data: Partial<Pick<Registration, "accessEpoch" | "teamName" | "captainName" | "memberCount" | "email" | "phoneNumber">>): Promise<Registration | undefined>;
  updateTeam(id: string, data: Partial<Pick<Team, "name" | "tagline" | "score" | "leaderId">>): Promise<Team | undefined>;
  deleteTeam(id: string): Promise<boolean>;
  getEditionCapacityOverride(editionId: string): Promise<number | undefined>;
  getEditionCapacityOverrides(): Promise<Map<string, number>>;
  getConfirmedCounts(editionIds: string[]): Promise<Map<string, number>>;
  setEditionCapacityOverrides(values: Map<string, number>): Promise<void>;
  setEditionCapacityOverride(editionId: string, maxTeams: number): Promise<void>;

  // ── Password Reset Codes ──────────────────────────────────────────────────
  createResetCode(email: string, code: string, expiresAt: Date, expectedUserId?: string): Promise<boolean>;
  resetUserPassword(email: string, code: string, passwordHash: string): Promise<boolean>;
  consumeResetCode(email: string, code: string): Promise<boolean>;
  getValidResetCode(email: string): Promise<PasswordResetCode | undefined>;
  deleteResetCodes(email: string, issuedCode?: string): Promise<void>;
}

export class MemStorage implements IStorage {
  private customEvents = new Map<string, StoredCustomEvent>();
  async getCustomEvents() { return structuredClone(Array.from(this.customEvents.values())); }
  async getCustomEvent(id: string) { return structuredClone(this.customEvents.get(id)); }
  async getCustomEventBySlug(slug: string) { return structuredClone(Array.from(this.customEvents.values()).find(event => event.slug === slug)); }
  async saveCustomEvent(event: StoredCustomEvent) {
    if (Array.from(this.customEvents.values()).some(item => item.id !== event.id && item.slug === event.slug)) throw new Error("EVENT_SLUG_EXISTS");
    this.customEvents.set(event.id, structuredClone(event));
  }
  async deleteCustomEvent(id: string) { return this.customEvents.delete(id); }
  async rescheduleCustomRegistrations(editionId: string, eventDate: Date) {
    for (const item of this.memoryMail.values()) if (item.registrationId && this.registrations.get(item.registrationId)?.editionId === editionId &&
      !item.sentAt && !item.cancelledAt && item.kind.endsWith("-admin")) {
      item.eventDate = eventDate;
      if (item.context) delete item.context.revision;
    }
    for (const registration of Array.from(this.registrations.values())) {
      if (registration.editionId === editionId) Object.assign(registration, {
        eventDate, reminderSent: false, bookingVersion: registration.bookingVersion + 1,
        scheduleRevision: registration.scheduleRevision + 1, accessEpoch: registration.accessEpoch + 1
      });
    }
  }
  private leaderboardIdentities = new Map<string, LeaderboardIdentity>();
  private leaderboardSeasons = new Map<string, LeaderboardSeason>();
  async getLeaderboardIdentities() { return structuredClone(Array.from(this.leaderboardIdentities.values())); }
  async getLeaderboardSeasons() { return structuredClone(Array.from(this.leaderboardSeasons.values())); }
  async saveLeaderboardIdentity(identity: LeaderboardIdentity) { this.leaderboardIdentities.set(identity.id, structuredClone(identity)); }
  async saveLeaderboardSeason(season: LeaderboardSeason) { this.leaderboardSeasons.set(season.id, structuredClone(season)); }
  private adminPasswordHash = INITIAL_ADMIN_PASSWORD_HASH;
  async getAdminPasswordHash() { return this.adminPasswordHash; }
  async setAdminPasswordHash(passwordHash: string) { this.adminPasswordHash = passwordHash; }
  private users: Map<string, User> = new Map();
  private teams: Map<string, Team> = new Map();
  private acquisitions = new Map<string, Acquisition>();
  async getAcquisitions(normalizedName?: string) {
    return Array.from(this.acquisitions.values()).filter(a => normalizedName === undefined || a.normalizedName === normalizedName);
  }
  async addAcquisition(row: Acquisition) {
    if (this.acquisitions.has(row.registrationId) ||
        Array.from(this.acquisitions.values()).some(a => a.normalizedName === row.normalizedName)) return false;
    this.acquisitions.set(row.registrationId, row);
    return true;
  }
  async attachReferrer(id: string, name: string) {
    const row = this.acquisitions.get(id);
    if (row?.source === "team" && !row.referrer) this.acquisitions.set(id, { ...row, referrer: name });
  }

  async attachSourceDetails(id: string, details: string) {
    const row = this.acquisitions.get(id);
    if (row?.source === "other" && row.sourceDetails == null) this.acquisitions.set(id, { ...row, sourceDetails: details });
  }

  private registrations: Map<string, Registration> = new Map();
  private activity = new Map<string, GameActivity>();
  async recordActivity(row: GameActivity) {
    const key = JSON.stringify([row.weekId, row.kind, row.actorId, row.gameType]);
    const old = this.activity.get(key);
    this.activity.set(key, { ...row, started: !!old?.started || row.started, solved: !!old?.solved || row.solved,
      solverId: old?.solved ? old.solverId : row.solverId });
  }
  async getActivity(weekId: string) {
    return Array.from(this.activity.values()).filter(row => row.weekId === weekId);
  }
  async getSolvedGames(weekId: string) {
    return Array.from(this.puzzleProgress.values()).filter(row => row.editionId === weekId && row.isSolved);
  }
  async expireActivity(now: Date) {
    this.activity.forEach((row,key) => { if (row.expiresAt <= now) this.activity.delete(key); });
  }

  private puzzleProgress: Map<string, WeeklyPuzzleProgress> = new Map();
  private content = new Map<string, unknown>();
  async readHomeContent() {
    return { logos: await this.readContent<import("../shared/logos.js").LogoSettings>("logos"), calendar: await this.readContent<import("./calendar.js").Calendar>("calendar"), website: await this.readContent<import("../shared/website.js").Website>("website") };
  }
  async deleteContent(key: string) { this.content.delete(key); }
  async readContent<T>(key: string) { return structuredClone(this.content.get(key)) as T | undefined; }
  async writeContent(key: string, value: unknown) { this.content.set(key, structuredClone(value)); }
  private editionClues = new Map<string, string>();
  memoryMail = new Map<string, Delivery>();
  async stageMail(item: Delivery) {
    const key = [item.scopeKey, item.kind, item.email].join(":");
    if (!this.memoryMail.has(key)) this.memoryMail.set(key, item);
  }
  async invalidateMail(id: string, kinds?: string[]) {
    for (const mail of this.memoryMail.values()) {
      if (mail.registrationId === id && !mail.sentAt && (!kinds || kinds.includes(mail.kind))) mail.cancelledAt = new Date();
    }
  }
  private bookingMutation: Promise<unknown> = Promise.resolve();
  private editionCapacityOverrides: Map<string, number> = new Map();

  private teamMutation: Promise<unknown> = Promise.resolve();
  async withTeamMutation<T>(operation: (source: IStorage) => Promise<T>): Promise<T> {
    const result = this.teamMutation.then(() => operation(this));
    this.teamMutation = result.catch(() => undefined);
    return result;
  }

  constructor() {
    if (process.env.SEED_DEMO_DATA === "true") this.seedInitialData();
  }

  private seedInitialData() {
    const active = getCurrentOrNextEdition();
    const editionId = active.currentEdition.id;

    // Seed Demo Users
    const leaderUser: User = {
      language: "ro", welcomeQueued: true,
      id: "usr_vlad_leader",
      name: "Vlad Dracul (Captain)",
      email: "vlad@transilvaniatrivia.ro",
      phoneNumber: null,
      password: "password123",
      role: "TEAM_LEADER",
      avatar: "🧛",
      teamId: "team_night_scholars",
      createdAt: new Date(),
    };
    const memberUser: User = {
      language: "ro", welcomeQueued: true,
      id: "usr_elena_member",
      name: "Elena Carpatina",
      email: "elena@transilvaniatrivia.ro",
      phoneNumber: null,
      password: "password123",
      role: "MEMBER",
      avatar: "🧙‍♀️",
      teamId: "team_night_scholars",
      createdAt: new Date(),
    };
    const adminUser: User = {
      language: "ro", welcomeQueued: true,
      id: "usr_admin",
      name: "Quizmaster Admin",
      email: "admin@transilvaniatrivia.ro",
      phoneNumber: null,
      password: "password123",
      role: "ADMIN",
      avatar: "👑",
      teamId: null,
      createdAt: new Date(),
    };
    this.users.set(leaderUser.id, leaderUser);
    this.users.set(memberUser.id, memberUser);
    this.users.set(adminUser.id, adminUser);

    // Seed Demo Team
    const demoTeam: Team = {
      id: "team_night_scholars",
      name: "Cărturarii Nopții",
      leaderId: leaderUser.id,
      inviteCode: "NOCT-77",
      tagline: "Cunoașterea este singura noastră armă împotriva întunericului.",
      score: 1420,
      createdAt: new Date(),
    };
    this.teams.set(demoTeam.id, demoTeam);

    // Seed Demo Registered Teams for Upcoming Edition
    const initialRegistrations: InsertRegistration[] = [
      {
        editionId,
        teamId: demoTeam.id,
        teamName: "Cărturarii Nopții",
        captainName: "Vlad Dracul",
        email: "vlad@transilvaniatrivia.ro",
        phoneNumber: "+40 722 001 001",
        memberCount: 5,
      },
      {
        editionId,
        teamId: "team_dracula_scholars",
        teamName: "Geniile Carpaților",
        captainName: "Andrei Popescu",
        email: "andrei@exemplu.ro",
        phoneNumber: "+40 733 123 456",
        memberCount: 6,
      },
      {
        editionId,
        teamId: "team_transilvania_nerds",
        teamName: "Ordinul Dragonului",
        captainName: "Ioana Radu",
        email: "ioana@exemplu.ro",
        phoneNumber: "+40 744 987 654",
        memberCount: 4,
      },
      {
        editionId,
        teamId: "team_vampire_quiz",
        teamName: "Strigoii din Insomnia",
        captainName: "Mihai Ionescu",
        email: "mihai@exemplu.ro",
        phoneNumber: "+40 755 333 222",
        memberCount: 5,
      },
      {
        editionId,
        teamId: "team_brain_beasts",
        teamName: "Alchimiștii din Cluj",
        captainName: "Sorina Munteanu",
        email: "sorina@exemplu.ro",
        phoneNumber: "+40 766 888 999",
        memberCount: 3,
      },
      {
        editionId,
        teamId: "team_joker_cards",
        teamName: "Asul din Mânecă",
        captainName: "Cosmin Vasile",
        email: "cosmin@exemplu.ro",
        phoneNumber: "+40 777 555 444",
        memberCount: 6,
      },
    ];

    for (const reg of initialRegistrations) {
      const id = randomUUID();
      this.registrations.set(id, {
        id, bookingVersion: 1, scheduleRevision: 0, accessEpoch: 0, confirmedAt: null,
        teamId: reg.teamId || null,
        editionId: reg.editionId,
        teamName: reg.teamName,
        captainName: reg.captainName,
        email: reg.email,
        phoneNumber: reg.phoneNumber || null,
        memberCount: reg.memberCount,
        language: "ro",
        confirmationQueued: true,
        waitlistQueued: false,
        status: "CONFIRMED",
        eventDate: active.eventDate,
        reminderSent: false,
        registeredAt: new Date(Date.now() - Math.floor(Math.random() * 86400000 * 2)),
      });
    }

    // All weekly puzzles start strictly UNRESOLVED (0/6) by default
  }

  async resetPuzzleProgress(teamId: string, editionId: string): Promise<void> {
    const keysToDelete: string[] = [];
    this.puzzleProgress.forEach((val, key) => {
      if (val.teamId === teamId && val.editionId === editionId) {
        keysToDelete.push(key);
      }
    });
    keysToDelete.forEach((k) => this.puzzleProgress.delete(k));
  }

  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (u) => u.email.trim().toLowerCase() === email.trim().toLowerCase()
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const email = insertUser.email.trim().toLowerCase();
    if (Array.from(this.users.values()).some(user => user.email.trim().toLowerCase() === email)) throw new DuplicateEmailError();
    this.resetCodes.delete(email);
    const id = randomUUID();
    const user: User = {
      language: insertUser.language ?? "ro", welcomeQueued: false,
      id,
      name: insertUser.name,
      email,
      phoneNumber: insertUser.phoneNumber || null,
      password: insertUser.password || null,
      role: insertUser.role || "MEMBER",
      avatar: insertUser.avatar || "👤",
      teamId: insertUser.teamId || null,
      createdAt: new Date(),
    };
    this.users.set(id, user);
    return user;
  }

  async updateUser(id: string, data: Partial<Pick<User, "name" | "email" | "phoneNumber" | "password">>): Promise<User | undefined> {
    const user = this.users.get(id);
    if (!user) return undefined;
    const email = data.email?.trim().toLowerCase() ?? user.email;
    if (Array.from(this.users.values()).some(other => other.id !== id && other.email.trim().toLowerCase() === email)) throw new DuplicateEmailError();
    if (email !== user.email.trim().toLowerCase()) {
      this.resetCodes.delete(user.email.trim().toLowerCase());
      this.resetCodes.delete(email);
    }
    const updated = { ...user, ...data, email };
    this.users.set(id, updated);
    return updated;
  }
  async getAllUsers(): Promise<User[]> {
    return Array.from(this.users.values());
  }
  async getUsersPendingWelcome(): Promise<User[]> {
    return Array.from(this.users.values()).filter(user => !user.welcomeQueued);
  }
  async markWelcomeQueued(id: string): Promise<void> {
    const user = this.users.get(id);
    if (user) user.welcomeQueued = true;
  }

  async upgradeLegacyPassword(id: string, previous: string, hashed: string): Promise<User | undefined> {
    const user = this.users.get(id);
    if (!user || user.password !== previous) return undefined;
    const updated = { ...user, password: hashed };
    this.users.set(id, updated);
    return updated;
  }

  async deleteUser(id: string): Promise<boolean> {
    const user = this.users.get(id);
    if (user) this.resetCodes.delete(user.email.trim().toLowerCase());
    this.puzzleProgress.forEach(progress => { if (progress.solvedByUserId === id) progress.solvedByUserId = null; });
    return this.users.delete(id);
  }

  async updateUserTeam(userId: string, teamId: string | null, role?: string): Promise<User | undefined> {
    const user = this.users.get(userId);
    if (!user) return undefined;
    const updated: User = {
      ...user,
      teamId,
      role: role || user.role,
    };
    this.users.set(userId, updated);
    return updated;
  }

  async getTeam(id: string): Promise<Team | undefined> {
    return this.teams.get(id);
  }

  async getTeamByInviteCode(code: string): Promise<Team | undefined> {
    return Array.from(this.teams.values()).find(
      (t) => t.inviteCode.toUpperCase() === code.trim().toUpperCase()
    );
  }

  async createTeam(insertTeam: InsertTeam): Promise<Team> {
    const id = randomUUID();
    const team: Team = {
      id,
      name: insertTeam.name,
      leaderId: insertTeam.leaderId,
      inviteCode: insertTeam.inviteCode.toUpperCase(),
      tagline: insertTeam.tagline || null,
      score: 0,
      createdAt: new Date(),
    };
    this.teams.set(id, team);
    await this.updateUserTeam(insertTeam.leaderId, id, "TEAM_LEADER");
    return team;
  }

  async getTeamMembers(teamId: string): Promise<User[]> {
    return Array.from(this.users.values()).filter((u) => u.teamId === teamId);
  }

  async getAllTeams(): Promise<Team[]> {
    return Array.from(this.teams.values());
  }

  async getRegistrations(editionId?: string): Promise<Registration[]> {
    const all = Array.from(this.registrations.values());
    if (!editionId) return all;
    return all.filter((r) => r.editionId === editionId);
  }

  async createRegistration(registration: InsertRegistration): Promise<Registration> {
    const id = randomUUID();
    const newReg: Registration = {
      id, bookingVersion: 1, scheduleRevision: 0, accessEpoch: 0, confirmedAt: null,
      teamId: registration.teamId || null,
      editionId: registration.editionId,
      teamName: registration.teamName,
      captainName: registration.captainName,
      email: registration.email,
      phoneNumber: registration.phoneNumber || null,
      memberCount: registration.memberCount,
      language: registration.language ?? "ro",
      confirmationQueued: false,
      waitlistQueued: false,
      status: registration.status ?? "CONFIRMED",
      eventDate: registration.eventDate || null,
      reminderSent: false,
      registeredAt: new Date(),
    };
    this.registrations.set(id, newReg);
    return newReg;
  }

  async withEditionMutation<T>(_editionId: string | string[], operation: (source: IStorage) => Promise<T>): Promise<T> {
    const result = this.bookingMutation.then(async () => {
      const before = structuredClone({
        registrations: this.registrations, mail: this.memoryMail, content: this.content,
        capacity: this.editionCapacityOverrides, events: this.customEvents
      });
      try { return await operation(this); }
      catch (error) {
        this.registrations = before.registrations;
        this.memoryMail.clear();
        before.mail.forEach((v, k) => this.memoryMail.set(k, v));
        this.content = before.content;
        this.editionCapacityOverrides = before.capacity;
        this.customEvents = before.events;
        throw error;
      }
    });
    this.bookingMutation = result.catch(() => undefined);
    return result;
  }
  async getRegistration(id: string) { return this.registrations.get(id); }
  async confirmRegistration(id: string) {
    const reg = this.registrations.get(id);
    if (!reg) return undefined;
    const result: Registration = { ...reg, status: "CONFIRMED", confirmedAt: new Date(), confirmationQueued: true, bookingVersion: reg.bookingVersion + 1 };
    this.registrations.set(id, result);
    return result;
  }
  async approveRegistration(id: string) {
    const reg = await this.getRegistration(id);
    return reg ? this.withEditionMutation(reg.editionId, source => approveTeam(source, id)) : undefined;
  }
  async markWaitlistQueued(id: string) {
    const reg = this.registrations.get(id);
    if (reg) reg.waitlistQueued = true;
  }
  async getEditionClue(id: string) { return this.editionClues.get(id); }
  async getEditionClues() { return new Map(this.editionClues); }
  async setEditionClue(id: string, clue: string) { this.editionClues.set(id, clue); }
  async createRegistrationWithinCapacity(registration: InsertRegistration, capacity: number): Promise<Registration> {
    return this.withEditionMutation([registration.editionId, "website"], source => bookTeam(source, registration, capacity));
  }
  async markConfirmationQueued(id: string): Promise<void> {
    const reg = this.registrations.get(id);
    if (reg) reg.confirmationQueued = true;
  }

  async deleteRegistration(id: string): Promise<boolean> {
    return this.registrations.delete(id);
  }

  async markReminderSent(id: string): Promise<void> {
    const reg = this.registrations.get(id);
    if (reg) {
      reg.reminderSent = true;
    }
  }

  async getPuzzleProgress(teamId: string, editionId: string): Promise<WeeklyPuzzleProgress[]> {
    return Array.from(this.puzzleProgress.values()).filter(
      (p) => p.teamId === teamId && p.editionId === editionId
    );
  }

  async savePuzzleProgress(progress: InsertPuzzleProgress, trackUntil?: Date): Promise<WeeklyPuzzleProgress> {
    const key = `${progress.teamId}_${progress.editionId}_${progress.gameType}`;
    const existing = this.puzzleProgress.get(key);
    const isSolvedBool = !!existing?.isSolved || (progress.isSolved ?? false);

    if (existing) {
      const updated: WeeklyPuzzleProgress = {
        ...existing,
        isSolved: isSolvedBool,
        solvedByUserId: existing.isSolved ? existing.solvedByUserId : (progress.solvedByUserId || existing.solvedByUserId),
        data: existing.isSolved ? existing.data : (progress.data ?? existing.data),
        solvedAt: isSolvedBool ? (existing.solvedAt || new Date()) : null,
        updatedAt: new Date(),
      };
      this.puzzleProgress.set(key, updated);
      if (trackUntil && progress.isSolved) await this.recordActivity(solvedActivity(updated, trackUntil));
      return updated;
    }

    const id = randomUUID();
    const newRecord: WeeklyPuzzleProgress = {
      id,
      teamId: progress.teamId,
      editionId: progress.editionId,
      gameType: progress.gameType,
      isSolved: isSolvedBool,
      solvedByUserId: progress.solvedByUserId || null,
      data: progress.data || null,
      solvedAt: isSolvedBool ? new Date() : null,
      updatedAt: new Date(),
    };
    this.puzzleProgress.set(key, newRecord);
    if (trackUntil && progress.isSolved) await this.recordActivity(solvedActivity(newRecord, trackUntil));
    return newRecord;
  }

  // ── Admin Operations ───────────────────────────────────────────────────────

  async updateRegistration(id: string, data: Partial<Pick<Registration, "accessEpoch" | "teamName" | "captainName" | "memberCount" | "email" | "phoneNumber">>): Promise<Registration | undefined> {
    const reg = this.registrations.get(id);
    if (!reg) return undefined;
    const updated = { ...reg, ...data, bookingVersion: reg.bookingVersion + 1 };
    this.registrations.set(id, updated);
    return updated;
  }

  async updateTeam(id: string, data: Partial<Pick<Team, "name" | "tagline" | "score" | "leaderId">>): Promise<Team | undefined> {
    const team = this.teams.get(id);
    if (!team) return undefined;
    const updated = { ...team, ...data };
    this.teams.set(id, updated);
    return updated;
  }

  async deleteTeam(id: string): Promise<boolean> {
    this.leaderboardIdentities.forEach(identity => { if (identity.teamId === id) identity.teamId = null; });
    // Detach all members from this team
    this.users.forEach((user, uid) => {
      if (user.teamId === id) this.users.set(uid, { ...user, teamId: null, role: "MEMBER" });
    });
    // Remove all registrations linked to this team
    this.registrations.forEach((reg, rid) => {
      if (reg.teamId === id) this.registrations.delete(rid);
    });
    this.puzzleProgress.forEach((progress, key) => { if (progress.teamId === id) this.puzzleProgress.delete(key); });
    return this.teams.delete(id);
  }

  async getEditionCapacityOverride(editionId: string): Promise<number | undefined> {
    return this.editionCapacityOverrides.get(editionId);
  }

  async getEditionCapacityOverrides() { return new Map(this.editionCapacityOverrides); }

  async getConfirmedCounts(editionIds: string[]) {
    const ids = new Set(editionIds);
    const counts = new Map<string, number>();
    for (const reg of this.registrations.values()) {
      if (reg.status === "CONFIRMED" && ids.has(reg.editionId)) counts.set(reg.editionId, (counts.get(reg.editionId) ?? 0) + 1);
    }
    return counts;
  }

  async setEditionCapacityOverrides(values: Map<string, number>) {
    for (const [id, value] of values) this.editionCapacityOverrides.set(id, value);
  }

  async setEditionCapacityOverride(editionId: string, maxTeams: number): Promise<void> {
    this.editionCapacityOverrides.set(editionId, maxTeams);
  }

  // ── Password Reset Codes (in-memory for dev) ─────────────────────────────
  private resetCodes: Map<string, PasswordResetCode> = new Map();

  async createResetCode(email: string, code: string, expiresAt: Date, expectedUserId?: string): Promise<boolean> {
    if (expectedUserId && this.users.get(expectedUserId)?.email.trim().toLowerCase() !== email.toLowerCase()) return false;
    const previous = this.resetCodes.get(email.toLowerCase());
    if (expectedUserId && previous && previous.expiresAt > new Date() && previous.createdAt.getTime() > Date.now() - 60000) return false;
    const id = randomUUID();
    this.resetCodes.set(email.toLowerCase(), {
      id,
      email: email.toLowerCase(),
      code,
      attempts: 0,
      expiresAt,
      createdAt: new Date(),
    });
    return true;
  }

  async getValidResetCode(email: string): Promise<PasswordResetCode | undefined> {
    const entry = this.resetCodes.get(email.toLowerCase());
    if (!entry) return undefined;
    if (entry.expiresAt < new Date()) {
      this.resetCodes.delete(email.toLowerCase());
      return undefined;
    }
    return entry;
  }

  async consumeResetCode(email: string, code: string): Promise<boolean> {
    const key = email.toLowerCase();
    const entry = this.resetCodes.get(key);
    if (!entry || entry.expiresAt <= new Date() || entry.attempts >= 5) return false;
    entry.attempts++;
    if (entry.code !== code) return false;
    this.resetCodes.delete(key);
    return true;
  }

  async resetUserPassword(email: string, code: string, passwordHash: string): Promise<boolean> {
    // No await between validation and update: account reassignment cannot interleave.
    const key = email.trim().toLowerCase();
    const user = Array.from(this.users.values()).find(item => item.email.trim().toLowerCase() === key);
    const entry = this.resetCodes.get(key);
    if (!user || !entry || entry.expiresAt <= new Date() || entry.attempts >= 5) return false;
    entry.attempts++;
    if (entry.code !== code) return false;
    this.users.set(user.id, { ...user, password: passwordHash });
    this.resetCodes.delete(key);
    return true;
  }

  async deleteResetCodes(email: string, issuedCode?: string): Promise<void> {
    const key = email.toLowerCase();
    if (!issuedCode || this.resetCodes.get(key)?.code === issuedCode) this.resetCodes.delete(key);
  }
}

export class DatabaseStorage implements IStorage {
  async getAcquisitions(normalizedName?: string): Promise<Acquisition[]> {
    const query = this.database.select().from(teamAcquisitions);
    return normalizedName === undefined ? query : query.where(eq(teamAcquisitions.normalizedName, normalizedName));
  }
  async addAcquisition(row: Acquisition) {
    const inserted = await this.database.insert(teamAcquisitions).values(row).onConflictDoNothing().returning();
    return inserted.length === 1;
  }
  async attachReferrer(id: string, name: string) {
    await this.database.update(teamAcquisitions).set({ referrer: name }).where(and(
      eq(teamAcquisitions.registrationId, id), eq(teamAcquisitions.source, "team"), isNull(teamAcquisitions.referrer)));
  }

  async attachSourceDetails(id: string, details: string) {
    await this.database.update(teamAcquisitions).set({ sourceDetails: details }).where(and(
      eq(teamAcquisitions.registrationId, id), eq(teamAcquisitions.source, "other"), isNull(teamAcquisitions.sourceDetails)));
  }

  async getCustomEvents(): Promise<StoredCustomEvent[]> { return this.database.select().from(customEvents); }
  async getCustomEvent(id: string): Promise<StoredCustomEvent | undefined> {
    const [event] = await this.database.select().from(customEvents).where(eq(customEvents.id, id));
    return event;
  }
  async getCustomEventBySlug(slug: string): Promise<StoredCustomEvent | undefined> {
    const [event] = await this.database.select().from(customEvents).where(eq(customEvents.slug, slug));
    return event;
  }
  async saveCustomEvent(event: StoredCustomEvent) {
    await this.database.insert(customEvents).values(event).onConflictDoUpdate({ target: customEvents.id, set: event });
  }
  async deleteCustomEvent(id: string): Promise<boolean> {
    return (await this.database.delete(customEvents).where(eq(customEvents.id, id)).returning()).length > 0;
  }
  async rescheduleCustomRegistrations(editionId: string, eventDate: Date): Promise<void> {
    await this.database.execute(sql`UPDATE app_email_deliveries SET event_date=${eventDate},context=context-'revision'
      WHERE registration_id IN (SELECT id FROM app_registrations WHERE edition_id=${editionId})
      AND kind IN ('waitlist-admin','promotion-admin') AND sent_at IS NULL AND cancelled_at IS NULL`);
    await this.database.update(registrations).set({
      eventDate, reminderSent: false, bookingVersion: sql`booking_version + 1`,
      scheduleRevision: sql`schedule_revision + 1`, accessEpoch: sql`access_epoch + 1`
    }).where(eq(registrations.editionId, editionId));
  }
  async getLeaderboardIdentities(): Promise<LeaderboardIdentity[]> { return this.database.select().from(leaderboardIdentities); }
  async getLeaderboardSeasons(): Promise<LeaderboardSeason[]> { return this.database.select().from(leaderboardSeasons); }
  async saveLeaderboardIdentity(identity: LeaderboardIdentity) {
    await this.database.insert(leaderboardIdentities).values(identity).onConflictDoUpdate({ target: leaderboardIdentities.id, set: { name: identity.name, teamId: identity.teamId } });
  }
  async saveLeaderboardSeason(season: LeaderboardSeason) {
    await this.database.insert(leaderboardSeasons).values(season).onConflictDoUpdate({ target: leaderboardSeasons.id, set: { data: season.data, updatedAt: season.updatedAt } });
  }
  constructor(private database: any = db) {}
  async stageMail(item: Delivery) {
    await this.database.insert(emailDeliveries).values(item).onConflictDoNothing();
  }
  async invalidateMail(id: string, kinds?: string[]) {
    await this.database.update(emailDeliveries).set({ cancelledAt: new Date(), lockedUntil: null })
      .where(and(eq(emailDeliveries.registrationId, id), isNull(emailDeliveries.sentAt),
        kinds ? sql`${emailDeliveries.kind} IN (${sql.join(kinds.map(kind => sql`${kind}`), sql`, `)})` : undefined));
  }

  async recordActivity(row: GameActivity) {
    await this.database.insert(gameActivity).values(row).onConflictDoUpdate({
      target: [gameActivity.weekId, gameActivity.kind, gameActivity.actorId, gameActivity.gameType],
      set: {
        started: sql`${gameActivity.started} OR excluded.started`,
        solved: sql`${gameActivity.solved} OR excluded.solved`,
        solverId: sql`CASE WHEN ${gameActivity.solved} THEN ${gameActivity.solverId} ELSE excluded.solver_id END`,
      },
    });
  }
  async getActivity(weekId: string): Promise<GameActivity[]> {
    return this.database.select().from(gameActivity).where(eq(gameActivity.weekId, weekId));
  }
  async getSolvedGames(weekId: string): Promise<WeeklyPuzzleProgress[]> {
    return this.database.select().from(weeklyPuzzleProgress).where(and(
      eq(weeklyPuzzleProgress.editionId, weekId), eq(weeklyPuzzleProgress.isSolved, true)));
  }
  async expireActivity(now: Date) {
    await this.database.delete(gameActivity).where(lte(gameActivity.expiresAt, now));
  }
  async getAdminPasswordHash(): Promise<string | undefined> {
    const [credential] = await this.database.select({ passwordHash: adminCredentials.passwordHash })
      .from(adminCredentials).where(eq(adminCredentials.id, ADMIN_CREDENTIAL_ID));
    return credential?.passwordHash;
  }
  async setAdminPasswordHash(passwordHash: string): Promise<void> {
    await this.database.insert(adminCredentials).values({ id: ADMIN_CREDENTIAL_ID, passwordHash })
      .onConflictDoUpdate({ target: adminCredentials.id, set: { passwordHash, updatedAt: new Date() } });
  }
  async withTeamMutation<T>(operation: (source: IStorage) => Promise<T>): Promise<T> {
    return this.database.transaction(async (tx: any) => {
      // Serializes membership/leadership changes across server instances.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app-team-mutations'))`);
      return operation(new DatabaseStorage(tx));
    });
  }

  async getUser(id: string): Promise<User | undefined> {
    const [result] = await this.database.select().from(users).where(eq(users.id, id));
    return result;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [result] = await this.database.select().from(users).where(sql`lower(trim(${users.email})) = ${email.trim().toLowerCase()}`);
    return result;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    return this.database.transaction(async (tx: any) => {
      // The normalized lookup must remain atomic even for legacy mixed-case addresses.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app-account-mutations'))`);
      const email = insertUser.email.trim().toLowerCase();
      if (await new DatabaseStorage(tx).getUserByEmail(email)) throw new DuplicateEmailError();
      await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.email, email));
      const [result] = await tx.insert(users).values({ ...insertUser, email }).returning();
      return result;
    });
  }

  async updateUser(id: string, data: Partial<Pick<User, "name" | "email" | "phoneNumber" | "password">>): Promise<User | undefined> {
    if (data.email !== undefined) return this.database.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app-account-mutations'))`);
      const source = new DatabaseStorage(tx);
      const user = await source.getUser(id);
      if (!user) return undefined;
      const email = data.email!.trim().toLowerCase();
      const existing = await source.getUserByEmail(email);
      if (existing && existing.id !== id) throw new DuplicateEmailError();
      if (email !== user.email.trim().toLowerCase()) {
        await source.deleteResetCodes(user.email);
        await source.deleteResetCodes(email);
      }
      const [updated] = await tx.update(users).set({ ...data, email }).where(eq(users.id, id)).returning();
      return updated;
    });
    const [result] = await this.database.update(users).set(data).where(eq(users.id, id)).returning();
    return result;
  }
  async getAllUsers(): Promise<User[]> {
    return await this.database.select().from(users);
  }
  async getUsersPendingWelcome(): Promise<User[]> {
    return await this.database.select().from(users).where(eq(users.welcomeQueued, false));
  }
  async markWelcomeQueued(id: string): Promise<void> {
    await this.database.update(users).set({ welcomeQueued: true }).where(eq(users.id, id));
  }

  async upgradeLegacyPassword(id: string, previous: string, hashed: string): Promise<User | undefined> {
    const [user] = await this.database.update(users).set({ password: hashed })
      .where(and(eq(users.id, id), eq(users.password, previous))).returning();
    return user;
  }

  async deleteUser(id: string): Promise<boolean> {
    return this.database.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app-account-mutations'))`);
      const source = new DatabaseStorage(tx);
      const user = await source.getUser(id);
      if (!user) return false;
      await source.deleteResetCodes(user.email);
      const [result] = await tx.delete(users).where(eq(users.id, id)).returning();
      return !!result;
    });
  }

  async updateUserTeam(userId: string, teamId: string | null, role?: string): Promise<User | undefined> {
    const updateValues: any = { teamId };
    if (role) updateValues.role = role;
    const [result] = await this.database.update(users).set(updateValues).where(eq(users.id, userId)).returning();
    return result;
  }

  async getTeam(id: string): Promise<Team | undefined> {
    const [result] = await this.database.select().from(teams).where(eq(teams.id, id));
    return result;
  }

  async getTeamByInviteCode(code: string): Promise<Team | undefined> {
    const [result] = await this.database.select().from(teams).where(eq(teams.inviteCode, code.trim().toUpperCase()));
    return result;
  }

  async createTeam(insertTeam: InsertTeam): Promise<Team> {
    const [result] = await this.database.insert(teams).values(insertTeam).returning();
    await this.updateUserTeam(insertTeam.leaderId, result.id, "TEAM_LEADER");
    return result;
  }

  async getTeamMembers(teamId: string): Promise<User[]> {
    return await this.database.select().from(users).where(eq(users.teamId, teamId));
  }

  async getAllTeams(): Promise<Team[]> {
    return await this.database.select().from(teams);
  }

  async getRegistrations(editionId?: string): Promise<Registration[]> {
    if (editionId) {
      return await this.database.select().from(registrations).where(eq(registrations.editionId, editionId));
    }
    return await this.database.select().from(registrations);
  }

  async createRegistration(registration: InsertRegistration): Promise<Registration> {
    const [result] = await this.database.insert(registrations).values({ ...registration, confirmedAt: registration.status === "WAITLISTED" ? null : new Date() }).returning();
    return result;
  }

  async withEditionMutation<T>(editionId: string | string[], operation: (source: IStorage) => Promise<T>): Promise<T> {
    return this.database.transaction(async (tx: any) => {
      if (Array.isArray(editionId)) {
        // A season edit must not race any bookings in the affected editions.
        if (editionId.length) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(id))
          FROM unnest(ARRAY[${sql.join(editionId.map(id => sql`${id}`), sql`, `)}]::text[]) AS ids(id) ORDER BY id`);
      } else {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${editionId}))`);
      }
      return operation(new DatabaseStorage(tx));
    });
  }
  async getRegistration(id: string): Promise<Registration | undefined> {
    const [result] = await this.database.select().from(registrations).where(eq(registrations.id, id));
    return result;
  }
  async confirmRegistration(id: string): Promise<Registration | undefined> {
    const [result] = await this.database.update(registrations).set({ status: "CONFIRMED", confirmedAt: new Date(), confirmationQueued: true, bookingVersion: sql`booking_version + 1` }).where(eq(registrations.id, id)).returning();
    return result;
  }
  async approveRegistration(id: string) {
    const reg = await this.getRegistration(id);
    return reg ? this.withEditionMutation(reg.editionId, source => approveTeam(source, id)) : undefined;
  }
  async markWaitlistQueued(id: string) {
    await this.database.update(registrations).set({ waitlistQueued: true }).where(eq(registrations.id, id));
  }
  async readHomeContent() {
    const result = await this.database.execute(sql`SELECT key, value FROM app_runtime_settings WHERE key IN ('content:calendar', 'content:website', 'content:logos')`);
    return Object.fromEntries(result.rows.map((row: { key: string; value: string }) => [row.key.slice(8), JSON.parse(row.value)]));
  }
  async deleteContent(key: string) {
    await this.database.execute(sql`DELETE FROM app_runtime_settings WHERE key = ${"content:" + key}`);
  }
  async readContent<T>(key: string): Promise<T | undefined> {
    const result = await this.database.execute(sql`SELECT value FROM app_runtime_settings WHERE key = ${"content:" + key}`);
    return result.rows.length ? JSON.parse(String(result.rows[0].value)) : undefined;
  }
  async writeContent(key: string, value: unknown) {
    await this.database.execute(sql`INSERT INTO app_runtime_settings (key, value) VALUES (${"content:" + key}, ${JSON.stringify(value)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  }
  async getEditionClue(id: string): Promise<string | undefined> {
    const result = await this.database.execute(sql`SELECT clue FROM app_edition_clues WHERE edition_id = ${id}`);
    return result.rows[0]?.clue;
  }
  async getEditionClues(): Promise<Map<string, string>> {
    const result = await this.database.execute(sql`SELECT edition_id, clue FROM app_edition_clues`);
    return new Map(result.rows.map((row: { edition_id: string; clue: string }) => [row.edition_id, row.clue]));
  }
  async setEditionClue(id: string, clue: string) {
    await this.database.execute(sql`INSERT INTO app_edition_clues (edition_id, clue) VALUES (${id}, ${clue}) ON CONFLICT (edition_id) DO UPDATE SET clue = EXCLUDED.clue`);
  }
  async createRegistrationWithinCapacity(registration: InsertRegistration, capacity: number): Promise<Registration> {
    return this.withEditionMutation([registration.editionId, "website"], source => bookTeam(source, registration, capacity));
  }
  async markConfirmationQueued(id: string): Promise<void> {
    await this.database.update(registrations).set({ confirmationQueued: true }).where(eq(registrations.id, id));
  }

  async deleteRegistration(id: string): Promise<boolean> {
    // Detach the audit trail before the legacy cascading foreign key fires.
    await this.database.update(emailDeliveries).set({ registrationId: null }).where(eq(emailDeliveries.registrationId, id));
    const result = await this.database.delete(registrations).where(eq(registrations.id, id)).returning();
    return result.length > 0;
  }

  async markReminderSent(id: string): Promise<void> {
    await this.database.update(registrations).set({ reminderSent: true }).where(eq(registrations.id, id));
  }

  async getPuzzleProgress(teamId: string, editionId: string): Promise<WeeklyPuzzleProgress[]> {
    return await this.database.select().from(weeklyPuzzleProgress).where(
      and(
        eq(weeklyPuzzleProgress.teamId, teamId),
        eq(weeklyPuzzleProgress.editionId, editionId)
      )
    );
  }

  async savePuzzleProgress(progress: InsertPuzzleProgress, trackUntil?: Date): Promise<WeeklyPuzzleProgress> {
    return this.database.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`puzzle:${progress.teamId}:${progress.editionId}`}))`);
      const [existing] = await tx.select().from(weeklyPuzzleProgress).where(and(
        eq(weeklyPuzzleProgress.teamId, progress.teamId), eq(weeklyPuzzleProgress.editionId, progress.editionId), eq(weeklyPuzzleProgress.gameType, progress.gameType)
      ));
      if (existing) {
        const [updated] = await tx.update(weeklyPuzzleProgress).set({
          isSolved: existing.isSolved || progress.isSolved,
          solvedByUserId: existing.isSolved ? existing.solvedByUserId : progress.solvedByUserId,
          data: existing.isSolved ? existing.data : (progress.data ?? existing.data),
          solvedAt: existing.solvedAt || (progress.isSolved ? new Date() : null), updatedAt: new Date(),
        }).where(eq(weeklyPuzzleProgress.id, existing.id)).returning();
        if (trackUntil && progress.isSolved) await new DatabaseStorage(tx).recordActivity(solvedActivity(updated, trackUntil));
        return updated;
      }
      const [result] = await tx.insert(weeklyPuzzleProgress).values(progress).returning();
      if (trackUntil && progress.isSolved) await new DatabaseStorage(tx).recordActivity(solvedActivity(result, trackUntil));
      return result;
    });
  }

  async resetPuzzleProgress(teamId: string, editionId: string): Promise<void> {
    await this.database.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`puzzle:${teamId}:${editionId}`}))`);
      await tx.delete(weeklyPuzzleProgress).where(and(
        eq(weeklyPuzzleProgress.teamId, teamId), eq(weeklyPuzzleProgress.editionId, editionId)
      ));
    });
  }

  // ── Admin Operations ───────────────────────────────────────────────────────

  async updateRegistration(id: string, data: Partial<Pick<Registration, "accessEpoch" | "teamName" | "captainName" | "memberCount" | "email" | "phoneNumber">>): Promise<Registration | undefined> {
    const [result] = await this.database.update(registrations).set({ ...data, bookingVersion: sql`booking_version + 1` }).where(eq(registrations.id, id)).returning();
    return result;
  }

  async updateTeam(id: string, data: Partial<Pick<Team, "name" | "tagline" | "score" | "leaderId">>): Promise<Team | undefined> {
    const [result] = await this.database.update(teams).set(data).where(eq(teams.id, id)).returning();
    return result;
  }

  async deleteTeam(id: string): Promise<boolean> {
    await this.database.update(users).set({ teamId: null, role: "MEMBER" }).where(eq(users.teamId, id));
    await this.database.delete(registrations).where(eq(registrations.teamId, id));
    const result = await this.database.delete(teams).where(eq(teams.id, id)).returning();
    return result.length > 0;
  }

  async getEditionCapacityOverride(editionId: string): Promise<number | undefined> {
    const result = await this.database.execute(sql`SELECT max_teams FROM app_edition_capacity WHERE edition_id = ${editionId}`);
    return result.rows[0]?.max_teams;
  }

  async getConfirmedCounts(editionIds: string[]): Promise<Map<string, number>> {
    if (!editionIds.length) return new Map();
    const result = await this.database.execute(sql`SELECT edition_id, count(*)::int AS confirmed FROM app_registrations
      WHERE status = 'CONFIRMED' AND edition_id IN (${sql.join(editionIds.map(id => sql`${id}`), sql`, `)}) GROUP BY edition_id`);
    return new Map(result.rows.map((row: { edition_id: string; confirmed: number }) => [row.edition_id, row.confirmed]));
  }

  async setEditionCapacityOverrides(values: Map<string, number>) {
    if (!values.size) return;
    const rows = Array.from(values, ([id, max]) => sql`(${id}, ${max})`);
    await this.database.execute(sql`INSERT INTO app_edition_capacity (edition_id, max_teams) VALUES ${sql.join(rows, sql`, `)}
      ON CONFLICT (edition_id) DO UPDATE SET max_teams = EXCLUDED.max_teams`);
  }

  async getEditionCapacityOverrides(): Promise<Map<string, number>> {
    const result = await this.database.execute(sql`SELECT edition_id, max_teams FROM app_edition_capacity`);
    return new Map(result.rows.map((row: { edition_id: string; max_teams: number }) => [row.edition_id, row.max_teams]));
  }

  async setEditionCapacityOverride(editionId: string, maxTeams: number): Promise<void> {
    await this.database.execute(sql`INSERT INTO app_edition_capacity (edition_id, max_teams) VALUES (${editionId}, ${maxTeams}) ON CONFLICT (edition_id) DO UPDATE SET max_teams = EXCLUDED.max_teams`);
  }

  // ── Password Reset Codes ─────────────────────────────────────────────────
  async createResetCode(email: string, code: string, expiresAt: Date, expectedUserId?: string): Promise<boolean> {
    return this.database.transaction(async (tx: any) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app-account-mutations'))`);
      const source = new DatabaseStorage(tx);
      if (expectedUserId && (await source.getUserByEmail(email))?.id !== expectedUserId) return false;
      const previous = expectedUserId ? await source.getValidResetCode(email) : undefined;
      if (previous && previous.createdAt.getTime() > Date.now() - 60000) return false;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`reset:${email.toLowerCase()}`}))`);
      await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.email, email.toLowerCase()));
      await tx.insert(passwordResetCodes).values({ email: email.toLowerCase(), code, expiresAt });
      return true;
    });
  }

  async getValidResetCode(email: string): Promise<PasswordResetCode | undefined> {
    const [result] = await this.database.select()
      .from(passwordResetCodes)
      .where(and(
        eq(passwordResetCodes.email, email.toLowerCase()),
        gt(passwordResetCodes.expiresAt, new Date())
      ));
    return result;
  }

  async consumeResetCode(email: string, code: string): Promise<boolean> {
    return this.database.transaction(async (tx: any) => {
      const [entry] = await tx.select().from(passwordResetCodes)
        .where(eq(passwordResetCodes.email, email.toLowerCase())).for("update");
      if (!entry || entry.expiresAt <= new Date() || entry.attempts >= 5) return false;
      if (entry.code !== code) {
        await tx.update(passwordResetCodes).set({ attempts: entry.attempts + 1 }).where(eq(passwordResetCodes.id, entry.id));
        return false;
      }
      await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.email, email.toLowerCase()));
      return true;
    });
  }

  async resetUserPassword(email: string, code: string, passwordHash: string): Promise<boolean> {
    return this.database.transaction(async (tx: any) => {
      // Address changes, code issuance, account recreation and reset share this lock.
      // A failed write rolls back consumption so the valid code can be retried.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('app-account-mutations'))`);
      const source = new DatabaseStorage(tx);
      const user = await source.getUserByEmail(email);
      if (!user || !await source.consumeResetCode(email, code)) return false;
      await tx.update(users).set({ password: passwordHash }).where(eq(users.id, user.id));
      return true;
    });
  }

  async deleteResetCodes(email: string, issuedCode?: string): Promise<void> {
    await this.database.delete(passwordResetCodes).where(and(
      eq(passwordResetCodes.email, email.toLowerCase()),
      issuedCode ? eq(passwordResetCodes.code, issuedCode) : undefined,
    ));
  }
}

// Fallback to MemStorage if DATABASE_URL is not set or during testing
export const storage: IStorage = pool ? new DatabaseStorage() : new MemStorage();
