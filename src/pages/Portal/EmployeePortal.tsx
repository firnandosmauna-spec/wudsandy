import { useState, useEffect, useRef, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { supabase } from '@/integrations/supabase/client';
import {
  HrSettingsData,
  DEFAULT_HR_SETTINGS,
  getLocalHrSettings,
  getLocalEmployeeWorkHours,
  fetchPublicIpAddress,
  isIpAllowed,
  isCheckInEarly,
  resolveShiftStartTime,
} from '@/pages/Users/HrSettings';
import { useNavigate, Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { 
  Camera, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  AlertCircle, 
  LogOut, 
  User, 
  MapPin, 
  Coins, 
  Wallet, 
  TrendingUp, 
  History, 
  RefreshCw, 
  Loader2, 
  ShoppingCart, 
  Sliders, 
  ChevronRight,
  Sparkles,
  ArrowRight,
  Maximize2,
  X,
  FlipHorizontal,
  Wifi,
  WifiOff
} from 'lucide-react';
import { toast } from 'sonner';
import { format, startOfDay, endOfDay, startOfMonth, endOfMonth, differenceInMinutes } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

// Local storage backup helper agar absensi offline/fallback tetap jalan lancar
const getLocalAttendances = (userId: string) => {
  try {
    const raw = localStorage.getItem(`attendances_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalAttendance = (userId: string, record: any) => {
  try {
    const list = getLocalAttendances(userId);
    const existingIndex = list.findIndex((a: any) => a.date === record.date);
    if (existingIndex >= 0) {
      list[existingIndex] = { ...list[existingIndex], ...record };
    } else {
      list.unshift(record);
    }
    localStorage.setItem(`attendances_${userId}`, JSON.stringify(list));
  } catch {}
};

export default function EmployeePortal() {
  const { user, profile, loading, signOut } = useAuth();
  const { data: storeConfig } = useStoreConfig();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Current Time Ticker
  const [currentTime, setCurrentTime] = useState(new Date());

  // Camera & Selfie State
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [attendanceType, setAttendanceType] = useState<'in' | 'out'>('in');
  const [selectedShift, setSelectedShift] = useState<'pagi' | 'sore'>(() =>
    new Date().getHours() >= 12 ? 'sore' : 'pagi'
  );
  const [capturedSelfie, setCapturedSelfie] = useState<string | null>(null);
  const [attendanceNote, setAttendanceNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Zoomed Image Modal
  const [zoomedImage, setZoomedImage] = useState<{ url: string; title: string } | null>(null);

  // Active Tab
  const [activeTab, setActiveTab] = useState<'attendance' | 'history' | 'payroll'>('attendance');

  // Video and Canvas Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Attendance Records State
  const [todayAttendance, setTodayAttendance] = useState<any>(null);
  const [attendanceHistory, setAttendanceHistory] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  // Payroll & Performance State
  const [payrollSettings, setPayrollSettings] = useState<any>(null);
  const [monthlySales, setMonthlySales] = useState(0);
  const [monthlyTxCount, setMonthlyTxCount] = useState(0);

  // HR & Company WiFi Verification State
  const [hrSettings, setHrSettings] = useState<HrSettingsData>(DEFAULT_HR_SETTINGS);
  const [employeeSchedule, setEmployeeSchedule] = useState<{ work_start_time?: string; work_end_time?: string }>({});
  const [currentIp, setCurrentIp] = useState<string | null>(null);
  const [checkingWifi, setCheckingWifi] = useState(false);

  const todayDateStr = format(new Date(), 'yyyy-MM-dd');
  const storeName = storeConfig?.store_name || 'WUDSANDY POS';
  const logoSrc = storeConfig?.logo_url || '/wudkopi-logo.png';

  // 1. Digital Clock update every second
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 2. Load Attendances (Supabase + Local fallback)
  const loadAttendances = async () => {
    if (!user?.id) return;
    setIsLoadingHistory(true);

    try {
      const { data, error } = await (supabase as any)
        .from('attendances')
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false });

      if (!error && data) {
        setAttendanceHistory(data);
        const today = data.find((a: any) => a.date === todayDateStr);
        setTodayAttendance(today || null);
        
        // Auto-select in vs out
        if (today?.check_in_time && !today?.check_out_time) {
          setAttendanceType('out');
        } else {
          setAttendanceType('in');
        }
      } else {
        // Fallback to local
        const localList = getLocalAttendances(user.id);
        setAttendanceHistory(localList);
        const today = localList.find((a: any) => a.date === todayDateStr);
        setTodayAttendance(today || null);
        if (today?.check_in_time && !today?.check_out_time) {
          setAttendanceType('out');
        }
      }
    } catch (err) {
      console.warn('Load attendances fallback error:', err);
      const localList = getLocalAttendances(user.id);
      setAttendanceHistory(localList);
      const today = localList.find((a: any) => a.date === todayDateStr);
      setTodayAttendance(today || null);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // 3. Load Payroll & Sales for current employee
  const loadEmployeePayrollAndSales = async () => {
    if (!user?.id) return;

    try {
      // Fetch Payroll Settings
      const { data: pData } = await (supabase as any)
        .from('payroll_settings')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      const localBonusRaw = localStorage.getItem(`payroll_bonus_${user.id}`);
      const localBonus = localBonusRaw ? JSON.parse(localBonusRaw) : {};

      const hasCustom = !!pData;
      const merged = {
        hasCustom,
        base_salary: Number(pData?.base_salary || 0),
        daily_allowance: Number(pData?.daily_allowance || 0),
        commission_rate: Number(pData?.commission_rate || 0),
        target_sales: Number(pData?.target_sales ?? localBonus.target_sales ?? 0),
        target_bonus: Number(pData?.target_bonus ?? localBonus.target_bonus ?? 0),
        fixed_bonus: Number(pData?.fixed_bonus ?? localBonus.fixed_bonus ?? 0),
        bonus_mode: pData?.bonus_mode || localBonus.bonus_mode || '',
      };
      setPayrollSettings(merged);

      // Fetch Sales of this employee in current month
      const startMonth = startOfMonth(new Date()).toISOString();
      const endMonth = endOfMonth(new Date()).toISOString();

      const { data: txData } = await (supabase as any)
        .from('transactions')
        .select('total_amount, status')
        .eq('user_id', user.id)
        .gte('created_at', startMonth)
        .lte('created_at', endMonth);

      if (txData) {
        const validTx = txData.filter((t: any) => t.status !== 'cancelled' && t.status !== 'void');
        const total = validTx.reduce((sum: number, t: any) => sum + (Number(t.total_amount) || 0), 0);
        setMonthlySales(total);
        setMonthlyTxCount(validTx.length);
      }
    } catch (err) {
      console.warn('Load payroll error:', err);
    }
  };

  const checkCompanyWifi = async (showFeedback = false, activeHr?: HrSettingsData) => {
    setCheckingWifi(true);
    try {
      const ip = await fetchPublicIpAddress();
      setCurrentIp(ip);
      const settingsToUse = activeHr || hrSettings;
      if (settingsToUse.require_company_wifi) {
        const valid = isIpAllowed(ip, settingsToUse.allowed_wifi_ips);
        const wifiLabel = settingsToUse.company_wifi_name ? ` (${settingsToUse.company_wifi_name})` : '';
        if (!valid) {
          toast.warning(`Hubungkan ke WiFi perusahaan${wifiLabel} terlebih dahulu`, {
            description: 'Absensi hanya dapat dilakukan saat terhubung ke WiFi perusahaan.',
            duration: 6000,
          });
        } else if (showFeedback) {
          toast.success(`Terhubung ke WiFi perusahaan${wifiLabel}`);
        }
      }
    } finally {
      setCheckingWifi(false);
    }
  };

  useEffect(() => {
    // Load HR Settings (Absensi, WiFi, Gaji, Bonus)
    (async () => {
      let loadedHr = DEFAULT_HR_SETTINGS;
      try {
        const { data, error } = await (supabase as any)
          .from('hr_settings')
          .select('*')
          .eq('id', 1)
          .maybeSingle();
        if (!error && data) {
          loadedHr = { ...DEFAULT_HR_SETTINGS, ...data };
        } else {
          loadedHr = getLocalHrSettings();
        }
      } catch {
        loadedHr = getLocalHrSettings();
      }
      setHrSettings(loadedHr);
      checkCompanyWifi(false, loadedHr);
    })();
  }, []);

  useEffect(() => {
    if (user?.id) {
      loadAttendances();
      loadEmployeePayrollAndSales();
      (async () => {
        const localSched = getLocalEmployeeWorkHours(user.id);
        try {
          const { data } = await (supabase as any)
            .from('employees')
            .select('work_start_time, work_end_time')
            .eq('user_id', user.id)
            .maybeSingle();
          setEmployeeSchedule({
            work_start_time: data?.work_start_time || localSched.work_start_time || '',
            work_end_time: data?.work_end_time || localSched.work_end_time || '',
          });
        } catch {
          setEmployeeSchedule(localSched);
        }
      })();
    }
  }, [user?.id]);

  // Sinkronkan stream kamera ke elemen <video> setelah dirender & bersihkan saat unmount
  useEffect(() => {
    if (isCameraActive && videoRef.current && mediaStreamRef.current) {
      videoRef.current.srcObject = mediaStreamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isCameraActive]);

  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
    };
  }, []);

  // Start Camera Stream
  const startCamera = async (overrideMode?: 'user' | 'environment') => {
    if (hrSettings.require_company_wifi && !isWifiValid) {
      const wifiLabel = hrSettings.company_wifi_name ? ` (${hrSettings.company_wifi_name})` : '';
      toast.error(`Hubungkan ke WiFi perusahaan${wifiLabel} terlebih dahulu`);
      return;
    }

    stopCamera();
    setCameraError(null);
    setCapturedSelfie(null);

    const activeFacing = typeof overrideMode === 'string' ? overrideMode : facingMode;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Browser tidak mendukung kamera langsung atau halaman belum HTTPS. Gunakan tombol kamera HP di bawah.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: activeFacing,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      mediaStreamRef.current = stream;
      setIsCameraActive(true);
    } catch (err: any) {
      console.error('Camera access error:', err);
      setCameraError('Kamera tidak dapat diakses atau izin ditolak. Anda dapat menggunakan opsi kamera ponsel di bawah.');
      setIsCameraActive(false);
    }
  };

  // Stop Camera Stream
  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  };

  // Switch Camera facing mode
  const toggleFacingMode = () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (isCameraActive) {
      startCamera(nextMode);
    }
  };

  // Capture frame from video to canvas
  const captureSelfiePhoto = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      toast.error('Kamera belum siap, tunggu sebentar');
      return;
    }
    const canvas = canvasRef.current || document.createElement('canvas');
    const maxWidth = 640;
    const vw = video.videoWidth;
    const vh = video.videoHeight || 480;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Flip horizontally if facing user for natural mirror look
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    setCapturedSelfie(dataUrl);
    stopCamera();
  };

  // Fallback upload from native camera/file picker (compressed to JPEG 640px)
  const handleFileCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawUrl = event.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const maxWidth = 640;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setCapturedSelfie(canvas.toDataURL('image/jpeg', 0.65));
        } else {
          setCapturedSelfie(rawUrl);
        }
        setIsCameraActive(false);
      };
      img.onerror = () => {
        setCapturedSelfie(rawUrl);
        setIsCameraActive(false);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const pagiStartTime = useMemo(() => {
    const custom = employeeSchedule.work_start_time;
    if (custom) {
      const [h] = custom.split(':').map(Number);
      if (h < 12) return custom;
    }
    return hrSettings.work_start_time || storeConfig?.open_time || '08:00';
  }, [employeeSchedule.work_start_time, hrSettings.work_start_time, storeConfig?.open_time]);

  const soreStartTime = useMemo(() => {
    const custom = employeeSchedule.work_start_time;
    if (custom) {
      const [h] = custom.split(':').map(Number);
      if (h >= 12) return custom;
    }
    return hrSettings.shift2_start_time || '15:00';
  }, [employeeSchedule.work_start_time, hrSettings.shift2_start_time]);

  const effectiveStartTime = selectedShift === 'sore' ? soreStartTime : pagiStartTime;

  const isWifiValid = !hrSettings.require_company_wifi || isIpAllowed(currentIp, hrSettings.allowed_wifi_ips);

  // Submit Attendance (Check-in or Check-out)
  const handleSubmitAttendance = async () => {
    if (attendanceType === 'in' && todayAttendance?.check_in_time) {
      toast.error('Anda sudah absen masuk hari ini');
      if (!todayAttendance?.check_out_time) setAttendanceType('out');
      return;
    }

    if (attendanceType === 'out' && !todayAttendance?.check_in_time) {
      toast.error('Harap lakukan Absen Masuk terlebih dahulu');
      setAttendanceType('in');
      return;
    }

    if (attendanceType === 'out' && todayAttendance?.check_out_time) {
      toast.error('Anda sudah absen pulang hari ini');
      return;
    }

    if (attendanceType === 'in' && hrSettings.require_selfie !== false && !capturedSelfie) {
      toast.error('Harap ambil foto selfie terlebih dahulu');
      return;
    }

    if (!user?.id) return;
    setIsSubmitting(true);

    if (hrSettings.require_company_wifi) {
      const liveIp = await fetchPublicIpAddress();
      if (liveIp) setCurrentIp(liveIp);
      const ipToCheck = liveIp || currentIp;
      if (!isIpAllowed(ipToCheck, hrSettings.allowed_wifi_ips)) {
        setIsSubmitting(false);
        const wifiLabel = hrSettings.company_wifi_name ? ` (${hrSettings.company_wifi_name})` : '';
        toast.error(`Absen wajib terhubung ke WiFi perusahaan${wifiLabel}`);
        return;
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const currentDateStr = format(now, 'yyyy-MM-dd');
    let locationData: any = null;

    // Try getting geolocation
    if (navigator.geolocation) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 4000 });
        });
        locationData = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        };
      } catch {
        // Geolocation optional
      }
    }

    try {
      // Pastikan profil user ada di public.profiles agar FK attendances_user_id_fkey tidak gagal
      await (supabase as any)
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email,
            full_name: profile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'Karyawan',
            role: profile?.role || 'staff',
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );

      if (attendanceType === 'in') {
        // Cek keterlambatan berdasarkan jadwal karyawan (jika ada) atau jam masuk global
        let attendanceStatus = 'present';
        const openTime = effectiveStartTime;
        const tolerance = Number(hrSettings.late_tolerance_minutes ?? 15);
        const [openHour, openMin] = openTime.split(':').map(Number);
        const expectedTime = new Date(now);
        expectedTime.setHours(openHour || 8, (openMin || 0) + tolerance, 0, 0);

        if (now > expectedTime) {
          attendanceStatus = 'late';
        }

        const newRecord = {
          user_id: user.id,
          date: currentDateStr,
          check_in_time: nowIso,
          check_in_photo: capturedSelfie,
          check_in_location: locationData,
          status: attendanceStatus,
          notes: attendanceNote || (attendanceStatus === 'late' ? 'Masuk Terlambat' : 'Hadir Tepat Waktu'),
        };

        const { data, error } = await (supabase as any)
          .from('attendances')
          .upsert(newRecord, { onConflict: 'user_id,date' })
          .select()
          .single();

        if (error) throw error;

        const saved = data || newRecord;
        saveLocalAttendance(user.id, saved);
        setTodayAttendance(saved);

        const minEarly = Number(hrSettings.early_reward_min_minutes ?? 5);
        const gotEarlyReward = isCheckInEarly(nowIso, currentDateStr, effectiveStartTime, minEarly);

        toast.success('Absen Masuk Berhasil', {
          description: gotEarlyReward
            ? 'Selamat anda mendapatkan REWARD datang lebih awal'
            : `Tercatat pukul ${format(now, 'HH:mm')} WIB`
        });
        setAttendanceType('out');
      } else {
        // Check-out / Absen Pulang (tanpa selfie, cukup tekan tombol)
        const updateFields = {
          check_out_time: nowIso,
          check_out_photo: null,
          check_out_location: locationData,
          notes: attendanceNote ? `${todayAttendance?.notes || ''} | ${attendanceNote}` : todayAttendance?.notes,
        };

        const query = (supabase as any).from('attendances');
        const { data, error } = todayAttendance?.id
          ? await query.update(updateFields).eq('id', todayAttendance.id).select().single()
          : await query.upsert({ user_id: user.id, date: currentDateStr, ...updateFields }, { onConflict: 'user_id,date' }).select().single();

        if (error) throw error;

        const saved = data || { ...todayAttendance, ...updateFields };
        saveLocalAttendance(user.id, saved);
        setTodayAttendance(saved);
        toast.success('Absen Pulang Berhasil', {
          description: `Tercatat pukul ${format(now, 'HH:mm')} WIB`
        });
      }

      setCapturedSelfie(null);
      setAttendanceNote('');
      queryClient.invalidateQueries({ queryKey: ['admin_attendances'] });
      loadAttendances();
    } catch (err: any) {
      console.error('Submit attendance error:', err);
      const record = {
        user_id: user.id,
        date: currentDateStr,
        ...(attendanceType === 'in'
          ? { check_in_time: nowIso, check_in_photo: capturedSelfie, status: 'present' }
          : { check_out_time: nowIso, check_out_photo: capturedSelfie }
        ),
        notes: attendanceNote
      };
      saveLocalAttendance(user.id, record);
      setTodayAttendance((prev: any) => ({ ...prev, ...record }));
      toast.warning('Tersimpan di perangkat (sinkronisasi server gagal)', {
        description: err?.message || 'Periksa koneksi atau tabel attendances di database'
      });
      if (attendanceType === 'in') setAttendanceType('out');
      setCapturedSelfie(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    stopCamera();
    await signOut();
    navigate('/login');
  };

  // Hitung total durasi kerja hari ini jika sudah absen masuk & pulang
  const todayWorkDuration = useMemo(() => {
    if (!todayAttendance?.check_in_time) return null;
    const inTime = new Date(todayAttendance.check_in_time);
    const outTime = todayAttendance.check_out_time ? new Date(todayAttendance.check_out_time) : new Date();
    const diffMins = differenceInMinutes(outTime, inTime);
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${hours} Jam ${mins} Menit`;
  }, [todayAttendance, currentTime]);

  // Perhitungan Hak Gaji & Bonus Karyawan Bulan Ini
  const estimatedPayroll = useMemo(() => {
    if (!payrollSettings) return null;
    const useHrDefaults = !payrollSettings.hasCustom;
    const base = useHrDefaults
      ? (payrollSettings.base_salary || hrSettings.default_base_salary || 0)
      : payrollSettings.base_salary;
    const daily = useHrDefaults
      ? (payrollSettings.daily_allowance || hrSettings.default_daily_allowance || 0)
      : payrollSettings.daily_allowance;
    const bonusMode = payrollSettings.bonus_mode || hrSettings.default_bonus_mode || 'auto_commission';

    // Total hari hadir & keterlambatan bulan ini dari histori absensi
    const now = new Date();
    const currentMonthAttendances = attendanceHistory.filter(a => {
      const d = new Date(a.date);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    const attendDays = currentMonthAttendances.length;
    const lateDays = currentMonthAttendances.filter(a => a.status === 'late').length;
    const earlyDays = currentMonthAttendances.filter(a => {
      const shiftStart = resolveShiftStartTime(a.check_in_time, employeeSchedule.work_start_time, hrSettings);
      return isCheckInEarly(a.check_in_time, a.date, shiftStart, Number(hrSettings.early_reward_min_minutes ?? 5));
    }).length;
    const totalAllowance = attendDays * daily;
    const lateDeduction = lateDays * (Number(hrSettings.late_deduction_amount) || 0);
    const earlyReward = earlyDays * (Number(hrSettings.early_reward_amount) || 0);

    // Komisi
    const commRate = useHrDefaults
      ? (payrollSettings.commission_rate || hrSettings.default_commission_rate || 0)
      : payrollSettings.commission_rate;
    const commission = bonusMode === 'manual_fixed' ? 0 : Math.round((monthlySales * commRate) / 100);

    // Bonus Target
    const target = useHrDefaults
      ? (payrollSettings.target_sales || hrSettings.default_target_sales || 0)
      : payrollSettings.target_sales;
    const targetBonus = useHrDefaults
      ? (payrollSettings.target_bonus || hrSettings.default_target_bonus || 0)
      : payrollSettings.target_bonus;
    const isTargetMet = target > 0 && monthlySales >= target;
    const targetBonusEarned = bonusMode === 'manual_fixed' ? 0 : (isTargetMet ? targetBonus : 0);

    // Bonus Tetap
    const fixedBonus = useHrDefaults
      ? (payrollSettings.fixed_bonus || hrSettings.default_fixed_bonus || 0)
      : payrollSettings.fixed_bonus;

    const totalBonus = commission + targetBonusEarned + fixedBonus + earlyReward;
    const totalTakeHome = Math.max(0, base + totalAllowance + totalBonus - lateDeduction);

    return {
      base,
      daily,
      attendDays,
      lateDays,
      earlyDays,
      earlyReward,
      lateDeduction,
      totalAllowance,
      monthlySales,
      commission,
      commRate,
      target,
      isTargetMet,
      targetBonusEarned,
      fixedBonus,
      totalBonus,
      totalTakeHome,
    };
  }, [payrollSettings, hrSettings, attendanceHistory, monthlySales]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans pb-12">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-card/95 backdrop-blur-md border-b border-border">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center p-1 overflow-hidden border border-border">
              <img src={logoSrc} alt={storeName} className="h-full w-full object-contain" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-foreground leading-none">{storeName}</h1>
              <p className="text-[10px] font-medium text-muted-foreground mt-0.5">Portal Karyawan</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(profile?.role === 'cashier' || profile?.role === 'admin' || profile?.role === 'owner') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/pos')}
                className="h-8 px-2.5 rounded-lg border-border text-foreground hover:bg-muted font-semibold text-xs gap-1.5"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">POS</span>
              </Button>
            )}

            {(profile?.role === 'admin' || profile?.role === 'owner') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/dashboard')}
                className="h-8 px-2.5 rounded-lg border-border text-foreground hover:bg-muted font-semibold text-xs gap-1.5"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon"
              onClick={handleLogout}
              className="h-8 w-8 rounded-lg hover:bg-destructive/10 hover:text-destructive text-muted-foreground"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="w-full px-4 sm:px-6 lg:px-8 pt-4 space-y-4 flex-1">
        {/* Profile Card & Digital Clock */}
        <div className="rounded-2xl bg-zinc-900 px-5 py-4 text-white border border-zinc-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-white/15 flex items-center justify-center font-bold text-lg text-white shrink-0">
                {profile?.full_name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || 'K'}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold truncate">{profile?.full_name || 'Karyawan'}</h2>
                  <span className="text-[10px] font-semibold uppercase bg-white/15 px-2 py-0.5 rounded text-zinc-200">
                    {profile?.role || 'Staff'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 truncate">{user?.email}</p>
              </div>
            </div>

            <div className="text-left sm:text-right border-t border-white/10 sm:border-none pt-2.5 sm:pt-0">
              <p className="text-xl font-bold font-mono tracking-wider leading-none">
                {format(currentTime, 'HH:mm:ss')} <span className="text-[10px] font-sans font-semibold text-zinc-400">WIB</span>
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                {format(currentTime, 'EEEE, dd MMM yyyy', { locale: idLocale })}
              </p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center p-1 bg-secondary rounded-xl border border-border">
          <button
            onClick={() => setActiveTab('attendance')}
            className={`flex-1 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'attendance'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Absen Selfie</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex-1 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'history'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Riwayat</span>
          </button>

          <button
            onClick={() => setActiveTab('payroll')}
            className={`flex-1 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'payroll'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Coins className="h-3.5 w-3.5" />
            <span>Gaji & Bonus</span>
          </button>
        </div>

        {/* TAB 1: ABSEN SELFIE */}
        {activeTab === 'attendance' && (
          <div className="space-y-4 animate-fade-in">
            {/* Status WiFi Perusahaan (jika diaktifkan) */}
            {hrSettings.require_company_wifi && (
              <div
                className={`px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 ${
                  isWifiValid
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isWifiValid ? <Wifi className="h-4 w-4 shrink-0" /> : <WifiOff className="h-4 w-4 shrink-0" />}
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">
                      {isWifiValid
                        ? `Terhubung WiFi Perusahaan${hrSettings.company_wifi_name ? ` (${hrSettings.company_wifi_name})` : ''}`
                        : `Wajib Terhubung WiFi Perusahaan${hrSettings.company_wifi_name ? `: ${hrSettings.company_wifi_name}` : ''}`}
                    </p>
                    {currentIp && (
                      <p className="text-[10px] opacity-80 font-mono">IP: {currentIp}</p>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={checkingWifi}
                  onClick={() => checkCompanyWifi(true)}
                  className="h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-background/80 shrink-0 gap-1"
                >
                  <RefreshCw className={`h-3 w-3 ${checkingWifi ? 'animate-spin' : ''}`} />
                  Cek
                </Button>
              </div>
            )}

            {/* Kartu Status Hari Ini */}
            <div className="bg-card p-4 rounded-2xl border border-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-primary" /> Status Kehadiran Hari Ini
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded">
                    {effectiveStartTime} - {effectiveEndTime}
                  </span>
                </div>

                {todayAttendance?.check_in_time && todayAttendance?.check_out_time ? (
                  <Badge className="bg-emerald-500 text-white font-bold text-xs gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Absen Selesai
                  </Badge>
                ) : todayAttendance?.check_in_time ? (
                  <Badge className="bg-blue-500 text-white font-bold text-xs gap-1">
                    <Clock className="h-3.5 w-3.5" /> Sedang Bekerja
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-amber-600 border-amber-300 font-bold text-xs gap-1">
                    <AlertCircle className="h-3.5 w-3.5" /> Belum Absen Masuk
                  </Badge>
                )}
              </div>

              {/* 2 Kolom Absen Masuk & Pulang */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Kolom 1: Absen Masuk */}
                <div className="p-4 rounded-2xl bg-secondary/40 border border-border flex items-center gap-3.5">
                  {todayAttendance?.check_in_photo ? (
                    <div 
                      className="relative h-16 w-16 rounded-xl overflow-hidden cursor-pointer group shrink-0 border border-border shadow-sm"
                      onClick={() => setZoomedImage({ url: todayAttendance.check_in_photo, title: 'Selfie Absen Masuk' })}
                    >
                      <img src={todayAttendance.check_in_photo} alt="Selfie Masuk" className="h-full w-full object-cover group-hover:scale-110 transition-transform" />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                        <Maximize2 className="h-4 w-4" />
                      </div>
                    </div>
                  ) : (
                    <div className="h-16 w-16 rounded-xl bg-muted flex items-center justify-center text-muted-foreground shrink-0 border border-dashed border-border">
                      <Camera className="h-6 w-6 opacity-40" />
                    </div>
                  )}

                  <div className="flex-1">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Absen Masuk</p>
                    <p className="text-xl font-black text-foreground">
                      {todayAttendance?.check_in_time ? format(new Date(todayAttendance.check_in_time), 'HH:mm') : '--:--'} <span className="text-xs font-normal text-muted-foreground">WIB</span>
                    </p>
                    <p className="text-[10px] font-semibold text-emerald-600 mt-0.5">
                      {todayAttendance?.status === 'late' ? 'Terlambat Masuk' : todayAttendance?.check_in_time ? 'Tepat Waktu' : 'Belum absen'}
                    </p>
                  </div>
                </div>

                {/* Kolom 2: Absen Pulang */}
                <div className="p-4 rounded-2xl bg-secondary/40 border border-border flex items-center gap-3.5">
                  {todayAttendance?.check_out_photo ? (
                    <div 
                      className="relative h-16 w-16 rounded-xl overflow-hidden cursor-pointer group shrink-0 border border-border shadow-sm"
                      onClick={() => setZoomedImage({ url: todayAttendance.check_out_photo, title: 'Selfie Absen Pulang' })}
                    >
                      <img src={todayAttendance.check_out_photo} alt="Selfie Pulang" className="h-full w-full object-cover group-hover:scale-110 transition-transform" />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                        <Maximize2 className="h-4 w-4" />
                      </div>
                    </div>
                  ) : (
                    <div className="h-16 w-16 rounded-xl bg-muted flex items-center justify-center text-muted-foreground shrink-0 border border-dashed border-border">
                      <Clock className="h-6 w-6 opacity-40" />
                    </div>
                  )}

                  <div className="flex-1">
                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Absen Pulang</p>
                    <p className="text-xl font-black text-foreground">
                      {todayAttendance?.check_out_time ? format(new Date(todayAttendance.check_out_time), 'HH:mm') : '--:--'} <span className="text-xs font-normal text-muted-foreground">WIB</span>
                    </p>
                    <p className="text-[10px] font-semibold text-blue-600 mt-0.5">
                      {todayAttendance?.check_out_time ? `Durasi: ${todayWorkDuration}` : todayAttendance?.check_in_time ? `Berjalan: ${todayWorkDuration}` : 'Belum pulang'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Kamera & Form Selfie */}
            <div className="bg-card p-4 sm:p-5 rounded-2xl border border-border space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Camera className="h-4 w-4 text-primary" /> Kamera Absensi
                  </h3>
                </div>

                {isCameraActive && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={toggleFacingMode}
                    className="h-8 rounded-lg text-xs gap-1"
                  >
                    <FlipHorizontal className="h-3.5 w-3.5" />
                    <span>Balik Kamera</span>
                  </Button>
                )}
              </div>

              {/* Pilihan Jenis Absen */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setAttendanceType('in')}
                  className={`py-2.5 px-3 rounded-xl border text-center font-semibold text-xs transition-all flex items-center justify-center gap-2 ${
                    attendanceType === 'in'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-600'
                      : 'bg-secondary/40 border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>Absen Masuk</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setCapturedSelfie(null);
                    setAttendanceType('out');
                  }}
                  className={`py-2.5 px-3 rounded-xl border text-center font-semibold text-xs transition-all flex items-center justify-center gap-2 ${
                    attendanceType === 'out'
                      ? 'bg-blue-500/10 border-blue-500 text-blue-600'
                      : 'bg-secondary/40 border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  <span>Absen Pulang</span>
                </button>
              </div>

              {attendanceType === 'in' && (
                <>
                  {/* Pilihan Shift Pagi / Sore */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedShift('pagi')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all flex items-center justify-between ${
                        selectedShift === 'pagi'
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-secondary/40 border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span>Shift Pagi</span>
                      <span className="font-mono text-[11px] opacity-80">{pagiStartTime}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedShift('sore')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all flex items-center justify-between ${
                        selectedShift === 'sore'
                          ? 'bg-zinc-900 text-white border-zinc-900'
                          : 'bg-secondary/40 border-border text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span>Shift Sore</span>
                      <span className="font-mono text-[11px] opacity-80">{soreStartTime}</span>
                    </button>
                  </div>

                  {/* Viewport Kamera Video / Hasil Preview */}
                  <div className="relative w-full max-w-sm mx-auto aspect-[4/3] rounded-2xl bg-zinc-950 overflow-hidden border border-border flex items-center justify-center">
                    {isCameraActive && (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        onLoadedMetadata={(e) => e.currentTarget.play().catch(() => {})}
                        className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                      />
                    )}

                    {!isCameraActive && capturedSelfie && (
                      <img
                        src={capturedSelfie}
                        alt="Hasil Selfie"
                        className="w-full h-full object-cover"
                      />
                    )}

                    {!isCameraActive && !capturedSelfie && (
                      <div className="text-center p-5">
                        <div className="h-12 w-12 rounded-full bg-white/10 mx-auto flex items-center justify-center text-white/70">
                          <Camera className="h-6 w-6" />
                        </div>
                      </div>
                    )}

                    {isCameraActive && (
                      <div className="absolute inset-8 rounded-full border border-dashed border-white/40 pointer-events-none" />
                    )}
                  </div>

                  {/* Tombol Aksi Kamera */}
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2 max-w-sm mx-auto">
                    {isCameraActive ? (
                      <>
                        <Button
                          type="button"
                          onClick={captureSelfiePhoto}
                          className="w-full sm:flex-1 h-10 bg-zinc-900 hover:bg-black text-white font-semibold rounded-xl gap-2 text-xs"
                        >
                          <Camera className="h-4 w-4" /> Ambil Foto
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={stopCamera}
                          className="w-full sm:w-auto h-10 rounded-xl text-xs"
                        >
                          Batal
                        </Button>
                      </>
                    ) : capturedSelfie ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => startCamera()}
                        className="w-full h-9 rounded-xl font-semibold text-xs gap-1.5"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Foto Ulang
                      </Button>
                    ) : (
                      <div className="w-full space-y-2">
                        <Button
                          type="button"
                          disabled={hrSettings.require_company_wifi && (!isWifiValid || checkingWifi)}
                          onClick={() => startCamera()}
                          className="w-full h-10 bg-zinc-900 hover:bg-black text-white font-semibold rounded-xl gap-2 text-xs"
                        >
                          <Camera className="h-4 w-4" /> Buka Kamera Selfie
                        </Button>

                        <div className="text-center">
                          <input
                            type="file"
                            accept="image/*"
                            capture="user"
                            ref={fileInputRef}
                            onChange={handleFileCapture}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={hrSettings.require_company_wifi && (!isWifiValid || checkingWifi)}
                            onClick={() => {
                              if (hrSettings.require_company_wifi && !isWifiValid) {
                                const wifiLabel = hrSettings.company_wifi_name ? ` (${hrSettings.company_wifi_name})` : '';
                                toast.error(`Hubungkan ke WiFi perusahaan${wifiLabel} terlebih dahulu`);
                                return;
                              }
                              fileInputRef.current?.click();
                            }}
                            className="text-[11px] text-muted-foreground hover:text-foreground underline font-medium disabled:opacity-40"
                          >
                            Atau gunakan kamera bawaan HP
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {cameraError && (
                    <div className="p-2.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs text-center max-w-sm mx-auto">
                      {cameraError}
                    </div>
                  )}
                </>
              )}

              {(attendanceType === 'out' || capturedSelfie || hrSettings.require_selfie === false) && (
                <div className="space-y-3 pt-3 border-t border-border animate-fade-in max-w-sm mx-auto">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-semibold uppercase text-muted-foreground">Catatan (Opsional)</Label>
                    <Input
                      value={attendanceNote}
                      onChange={(e) => setAttendanceNote(e.target.value)}
                      className="bg-background border-border h-9 rounded-lg text-xs"
                    />
                  </div>

                  <Button
                    type="button"
                    onClick={handleSubmitAttendance}
                    disabled={
                      isSubmitting ||
                      (hrSettings.require_company_wifi && (!isWifiValid || checkingWifi)) ||
                      (attendanceType === 'in' && !!todayAttendance?.check_in_time) ||
                      (attendanceType === 'out' && (!todayAttendance?.check_in_time || !!todayAttendance?.check_out_time))
                    }
                    className={`w-full h-10 font-semibold text-white text-xs rounded-xl gap-2 ${
                      attendanceType === 'in' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{attendanceType === 'in' ? 'Kirim Absen Masuk' : 'Absen Pulang Sekarang'}</span>
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: RIWAYAT ABSENSI SAYA */}
        {activeTab === 'history' && (
          <div className="bg-card p-4 sm:p-5 rounded-2xl border border-border space-y-3 animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <History className="h-4 w-4 text-primary" /> Riwayat Kehadiran
              </h3>

              <Button
                variant="outline"
                size="sm"
                onClick={loadAttendances}
                className="h-8 rounded-lg text-xs gap-1"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Segarkan
              </Button>
            </div>

            {isLoadingHistory ? (
              <div className="py-10 text-center">
                <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary" />
              </div>
            ) : attendanceHistory.length === 0 ? (
              <div className="py-10 text-center text-muted-foreground text-xs">
                Belum ada riwayat absensi.
              </div>
            ) : (
              <div className="space-y-3">
                {attendanceHistory.map((item: any, idx: number) => {
                  return (
                    <div
                      key={item.id || idx}
                      className="p-4 rounded-2xl bg-secondary/30 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-secondary/60 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                          {format(new Date(item.date), 'dd')}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">
                            {format(new Date(item.date), 'EEEE, dd MMMM yyyy', { locale: idLocale })}
                          </p>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                            <span>Masuk: <strong className="text-foreground">{item.check_in_time ? format(new Date(item.check_in_time), 'HH:mm') : '-'}</strong></span>
                            <span>&bull;</span>
                            <span>Pulang: <strong className="text-foreground">{item.check_out_time ? format(new Date(item.check_out_time), 'HH:mm') : '-'}</strong></span>
                          </div>
                          {item.notes && <p className="text-[10px] text-muted-foreground italic mt-0.5">"{item.notes}"</p>}
                        </div>
                      </div>

                      {/* Foto Selfie Masuk & Pulang */}
                      <div className="flex items-center gap-2 self-end sm:self-center">
                        {item.check_in_photo && (
                          <div
                            onClick={() => setZoomedImage({ url: item.check_in_photo, title: `Selfie Masuk - ${format(new Date(item.date), 'dd/MM/yy')}` })}
                            className="h-11 w-11 rounded-xl overflow-hidden cursor-pointer border border-border shadow-sm hover:scale-105 transition-transform"
                            title="Klik untuk memperbesar foto masuk"
                          >
                            <img src={item.check_in_photo} alt="Selfie Masuk" className="h-full w-full object-cover" />
                          </div>
                        )}

                        {item.check_out_photo && (
                          <div
                            onClick={() => setZoomedImage({ url: item.check_out_photo, title: `Selfie Pulang - ${format(new Date(item.date), 'dd/MM/yy')}` })}
                            className="h-11 w-11 rounded-xl overflow-hidden cursor-pointer border border-border shadow-sm hover:scale-105 transition-transform"
                            title="Klik untuk memperbesar foto pulang"
                          >
                            <img src={item.check_out_photo} alt="Selfie Pulang" className="h-full w-full object-cover" />
                          </div>
                        )}

                        <Badge
                          className={`ml-1 text-[10px] font-bold ${
                            item.status === 'late'
                              ? 'bg-amber-500/10 text-amber-600 border-amber-300'
                              : 'bg-emerald-500/10 text-emerald-600 border-emerald-300'
                          }`}
                          variant="outline"
                        >
                          {item.status === 'late' ? 'Terlambat' : 'Hadir'}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GAJI & BONUS SAYA */}
        {activeTab === 'payroll' && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-card p-4 sm:p-5 rounded-2xl border border-border space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Coins className="h-4 w-4 text-primary" /> Ringkasan Gaji & Bonus
                </h3>
                <Badge variant="outline" className="font-semibold text-[11px]">
                  {format(new Date(), 'MMMM yyyy', { locale: idLocale })}
                </Badge>
              </div>

              {estimatedPayroll ? (
                <>
                  <div className="p-4 rounded-xl bg-zinc-900 text-white space-y-1">
                    <p className="text-[11px] font-medium text-zinc-400">Estimasi Diterima</p>
                    <p className="text-2xl font-bold">Rp {estimatedPayroll.totalTakeHome.toLocaleString('id-ID')}</p>
                    <p className="text-[11px] text-zinc-400">
                      {estimatedPayroll.attendDays} hari hadir &bull; {monthlyTxCount} transaksi
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3.5 rounded-xl bg-secondary/40 border border-border">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Gaji Pokok</p>
                      <p className="text-base font-bold text-foreground mt-0.5">Rp {estimatedPayroll.base.toLocaleString('id-ID')}</p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-secondary/40 border border-border">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Tunjangan Harian</p>
                      <p className="text-base font-bold text-blue-600 mt-0.5">Rp {estimatedPayroll.totalAllowance.toLocaleString('id-ID')}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {estimatedPayroll.attendDays} &times; Rp {estimatedPayroll.daily.toLocaleString('id-ID')}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-secondary/40 border border-border">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Total Bonus</p>
                      <p className="text-base font-bold text-orange-600 mt-0.5">Rp {estimatedPayroll.totalBonus.toLocaleString('id-ID')}</p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-1.5 text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Omset Penjualan</span>
                      <span className="font-bold text-foreground">Rp {monthlySales.toLocaleString('id-ID')}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Komisi ({estimatedPayroll.commRate}%)</span>
                      <span className="font-bold text-orange-600">Rp {estimatedPayroll.commission.toLocaleString('id-ID')}</span>
                    </div>

                    {estimatedPayroll.target > 0 && (
                      <div className="flex justify-between items-center pt-1 border-t border-border/50">
                        <span className="text-muted-foreground">
                          Target (Rp {estimatedPayroll.target.toLocaleString('id-ID')})
                        </span>
                        <span className={`font-bold ${estimatedPayroll.isTargetMet ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                          {estimatedPayroll.isTargetMet ? `Tercapai (+Rp ${estimatedPayroll.targetBonusEarned.toLocaleString('id-ID')})` : 'Belum Tercapai'}
                        </span>
                      </div>
                    )}

                    {estimatedPayroll.fixedBonus > 0 && (
                      <div className="flex justify-between items-center pt-1 border-t border-border/50">
                        <span className="text-muted-foreground">Bonus Tetap</span>
                        <span className="font-bold text-foreground">Rp {estimatedPayroll.fixedBonus.toLocaleString('id-ID')}</span>
                      </div>
                    )}

                    {estimatedPayroll.lateDeduction > 0 && (
                      <div className="flex justify-between items-center pt-1 border-t border-border/50">
                        <span className="text-rose-600">Potongan Telat ({estimatedPayroll.lateDays}x)</span>
                        <span className="font-bold text-rose-600">-Rp {estimatedPayroll.lateDeduction.toLocaleString('id-ID')}</span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  Belum ada pengaturan gaji.
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Modal Zoom Foto Selfie */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setZoomedImage(null)}
        >
          <div className="bg-card max-w-sm w-full rounded-3xl overflow-hidden border border-border shadow-2xl space-y-3 p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h4 className="text-xs font-black uppercase text-foreground">{zoomedImage.title}</h4>
              <button onClick={() => setZoomedImage(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-black">
              <img src={zoomedImage.url} alt="Selfie Zoomed" className="w-full h-full object-cover" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
