import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const apiUrl = process.env.QA_API_URL ?? 'http://localhost:4000';
const webUrl = process.env.QA_WEB_URL ?? 'http://localhost:3000';
const overlayUrl = process.env.QA_OVERLAY_URL ?? 'http://localhost:3002';
const mailpitUrl = process.env.QA_MAILPIT_URL ?? 'http://localhost:8025';
const runId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
const email = `qa-${runId}@playsync.local`;
const password = 'QaMilestone20Password1';
const results = [];
const fixture = { runId, email, apiUrl, webUrl, overlayUrl };
const cookieJar = new Map();
let csrfToken = '';

function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  if (!passed) throw new Error(`${name}: ${detail}`);
}

function storeCookies(headers) {
  const values =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : [headers.get('set-cookie')].filter(Boolean);
  for (const value of values) {
    for (const candidate of value.split(/,(?=\s*[A-Za-z0-9_%-]+=)/)) {
      const pair = candidate.split(';', 1)[0];
      const separator = pair.indexOf('=');
      if (separator > 0) cookieJar.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
  }
}

async function refreshCsrf() {
  const response = await fetch(`${apiUrl}/auth/csrf`);
  storeCookies(response.headers);
  const body = await response.json();
  csrfToken = body.csrfToken;
}

async function request(path, options = {}) {
  const method = options.method ?? 'GET';
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !csrfToken) await refreshCsrf();
  const headers = new Headers(options.headers);
  if (cookieJar.size)
    headers.set(
      'cookie',
      [...cookieJar.entries()].map(([key, value]) => `${key}=${value}`).join('; '),
    );
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers.set('x-csrf-token', csrfToken);
    headers.set('content-type', 'application/json');
  }
  const started = performance.now();
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const elapsedMs = performance.now() - started;
  storeCookies(response.headers);
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (options.expectedStatus !== undefined && response.status !== options.expectedStatus) {
    throw new Error(
      `${method} ${path} returned ${response.status}, expected ${options.expectedStatus}: ${JSON.stringify(body)}`,
    );
  }
  if (!response.ok && options.expectedStatus === undefined) {
    throw new Error(`${method} ${path} returned ${response.status}: ${JSON.stringify(body)}`);
  }
  return { body, status: response.status, elapsedMs };
}

async function verificationToken() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const listing = await fetch(`${mailpitUrl}/api/v1/messages`).then((response) =>
      response.json(),
    );
    const message = listing.messages.find((candidate) =>
      candidate.To?.some((recipient) => recipient.Address === email),
    );
    if (message) {
      const detail = await fetch(`${mailpitUrl}/api/v1/message/${message.ID}`).then((response) =>
        response.json(),
      );
      const match = detail.Text.match(/[?&]token=([A-Za-z0-9_-]+)/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Verification email did not arrive in Mailpit.');
}

async function score(base, events, latency) {
  let expectedVersion = 0;
  for (const event of events) {
    const commandId = randomUUID();
    const response = await request(base, {
      method: 'POST',
      body: {
        commandId,
        expectedVersion,
        eventType: event.type,
        payload: event.payload ?? {},
        occurredAt: event.occurredAt,
      },
    });
    latency.push(response.elapsedMs);
    expectedVersion += 1;
    if (event.idempotencyProbe) {
      const duplicate = await request(base, {
        method: 'POST',
        body: {
          commandId,
          expectedVersion,
          eventType: event.type,
          payload: event.payload ?? {},
          occurredAt: event.occurredAt,
        },
      });
      record(
        'Offline duplicate command synchronization',
        duplicate.body.id === response.body.id,
        'Duplicate command returned a different event.',
      );
    }
  }
  return expectedVersion;
}

async function createTeam(organizationId, prefix) {
  return (
    await request(`/organizations/${organizationId}/teams`, {
      method: 'POST',
      body: {
        name: `${prefix} ${runId}`,
        shortName: prefix,
        slug: `${prefix.toLowerCase()}-${runId}`,
        primaryColor: prefix.endsWith('A') ? '#126e82' : '#f0a202',
      },
    })
  ).body;
}

async function createPlayer(organizationId, name, footballPosition) {
  return (
    await request(`/organizations/${organizationId}/players`, {
      method: 'POST',
      body: {
        displayName: `${name} ${runId}`,
        playingRoles: footballPosition ? ['footballer'] : ['batter'],
        footballPosition,
        privacy: { showContact: false, showDateOfBirth: false },
      },
    })
  ).body;
}

async function addRoster(organizationId, tournamentId, teamId, playerId, index) {
  await request(`/organizations/${organizationId}/tournaments/${tournamentId}/roster`, {
    method: 'POST',
    body: {
      teamId,
      playerId,
      jerseyNumber: index + 1,
      shirtNumber: String(index + 1),
      isCaptain: index === 0,
      isWicketkeeper: index === 1,
      startingEligible: true,
    },
  });
}

async function registerTeams(organizationId, tournamentId, teams) {
  for (const team of teams) {
    const registration = await request(
      `/organizations/${organizationId}/tournaments/${tournamentId}/registrations/${team.id}`,
      { method: 'POST', body: {} },
    );
    await request(`/organizations/${organizationId}/registrations/${registration.body.id}`, {
      method: 'PATCH',
      body: { status: 'APPROVED', notes: 'Milestone 20 QA' },
    });
  }
}

async function createTournament(organizationId, sportCode, slugPrefix) {
  const startsAt = new Date(Date.now() + 86_400_000);
  const endsAt = new Date(Date.now() + 7 * 86_400_000);
  const tournament = (
    await request(`/organizations/${organizationId}/tournaments`, {
      method: 'POST',
      body: {
        name: `${sportCode} QA ${runId}`,
        slug: `${slugPrefix}-${runId}`,
        sportCode,
        timezone: 'Asia/Dhaka',
        countryCode: 'BD',
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        visibility: 'PUBLIC',
        locale: 'en',
        sponsorInfo: [],
        publicSettings: { showSponsors: true, showContact: false, showSchedule: true },
      },
    })
  ).body;
  await request(`/organizations/${organizationId}/tournaments/${tournament.id}/publish`, {
    method: 'POST',
    body: {},
  });
  return tournament;
}

async function generateMatch(organizationId, tournamentId, teams) {
  const generated = await request(
    `/organizations/${organizationId}/tournaments/${tournamentId}/matches/generate`,
    {
      method: 'POST',
      body: {
        format: 'SINGLE_MATCH',
        teamIds: teams.map((team) => team.id),
        startAt: new Date(Date.now() - 60_000).toISOString(),
        intervalMinutes: 120,
        venueIds: [],
        confirmRegeneration: false,
      },
    },
  );
  const match = generated.body.matches[0];
  await request(
    `/organizations/${organizationId}/tournaments/${tournamentId}/matches/${match.id}`,
    { method: 'PATCH', body: { status: 'READY', visibility: 'PUBLIC' } },
  );
  return match;
}

async function run() {
  await refreshCsrf();
  await request('/auth/register', {
    method: 'POST',
    body: { email, password, displayName: `QA ${runId}`, locale: 'en' },
  });
  record('Register user', true);
  const token = await verificationToken();
  await request('/auth/verify-email', { method: 'POST', body: { token } });
  record('Verify user through Mailpit', true);
  await request('/auth/login', { method: 'POST', body: { email, password } });
  const me = await request('/auth/me');
  record('Authenticate active session', me.body.email === email);

  const organization = (
    await request('/organizations', {
      method: 'POST',
      body: {
        name: `QA Organization ${runId}`,
        slug: `qa-org-${runId}`,
        locale: 'en',
        timezone: 'Asia/Dhaka',
      },
    })
  ).body;
  fixture.organizationId = organization.id;
  record('Create organization', Boolean(organization.id));

  const cricketTournament = await createTournament(organization.id, 'cricket', 'qa-cricket');
  fixture.cricketTournamentId = cricketTournament.id;
  fixture.cricketSlug = cricketTournament.slug;
  record('Create and publish cricket tournament', true);

  const cricketTeams = [
    await createTeam(organization.id, 'CricketA'),
    await createTeam(organization.id, 'CricketB'),
  ];
  const cricketPlayers = [
    await createPlayer(organization.id, 'Batter A1'),
    await createPlayer(organization.id, 'Batter A2'),
    await createPlayer(organization.id, 'Batter B1'),
    await createPlayer(organization.id, 'Batter B2'),
  ];
  for (let index = 0; index < cricketPlayers.length; index += 1)
    await addRoster(
      organization.id,
      cricketTournament.id,
      cricketTeams[index < 2 ? 0 : 1].id,
      cricketPlayers[index].id,
      index % 2,
    );
  await registerTeams(organization.id, cricketTournament.id, cricketTeams);
  record('Add cricket teams, players, registrations, and rosters', true);

  const plans = (
    await request(
      `/organizations/${organization.id}/tournaments/${cricketTournament.id}/entitlement/plans`,
    )
  ).body;
  const starter = plans.find((plan) => plan.code === 'STARTER');
  fixture.starterPlanId = starter.id;
  await request(
    `/organizations/${organization.id}/tournaments/${cricketTournament.id}/entitlement/upgrade`,
    { method: 'POST', body: { planId: starter.id, idempotencyKey: randomUUID() } },
  );
  record('Activate local entitlement test package', true);

  const cricketMatch = await generateMatch(organization.id, cricketTournament.id, cricketTeams);
  fixture.cricketMatchId = cricketMatch.id;
  record('Generate cricket fixture', true);
  const overlay = await request(
    `/organizations/${organization.id}/tournaments/${cricketTournament.id}/matches/${cricketMatch.id}/overlay/issue`,
    { method: 'POST', body: {} },
  );
  fixture.overlayToken = overlay.body.token;

  const cricketBase = `/organizations/${organization.id}/tournaments/${cricketTournament.id}/matches/${cricketMatch.id}/events`;
  const scoreLatencyMs = [];
  await score(
    cricketBase,
    [
      { type: 'START_MATCH', idempotencyProbe: true },
      { type: 'START_INNINGS', payload: { batting: 'A' } },
      {
        type: 'SELECT_OPENING_BATTERS',
        payload: { striker: cricketPlayers[0].id, nonStriker: cricketPlayers[1].id },
      },
      { type: 'SELECT_BOWLER', payload: { bowler: cricketPlayers[2].id } },
      { type: 'RECORD_DELIVERY', payload: { runs: 4 } },
      { type: 'END_INNINGS' },
      { type: 'START_INNINGS', payload: { batting: 'B' } },
      {
        type: 'SELECT_OPENING_BATTERS',
        payload: { striker: cricketPlayers[2].id, nonStriker: cricketPlayers[3].id },
      },
      { type: 'SELECT_BOWLER', payload: { bowler: cricketPlayers[0].id } },
      { type: 'RECORD_DELIVERY', payload: { runs: 2 } },
      { type: 'END_INNINGS' },
      { type: 'COMPLETE_MATCH' },
    ],
    scoreLatencyMs,
  );
  fixture.scoreLatencyMs = scoreLatencyMs;
  record('Start and score cricket match', true);

  const publicScore = await request(
    `/public/tournaments/${cricketTournament.slug}/matches/${cricketMatch.id}/snapshot`,
  );
  record('View public cricket score', publicScore.body.snapshot.state.score === 2);
  const overlaySnapshot = await request(`/overlays/${overlay.body.token}/snapshot`);
  record('View OBS overlay snapshot', overlaySnapshot.body.sequence === 12);
  const overlayPage = await fetch(`${overlayUrl}/o/${overlay.body.token}/scorebar`);
  record('Render OBS overlay route', overlayPage.status === 200, `HTTP ${overlayPage.status}`);
  const publicPage = await fetch(
    `${webUrl}/tournaments/${cricketTournament.slug}/matches/${cricketMatch.id}/live`,
  );
  record('Render public live-score route', publicPage.status === 200, `HTTP ${publicPage.status}`);

  await request(
    `/organizations/${organization.id}/tournaments/${cricketTournament.id}/statistics/matches/${cricketMatch.id}/confirm`,
    { method: 'POST', body: { playerOfMatchId: cricketPlayers[0].id } },
  );
  const standings = await request(`/public/tournaments/${cricketTournament.slug}/statistics`);
  record('Confirm match and update points table', standings.body.standings.length === 2);

  const loadMatch = (
    await request(`/organizations/${organization.id}/tournaments/${cricketTournament.id}/matches`, {
      method: 'POST',
      body: {
        code: `LOAD-${runId}`,
        name: 'Milestone 20 score-command load match',
        roundLabel: 'QA load',
        homeTeamId: cricketTeams[0].id,
        awayTeamId: cricketTeams[1].id,
        scheduledAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        visibility: 'PUBLIC',
      },
    })
  ).body;
  await request(
    `/organizations/${organization.id}/tournaments/${cricketTournament.id}/matches/${loadMatch.id}`,
    { method: 'PATCH', body: { status: 'READY', visibility: 'PUBLIC' } },
  );
  const loadBase = `/organizations/${organization.id}/tournaments/${cricketTournament.id}/matches/${loadMatch.id}/events`;
  fixture.loadMatchId = loadMatch.id;
  fixture.loadMatchEventPath = loadBase;
  fixture.loadMatchVersion = await score(
    loadBase,
    [
      { type: 'START_MATCH' },
      { type: 'START_INNINGS', payload: { batting: 'A' } },
      {
        type: 'SELECT_OPENING_BATTERS',
        payload: { striker: cricketPlayers[0].id, nonStriker: cricketPlayers[1].id },
      },
      { type: 'SELECT_BOWLER', payload: { bowler: cricketPlayers[2].id } },
    ],
    scoreLatencyMs,
  );
  const staleCommand = await request(loadBase, {
    method: 'POST',
    expectedStatus: 409,
    body: {
      commandId: randomUUID(),
      expectedVersion: 0,
      eventType: 'RECORD_DELIVERY',
      payload: { runs: 1 },
    },
  });
  record(
    'Offline stale command conflict recovery',
    staleCommand.body.code === 'MATCH_VERSION_CONFLICT',
    `Conflict code ${String(staleCommand.body.code)}`,
  );

  const footballTournament = await createTournament(organization.id, 'football', 'qa-football');
  fixture.footballTournamentId = footballTournament.id;
  fixture.footballSlug = footballTournament.slug;
  const footballTeams = [
    await createTeam(organization.id, 'FootballA'),
    await createTeam(organization.id, 'FootballB'),
  ];
  const footballPlayers = [[], []];
  for (let side = 0; side < 2; side += 1) {
    for (let index = 0; index < 11; index += 1) {
      const player = await createPlayer(
        organization.id,
        `Football ${side}-${index}`,
        index === 0 ? 'GK' : 'MF',
      );
      footballPlayers[side].push(player);
      await addRoster(
        organization.id,
        footballTournament.id,
        footballTeams[side].id,
        player.id,
        index,
      );
    }
  }
  await registerTeams(organization.id, footballTournament.id, footballTeams);
  const footballMatch = await generateMatch(organization.id, footballTournament.id, footballTeams);
  fixture.footballMatchId = footballMatch.id;
  const footballBase = `/organizations/${organization.id}/tournaments/${footballTournament.id}/matches/${footballMatch.id}/events`;
  const baseTime = Date.now();
  await score(
    footballBase,
    [
      {
        type: 'CONFIRM_LINEUP',
        payload: {
          side: 'HOME',
          starters: footballPlayers[0].map(({ id }) => id),
          substitutes: [],
        },
      },
      {
        type: 'CONFIRM_LINEUP',
        payload: {
          side: 'AWAY',
          starters: footballPlayers[1].map(({ id }) => id),
          substitutes: [],
        },
      },
      { type: 'START_MATCH', occurredAt: new Date(baseTime).toISOString() },
      { type: 'START_FIRST_HALF', occurredAt: new Date(baseTime + 1000).toISOString() },
      {
        type: 'RECORD_GOAL',
        payload: { side: 'HOME', playerId: footballPlayers[0][1].id },
        occurredAt: new Date(baseTime + 60_000).toISOString(),
      },
      { type: 'END_FIRST_HALF', occurredAt: new Date(baseTime + 2_701_000).toISOString() },
      { type: 'START_SECOND_HALF', occurredAt: new Date(baseTime + 2_800_000).toISOString() },
      { type: 'END_SECOND_HALF', occurredAt: new Date(baseTime + 5_500_000).toISOString() },
      { type: 'COMPLETE_MATCH', occurredAt: new Date(baseTime + 5_501_000).toISOString() },
    ],
    scoreLatencyMs,
  );
  const footballPublic = await request(
    `/public/tournaments/${footballTournament.slug}/football/matches/${footballMatch.id}`,
  );
  record('Run and publish football match', footballPublic.body.match.state.score.HOME === 1);
  fixture.footballPublicPath = `/public/tournaments/${footballTournament.slug}/football/matches/${footballMatch.id}`;

  fixture.cookie = [...cookieJar.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
  fixture.csrfToken = csrfToken;
  fixture.results = results;
  await mkdir('storage/qa', { recursive: true });
  await writeFile('storage/qa/runtime-fixture.json', JSON.stringify(fixture, null, 2));
  await writeFile('storage/qa/e2e-results.json', JSON.stringify({ runId, results }, null, 2));
  process.stdout.write(
    `${JSON.stringify(
      {
        runId,
        passed: results.length,
        artifact: 'storage/qa/runtime-fixture.json',
      },
      null,
      2,
    )}\n`,
  );
}

run().catch(async (error) => {
  results.push({ name: 'E2E execution', passed: false, detail: error.message });
  await mkdir('storage/qa', { recursive: true });
  await writeFile(
    'storage/qa/e2e-results.json',
    JSON.stringify({ runId, results, failure: error.stack }, null, 2),
  );
  process.stderr.write(`${error.stack}\n`);
  process.exitCode = 1;
});
