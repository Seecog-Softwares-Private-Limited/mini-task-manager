/**
 * Sign in with Corporate360: the company's owner sets the workspace up, coworkers join with their Corporate360 role
 * while paid seats last, the plan and seats follow Corporate360 (not OpsPick's own billing), checkout here is refused,
 * and plan-change messages need a fresh, correct signature.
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
  function openFromHub(who: Who, opts: { seats?: number; status?: string; nonce?: string; redirectUri?: string } = {}) {
    const verifier = 'v'.repeat(43) + n;
    const code = `code-${++n}-xxxxxxxx`;
    grants.set(code, {
      challenge: createHash('sha256').update(verifier).digest('base64url'),
      claims: {
        sub: who.sub, email: who.email, email_verified: true, name: who.name, nonce: 'nonce-nonce-nonce-1',
        company: { id: COMPANY, name: 'Acme Traders', role: who.role },
        subscription: { status: opts.status ?? 'trialing', plan: 'starter', seats: opts.seats ?? 3, trial_ends_at: TRIAL_END, period_end: null },
      },
    });
    return request(app.getHttpServer()).post('/api/v1/auth/c360').send({
      code, codeVerifier: verifier, redirectUri: opts.redirectUri ?? c360CallbackUrl(), nonce: opts.nonce ?? 'nonce-nonce-nonce-1', iss: ISSUER,
    });
  }

  const sign = (body: string, t = Math.floor(Date.now() / 1000), secret = EVENTS_SECRET) =>
    `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
  const sendEvent = (status: string, header?: string) => {
    const body = JSON.stringify({ id: randomUUID(), type: 'subscription.updated', company: { id: COMPANY, name: 'Acme Traders' }, subscription: { status, plan: 'starter', seats: 3, period_end: '2027-01-01T00:00:00.000Z' } });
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
});
