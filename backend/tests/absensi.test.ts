jest.mock('web-push', () => ({
  __esModule: true,
  default: {
    generateVAPIDKeys: jest.fn(() => ({ publicKey: 'test-pub', privateKey: 'test-priv' })),
    setVapidDetails: jest.fn(),
    sendNotification: jest.fn(async () => ({})),
  },
}));

import request from 'supertest';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { createHash, generateKeyPairSync, sign } from 'crypto';
import app from '../src/index';
import { prisma } from '../src/lib/prisma';
import { localDate } from '../src/services/workforce.service';
import { mockStorageObjects } from './setup';
import { uploadFile, StorageUploadError } from '../src/services/storage.service';

describe('Absensi & GPS API Tests', () => {
  const testPassword = 'password123';
  let areaId = '';
  let staffId = '';
  let token = '';
  let jpegBuffer: Buffer;

  beforeAll(async () => {
    jpegBuffer = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 3,
        background: { r: 30, g: 215, b: 96 },
      },
    })
      .jpeg()
      .toBuffer();

    await prisma.absensi.deleteMany({ where: { staff: { nik: 'TEST-ABS-001' } } });
    await prisma.staff.deleteMany({ where: { nik: 'TEST-ABS-001' } });
    await prisma.areaTugas.deleteMany({ where: { nama: 'Test Area Absensi' } });

    const area = await prisma.areaTugas.create({
      data: {
        nama: 'Test Area Absensi',
        lat: -6.2,
        lng: 106.816666,
        radius_meter: 100,
        aktif: true,
      },
    });
    areaId = area.id;

    const password_hash = await bcrypt.hash(testPassword, 10);
    const staff = await prisma.staff.create({
      data: {
        nik: 'TEST-ABS-001',
        nama: 'Test Satpam <Absensi>',
        password_hash,
        divisi: 'KEAMANAN',
        role: 'SATPAM',
        area_tugas_id: areaId,
        aktif: true,
      },
    });
    staffId = staff.id;

    const loginRes = await request(app).post('/auth/login').send({
      nik: 'TEST-ABS-001',
      password: testPassword,
    });
    token = loginRes.body.data.token;
  });

  afterAll(async () => {
    await prisma.deviceChallenge.deleteMany({ where: { staff_id: staffId } });
    await prisma.registeredDevice.deleteMany({ where: { staff_id: staffId } });
    await prisma.absensi.deleteMany({ where: { staff_id: staffId } });
    await prisma.shiftInstance.deleteMany({ where: { staff_id: staffId } });
    await prisma.scheduleVersion.deleteMany({ where: { staff_id: staffId } });
    await prisma.jadwalKerja.deleteMany({ where: { staff_id: staffId } });
    await prisma.workforceAudit.deleteMany({ where: { actor_id: staffId } });
    await prisma.staff.deleteMany({ where: { id: staffId } });
    await prisma.areaTugas.deleteMany({ where: { id: areaId } });
  });

  it('mengembalikan 503 tanpa menyimpan absensi ketika penyimpanan foto gagal', async () => {
    jest.mocked(uploadFile).mockRejectedValueOnce(new StorageUploadError());
    const res = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .attach('foto', jpegBuffer, 'attendance.jpg');

    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe('STORAGE_UNAVAILABLE');
    expect(await prisma.absensi.count({ where: { staff_id: staffId } })).toBe(0);
  });

  it('POST /absensi/masuk ditolak jika foto tidak disertakan', async () => {
    const res = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .send({ lat: -6.2, lng: 106.816666, akurasi_gps: 10 });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /absensi/masuk ditolak jika akurasi GPS > 50 meter', async () => {
    const res = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .field('akurasi_gps', '75')
      .attach('foto', jpegBuffer, { filename: 'selfie.jpg', contentType: 'image/jpeg' });

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('GPS_VALIDATION_FAILED');
  });

  it('POST /absensi/masuk ditolak jika GPS di luar radius area tugas', async () => {
    const res = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .field('lat', '-6.1')
      .field('lng', '106.8')
      .field('akurasi_gps', '12')
      .attach('foto', jpegBuffer, { filename: 'selfie.jpg', contentType: 'image/jpeg' });

    expect(res.statusCode).toBe(400);
    expect(res.body.code).toBe('GPS_VALIDATION_FAILED');
    expect(res.body.message).toContain('luar area tugas');
  });

  it('POST /absensi/masuk -> istirahat -> keluar berhasil penuh dengan watermark + upload', async () => {
    const masukRes = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .field('akurasi_gps', '8')
      .attach('foto', jpegBuffer, { filename: 'masuk.jpg', contentType: 'image/jpeg' });

    expect(masukRes.statusCode).toBe(200);
    expect(masukRes.body.success).toBe(true);
    expect(masukRes.body.data.jenis).toBe('MASUK');
    expect(mockStorageObjects.size).toBeGreaterThan(0);

    // Duplicate MASUK rejected
    const dupMasukRes = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .field('akurasi_gps', '8')
      .attach('foto', jpegBuffer, { filename: 'dup.jpg', contentType: 'image/jpeg' });
    expect(dupMasukRes.statusCode).toBe(400);

    const startBreakRes = await request(app)
      .post('/absensi/mulai-istirahat')
      .set('Authorization', `Bearer ${token}`)
      .send({ lat: -6.2, lng: 106.816666 });
    expect(startBreakRes.statusCode).toBe(200);

    const endBreakRes = await request(app)
      .post('/absensi/selesai-istirahat')
      .set('Authorization', `Bearer ${token}`)
      .send({ lat: -6.2, lng: 106.816666 });
    expect(endBreakRes.statusCode).toBe(200);

    const keluarRes = await request(app)
      .post('/absensi/keluar')
      .set('Authorization', `Bearer ${token}`)
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .field('akurasi_gps', '10')
      .attach('foto', jpegBuffer, { filename: 'keluar.jpg', contentType: 'image/jpeg' });

    expect(keluarRes.statusCode).toBe(200);
    expect(keluarRes.body.data.jenis).toBe('KELUAR');
  });

  it('menyimpan foto istirahat (mulai & selesai) dengan watermark + device proof yang valid', async () => {
    const deviceKey = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const device = await prisma.registeredDevice.create({
      data: {
        staff_id: staffId,
        public_key: Buffer.from(deviceKey.publicKey).toString('base64'),
        label: 'Pixel Break Test',
        status: 'APPROVED',
        reason: 'Test device',
      },
    });
    const today = localDate();
    const weekdays = ['AHAD', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'] as const;
    const hariIni = weekdays[new Date(today + 'T12:00:00Z').getUTCDay()];
    const fmtWibHm = (ms: number) =>
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));

    await prisma.jadwalKerja.create({
      data: {
        staff_id: staffId,
        hari: hariIni,
        jam_masuk: fmtWibHm(Date.now() - 3600000),
        jam_keluar: fmtWibHm(Date.now() + 3 * 3600000),
        aktif: true,
      },
    });

    const photoHash = createHash('sha256').update(jpegBuffer).digest('hex');
    const makeProof = async (action: string) => {
      const chRes = await request(app)
        .post('/devices/challenge')
        .set('Authorization', `Bearer ${token}`)
        .send({ device_id: device.id, action });
      expect(chRes.statusCode).toBe(200);
      const payload = JSON.stringify({
        nonce: chRes.body.data.nonce,
        action,
        lat: -6.2,
        lng: 106.816666,
        accuracy: 8,
        captured_at: Date.now(),
        mock: false,
        photo_hash: photoHash,
      });
      const signature = sign('RSA-SHA256', Buffer.from(payload), deviceKey.privateKey).toString('base64');
      return JSON.stringify({ challenge_id: chRes.body.data.id, payload, signature });
    };

    const masukRes = await request(app)
      .post('/absensi/masuk')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Device-Proof', await makeProof('MASUK'))
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .attach('foto', jpegBuffer, { filename: 'masuk.jpg', contentType: 'image/jpeg' });
    expect(masukRes.statusCode).toBe(200);
    expect(masukRes.body.data.foto_url).toContain('masuk.jpg');

    const startBreakRes = await request(app)
      .post('/absensi/mulai-istirahat')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Device-Proof', await makeProof('MULAI_ISTIRAHAT'))
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .attach('foto', jpegBuffer, { filename: 'mulai_istirahat.jpg', contentType: 'image/jpeg' });
    expect(startBreakRes.statusCode).toBe(200);
    expect(startBreakRes.body.data.foto_url).toContain('mulai_istirahat.jpg');

    const endBreakRes = await request(app)
      .post('/absensi/selesai-istirahat')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Device-Proof', await makeProof('SELESAI_ISTIRAHAT'))
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .attach('foto', jpegBuffer, { filename: 'selesai_istirahat.jpg', contentType: 'image/jpeg' });
    expect(endBreakRes.statusCode).toBe(200);
    expect(endBreakRes.body.data.foto_url).toContain('selesai_istirahat.jpg');

    const keluarRes = await request(app)
      .post('/absensi/keluar')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Device-Proof', await makeProof('KELUAR'))
      .field('lat', '-6.2')
      .field('lng', '106.816666')
      .attach('foto', jpegBuffer, { filename: 'keluar.jpg', contentType: 'image/jpeg' });
    expect(keluarRes.statusCode).toBe(200);
    expect(keluarRes.body.data.foto_url).toContain('keluar.jpg');
  });
});
