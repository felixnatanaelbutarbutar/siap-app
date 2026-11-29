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
import { generateKeyPairSync, sign } from 'crypto';
import app from '../src/index';
import { prisma } from '../src/lib/prisma';

describe('Laporan Harian & Per-Jam API Tests', () => {
  const testPassword = 'password123';
  let csStaffId = '';
  let satpamStaffId = '';
  let csToken = '';
  let satpamToken = '';
  let jpegBuffer: Buffer;

  beforeAll(async () => {
    jpegBuffer = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 3,
        background: { r: 10, g: 120, b: 200 },
      },
    })
      .jpeg()
      .toBuffer();

    await prisma.laporanPerJam.deleteMany({ where: { staff: { nik: { in: ['TEST-LAP-CS', 'TEST-LAP-SATPAM'] } } } });
    await prisma.laporan.deleteMany({ where: { staff: { nik: { in: ['TEST-LAP-CS', 'TEST-LAP-SATPAM'] } } } });
    await prisma.staff.deleteMany({ where: { nik: { in: ['TEST-LAP-CS', 'TEST-LAP-SATPAM'] } } });

    const password_hash = await bcrypt.hash(testPassword, 10);
    const cs = await prisma.staff.create({
      data: {
        nik: 'TEST-LAP-CS',
        nama: 'Test CS Laporan',
        password_hash,
        divisi: 'CLEANING_SERVICE',
        role: 'CS',
        aktif: true,
      },
    });
    csStaffId = cs.id;

    const satpam = await prisma.staff.create({
      data: {
        nik: 'TEST-LAP-SATPAM',
        nama: 'Test Satpam Laporan',
        password_hash,
        divisi: 'KEAMANAN',
        role: 'SATPAM',
        aktif: true,
      },
    });
    satpamStaffId = satpam.id;

    const csLogin = await request(app).post('/auth/login').send({
      nik: 'TEST-LAP-CS',
      password: testPassword,
    });
    csToken = csLogin.body.data.token;

    const satpamLogin = await request(app).post('/auth/login').send({
      nik: 'TEST-LAP-SATPAM',
      password: testPassword,
    });
    satpamToken = satpamLogin.body.data.token;
  });

  afterAll(async () => {
    await prisma.workforceAudit.deleteMany({ where: { actor_id: { in: [csStaffId, satpamStaffId] } } });
    await prisma.registeredDevice.deleteMany({ where: { staff_id: { in: [csStaffId, satpamStaffId] } } });
    await prisma.laporanPerJam.deleteMany({ where: { staff_id: { in: [csStaffId, satpamStaffId] } } });
    await prisma.absensi.deleteMany({ where: { staff_id: { in: [csStaffId, satpamStaffId] } } });
    await prisma.laporan.deleteMany({ where: { staff_id: { in: [csStaffId, satpamStaffId] } } });
    await prisma.staff.deleteMany({ where: { id: { in: [csStaffId, satpamStaffId] } } });
  });

  it('POST /laporan ditolak jika CS mengirim kategori milik divisi KEAMANAN', async () => {
    const res = await request(app)
      .post('/laporan')
      .set('Authorization', `Bearer ${csToken}`)
      .field('kategori', 'PATROLI')
      .field('judul', 'Patroli Tidak Valid Untuk CS')
      .field('deskripsi', 'Deskripsi cukup panjang untuk lolos validasi panjang minimal.');

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('tidak valid');
  });

  it('POST /laporan berhasil untuk kategori sesuai divisi + foto multipart', async () => {
    const res = await request(app)
      .post('/laporan')
      .set('Authorization', `Bearer ${csToken}`)
      .field('kategori', 'PEMBERSIHAN_AREA')
      .field('judul', 'Pembersihan Area Lobby Utama')
      .field('deskripsi', 'Pembersihan lantai lobby utama dan meja resepsionis telah selesai dilakukan.')
      .attach('foto', jpegBuffer, { filename: 'bukti.jpg', contentType: 'image/jpeg' });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.kategori).toBe('PEMBERSIHAN_AREA');
    expect(Array.isArray(res.body.data.foto_urls)).toBe(true);
  });

  it('POST /laporan/perjam khusus SATPAM menolak CS (403), butuh shift aktif, dan menolak duplikasi jam', async () => {
    const csForbidden = await request(app)
      .post('/laporan/perjam')
      .set('Authorization', `Bearer ${csToken}`)
      .field('jam', '9')
      .field('status_keamanan', 'AMAN')
      .field('lat', '-6.2')
      .field('lng', '106.8');
    expect(csForbidden.statusCode).toBe(403);

    // Before check-in -> rejected 400
    const beforeShiftRes = await request(app)
      .post('/laporan/perjam')
      .set('Authorization', `Bearer ${satpamToken}`)
      .field('jam', '9')
      .field('status_keamanan', 'AMAN')
      .field('lat', '-6.2')
      .field('lng', '106.8')
      .attach('foto', jpegBuffer, { filename: 'patroli9.jpg', contentType: 'image/jpeg' });
    expect(beforeShiftRes.statusCode).toBe(400);

    // Activate shift via MASUK attendance record
    await prisma.absensi.create({
      data: {
        staff_id: satpamStaffId,
        jenis: 'MASUK',
        lat: -6.2,
        lng: 106.8,
      },
    });

    const firstRes = await request(app)
      .post('/laporan/perjam')
      .set('Authorization', `Bearer ${satpamToken}`)
      .field('jam', '9')
      .field('status_keamanan', 'AMAN')
      .field('catatan', 'Pos utama aman terkendali.')
      .field('lat', '-6.2')
      .field('lng', '106.8')
      .attach('foto', jpegBuffer, { filename: 'patroli9.jpg', contentType: 'image/jpeg' });

    expect(firstRes.statusCode).toBe(201);
    expect(firstRes.body.success).toBe(true);

    const dupRes = await request(app)
      .post('/laporan/perjam')
      .set('Authorization', `Bearer ${satpamToken}`)
      .field('jam', '9')
      .field('status_keamanan', 'AMAN')
      .field('lat', '-6.2')
      .field('lng', '106.8')
      .attach('foto', jpegBuffer, { filename: 'patroli9b.jpg', contentType: 'image/jpeg' });

    expect(dupRes.statusCode).toBe(400);
  });

  it('POST /laporan & /laporan/perjam menolak device baru/belum disetujui admin (403) dan mengizinkan device terdaftar', async () => {
    const approvedKey = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const newDeviceKey = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const approvedPubBase64 = Buffer.from(approvedKey.publicKey).toString('base64');
    const newDevicePubBase64 = Buffer.from(newDeviceKey.publicKey).toString('base64');

    await prisma.registeredDevice.create({
      data: {
        staff_id: csStaffId,
        public_key: approvedPubBase64,
        label: 'Samsung Galaxy A54',
        status: 'APPROVED',
        reason: 'HP Utama Kerja',
      },
    });

    const buildProof = (staffId: string, pubBase64: string, privPem: string) => {
      const payload = JSON.stringify({
        staff_id: staffId,
        action: 'LAPORAN',
        timestamp: Date.now(),
        nonce: `test-nonce-${Date.now()}`,
      });
      const sig = sign('RSA-SHA256', Buffer.from(payload), privPem).toString('base64');
      return JSON.stringify({ public_key: pubBase64, payload, signature: sig });
    };

    // 1. Device baru (belum terdaftar/disetujui admin) ditolak 403
    const newDeviceRes = await request(app)
      .post('/laporan')
      .set('Authorization', `Bearer ${csToken}`)
      .set('X-Device-Proof', buildProof(csStaffId, newDevicePubBase64, newDeviceKey.privateKey))
      .field('kategori', 'PEMBERSIHAN_AREA')
      .field('judul', 'Laporan dari HP Baru')
      .field('deskripsi', 'Mencoba kirim laporan menggunakan HP baru yang belum terdaftar.');

    expect(newDeviceRes.statusCode).toBe(403);
    expect(newDeviceRes.body.code).toBe('DEVICE_NOT_APPROVED');

    // 2. Device baru juga ditolak di /laporan/perjam
    const newDevicePerJamRes = await request(app)
      .post('/laporan/perjam')
      .set('Authorization', `Bearer ${satpamToken}`)
      .set('X-Device-Proof', buildProof(satpamStaffId, newDevicePubBase64, newDeviceKey.privateKey))
      .field('jam', '10')
      .field('status_keamanan', 'AMAN')
      .field('lat', '-6.2')
      .field('lng', '106.8')
      .attach('foto', jpegBuffer, { filename: 'patroli10.jpg', contentType: 'image/jpeg' });

    expect(newDevicePerJamRes.statusCode).toBe(403);
    expect(newDevicePerJamRes.body.code).toBe('DEVICE_NOT_APPROVED');

    // 3. Device yang terdaftar dan disetujui admin berhasil mengirim laporan (status DRAFT agar bisa diuji update)
    const approvedRes = await request(app)
      .post('/laporan')
      .set('Authorization', `Bearer ${csToken}`)
      .set('X-Device-Proof', buildProof(csStaffId, approvedPubBase64, approvedKey.privateKey))
      .field('kategori', 'PEMBERSIHAN_AREA')
      .field('status', 'DRAFT')
      .field('judul', 'Laporan dari HP Terdaftar')
      .field('deskripsi', 'Laporan resmi dikirim dari HP utama yang sudah disetujui oleh admin.');

    expect(approvedRes.statusCode).toBe(201);
    expect(approvedRes.body.success).toBe(true);
    const createdId = approvedRes.body.data.id;

    // 4. Tanda tangan tidak valid / dipalsukan ditolak 403
    const forgedPayload = JSON.stringify({
      staff_id: csStaffId,
      action: 'LAPORAN_UPDATE',
      timestamp: Date.now(),
      nonce: `forged-${Date.now()}`,
    });
    const forgedProof = JSON.stringify({
      public_key: approvedPubBase64,
      payload: forgedPayload,
      signature: Buffer.from('invalid-signature').toString('base64'),
    });
    const forgedRes = await request(app)
      .put(`/laporan/${createdId}`)
      .set('Authorization', `Bearer ${csToken}`)
      .set('X-Device-Proof', forgedProof)
      .send({ status: 'SUBMITTED' });

    expect(forgedRes.statusCode).toBe(403);
    expect(forgedRes.body.code).toBe('DEVICE_NOT_APPROVED');

    // 5. PUT /laporan/:id menggunakan device baru ditolak 403
    const newDeviceUpdateRes = await request(app)
      .put(`/laporan/${createdId}`)
      .set('Authorization', `Bearer ${csToken}`)
      .set('X-Device-Proof', buildProof(csStaffId, newDevicePubBase64, newDeviceKey.privateKey))
      .send({ status: 'SUBMITTED' });

    expect(newDeviceUpdateRes.statusCode).toBe(403);
    expect(newDeviceUpdateRes.body.code).toBe('DEVICE_NOT_APPROVED');

    // 6. PUT /laporan/:id menggunakan device terdaftar berhasil 200
    const approvedUpdateRes = await request(app)
      .put(`/laporan/${createdId}`)
      .set('Authorization', `Bearer ${csToken}`)
      .set('X-Device-Proof', buildProof(csStaffId, approvedPubBase64, approvedKey.privateKey))
      .send({ judul: 'Laporan Terdaftar Update' });

    expect(approvedUpdateRes.statusCode).toBe(200);
    expect(approvedUpdateRes.body.success).toBe(true);
  });
});
