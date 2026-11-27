// Sign in with Corporate360 (Seecog's account hub, an OpenID Connect provider) and its plan-change messages.
//
// Corporate360's dashboard opens {web}/sso/c360/start for a company. The web app starts a code flow with PKCE and
// hands the code to POST /auth/c360 (frontend/src/lib/c360.ts). This service trades it for an ID token with the
// client secret, checks it, and signs the person in to the company's organization: set up the first time the
// company's owner opens OpsPick, joined after that. Corporate360 says the person's role there and the company's
// OpsPick plan, which decides limits here (UsageService.corporate360Plan) instead of OpsPick's own billing.
//
// Setting up: when the owner already owns or administers OpsPick workspaces that aren't linked yet, the API asks
// first (needsChoice) whether to connect one of them or create a new one (choose()). A connected workspace keeps
// its own OpsPick billing (c360Billing false); only workspaces created from Corporate360 are billed there.
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource, In, IsNull, QueryFailedError } from 'typeorm';
import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify as cryptoVerify } from 'crypto';
import { generateUuid } from '../../common/utils/uuid.util';
import { UserEntity } from '../users/entities/user.entity';
import { OrganizationEntity } from '../organizations/entities/organization.entity';
import { OrganizationMemberEntity } from '../organizations/entities/organization-member.entity';
import { resolveWorkspaceLogoUrl } from '../organizations/default-workspace-logo';
import { resolveFrontendPublicUrl } from '../../common/utils/frontend-url.util';

export type C360Company = { id: string; name: string; role: 'owner' | 'billing_admin' | 'member' };
export type C360Subscription = {
  status?: string;
  plan?: string | null;
  seats?: number | null;
  trial_ends_at?: string | null;
  period_end?: string | null;
} | null;

export type C360Config = { issuer: string; clientId: string; clientSecret: string; eventsSecret: string };

const KEYS_LIFETIME_MS = 60 * 60 * 1000;
/** Corporate360 role → organization role. Billing admins manage the organization too. */
const ROLE: Record<C360Company['role'], string> = { owner: 'owner', billing_admin: 'admin', member: 'member' };

/** Corporate360 settings, or null when sign-in is off. Read on use, so tests and restarts pick up changes. */
export function c360Config(): C360Config | null {
  const issuer = (process.env.C360_ISSUER ?? '').trim().replace(/\/$/, '');
  const clientId = (process.env.C360_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.C360_CLIENT_SECRET ?? '').trim();
  if (!issuer || !clientId || !clientSecret) return null;
  return { issuer, clientId, clientSecret, eventsSecret: (process.env.C360_EVENTS_SECRET ?? '').trim() };
}

/** The web app's own callback page: the only redirect address a code may be traded for here. */
export function c360CallbackUrl(): string {
  return `${resolveFrontendPublicUrl()}/sso/c360/callback`;
}

/** Where people manage billing for a Corporate360 company (its dashboard). */
export function c360ManageUrl(companyId: string | null | undefined): string | null {
  const config = c360Config();
  return config && companyId ? `${config.issuer}/c/${encodeURIComponent(companyId)}` : null;
}

/** `C360-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`, refused more than 5 minutes either way. */
export function verifyC360Signature(header: string | undefined, rawBody: string, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300 || !parts.v1) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex'));
  const got = Buffer.from(parts.v1);
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * Whether Corporate360 bills this organization: only one created from there. An existing organization that was
 * connected to a Corporate360 company keeps its own OpsPick billing, whatever plan Corporate360 reports for it.
 */
export function billedByCorporate360(org: Pick<OrganizationEntity, 'c360CompanyId' | 'c360Billing' | 'c360Status'> | null | undefined): boolean {
  return Boolean(org?.c360CompanyId && org.c360Billing !== false && org.c360Status);
}

/** The organization columns for a Corporate360 subscription. No subscription means it has ended. */
export function planColumns(s: C360Subscription): Partial<OrganizationEntity> {
  return {
    c360Status: s?.status || 'expired',
    c360Plan: s?.plan ? String(s.plan).slice(0, 40) : null,
    c360Seats: typeof s?.seats === 'number' && s.seats > 0 ? Math.floor(s.seats) : null,
    c360TrialEndsAt: s?.trial_ends_at ? new Date(s.trial_ends_at) : null,
    c360PeriodEnd: s?.period_end ? new Date(s.period_end) : null,
  };
}

export type SignInInput = { code: string; codeVerifier: string; redirectUri: string; nonce: string; iss?: string };
export type ChooseInput = { choiceToken: string; choice: 'connect' | 'new'; organizationId?: string };

/** A pending choice between connecting an existing workspace and creating one, signed by OpsPick (10 minutes). */
type PendingChoice = { uid: string; c360: string; ids: string[]; company: C360Company; subscription: C360Subscription };
const CHOICE_AUDIENCE = 'opspick:c360-choice';
const CHOICE_EXPIRED = 'This choice has expired. Open OpsPick again from Corporate360.';
const LINK_GONE = 'That workspace can’t be connected any more: it was connected already, or you no longer manage it. Open OpsPick again from Corporate360.';

@Injectable()
export class C360Service {
  private readonly logger = new Logger(C360Service.name);
  private keys: { byKid: Map<string, Record<string, unknown>>; expiresAt: number } | null = null;
  /** Tests replace the network with a stand-in Corporate360. */
  fetch: typeof fetch = (...args) => fetch(...args);

  constructor(
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  options() {
    const c = c360Config();
    return c ? { enabled: true, issuer: c.issuer, clientId: c.clientId } : { enabled: false, issuer: null, clientId: null };
  }

  async signIn(body: SignInInput) {
    const c = c360Config();
    if (!c) throw new NotFoundException('Corporate360 sign-in is not set up on this server.');
    // Only our own callback page, so a code meant for somewhere else can't be traded here.
    if (!body.redirectUri || body.redirectUri !== c360CallbackUrl()) throw new BadRequestException('Unknown sign-in address.');
    // RFC 9207: the answer must come from the Corporate360 we asked.
    if (body.iss && body.iss.replace(/\/$/, '') !== c.issuer) throw new BadRequestException('Unknown sign-in service.');

    const claims = await this.exchange(c, body);
    if (claims.nonce !== body.nonce || typeof claims.email !== 'string' || claims.email_verified !== true) {
      throw new UnauthorizedException('Corporate360 did not confirm your email.');
    }
    const company = claims.company as C360Company | undefined;
    if (!company?.id || !company.name) throw new UnauthorizedException('Corporate360 did not say which company to open.');
    const subscription = (claims.subscription as C360Subscription) ?? null;
    const sub = String(claims.sub);
    const email = claims.email.trim().toLowerCase();

    // The company's first open by its owner: a workspace they already run here is connected only once they say so.
    if (company.role === 'owner' && !(await this.dataSource.getRepository(OrganizationEntity).findOne({ where: { c360CompanyId: company.id } }))) {
      const existing = await this.existingUser(sub, email);
      const candidates = existing ? await this.linkCandidates(existing.id) : [];
      if (existing && candidates.length) {
        const pending: PendingChoice = { uid: existing.id, c360: sub, ids: candidates.map((o) => o.id), company: { id: company.id, name: company.name, role: company.role }, subscription };
        return {
          needsChoice: true as const,
          choiceToken: this.jwtService.sign(pending, { secret: this.choiceSecret(), audience: CHOICE_AUDIENCE, expiresIn: '10m' }),
          company: { id: company.id, name: company.name },
          candidates,
        };
      }
    }

    const user = await this.userFor(sub, email, typeof claims.name === 'string' ? claims.name : '');
    return this.session(user, await this.organizationFor(user.id, company, planColumns(subscription)));
  }

  /** The owner's answer to needsChoice: connect one of the workspaces offered, or create a new one. */
  async choose(body: ChooseInput) {
    if (!c360Config()) throw new NotFoundException('Corporate360 sign-in is not set up on this server.');
    let pending: PendingChoice;
    try {
      pending = this.jwtService.verify<PendingChoice>(body.choiceToken, { secret: this.choiceSecret(), audience: CHOICE_AUDIENCE });
    } catch {
      throw new UnauthorizedException(CHOICE_EXPIRED);
    }
    const userRepo = this.dataSource.getRepository(UserEntity);
    const found = await userRepo.findOne({ where: { id: pending.uid } });
    if (!found) throw new UnauthorizedException(CHOICE_EXPIRED);
    const user = this.usable(found);
    const plan = planColumns(pending.subscription ?? null);

    if (body.choice === 'new') {
      await this.linkSub(user, pending.c360);
      return this.session(user, await this.organizationFor(user.id, pending.company, plan));
    }

    const orgId = body.organizationId;
    if (!orgId || !pending.ids.includes(orgId)) throw new ConflictException(LINK_GONE);
    const orgRepo = this.dataSource.getRepository(OrganizationEntity);
    if (await orgRepo.findOne({ where: { c360CompanyId: pending.company.id } })) throw new ConflictException(LINK_GONE);
    if (!(await this.linkCandidates(user.id)).some((o) => o.id === orgId)) throw new ConflictException(LINK_GONE);
    // Sign-in only: the workspace keeps its OpsPick plan and billing. The plan columns are kept for reference.
    const linked = await orgRepo
      .update({ id: orgId, c360CompanyId: IsNull() }, { c360CompanyId: pending.company.id, c360Billing: false, ...plan })
      .catch((err) => {
        if (err instanceof QueryFailedError && String(err.message).includes('Duplicate')) throw new ConflictException(LINK_GONE);
        throw err;
      });
    if (!linked.affected) throw new ConflictException(LINK_GONE);
    await this.linkSub(user, pending.c360);
    return this.session(user, orgId);
  }

  /** What a sign-in returns to the web app: OpsPick's own access token, the person and the workspace to open. */
  private session(user: UserEntity, organizationId: string) {
    const accessToken = this.jwtService.sign({ sub: user.id, email: user.email, roles: user.isPlatformAdmin ? ['SUPER_ADMIN'] : [] });
    return {
      accessToken,
      user: { id: user.id, email: user.email, fullName: user.fullName, avatarUrl: user.avatarUrl ?? undefined, isPlatformAdmin: user.isPlatformAdmin },
      organizationId,
    };
  }

  /** Separate from the sign-in secret, so a pending choice can never be used as an access token or the other way. */
  private choiceSecret() {
    return `${this.config.get<string>('jwt.secret')}:c360-choice`;
  }

  /**
   * Workspaces this person could connect to a Corporate360 company: active ones they own or administer here that
   * aren't linked to Corporate360 yet.
   */
  private async linkCandidates(userId: string): Promise<Array<{ id: string; name: string }>> {
    const memberships = await this.dataSource.getRepository(OrganizationMemberEntity).find({
      where: { userId, status: 'ACTIVE', role: In(['owner', 'admin']) },
    });
    if (!memberships.length) return [];
    const orgs = await this.dataSource.getRepository(OrganizationEntity).find({
      where: { id: In(memberships.map((m) => m.organizationId)), status: 'ACTIVE', isArchived: false, c360CompanyId: IsNull() },
      order: { createdAt: 'ASC' },
    });
    return orgs.map((o) => ({ id: o.id, name: o.name }));
  }

  /** Apply a signed `subscription.updated` message. Returns what happened. */
  async applyEvent(event: { type?: string; company?: { id?: string }; subscription?: C360Subscription }): Promise<string> {
    if (event?.type !== 'subscription.updated' || !event.company?.id) return 'ignored';
    const repo = this.dataSource.getRepository(OrganizationEntity);
    const org = await repo.findOne({ where: { c360CompanyId: String(event.company.id) } });
    if (!org) return 'no_organization';
    await repo.update({ id: org.id }, planColumns(event.subscription ?? null));
    return 'applied';
  }

  private async exchange(c: C360Config, body: SignInInput): Promise<Record<string, any>> {
    const failed = () => new UnauthorizedException('Corporate360 did not confirm your sign-in. Open OpsPick again from your dashboard.');
    try {
      const res = await this.fetch(`${c.issuer}/oauth/token`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.clientSecret)}`).toString('base64')}`,
        },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: body.code, redirect_uri: body.redirectUri, code_verifier: body.codeVerifier }),
      });
      const tokens = (await res.json().catch(() => ({}))) as { id_token?: string };
      if (!res.ok || !tokens.id_token) throw failed();
      return await this.verifyIdToken(c, tokens.id_token, failed);
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      this.logger.warn(`Corporate360 sign-in could not be checked: ${(err as Error).message}`);
      throw failed();
    }
  }

  /**
   * Check an RS256 ID token against Corporate360's published keys. Done here rather than with JwtService, which
   * always checks against OpsPick's own signing secret.
   */
  private async verifyIdToken(c: C360Config, token: string, failed: () => UnauthorizedException): Promise<Record<string, any>> {
    const [h, p, sig] = token.split('.');
    if (!h || !p || !sig) throw failed();
    const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8')) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) throw failed();
    const jwk = await this.signingKey(c.issuer, header.kid);
    if (!jwk) throw failed();
    const ok = cryptoVerify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk as any, format: 'jwk' }), Buffer.from(sig, 'base64url'));
    if (!ok) throw failed();
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')) as Record<string, any>;
    const now = Math.floor(Date.now() / 1000);
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== c.issuer || !audience.includes(c.clientId) || typeof claims.exp !== 'number' || claims.exp < now - 60) throw failed();
    return claims;
  }

  private async signingKey(issuer: string, kid: string) {
    if (this.keys && this.keys.expiresAt > Date.now() && this.keys.byKid.has(kid)) return this.keys.byKid.get(kid)!;
    const res = await this.fetch(`${issuer}/oauth/jwks`);
    if (!res.ok) throw new Error('Could not read Corporate360 keys');
    const { keys } = (await res.json()) as { keys: Array<Record<string, unknown> & { kid: string }> };
    this.keys = { byKid: new Map(keys.map((k) => [k.kid, k])), expiresAt: Date.now() + KEYS_LIFETIME_MS };
    return this.keys.byKid.get(kid) ?? null;
  }

  /** The person by their Corporate360 account, else by email. Corporate360 has proven the email. */
  private async existingUser(sub: string, email: string): Promise<UserEntity | null> {
    const repo = this.dataSource.getRepository(UserEntity);
    const user = (await repo.findOne({ where: { c360Sub: sub } })) ?? (await repo.findOne({ where: { email } }));
    return user ? this.usable(user) : null;
  }

  private async linkSub(user: UserEntity, sub: string) {
    if (!user.c360Sub) await this.dataSource.getRepository(UserEntity).update({ id: user.id }, { c360Sub: sub });
  }

  /** The person by their Corporate360 account, else by email (then linked), else a new account. */
  private async userFor(sub: string, email: string, name: string): Promise<UserEntity> {
    const existing = await this.existingUser(sub, email);
    if (existing) {
      await this.linkSub(existing, sub);
      return existing;
    }
    const repo = this.dataSource.getRepository(UserEntity);
    const id = generateUuid();
    await repo.save(repo.create({
      id,
      email,
      fullName: (name || email.split('@')[0]).slice(0, 150),
      passwordHash: null,
      c360Sub: sub,
      isEmailVerified: true,
    } as Partial<UserEntity>));
    return (await repo.findOne({ where: { id } }))!;
  }

  private usable(user: UserEntity): UserEntity {
    const u = user as UserEntity & { isActive?: boolean; deletedAt?: Date | null };
    if (u.isActive === false || u.deletedAt) throw new UnauthorizedException('This account cannot sign in. Contact your workspace admin.');
    return user;
  }

  /** The company's organization: created on first open (Corporate360 decides the plan), joined after that. */
  private async organizationFor(userId: string, company: C360Company, plan: Partial<OrganizationEntity>): Promise<string> {
    const role = ROLE[company.role] ?? 'member';
    const orgRepo = this.dataSource.getRepository(OrganizationEntity);
    const memberRepo = this.dataSource.getRepository(OrganizationMemberEntity);
    let org = await orgRepo.findOne({ where: { c360CompanyId: company.id } });

    if (!org) {
      // OpsPick records whoever creates a workspace as its owner, so only the company's owner sets it up.
      if (company.role !== 'owner') {
        throw new ConflictException(`OpsPick is not set up for ${company.name} yet. Ask your company’s owner to open it from Corporate360 first.`);
      }
      try {
        org = await this.dataSource.transaction(async (manager) => {
          const id = generateUuid();
          const entity = manager.getRepository(OrganizationEntity).create({
            id,
            name: company.name.slice(0, 150),
            slug: `ws-${generateUuid().replace(/-/g, '')}`,
            ownerId: userId,
            logoUrl: resolveWorkspaceLogoUrl(undefined),
            isArchived: false,
            c360CompanyId: company.id,
            c360Billing: true,
            ...plan,
          });
          await manager.getRepository(OrganizationEntity).save(entity);
          await manager.getRepository(OrganizationMemberEntity).save(
            manager.getRepository(OrganizationMemberEntity).create({ id: generateUuid(), organizationId: id, userId, role: 'owner', status: 'ACTIVE' }),
          );
          return entity;
        });
        return org.id;
      } catch (err) {
        // Two people opened OpsPick for the same company at once: the other one made it.
        if (!(err instanceof QueryFailedError) || !String(err.message).includes('Duplicate')) throw err;
        org = await orgRepo.findOne({ where: { c360CompanyId: company.id } });
        if (!org) throw err;
      }
    }

    if (org.status !== 'ACTIVE' || org.isArchived) throw new ConflictException('This workspace is closed. Contact Seecog support.');
    await orgRepo.update({ id: org.id }, plan);
    const membership = await memberRepo.findOne({ where: { organizationId: org.id, userId } });
    if (membership) {
      if (membership.status !== 'ACTIVE') throw new ConflictException('Your access to this workspace was turned off. Ask an admin.');
      // Owners and billing admins on Corporate360 manage the workspace; nobody loses a role they were given here.
      // A connected workspace was set up here, so its people keep exactly the access it gives them.
      const promote = billedByCorporate360(org) && role !== 'member' && membership.role !== 'owner' && membership.role !== role;
      if (promote) await memberRepo.update({ id: membership.id }, { role });
      return org.id;
    }
    if (billedByCorporate360(org)) await this.assertSeatFree(org, role);
    await memberRepo.save(memberRepo.create({ id: generateUuid(), organizationId: org.id, userId, role, status: 'ACTIVE' }));
    return org.id;
  }

  /** OpsPick is paid per seat on Corporate360: a new person needs a free paid seat (owners always get in). */
  private async assertSeatFree(org: OrganizationEntity, role: string) {
    const seats = (await this.dataSource.getRepository(OrganizationEntity).findOne({ where: { id: org.id } }))?.c360Seats;
    if (!seats || role !== 'member') return;
    const used = await this.dataSource.getRepository(OrganizationMemberEntity).count({ where: { organizationId: org.id, status: 'ACTIVE' } });
    if (used >= seats) {
      throw new ConflictException(`All ${seats} OpsPick seats for this company are in use. Ask your company’s owner to add seats on Corporate360.`);
    }
  }
}

/** Random URL-safe token, for tests and helpers. */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
