// Production seeder: hanya membuat 1 akun Administrator & pengaturan sistem default
// Jalankan di VPS: docker exec -it siap-backend node prisma/seed-prod.js
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const ADMIN_NIK = process.env.SEED_ADMIN_NIK || '00001';
const ADMIN_NAMA = process.env.SEED_ADMIN_NAMA || 'Administrator PPJ';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'AdminPPJ@2026!';

async function main() {
  console.log('=== Seeding Akun Admin Produksi (PT Putera Persada Jaya) ===');

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

  const admin = await prisma.staff.upsert({
    where: { nik: ADMIN_NIK },
    update: {
      nama: ADMIN_NAMA,
      role: 'ADMIN',
      divisi: 'MANAJEMEN',
      aktif: true,
    },
    create: {
      nik: ADMIN_NIK,
      nama: ADMIN_NAMA,
      password_hash: passwordHash,
      role: 'ADMIN',
      divisi: 'MANAJEMEN',
      aktif: true,
    },
  });

  await prisma.pengaturanSistem.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      toleransi_keterlambatan_menit: 15,
    },
  });

  console.log(`[OK] Akun Admin siap: NIK=${admin.nik}, Nama="${admin.nama}", Role=${admin.role}`);
}

main()
  .catch((err) => {
    console.error('[ERROR] Gagal seed admin produksi:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
