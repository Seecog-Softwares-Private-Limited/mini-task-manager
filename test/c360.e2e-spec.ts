/**
 * Sign in with Corporate360: the company's owner sets the workspace up, coworkers join with their Corporate360 role
 * while paid seats last, the plan and seats follow Corporate360 (not OpsPick's own billing), checkout here is refused,
 * and plan-change messages need a fresh, correct signature. An owner who already runs a workspace here is asked
 * whether to connect it (which keeps its OpsPick billing) or create a new one.
 * Needs a MySQL database with OpsPick's migrations run (like the other e2e specs).
 * Run: npx jest test/c360.e2e-spec.ts --runInBand
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { json } from 'express';
import * as request from 'supertest';
import { createHash, createHmac, generateKeyPairSync, randomUUID } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter';
import { C360Service, c360CallbackUrl, verifyC360Signature } from '../src/modules/c360/c360.service';
import { OrganizationEntity } from '../src/modules/organizations/entities/organization.entity';
import { OrganizationMemberEntity } from '../src/modules/organizations/entities/organization-member.entity';
import { UserEntity } from '../src/modules/users/entities/user.entity';
import { SubscriptionEntity } from '../src/modules/billing/entities/subscription.entity';
import { UnifiedBillingService } from '../src/modules/billing/unified-billing.service';

const ISSUER = 'https://hub.test';
const EVENTS_SECRET = 'events-secret-events-secret-1234';
Object.assign(process.env, {
  C360_ISSUER: ISSUER,
  C360_CLIENT_ID: 'opspick',
  C360_CLIENT_SECRET: 'client-secret-client-secret',
  C360_EVENTS_SECRET: EVENTS_SECRET,
});

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const BASIC = `Basic ${Buffer.from('opspick:client-secret-client-secret').toString('base64')}`;
const RUN = Date.now().toString(36);
const COMPANY = `cmp_${RUN}`;
const TRIAL_END = new Date(Math.floor(Date.now() / 1000) * 1000 + 5 * 86_400_000).toISOString();

/** What the stand-in Corporate360 says about the next sign-in, by code. */
const grants = new Map<string, { challenge: string; claims: Record<string, unknown> }>();
const fakeHub: typeof fetch = async (url, init) => {
  if (String(url) === `${ISSUER}/oauth/jwks`) {
    return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] });
  }
  if (String(url) !== `${ISSUER}/oauth/token`) return new Response('{}', { status: 404 });
  if ((init?.headers as Record<string, string>)?.authorization !== BASIC) return Response.json({ error: 'invalid_client' }, { status: 401 });
  const form = new URLSearchParams(String(init?.body));
  const grant = grants.get(form.get('code')!);
  if (!grant || createHash('sha256').update(form.get('code_verifier')!).digest('base64url') !== grant.challenge) {
    return Response.json({ error: 'invalid_grant' }, { status: 400 });
  }
  grants.delete(form.get('code')!);
  const idToken = jwt.sign(grant.claims, privateKey, { algorithm: 'RS256', keyid: 'k1', issuer: ISSUER, audience: 'opspick', expiresIn: '10m' });
  return Response.json({ id_token: idToken, access_token: 'x', token_type: 'Bearer' });
};

type Who = { sub: string; email: string; name: string; role: string };
const person = (key: string, role: string): Who => ({ sub: `u-${key}-${RUN}`, email: `${key}-${RUN}@acmetraders.in`, name: key, role });
const OWNER = person('ananya', 'owner');

// Booting and closing the whole app takes longer than Jest's 5-second default.
jest.setTimeout(60_000);

describe('Sign in with Corporate360', () => {
  let app: INestApplication;
  let db: DataSource;
  let n = 0;

  /** One trip through the web app's callback: Corporate360 vouches for `who`, the web app hands the code to the API. */
  function openFromHub(who: Who, opts: { seats?: number; status?: string; nonce?: string; redirectUri?: string; company?: { id: string; name: string } } = {}) {
    const verifier = 'v'.repeat(43) + n;
    const code = `code-${++n}-xxxxxxxx`;
    grants.set(code, {
      challenge: createHash('sha256').update(verifier).digest('base64url'),
      claims: {
        sub: who.sub, email: who.email, email_verified: true, name: who.name, nonce: 'nonce-nonce-nonce-1',
        company: { ...(opts.company ?? { id: COMPANY, name: 'Acme Traders' }), role: who.role },
        subscription: { status: opts.status ?? 'trialing', plan: 'starter', seats: opts.seats ?? 3, trial_ends_at: TRIAL_END, period_end: null },
      },
    });
    return request(app.getHttpServer()).post('/api/v1/auth/c360').send({
      code, codeVerifier: verifier, redirectUri: opts.redirectUri ?? c360CallbackUrl(), nonce: opts.nonce ?? 'nonce-nonce-nonce-1', iss: ISSUER,
    });
  }

  const sign = (body: string, t = Math.floor(Date.now() / 1000), secret = EVENTS_SECRET) =>
    `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
  const sendEvent = (status: string, header?: string, company = COMPANY) => {
    const body = JSON.stringify({ id: randomUUID(), type: 'subscription.updated', company: { id: company, name: 'Acme Traders' }, subscription: { status, plan: 'starter', seats: 3, period_end: '2027-01-01T00:00:00.000Z' } });
    return request(app.getHttpServer()).post('/api/v1/c360/events').set('content-type', 'application/json').set('c360-signature', header ?? sign(body)).send(body);
  };

  let orgId: string;
  let ownerToken: string;
  const asOwner = (req: request.Test) => req.set('Authorization', `Bearer ${ownerToken}`).set('X-Organization-Id', orgId);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    // As main.ts: keep the exact bytes for signed webhooks.
    app.use(json({ verify: (req, _res, buf) => { (req as { rawBody?: Buffer }).rawBody = buf; } }));
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    app.get(C360Service).fetch = fakeHub;
    db = app.get(getDataSourceToken()) as DataSource;
  });
  afterAll(async () => {
    await app?.close();
  });

  it('plan-change signatures must be fresh and correct', () => {
    const body = '{"type":"subscription.updated"}';
    expect(verifyC360Signature(sign(body), body, EVENTS_SECRET)).toBe(true);
    expect(verifyC360Signature(sign(body, undefined, 'another-secret'), body, EVENTS_SECRET)).toBe(false);
    expect(verifyC360Signature(sign(body), `${body} `, EVENTS_SECRET)).toBe(false);
    expect(verifyC360Signature(sign(body, Math.floor(Date.now() / 1000) - 600), body, EVENTS_SECRET)).toBe(false);
  });

  it('says where to sign in', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/c360/options');
    expect(res.body).toEqual({ enabled: true, issuer: ISSUER, clientId: 'opspick' });
  });

  it('a member cannot open the company before its owner has set it up', async () => {
    const res = await openFromHub(person('early', 'member'));
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/not set up for Acme Traders yet/);
  });

  it('the owner’s first open creates the workspace, linked to Corporate360', async () => {
    const res = await openFromHub(OWNER);
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    orgId = res.body.organizationId;
    ownerToken = res.body.accessToken;
    const org = await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: orgId } });
    expect(org).toMatchObject({ name: 'Acme Traders', c360CompanyId: COMPANY, c360Status: 'trialing', c360Plan: 'starter', c360Seats: 3 });
    const owner = await db.getRepository(UserEntity).findOneOrFail({ where: { email: OWNER.email } });
    expect(owner.c360Sub).toBe(OWNER.sub);
    expect(org.ownerId).toBe(owner.id);
    // No subscription of OpsPick's own: Corporate360 bills it.
    expect(await db.getRepository(SubscriptionEntity).count({ where: { organizationId: orgId } })).toBe(0);
  });

  it('opening again signs the owner in to the same workspace', async () => {
    const res = await openFromHub(OWNER);
    expect(res.body.organizationId).toBe(orgId);
    expect(await db.getRepository(OrganizationEntity).count({ where: { c360CompanyId: COMPANY } })).toBe(1);
  });

  it('coworkers join with their Corporate360 role while paid seats last', async () => {
    const admin = await openFromHub(person('accounts', 'billing_admin'));
    const member = await openFromHub(person('ravi', 'member'));
    expect([admin.status, member.status]).toEqual([200, 200]);
    const roles = await db.getRepository(OrganizationMemberEntity).find({ where: { organizationId: orgId } });
    expect(roles.map((m) => m.role).sort()).toEqual(['admin', 'member', 'owner']);

    const fourth = await openFromHub(person('meera', 'member'));
    expect(fourth.status).toBe(409);
    expect(fourth.body.message).toMatch(/All 3 OpsPick seats .* are in use/);
  });

  it('refuses a wrong nonce and a foreign callback address', async () => {
    expect((await openFromHub(OWNER, { nonce: 'another-nonce-12345' })).status).toBe(401);
    expect((await openFromHub(OWNER, { redirectUri: 'https://evil.test/sso/c360/callback' })).status).toBe(400);
  });

  it('billing shows the Corporate360 plan and seats, and OpsPick’s own checkout is refused', async () => {
    const usage = await asOwner(request(app.getHttpServer()).get('/api/v1/billing/usage'));
    expect(usage.status).toBe(200);
    expect(usage.body).toMatchObject({ planSlug: 'starter', subscriptionStatus: 'TRIAL', isTrial: true, managedBy: { name: 'Corporate360', url: `${ISSUER}/c/${COMPANY}` } });
    expect(usage.body.users.limit).toBe(3);
    const sub = await asOwner(request(app.getHttpServer()).get('/api/v1/billing/subscription'));
    expect(sub.body).toMatchObject({ planSlug: 'starter', status: 'TRIAL', managedBy: { name: 'Corporate360' } });

    for (const path of ['create-order', 'verify-payment', 'cancel', 'downgrade', 'trial/start']) {
      const res = await asOwner(request(app.getHttpServer()).post(`/api/v1/billing/${path}`)).send({});
      expect([path, res.status]).toEqual([path, 409]);
      expect(res.body.error).toBe('billed_by_corporate360');
    }
  });

  it('an invite beyond the paid seats is refused, pointing to Corporate360', async () => {
    const res = await asOwner(request(app.getHttpServer()).post(`/api/v1/organizations/${orgId}/invitations`)).send({ email: `extra-${RUN}@acmetraders.in`, role: 'member' });
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).toMatch(/Corporate360/);
  });

  it('the owner buying a plan of their own here does not change the workspace', async () => {
    const owner = await db.getRepository(UserEntity).findOneOrFail({ where: { email: OWNER.email } });
    await app.get(UnifiedBillingService).syncUserPlanToOwnedOrganizations(owner.id, 'gold');
    expect(await db.getRepository(SubscriptionEntity).count({ where: { organizationId: orgId } })).toBe(0);
  });

  it('plan changes from Corporate360 apply; an ended plan falls back to the free plan', async () => {
    expect((await sendEvent('expired', 't=1,v1=00')).status).toBe(401);
    expect((await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: orgId } })).c360Status).toBe('trialing');

    expect((await sendEvent('expired')).body).toEqual({ ok: true, result: 'applied' });
    let usage = await asOwner(request(app.getHttpServer()).get('/api/v1/billing/usage'));
    expect(usage.body).toMatchObject({ planSlug: 'free', subscriptionStatus: 'EXPIRED' });

    await sendEvent('active');
    usage = await asOwner(request(app.getHttpServer()).get('/api/v1/billing/usage'));
    expect(usage.body).toMatchObject({ planSlug: 'starter', subscriptionStatus: 'ACTIVE', users: { limit: 3 } });
  });

  it('messages for a company never opened here are acknowledged and ignored', async () => {
    const body = JSON.stringify({ type: 'subscription.updated', company: { id: 'cmp_unknown' }, subscription: { status: 'active' } });
    const res = await request(app.getHttpServer()).post('/api/v1/c360/events').set('content-type', 'application/json').set('c360-signature', sign(body)).send(body);
    expect(res.body).toEqual({ ok: true, result: 'no_organization' });
  });

  describe('an owner who already runs a workspace here', () => {
    const choose = (body: Record<string, unknown>) => request(app.getHttpServer()).post('/api/v1/auth/c360/choose').send(body);
    const as = (token: string, org: string, req: request.Test) => req.set('Authorization', `Bearer ${token}`).set('X-Organization-Id', org);
    const companyOf = (key: string) => ({ id: `cmp_${key}_${RUN}`, name: `${key} Pvt Ltd` });

    /** An OpsPick account made here (not from Corporate360), as `person(key)` signs in on Corporate360. */
    async function localUser(key: string) {
      const repo = db.getRepository(UserEntity);
      const id = randomUUID();
      await repo.save(repo.create({ id, email: person(key, 'owner').email, fullName: key, passwordHash: null, isEmailVerified: true } as Partial<UserEntity>));
      return id;
    }
    async function workspace(name: string, ownerId: string, members: Array<[string, string, string?]> = []) {
      const id = randomUUID();
      await db.getRepository(OrganizationEntity).save(
        db.getRepository(OrganizationEntity).create({ id, name, slug: `ws-${randomUUID().replace(/-/g, '')}`, ownerId, isArchived: false }),
      );
      const memberRepo = db.getRepository(OrganizationMemberEntity);
      for (const [userId, role, status] of [[ownerId, 'owner'], ...members] as Array<[string, string, string?]>) {
        await memberRepo.save(memberRepo.create({ id: randomUUID(), organizationId: id, userId, role, status: status ?? 'ACTIVE' }));
      }
      return id;
    }

    it('is asked first, connects it, and the workspace keeps its OpsPick plan and billing', async () => {
      const ownerId = await localUser('kavya');
      const ws = await workspace('Kavya Exports', ownerId);
      const company = companyOf('kavya');
      const kavya = person('kavya', 'owner');

      const asked = await openFromHub(kavya, { company, seats: 2 });
      expect(asked.status).toBe(200);
      expect(asked.body).toMatchObject({ needsChoice: true, company, candidates: [{ id: ws, name: 'Kavya Exports' }] });
      expect(asked.body.accessToken).toBeUndefined();
      expect(await db.getRepository(OrganizationEntity).count({ where: { c360CompanyId: company.id } })).toBe(0);

      // Signed in to it as it was, to compare.
      const localToken = app.get(JwtService).sign({ sub: ownerId, email: kavya.email, roles: [] });
      const before = await as(localToken, ws, request(app.getHttpServer()).get('/api/v1/billing/usage'));
      expect(before.status).toBe(200);
      expect(before.body.managedBy).toBeUndefined();

      const res = await choose({ choiceToken: asked.body.choiceToken, choice: 'connect', organizationId: ws });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ organizationId: ws, user: { id: ownerId } });
      const org = await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: ws } });
      expect(org).toMatchObject({ c360CompanyId: company.id, c360Billing: false, c360Status: 'trialing', name: 'Kavya Exports' });
      expect((await db.getRepository(UserEntity).findOneOrFail({ where: { id: ownerId } })).c360Sub).toBe(kavya.sub);

      const token = res.body.accessToken;
      const after = await as(token, ws, request(app.getHttpServer()).get('/api/v1/billing/usage'));
      expect(after.body).toEqual(before.body);
      const checkout = await as(token, ws, request(app.getHttpServer()).post('/api/v1/billing/create-order')).send({});
      expect(checkout.body.error).not.toBe('billed_by_corporate360');

      // Plan messages are kept for reference but don't change its limits or billing.
      expect((await sendEvent('expired', undefined, company.id)).body.result).toBe('applied');
      expect((await as(token, ws, request(app.getHttpServer()).get('/api/v1/billing/usage'))).body).toEqual(before.body);
      expect((await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: ws } })).c360Status).toBe('expired');

      // Next time they come straight in, and the same choice can't be used again.
      const again = await openFromHub(kavya, { company });
      expect(again.body).toMatchObject({ organizationId: ws });
      expect(again.body.needsChoice).toBeUndefined();
      expect((await choose({ choiceToken: asked.body.choiceToken, choice: 'connect', organizationId: ws })).status).toBe(409);
    });

    it('an admin (not the owner) can connect it, keeps their role, and OpsPick checkout still works there', async () => {
      const ownerId = await localUser('founder');
      const adminId = await localUser('rohan');
      const ws = await workspace('Founder Works', ownerId, [[adminId, 'admin']]);
      const company = companyOf('rohan');

      const asked = await openFromHub(person('rohan', 'owner'), { company });
      expect(asked.body).toMatchObject({ needsChoice: true, candidates: [{ id: ws }] });
      const res = await choose({ choiceToken: asked.body.choiceToken, choice: 'connect', organizationId: ws });
      expect(res.status).toBe(200);
      const roles = await db.getRepository(OrganizationMemberEntity).find({ where: { organizationId: ws } });
      expect(roles.find((m) => m.userId === adminId)?.role).toBe('admin');

      const checkout = await as(res.body.accessToken, ws, request(app.getHttpServer()).post('/api/v1/billing/create-order')).send({});
      expect(checkout.status).not.toBe(409);
      expect(checkout.body.error).not.toBe('billed_by_corporate360');
      // Opening again doesn't make them an owner of a workspace that was set up here.
      await openFromHub(person('rohan', 'owner'), { company });
      expect((await db.getRepository(OrganizationMemberEntity).findOneOrFail({ where: { organizationId: ws, userId: adminId } })).role).toBe('admin');
    });

    it('"create a new workspace instead" makes one billed on Corporate360 and leaves theirs alone', async () => {
      const ownerId = await localUser('isha');
      const ws = await workspace('Isha Studio', ownerId);
      const company = companyOf('isha');

      const asked = await openFromHub(person('isha', 'owner'), { company, seats: 4 });
      const res = await choose({ choiceToken: asked.body.choiceToken, choice: 'new' });
      expect(res.status).toBe(200);
      expect(res.body.organizationId).not.toBe(ws);
      const made = await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: res.body.organizationId } });
      expect(made).toMatchObject({ name: company.name, c360CompanyId: company.id, c360Billing: true, c360Seats: 4, ownerId });
      expect((await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: ws } })).c360CompanyId).toBeNull();

      const usage = await as(res.body.accessToken, made.id, request(app.getHttpServer()).get('/api/v1/billing/usage'));
      expect(usage.body).toMatchObject({ managedBy: { name: 'Corporate360' }, users: { limit: 4 } });
      const checkout = await as(res.body.accessToken, made.id, request(app.getHttpServer()).post('/api/v1/billing/create-order')).send({});
      expect(checkout.body.error).toBe('billed_by_corporate360');
    });

    it('refuses a changed, expired or foreign choice token, and a workspace that was not offered', async () => {
      const ownerId = await localUser('dev');
      const ws = await workspace('Dev Labs', ownerId);
      const otherOwner = await localUser('someone');
      const notOffered = await workspace('Someone Else Ltd', otherOwner);
      const company = companyOf('dev');

      const asked = await openFromHub(person('dev', 'owner'), { company });
      const token: string = asked.body.choiceToken;
      const [h, p, sig] = token.split('.');
      const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
      const altered = `${h}.${Buffer.from(JSON.stringify({ ...claims, ids: [...claims.ids, notOffered] })).toString('base64url')}.${sig}`;
      const secret = app.get(ConfigService).get<string>('jwt.secret')!;
      const { iat: _iat, exp: _exp, ...rest } = claims;
      const expired = jwt.sign({ ...rest, exp: Math.floor(Date.now() / 1000) - 5 }, `${secret}:c360-choice`);
      // Signed with OpsPick's sign-in secret, as an access token is: not a choice token.
      const accessToken = jwt.sign({ ...rest }, secret, { expiresIn: '10m' });

      for (const t of [altered, expired, accessToken]) {
        const res = await choose({ choiceToken: t, choice: 'connect', organizationId: ws });
        expect(res.status).toBe(401);
        expect(res.body.message).toMatch(/expired/);
      }
      expect((await choose({ choiceToken: token, choice: 'connect', organizationId: notOffered })).status).toBe(409);
      expect((await choose({ choiceToken: token, choice: 'connect', organizationId: randomUUID() })).status).toBe(409);
      expect((await choose({ choiceToken: token, choice: 'connect' })).status).toBe(409);
      expect((await choose({ choiceToken: token, choice: 'maybe', organizationId: ws })).status).toBe(400);

      // No longer an admin by the time they answer: refused, and nothing is linked.
      await db.getRepository(OrganizationMemberEntity).update({ organizationId: ws, userId: ownerId }, { status: 'INACTIVE' });
      expect((await choose({ choiceToken: token, choice: 'connect', organizationId: ws })).status).toBe(409);
      expect((await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: ws } })).c360CompanyId).toBeNull();
    });

    it('a plain member of a workspace is not offered it', async () => {
      const ownerId = await localUser('boss');
      const memberId = await localUser('neha');
      const ws = await workspace('Boss Traders', ownerId, [[memberId, 'member']]);
      const company = companyOf('neha');

      const res = await openFromHub(person('neha', 'owner'), { company });
      expect(res.status).toBe(200);
      expect(res.body.needsChoice).toBeUndefined();
      expect(res.body.organizationId).not.toBe(ws);
      expect((await db.getRepository(OrganizationEntity).findOneOrFail({ where: { id: res.body.organizationId } })).c360Billing).toBe(true);
    });
  });
});
