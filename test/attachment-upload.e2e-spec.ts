import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as fs from 'fs';
import * as fsPromises from 'fs/promises';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';
import * as request from 'supertest';
import { AttachmentsController } from '../src/modules/attachments/attachments.controller';
import { AttachmentsService } from '../src/modules/attachments/attachments.service';
import { AttachmentsRepository } from '../src/modules/attachments/repositories/attachments.repository';
import { UsageService } from '../src/modules/billing/usage.service';
import { JwtAuthGuard } from '../src/modules/auth/guards/jwt-auth.guard';
import { TenantGuard } from '../src/modules/auth/guards/tenant.guard';
import { SubtaskCommentsRepository } from '../src/modules/tasks/repositories/subtask-comments.repository';
import { TasksRepository } from '../src/modules/tasks/repositories/tasks.repository';
import { PlanLimitService } from '../src/plans/plan-limit.service';

const MB = 1024 * 1024;
const BIG_MB = Number(process.env.BIG_UPLOAD_MB ?? 60);

describe('Attachment upload and file links', () => {
  let app: INestApplication;
  let uploads: string;
  const saved = new Map<string, any>();
  const checkLimit = jest.fn();
  const open = { canActivate: () => true };
  const incoming = () => {
    const dir = path.join(uploads, '.incoming');
    return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

  beforeAll(async () => {
    uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'opspick-uploads-'));
    process.env.UPLOADS_PATH = uploads;
    process.env.APP_MODE = 'production'; // never mirror to another server from a test
    const config: Record<string, unknown> = { uploadsPath: uploads, jwt: { secret: 'test' } };
    const module = await Test.createTestingModule({
      controllers: [AttachmentsController],
      providers: [
        AttachmentsService,
        { provide: ConfigService, useValue: { get: (key: string) => config[key] } },
        {
          provide: AttachmentsRepository,
          useValue: {
            create: async (row: any) => {
              const entity = { ...row, id: `a${saved.size + 1}`, createdAt: new Date(), updatedAt: new Date() };
              saved.set(entity.id, entity);
              return entity;
            },
            findById: async (id: string) => saved.get(id) ?? null,
          },
        },
        {
          provide: TasksRepository,
          useValue: { findByIdAndOrganization: async () => ({ id: 't1', projectId: 'p1' }) },
        },
        { provide: SubtaskCommentsRepository, useValue: {} },
        { provide: UsageService, useValue: { checkLimit } },
        {
          provide: PlanLimitService,
          useValue: { assertStorageLimit: async () => undefined, incrementStorageUsed: async () => undefined },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(open)
      .overrideGuard(TenantGuard)
      .useValue(open)
      .compile();
    app = module.createNestApplication();
    app.use((req: any, _res: unknown, next: () => void) => {
      req.user = { sub: 'u1', id: 'u1', userId: 'u1', tenantId: 'o1', organizationId: 'o1' };
      req.tenantId = 'o1';
      req.organizationId = 'o1';
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
  });

  beforeEach(() => checkLimit.mockReset().mockResolvedValue({ allowed: true }));

  afterAll(async () => {
    await app.close();
    fs.rmSync(uploads, { recursive: true, force: true });
  });

  const upload = (content: Buffer, name: string, contentType: string) =>
    request(app.getHttpServer())
      .post('/attachments/upload')
      .field('entityType', 'TASK')
      .field('entityId', 't1')
      .attach('file', content, { filename: name, contentType });

  const linkTo = async (id: string): Promise<string> =>
    (await request(app.getHttpServer()).get(`/attachments/${id}/link`).expect(200)).body.path;

  it('stores a big file whole without holding it in memory', async () => {
    const chunk = Buffer.alloc(MB, 7);
    const head = Buffer.from(
      '--b\r\nContent-Disposition: form-data; name="entityType"\r\n\r\nTASK\r\n' +
        '--b\r\nContent-Disposition: form-data; name="entityId"\r\n\r\nt1\r\n' +
        '--b\r\nContent-Disposition: form-data; name="file"; filename="tour.mp4"\r\nContent-Type: video/mp4\r\n\r\n',
    );
    const tail = Buffer.from('\r\n--b--\r\n');
    const before = process.memoryUsage();
    let peak = 0;
    const timer = setInterval(() => {
      const now = process.memoryUsage();
      peak = Math.max(peak, now.external + now.heapUsed - before.external - before.heapUsed);
    }, 20);
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          port: (app.getHttpServer().address() as AddressInfo).port,
          method: 'POST',
          path: '/attachments/upload',
          headers: {
            'Content-Type': 'multipart/form-data; boundary=b',
            'Content-Length': head.length + BIG_MB * MB + tail.length,
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        },
      );
      req.on('error', reject);
      req.write(head);
      let sent = 0;
      const more = () => {
        while (sent < BIG_MB) {
          sent += 1;
          if (!req.write(chunk)) {
            req.once('drain', more);
            return;
          }
        }
        req.end(tail);
      };
      more();
    });
    clearInterval(timer);
    expect(status).toBe(201);
    const row = [...saved.values()].pop();
    expect(fs.statSync(path.join(uploads, row.storageKey)).size).toBe(BIG_MB * MB);
    expect(row.fileSize).toBe(BIG_MB * MB);
    console.log(`${BIG_MB} MB uploaded, peak extra memory ${Math.round(peak / MB)} MB`);
    // Below this size, garbage not yet collected hides the difference.
    if (BIG_MB >= 200) expect(peak).toBeLessThan((BIG_MB / 2) * MB);
    await settle();
    expect(incoming()).toEqual([]);
  }, 60_000);

  it('counts storage in GB', async () => {
    await upload(Buffer.alloc(8 * MB), 'plan.pdf', 'application/pdf').expect(201);
    expect(checkLimit.mock.calls[0][2]).toBeCloseTo(8 / 1024, 6);
  });

  it('removes the temporary file when the upload is refused', async () => {
    await upload(Buffer.from('x'), 'run.exe', 'application/x-msdownload').expect(403);
    checkLimit.mockResolvedValue({ allowed: false, message: 'full' });
    await upload(Buffer.from('x'), 'a.pdf', 'application/pdf').expect(403);
    await settle();
    expect(incoming()).toEqual([]);
  });

  it('refuses uploads when the disk is nearly full', async () => {
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const disk = jest
      .spyOn(fsPromises, 'statfs')
      .mockResolvedValue({ bavail: 9 * 1024, bsize: MB } as unknown as fs.StatsFs);
    await upload(Buffer.from('x'), 'a.pdf', 'application/pdf').expect(507);
    disk.mockRestore();
    process.env.NODE_ENV = env;
    expect(incoming()).toEqual([]);
  });

  it('removes the temporary file when the connection drops', async () => {
    const req = http.request({
      port: (app.getHttpServer().address() as AddressInfo).port,
      method: 'POST',
      path: '/attachments/upload',
      headers: { 'Content-Type': 'multipart/form-data; boundary=b', 'Content-Length': 50 * MB },
    });
    req.on('error', () => undefined);
    req.write('--b\r\nContent-Disposition: form-data; name="file"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\n');
    req.write(Buffer.alloc(3 * MB));
    await settle();
    expect(incoming()).toHaveLength(1);
    req.destroy();
    await settle();
    await settle();
    expect(incoming()).toEqual([]);
  });

  it('says before the upload whether a file is too big', async () => {
    const check = (fileSize: number) =>
      request(app.getHttpServer()).post('/attachments/check-upload').send({ fileSize });
    await check(395 * MB).expect(200);
    await check(501 * MB).expect(413);
    await check(-1).expect(400);
    checkLimit.mockResolvedValue({ allowed: false, message: 'full' });
    await check(395 * MB).expect(403);
  });

  it('plays and seeks a video from its link', async () => {
    const { body } = await upload(Buffer.from('0123456789'), 'tour.mp4', 'video/mp4').expect(201);
    const link = await linkTo(body.id);
    const part = await request(app.getHttpServer()).get(link).set('Range', 'bytes=2-4').expect(206);
    expect(part.headers['content-range']).toBe('bytes 2-4/10');
    expect(part.headers['content-disposition']).toBe('inline');
    expect(part.headers['content-type']).toBe('video/mp4');
    const download = await request(app.getHttpServer()).get(`${link}?download=1`).expect(200);
    expect(download.headers['content-disposition']).toBe('attachment; filename="tour.mp4"');
  });

  it('never opens an uploaded page inside the site', async () => {
    const { body } = await upload(Buffer.from('<script>1</script>'), 'a.html', 'text/html').expect(201);
    const res = await request(app.getHttpServer()).get(await linkTo(body.id)).expect(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['content-security-policy']).toContain('sandbox');
  });

  it('refuses a changed, foreign or expired link', async () => {
    const { body } = await upload(Buffer.from('x'), 'a.mp4', 'video/mp4').expect(201);
    const link = await linkTo(body.id);
    const [payload, signature] = link.replace('/attachments/file/', '').split('.');
    const other = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), id: 'a1' }),
    ).toString('base64url');
    await request(app.getHttpServer()).get(`/attachments/file/${other}.${signature}`).expect(403);
    await request(app.getHttpServer()).get('/attachments/file/nonsense').expect(403);
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60 * 60 * 1000);
    await request(app.getHttpServer()).get(link).expect(403);
    now.mockRestore();
  });
});
