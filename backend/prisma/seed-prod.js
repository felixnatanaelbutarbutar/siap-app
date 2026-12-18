// Production seeder: membuat 2 akun Administrator (awalan 00 + 4 digit), pengaturan sistem default, dan bucket MinIO
// Jalankan di VPS: docker exec -it siap-backend node prisma/seed-prod.js
const { PrismaClient } = require('@prisma/client');
const { S3Client, CreateBucketCommand, PutBucketPolicyCommand } = require('@aws-sdk/client-s3');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const ADMIN_ACCOUNTS = [
  {
    nik: process.env.SEED_ADMIN_1_NIK || '000001',
    nama: process.env.SEED_ADMIN_1_NAMA || 'Administrator PPJ 1',
    password: process.env.SEED_ADMIN_1_PASSWORD || 'AdminPPJ1@2026!',
  },
  {
    nik: process.env.SEED_ADMIN_2_NIK || '000002',
    nama: process.env.SEED_ADMIN_2_NAMA || 'Administrator PPJ 2',
    password: process.env.SEED_ADMIN_2_PASSWORD || 'AdminPPJ2@2026!',
  },
];

async function ensureMinioBucket() {
  const bucket = process.env.MINIO_BUCKET || 'siap-storage';
  const endpoint = `http${process.env.MINIO_USE_SSL === 'true' ? 's' : ''}://${process.env.MINIO_ENDPOINT || 'minio'}:${process.env.MINIO_PORT || '9000'}`;
  const s3 = new S3Client({
    region: 'us-east-1',
    endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.MINIO_ACCESS_KEY || '',
      secretAccessKey: process.env.MINIO_SECRET_KEY || '',
    },
  });
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`[OK] MinIO bucket dibuat: ${bucket}`);
  } catch (e) {
    if (e.name !== 'BucketAlreadyOwnedByYou' && e.name !== 'BucketAlreadyExists') {
      console.warn('[WARN] Gagal inisialisasi bucket MinIO:', e.message);
      return;
    }
    console.log(`[OK] MinIO bucket sudah ada: ${bucket}`);
  }
  const policy = JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: '*',
        Action: ['s3:GetObject'],
        Resource: [`arn:aws:s3:::${bucket}/*`],
      },
    ],
  });
  await s3.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: policy }));
}

async function main() {
  console.log('=== Seeding 2 Akun Admin Produksi (PT Putera Persada Jaya) ===');

  await ensureMinioBucket();

  for (const acc of ADMIN_ACCOUNTS) {
    const passwordHash = await bcrypt.hash(acc.password, 12);
    const admin = await prisma.staff.upsert({
      where: { nik: acc.nik },
      update: {
        nama: acc.nama,
        role: 'ADMIN',
        divisi: 'MANAJEMEN',
        aktif: true,
      },
      create: {
        nik: acc.nik,
        nama: acc.nama,
        password_hash: passwordHash,
        role: 'ADMIN',
        divisi: 'MANAJEMEN',
        aktif: true,
      },
    });
    console.log(`[OK] Akun Admin siap: NIK=${admin.nik}, Nama="${admin.nama}", Role=${admin.role}`);
  }

  await prisma.pengaturanSistem.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      toleransi_keterlambatan_menit: 15,
    },
  });
}

main()
  .catch((err) => {
    console.error('[ERROR] Gagal seed admin produksi:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
