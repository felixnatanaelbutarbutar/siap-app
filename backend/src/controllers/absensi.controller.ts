import { currentShift, localDate, addDays } from '../services/workforce.service';
import { Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { koordinatSchema, getRiwayatSchema, getAdminAbsensiSchema } from '../schemas/absensi.schema';
import { uploadFile, StorageUploadError } from '../services/storage.service';
import { addWatermark, WatermarkData } from '../services/watermark.service';
import { getDistance } from 'geolib';
import { getIO } from '../lib/socket';
import { logger } from '../utils/logger';
import { JenisAbsensi } from '@prisma/client';
import { format } from 'date-fns';

/**
 * Validasi GPS: Hitung jarak dari area_tugas dan cek akurasi
 */
const validateGps = (lat: number, lng: number, akurasi: number | undefined, area: any) => {
  if (akurasi && akurasi > 50) {
    throw new Error(`Akurasi GPS terlalu rendah (${akurasi} meter). Harap cari sinyal GPS yang lebih baik.`);
  }

  const jarak = getDistance(
    { latitude: lat, longitude: lng },
    { latitude: area.lat, longitude: area.lng }
  );

  if (jarak > area.radius_meter) {
    throw new Error(`Anda berada ${jarak} meter di luar area tugas. Maksimal radius adalah ${area.radius_meter} meter.`);
  }
};

/**
 * Cek apakah staff sedang aktif shift (sudah masuk tapi belum keluar)
 */
const checkShiftAktif = async (staffId: string, shiftId?: string) => {
  const startOfDay = new Date(localDate()+'T00:00:00+07:00');
  const endOfDay = new Date(+new Date(addDays(localDate(),1)+'T00:00:00+07:00')-1);

  const absensiHariIni = await prisma.absensi.findMany({
    where: {
      staff_id: staffId,
      ...(shiftId ? { shift_id: shiftId } : { waktu_server: { gte: startOfDay, lte: endOfDay } }),
    },
    orderBy: { waktu_server: 'asc' },
  });

  const sudahMasuk = absensiHariIni.some((a) => a.jenis === JenisAbsensi.MASUK);
  const sudahKeluar = absensiHariIni.some((a) => a.jenis === JenisAbsensi.KELUAR);

  return { sudahMasuk, sudahKeluar, absensiHariIni };
};

// ─── POST /absensi/masuk ──────────────────────────────────────────────────────
export const absenMasuk = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const file = req.file;

    if (!file) {
      res.status(400).json({ success: false, message: 'Foto absensi wajib disertakan.' });
      return;
    }

    const parsed = koordinatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.errors[0].message });
      return;
    }
    const { lat, lng, akurasi_gps } = parsed.data;

    const staff = await prisma.staff.findUnique({
      where: { id: user.id },
      include: { area_tugas: true },
    });

    if (!staff || !staff.area_tugas) {
      res.status(400).json({ success: false, message: 'Data staff atau area tugas tidak ditemukan.' });
      return;
    }

    // Validasi GPS
    try {
      validateGps(lat, lng, akurasi_gps, staff.area_tugas);
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message, code: 'GPS_VALIDATION_FAILED' });
      return;
    }

    // Business Logic: Cek apakah sudah absen masuk hari ini
    const { sudahMasuk } = await checkShiftAktif(user.id, res.locals.attendance?.shift_id);
    if (sudahMasuk) {
      res.status(400).json({ success: false, message: 'Anda sudah absen masuk hari ini.' });
      return;
    }

    // Proses Watermark
    const waktuSekarang = new Date();
    const watermarkData: WatermarkData = {
      nama: staff.nama,
      divisi: staff.divisi,
      tanggal_jam: format(waktuSekarang, 'dd-MM-yyyy HH:mm:ss'),
      lat,
      lng,
      area_tugas: staff.area_tugas.nama,
    };

    const watermarkedBuffer = await addWatermark(file.buffer, watermarkData);

    // Upload ke MinIO
    const filename = `absensi/${staff.id}/${format(waktuSekarang, 'yyyy-MM-dd')}/${Date.now()}_masuk.jpg`;
    const fotoUrl = await uploadFile(watermarkedBuffer, filename, 'image/jpeg');

    // Simpan ke DB
    const absensi = await prisma.absensi.create({
      data: {
        staff_id: staff.id,
        ...res.locals.attendance,
        jenis: JenisAbsensi.MASUK,
        foto_url: fotoUrl,
        lat,
        lng,
        akurasi_gps,
        waktu_server: waktuSekarang,
      },
    });

    // Notify admin
    getIO().to('admin').emit('absensi:new', {
      staff_id: staff.id,
      nama: staff.nama,
      divisi: staff.divisi,
      jenis: JenisAbsensi.MASUK,
      waktu: absensi.waktu_server,
    });

    res.status(200).json({
      success: true,
      message: 'Absen masuk berhasil.',
      data: absensi,
    });
  } catch (error) {
    logger.error('Error absenMasuk:', error);
    if ((error as any)?.code === 'P2002') { res.status(409).json({message:'Absensi sudah tercatat. Muat ulang riwayat.'}); return; }
    if (error instanceof StorageUploadError) { res.status(503).json({success:false,message:error.message,code:error.code}); return; }
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal.' });
  }
};

// ─── POST /absensi/keluar ─────────────────────────────────────────────────────
export const absenKeluar = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const file = req.file;

    if (!file) {
      res.status(400).json({ success: false, message: 'Foto absensi wajib disertakan.' });
      return;
    }

    const parsed = koordinatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.errors[0].message });
      return;
    }
    const { lat, lng, akurasi_gps } = parsed.data;

    const staff = await prisma.staff.findUnique({
      where: { id: user.id },
      include: { area_tugas: true },
    });

    // Validasi GPS
    if (staff?.area_tugas) {
      try {
        validateGps(lat, lng, akurasi_gps, staff.area_tugas);
      } catch (err: any) {
        res.status(400).json({ success: false, message: err.message, code: 'GPS_VALIDATION_FAILED' });
        return;
      }
    }

    const { sudahMasuk, sudahKeluar } = await checkShiftAktif(user.id, res.locals.attendance?.shift_id);
    if (!sudahMasuk) {
      res.status(400).json({ success: false, message: 'Anda belum absen masuk hari ini.' });
      return;
    }
    if (sudahKeluar) {
      res.status(400).json({ success: false, message: 'Anda sudah absen keluar hari ini.' });
      return;
    }

    // Proses Watermark
    const waktuSekarang = new Date();
    const watermarkData: WatermarkData = {
      nama: staff!.nama,
      divisi: staff!.divisi,
      tanggal_jam: format(waktuSekarang, 'dd-MM-yyyy HH:mm:ss'),
      lat,
      lng,
      area_tugas: staff?.area_tugas?.nama || 'Unknown Area',
    };

    const watermarkedBuffer = await addWatermark(file.buffer, watermarkData);

    const filename = `absensi/${staff!.id}/${format(waktuSekarang, 'yyyy-MM-dd')}/${Date.now()}_keluar.jpg`;
    const fotoUrl = await uploadFile(watermarkedBuffer, filename, 'image/jpeg');

    const absensi = await prisma.absensi.create({
      data: {
        staff_id: staff!.id,
        ...res.locals.attendance,
        jenis: JenisAbsensi.KELUAR,
        foto_url: fotoUrl,
        lat,
        lng,
        akurasi_gps,
        waktu_server: waktuSekarang,
      },
    });

    // Notify admin
    getIO().to('admin').emit('absensi:new', {
      staff_id: staff!.id,
      nama: staff!.nama,
      divisi: staff!.divisi,
      jenis: JenisAbsensi.KELUAR,
      waktu: absensi.waktu_server,
    });

    res.status(200).json({
      success: true,
      message: 'Absen keluar berhasil.',
      data: absensi,
    });
  } catch (error) {
    logger.error('Error absenKeluar:', error);
    if ((error as any)?.code === 'P2002') { res.status(409).json({message:'Absensi sudah tercatat. Muat ulang riwayat.'}); return; }
    if (error instanceof StorageUploadError) { res.status(503).json({success:false,message:error.message,code:error.code}); return; }
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal.' });
  }
};

// ─── Helper Unggah & Watermark Foto Absensi / Istirahat ───────────────────────
const uploadAttendancePhoto = async (
  file: Express.Multer.File,
  staff: { id: string; nama: string; divisi: any; area_tugas?: { nama: string } | null },
  lat: number,
  lng: number,
  waktuSekarang: Date,
  tag: string
): Promise<string> => {
  const watermarkData: WatermarkData = {
    nama: staff.nama,
    divisi: staff.divisi,
    tanggal_jam: format(waktuSekarang, 'dd-MM-yyyy HH:mm:ss'),
    lat,
    lng,
    area_tugas: staff.area_tugas?.nama || 'Unknown Area',
  };
  const watermarkedBuffer = await addWatermark(file.buffer, watermarkData);
  const filename = `absensi/${staff.id}/${format(waktuSekarang, 'yyyy-MM-dd')}/${Date.now()}_${tag}.jpg`;
  return uploadFile(watermarkedBuffer, filename, 'image/jpeg');
};

const handleBreakAttendance = async (
  req: Request,
  res: Response,
  jenis: typeof JenisAbsensi.MULAI_ISTIRAHAT | typeof JenisAbsensi.SELESAI_ISTIRAHAT
): Promise<void> => {
  const isStart = jenis === JenisAbsensi.MULAI_ISTIRAHAT;
  try {
    const user = req.user!;
    const parsed = koordinatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.errors[0].message });
      return;
    }
    const { lat, lng, akurasi_gps } = parsed.data;

    const { sudahMasuk, sudahKeluar, absensiHariIni } = await checkShiftAktif(user.id, res.locals.attendance?.shift_id);
    if (!sudahMasuk || sudahKeluar) {
      res.status(400).json({
        success: false,
        message: isStart ? 'Tidak dapat istirahat saat tidak dalam shift.' : 'Shift tidak aktif.',
      });
      return;
    }

    const sedangIstirahat =
      absensiHariIni.filter((a) => a.jenis === JenisAbsensi.MULAI_ISTIRAHAT).length >
      absensiHariIni.filter((a) => a.jenis === JenisAbsensi.SELESAI_ISTIRAHAT).length;

    if (isStart && sedangIstirahat) {
      res.status(400).json({ success: false, message: 'Anda sudah dalam status istirahat.' });
      return;
    }
    if (!isStart && !sedangIstirahat) {
      res.status(400).json({ success: false, message: 'Anda tidak sedang istirahat.' });
      return;
    }

    const staff = await prisma.staff.findUnique({
      where: { id: user.id },
      include: { area_tugas: true },
    });

    const waktuSekarang = new Date();
    const fotoUrl = req.file
      ? await uploadAttendancePhoto(
          req.file,
          staff!,
          lat,
          lng,
          waktuSekarang,
          isStart ? 'mulai_istirahat' : 'selesai_istirahat'
        )
      : undefined;

    const absensi = await prisma.absensi.create({
      data: {
        staff_id: user.id,
        ...res.locals.attendance,
        jenis,
        foto_url: fotoUrl,
        lat,
        lng,
        akurasi_gps,
        waktu_server: waktuSekarang,
      },
    });

    getIO().to('admin').emit('absensi:new', {
      staff_id: user.id,
      nama: staff!.nama,
      divisi: staff!.divisi,
      jenis,
      waktu: absensi.waktu_server,
    });

    res.status(200).json({
      success: true,
      message: isStart ? 'Mulai istirahat berhasil.' : 'Selesai istirahat berhasil.',
      data: absensi,
    });
  } catch (error) {
    logger.error(`Error ${isStart ? 'mulaiIstirahat' : 'selesaiIstirahat'}:`, error);
    if (error instanceof StorageUploadError) {
      res.status(503).json({ success: false, message: error.message, code: error.code });
      return;
    }
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal.' });
  }
};

// ─── POST /absensi/mulai-istirahat ────────────────────────────────────────────
export const mulaiIstirahat = (req: Request, res: Response): Promise<void> =>
  handleBreakAttendance(req, res, JenisAbsensi.MULAI_ISTIRAHAT);

// ─── POST /absensi/selesai-istirahat ──────────────────────────────────────────
export const selesaiIstirahat = (req: Request, res: Response): Promise<void> =>
  handleBreakAttendance(req, res, JenisAbsensi.SELESAI_ISTIRAHAT);

// ─── GET /absensi/hari-ini ────────────────────────────────────────────────────
export const getAbsensiHariIni = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const shift = await currentShift(user.id, 'KELUAR');
    const { absensiHariIni } = await checkShiftAktif(user.id, shift?.id);

    res.status(200).json({
      success: true,
      data: absensiHariIni,
    });
  } catch (error) {
    logger.error('Error getAbsensiHariIni:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal.' });
  }
};

// ─── GET /absensi/riwayat ─────────────────────────────────────────────────────
export const getRiwayatAbsensi = async (req: Request, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const parsed = getRiwayatSchema.safeParse(req.query);
    
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Parameter pencarian tidak valid.' });
      return;
    }
    
    const bulan = parsed.data.bulan || new Date().getMonth() + 1;
    const tahun = parsed.data.tahun || new Date().getFullYear();

    const startDate = new Date(tahun, bulan - 1, 1);
    const endDate = new Date(tahun, bulan, 0, 23, 59, 59, 999);

    const riwayat = await prisma.absensi.findMany({
      where: {
        staff_id: user.id,
        waktu_server: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { waktu_server: 'asc' },
    });

    res.status(200).json({
      success: true,
      data: riwayat,
    });
  } catch (error) {
    logger.error('Error getRiwayatAbsensi:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal.' });
  }
};

// ─── GET /admin/absensi ───────────────────────────────────────────────────────
export const getAdminAbsensi = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = getAdminAbsensiSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Parameter tidak valid.' });
      return;
    }

    const { tanggal, staff_id, divisi, page } = parsed.data;

    const where: any = {};
    if (staff_id) where.staff_id = staff_id;
    if (divisi) {
      where.staff = { divisi };
    }

    if (tanggal) {
      const startOfDay = new Date(`${tanggal}T00:00:00+07:00`);
      const endOfDay = new Date(startOfDay.getTime()+86400000-1);
      where.waktu_server = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    // Page by employee, not events, to keep all punches for an employee together.
    const staffWhere:any = { ...(divisi ? {divisi} : {}), ...(staff_id ? {id:staff_id} : {}), absensi:{some:where.waktu_server ? {waktu_server:where.waktu_server} : {}} };
    const totalStaff=await prisma.staff.count({where:staffWhere});
    const staffPage=await prisma.staff.findMany({where:staffWhere,select:{id:true},orderBy:[{nama:'asc'},{id:'asc'}],skip:(page-1)*25,take:25});
    where.staff_id={in:staffPage.map(s=>s.id)};
    const absensi = await prisma.absensi.findMany({
      where,
      include: {
        staff: {
          select: { nama: true, nik: true, divisi: true, role: true },
        },
      },
      orderBy: { waktu_server: 'desc' },

    });

    res.status(200).json({
      success: true,
      data: absensi,
      pagination:{page,total:totalStaff,totalPages:Math.max(1,Math.ceil(totalStaff/25))},
    });
  } catch (error) {
    logger.error('Error getAdminAbsensi:', error);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan internal.' });
  }
};

export const getJadwalHariIni = async (req: Request, res: Response): Promise<void> => {
  try {
    const staff_id = req.user?.id;
    if (!staff_id) {
      res.status(401).json({ success: false, message: 'Tidak terautentikasi' });
      return;
    }

    const hariKerjaMap = ['AHAD', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'] as const;
    const dayIndex = new Date().getDay();
    const hariSekarang = hariKerjaMap[dayIndex];

    const jadwal = await prisma.jadwalKerja.findFirst({
      where: {
        staff_id,
        hari: hariSekarang,
        aktif: true,
      }
    });

    res.json({ success: true, data: jadwal });
  } catch (error) {
    logger.error('Error getting jadwal hari ini:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

export const getJadwalMingguan = async (req: Request, res: Response): Promise<void> => {
  try {
    const staff_id = req.user?.id;
    if (!staff_id) {
      res.status(401).json({ success: false, message: 'Tidak terautentikasi' });
      return;
    }

    const jadwalList = await prisma.jadwalKerja.findMany({
      where: { staff_id },
    });

    const HARI_ORDER: Record<string, number> = {
      SENIN: 1,
      SELASA: 2,
      RABU: 3,
      KAMIS: 4,
      JUMAT: 5,
      SABTU: 6,
      AHAD: 7,
    };

    const sorted = jadwalList.sort((a, b) => (HARI_ORDER[a.hari] || 99) - (HARI_ORDER[b.hari] || 99));

    res.json({ success: true, data: sorted });
  } catch (error) {
    logger.error('Error getting jadwal mingguan:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};
