import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import {
  HrSettingsData,
  DEFAULT_HR_SETTINGS,
  getLocalHrSettings,
  getLocalEmployeeWorkHours,
  isCheckInEarly,
  resolveShiftStartTime,
} from '@/pages/Users/HrSettings';
import { useReactToPrint } from 'react-to-print';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Wallet, 
  Edit2, 
  Loader2, 
  Search, 
  Percent, 
  Banknote,
  TrendingUp,
  Save,
  Calculator,
  Award,
  Target,
  Coins,
  Calendar,
  Printer,
  Sparkles,
  Users,
  Sliders,
  Plus,
  Trash2,
  CheckCircle2,
  Settings2,
  Lock,
  Unlock
} from 'lucide-react';
import { toast } from 'sonner';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  subMonths, 
  subDays, 
  startOfDay, 
  endOfDay 
} from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

interface ManualBonusItem {
  id: string;
  name: string;
  amount: number;
}

// Helper local fallback jika kolom baru di database belum dieksekusi migrasinya
const getLocalBonusFallback = (userId: string) => {
  try {
    const raw = localStorage.getItem(`payroll_bonus_${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const setLocalBonusFallback = (userId: string, data: any) => {
  try {
    localStorage.setItem(`payroll_bonus_${userId}`, JSON.stringify(data));
  } catch {}
};

export default function PayrollSettings() {
  const [search, setSearch] = useState('');
  const [editingPayroll, setEditingPayroll] = useState<any>(null);
  const [calculatingStaff, setCalculatingStaff] = useState<any>(null);
  
  // Form Edit Komponen Gaji & Skema Bonus
  const [formData, setFormData] = useState({
    base_salary: '0',
    daily_allowance: '0',
    commission_rate: '0',
    target_sales: '0',
    target_bonus: '0',
    fixed_bonus: '0',
    bonus_mode: 'auto_commission', // 'auto_commission' | 'manual_fixed' | 'hybrid'
    manual_bonus_note: '',
  });

  // State Simulasi Cepat di Form Edit
  const [simulatedSales, setSimulatedSales] = useState('10000000');

  // State Kalkulator Bonus Riil
  const [calcMode, setCalcMode] = useState<'auto' | 'manual'>('auto');
  const [periodPreset, setPeriodPreset] = useState<'this_month' | 'last_month' | 'last7' | 'today' | 'custom'>('this_month');
  const [dateRange, setDateRange] = useState({
    from: format(startOfMonth(new Date()), 'yyyy-MM-dd'),
    to: format(endOfMonth(new Date()), 'yyyy-MM-dd')
  });

  // Nilai Manual & Penyesuaian di Kalkulator
  const [useManualSales, setUseManualSales] = useState(false);
  const [manualSalesInput, setManualSalesInput] = useState('0');
  const [overrideCommission, setOverrideCommission] = useState(false);
  const [manualCommissionInput, setManualCommissionInput] = useState('0');
  const [forceTargetMet, setForceTargetMet] = useState(false);

  // Komponen Bonus Manual Dinamis (bisa ditambah barisnya)
  const [manualBonusItems, setManualBonusItems] = useState<ManualBonusItem[]>([
    { id: '1', name: 'Bonus Kehadiran & Kerajinan', amount: 0 },
    { id: '2', name: 'Bonus Lembur / Overtime', amount: 0 }
  ]);

  // Override Langsung Total Bonus (Final Override)
  const [isTotalBonusOverridden, setIsTotalBonusOverridden] = useState(false);
  const [finalTotalBonusOverride, setFinalTotalBonusOverride] = useState('0');

  const [workDays, setWorkDays] = useState('26');
  const [deductions, setDeductions] = useState('0');
  const [notes, setNotes] = useState('');

  const queryClient = useQueryClient();
  const { data: storeConfig } = useStoreConfig();
  const printSlipRef = useRef<HTMLDivElement>(null);

  const handlePrintSlip = useReactToPrint({
    contentRef: printSlipRef,
    documentTitle: `Slip_Gaji_Bonus_${calculatingStaff?.full_name || 'Karyawan'}_${format(new Date(), 'yyyyMMdd')}`,
  });

  // 0. Fetch Global HR Settings (defaults & late deduction)
  const { data: hrSettings = DEFAULT_HR_SETTINGS } = useQuery<HrSettingsData>({
    queryKey: ['hr_settings'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('hr_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (!error && data) return { ...DEFAULT_HR_SETTINGS, ...data };
      return getLocalHrSettings();
    },
  });

  // 1. Fetch Profiles with their Payroll Settings
  const { data: staff, isLoading, isError, error } = useQuery({
    queryKey: ['staff_payroll', hrSettings],
    queryFn: async () => {
      // Fetch Profiles
      const { data: profiles, error: profilesError } = await (supabase as any)
        .from('profiles')
        .select('id, full_name, email, role')
        .order('full_name');
      
      if (profilesError) throw profilesError;

      // Fetch Payroll Settings
      const { data: payrolls } = await (supabase as any)
        .from('payroll_settings')
        .select('*');
      
      const safePayrolls = payrolls || [];
      
      // Merge data profiles + payroll + local storage fallback + HR defaults
      const mergedData = profiles.map((profile: any) => {
        const found = safePayrolls.find((p: any) => p.user_id === profile.id);
        const localBonus = getLocalBonusFallback(profile.id) || {};
        const hasCustom = !!found;
        
        const mergedPayroll = {
          ...(found || {}),
          base_salary: Number(found?.base_salary ?? (hasCustom ? 0 : hrSettings.default_base_salary)),
          daily_allowance: Number(found?.daily_allowance ?? (hasCustom ? 0 : hrSettings.default_daily_allowance)),
          commission_rate: Number(found?.commission_rate ?? (hasCustom ? 0 : hrSettings.default_commission_rate)),
          target_sales: Number(found?.target_sales ?? localBonus.target_sales ?? (hasCustom ? 0 : hrSettings.default_target_sales)),
          target_bonus: Number(found?.target_bonus ?? localBonus.target_bonus ?? (hasCustom ? 0 : hrSettings.default_target_bonus)),
          fixed_bonus: Number(found?.fixed_bonus ?? localBonus.fixed_bonus ?? (hasCustom ? 0 : hrSettings.default_fixed_bonus)),
          bonus_mode: found?.bonus_mode || localBonus.bonus_mode || hrSettings.default_bonus_mode || 'auto_commission',
          manual_bonus_note: found?.manual_bonus_note || localBonus.manual_bonus_note || '',
        };

        return {
          ...profile,
          payroll_settings: [mergedPayroll]
        };
      });

      return mergedData;
    }
  });

  // 2b. Fetch Attendance records for Selected Staff in Calculator Dialog
  const { data: staffAttendances = [] } = useQuery({
    queryKey: ['staff_attendances_payroll', calculatingStaff?.id, dateRange.from, dateRange.to],
    enabled: !!calculatingStaff?.id,
    queryFn: async () => {
      if (!calculatingStaff?.id) return [];
      const { data, error } = await (supabase as any)
        .from('attendances')
        .select('id, date, status, check_in_time')
        .eq('user_id', calculatingStaff.id)
        .gte('date', dateRange.from)
        .lte('date', dateRange.to);

      if (error || !data) {
        try {
          const raw = localStorage.getItem(`attendances_${calculatingStaff.id}`);
          const list = raw ? JSON.parse(raw) : [];
          return list.filter((a: any) => a.date >= dateRange.from && a.date <= dateRange.to);
        } catch {
          return [];
        }
      }
      return data;
    },
  });

  // 2c. Fetch custom work_start_time for calculatingStaff
  const { data: staffSchedule } = useQuery({
    queryKey: ['staff_work_schedule', calculatingStaff?.id],
    enabled: !!calculatingStaff?.id,
    queryFn: async () => {
      if (!calculatingStaff?.id) return null;
      const localSched = getLocalEmployeeWorkHours(calculatingStaff.id);
      try {
        const { data } = await (supabase as any)
          .from('employees')
          .select('work_start_time')
          .eq('user_id', calculatingStaff.id)
          .maybeSingle();
        return data?.work_start_time || localSched.work_start_time || '';
      } catch {
        return localSched.work_start_time || '';
      }
    },
  });

  useEffect(() => {
    if (!calculatingStaff) return;
    const presentDays = staffAttendances.filter((a: any) => a.check_in_time).length;
    const lateDays = staffAttendances.filter((a: any) => a.status === 'late').length;
    if (presentDays > 0) {
      setWorkDays(String(presentDays));
    } else {
      setWorkDays(String(hrSettings.default_work_days || 26));
    }
    const autoLateDeduction = lateDays * (Number(hrSettings.late_deduction_amount) || 0);
    setDeductions(String(autoLateDeduction));

    const earlyDays = staffAttendances.filter((a: any) => {
      const startTime = resolveShiftStartTime(a.check_in_time, staffSchedule, hrSettings);
      return isCheckInEarly(a.check_in_time, a.date, startTime, Number(hrSettings.early_reward_min_minutes ?? 5));
    }).length;
    const earlyRewardTotal = earlyDays * (Number(hrSettings.early_reward_amount) || 0);

    setManualBonusItems((prev) => {
      const withoutEarly = prev.filter((item) => item.id !== 'early_reward');
      if (earlyRewardTotal > 0) {
        return [
          ...withoutEarly,
          { id: 'early_reward', name: `Reward Datang Awal (${earlyDays}x)`, amount: earlyRewardTotal },
        ];
      }
      return withoutEarly;
    });
  }, [calculatingStaff, staffAttendances, hrSettings, staffSchedule]);

  // 2. Fetch Real Transactions for the Selected Staff in Calculator Dialog
  const { data: staffTransactions = [], isLoading: isFetchingTx } = useQuery({
    queryKey: ['staff_transactions_bonus', calculatingStaff?.id, dateRange.from, dateRange.to],
    enabled: !!calculatingStaff?.id,
    queryFn: async () => {
      if (!calculatingStaff?.id) return [];
      
      const fromIso = startOfDay(new Date(dateRange.from)).toISOString();
      const toIso = endOfDay(new Date(dateRange.to)).toISOString();

      const { data, error } = await (supabase as any)
        .from('transactions')
        .select('id, total_amount, created_at, status')
        .eq('user_id', calculatingStaff.id)
        .gte('created_at', fromIso)
        .lte('created_at', toIso);

      if (error) {
        console.error('Error fetching staff transactions:', error);
        return [];
      }

      // Filter yang tidak void / cancelled
      return (data || []).filter((t: any) => t.status !== 'cancelled' && t.status !== 'void');
    }
  });

  // Hitung Real Metrics dari transaksi staf
  const realMetrics = useMemo(() => {
    const totalTx = staffTransactions.length;
    const posSales = staffTransactions.reduce((acc: number, cur: any) => acc + (Number(cur.total_amount) || 0), 0);
    const finalSales = useManualSales ? (parseFloat(manualSalesInput) || 0) : posSales;
    const avgSales = totalTx > 0 ? Math.round(finalSales / totalTx) : 0;
    return { totalTx, posSales, totalSales: finalSales, avgSales };
  }, [staffTransactions, useManualSales, manualSalesInput]);

  // Upsert Payroll Mutation
  const saveMutation = useMutation({
    mutationFn: async (data: any) => {
      // Simpan ke local fallback agar tidak hilang
      setLocalBonusFallback(data.user_id, {
        target_sales: data.target_sales,
        target_bonus: data.target_bonus,
        fixed_bonus: data.fixed_bonus,
        bonus_mode: data.bonus_mode,
        manual_bonus_note: data.manual_bonus_note,
      });

      try {
        const { error } = await (supabase as any)
          .from('payroll_settings')
          .upsert(data, { onConflict: 'user_id' });
        
        if (error) {
          // Jika kolom baru belum ada di Supabase, fallback simpan kolom dasar saja
          if (error.message?.includes('column') || error.code === '42703') {
            const { error: fallbackError } = await (supabase as any)
              .from('payroll_settings')
              .upsert({
                user_id: data.user_id,
                base_salary: data.base_salary,
                daily_allowance: data.daily_allowance,
                commission_rate: data.commission_rate
              }, { onConflict: 'user_id' });
            
            if (fallbackError) throw fallbackError;
            
            toast.info('Komponen dasar tersimpan di database. Skema bonus tersimpan lokal (Jalankan file migrasi SQL untuk menyimpan ke database).');
            return;
          }
          throw error;
        }
      } catch (err: any) {
        throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      setEditingPayroll(null);
      toast.success('Pengaturan gaji & bonus berhasil disimpan');
    },
    onError: (error: any) => {
      toast.error('Gagal menyimpan pengaturan gaji', { description: error.message });
    }
  });

  const handleEdit = (profile: any) => {
    const payroll = profile.payroll_settings?.[0] || {};
    setEditingPayroll(profile);
    setFormData({
      base_salary: (payroll.base_salary || 0).toString(),
      daily_allowance: (payroll.daily_allowance || 0).toString(),
      commission_rate: (payroll.commission_rate || 0).toString(),
      target_sales: (payroll.target_sales || 0).toString(),
      target_bonus: (payroll.target_bonus || 0).toString(),
      fixed_bonus: (payroll.fixed_bonus || 0).toString(),
      bonus_mode: payroll.bonus_mode || 'auto_commission',
      manual_bonus_note: payroll.manual_bonus_note || '',
    });
    setSimulatedSales((payroll.target_sales && payroll.target_sales > 0 ? payroll.target_sales : 10000000).toString());
  };

  const handleOpenCalculator = (profile: any) => {
    setCalculatingStaff(profile);
    const payroll = profile.payroll_settings?.[0] || {};
    
    // Set default mode kalkulator sesuai mode yang diatur pada profil
    const mode = payroll.bonus_mode === 'manual_fixed' ? 'manual' : 'auto';
    setCalcMode(mode);
    setWorkDays(String(hrSettings.default_work_days || 26));
    setDeductions('0');
    setNotes(payroll.manual_bonus_note || '');
    setUseManualSales(false);
    setOverrideCommission(false);
    setForceTargetMet(false);
    setIsTotalBonusOverridden(false);
    
    // Inisialisasi daftar item bonus manual
    setManualBonusItems([
      { id: '1', name: 'Bonus Tetap / Rutin', amount: Number(payroll.fixed_bonus) || 0 },
      { id: '2', name: 'Bonus Lembur / Overtime', amount: 0 },
      { id: '3', name: 'Bonus Kerajinan / Kehadiran', amount: 0 },
    ]);

    applyPeriodPreset('this_month');
  };

  const applyPeriodPreset = (preset: 'this_month' | 'last_month' | 'last7' | 'today' | 'custom') => {
    setPeriodPreset(preset);
    const now = new Date();
    if (preset === 'today') {
      setDateRange({
        from: format(startOfDay(now), 'yyyy-MM-dd'),
        to: format(endOfDay(now), 'yyyy-MM-dd')
      });
    } else if (preset === 'last7') {
      setDateRange({
        from: format(startOfDay(subDays(now, 6)), 'yyyy-MM-dd'),
        to: format(endOfDay(now), 'yyyy-MM-dd')
      });
    } else if (preset === 'this_month') {
      setDateRange({
        from: format(startOfMonth(now), 'yyyy-MM-dd'),
        to: format(endOfMonth(now), 'yyyy-MM-dd')
      });
    } else if (preset === 'last_month') {
      const prev = subMonths(now, 1);
      setDateRange({
        from: format(startOfMonth(prev), 'yyyy-MM-dd'),
        to: format(endOfMonth(prev), 'yyyy-MM-dd')
      });
    }
  };

  // Helper Tambah / Hapus Item Bonus Manual
  const handleAddBonusItem = () => {
    const newItem: ManualBonusItem = {
      id: Date.now().toString(),
      name: 'Bonus Tambahan Baru',
      amount: 0
    };
    setManualBonusItems([...manualBonusItems, newItem]);
  };

  const handleUpdateBonusItem = (id: string, field: 'name' | 'amount', value: any) => {
    setManualBonusItems(manualBonusItems.map(item => {
      if (item.id === id) {
        return {
          ...item,
          [field]: field === 'amount' ? (parseFloat(value) || 0) : value
        };
      }
      return item;
    }));
  };

  const handleRemoveBonusItem = (id: string) => {
    setManualBonusItems(manualBonusItems.filter(item => item.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate({
      user_id: editingPayroll.id,
      base_salary: parseFloat(formData.base_salary) || 0,
      daily_allowance: parseFloat(formData.daily_allowance) || 0,
      commission_rate: parseFloat(formData.commission_rate) || 0,
      target_sales: parseFloat(formData.target_sales) || 0,
      target_bonus: parseFloat(formData.target_bonus) || 0,
      fixed_bonus: parseFloat(formData.fixed_bonus) || 0,
      bonus_mode: formData.bonus_mode,
      manual_bonus_note: formData.manual_bonus_note,
    });
  };

  const filteredStaff = staff?.filter((s: any) => 
    s.full_name?.toLowerCase().includes(search.toLowerCase()) || 
    s.email?.toLowerCase().includes(search.toLowerCase())
  );

  // Perhitungan Simulasi di Form Edit
  const simSalesNum = parseFloat(simulatedSales) || 0;
  const simCommRate = parseFloat(formData.commission_rate) || 0;
  const simTargetSales = parseFloat(formData.target_sales) || 0;
  const simTargetBonus = parseFloat(formData.target_bonus) || 0;
  const simFixedBonus = parseFloat(formData.fixed_bonus) || 0;
  const simBaseSalary = parseFloat(formData.base_salary) || 0;
  const simDailyAllowance = parseFloat(formData.daily_allowance) || 0;

  const simCommission = formData.bonus_mode === 'manual_fixed' ? 0 : Math.round((simSalesNum * simCommRate) / 100);
  const simTargetEarned = formData.bonus_mode === 'manual_fixed' ? 0 : (simTargetSales > 0 && simSalesNum >= simTargetSales ? simTargetBonus : 0);
  const simTotalBonus = simCommission + simTargetEarned + simFixedBonus;
  const simTotalTakeHome = simBaseSalary + (simDailyAllowance * 26) + simTotalBonus;

  // Perhitungan Bonus Riil di Dialog Kalkulator
  const activePayroll = calculatingStaff?.payroll_settings?.[0] || {};
  const activeBaseSalary = Number(activePayroll.base_salary) || 0;
  const activeDailyAllowance = Number(activePayroll.daily_allowance) || 0;
  const activeCommRate = Number(activePayroll.commission_rate) || 0;
  const activeTargetSales = Number(activePayroll.target_sales) || 0;
  const activeTargetBonus = Number(activePayroll.target_bonus) || 0;
  const activeBonusMode = activePayroll.bonus_mode || 'auto_commission';

  // Komisi (Bisa Otomatis atau Override Manual)
  const calculatedCommission = Math.round((realMetrics.totalSales * activeCommRate) / 100);
  const finalCommissionEarned = activeBonusMode === 'manual_fixed' 
    ? 0 
    : overrideCommission 
      ? (parseFloat(manualCommissionInput) || 0) 
      : calculatedCommission;

  // Target Bonus (Bisa Otomatis atau Paksa Tercapai Manual)
  const isTargetMet = activeTargetSales > 0 && (forceTargetMet || realMetrics.totalSales >= activeTargetSales);
  const finalTargetBonusEarned = activeBonusMode === 'manual_fixed' ? 0 : (isTargetMet ? activeTargetBonus : 0);
  const targetProgressPercent = activeTargetSales > 0 
    ? Math.min(100, Math.round((realMetrics.totalSales / activeTargetSales) * 100))
    : 0;

  // Total dari seluruh item bonus manual yang ditambahkan
  const totalManualItemsAmount = manualBonusItems.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);

  // Total Bonus Sebelum Override Final
  const sumCalculatedBonus = finalCommissionEarned + finalTargetBonusEarned + totalManualItemsAmount;

  // Total Bonus Final (Jika di-override angka bulat manual)
  const totalCalculatedBonus = isTotalBonusOverridden ? (parseFloat(finalTotalBonusOverride) || 0) : sumCalculatedBonus;

  const realDeductionsNum = parseFloat(deductions) || 0;
  const realWorkDaysNum = parseFloat(workDays) || 0;
  const totalAllowanceEarned = realWorkDaysNum * activeDailyAllowance;
  const grandTotalTakeHome = activeBaseSalary + totalAllowanceEarned + totalCalculatedBonus - realDeductionsNum;

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* Header Halaman */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight flex items-center gap-2">
          <Coins className="h-5 w-5 text-primary" /> Pengaturan Gaji & Bonus
        </h1>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Total Karyawan</p>
            <p className="text-lg font-bold text-foreground mt-0.5">{staff?.length || 0}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
            <Users className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Komisi Penjualan</p>
            <p className="text-xs font-bold text-foreground mt-0.5">Otomatis / Manual</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-500">
            <Percent className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Skema Bonus</p>
            <p className="text-xs font-bold text-purple-600 mt-0.5">Fleksibel</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-500">
            <Sliders className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Slip Gaji</p>
            <p className="text-xs font-bold text-blue-600 mt-0.5">Hitung & Cetak</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-500">
            <Calculator className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="flex items-center gap-3 bg-card p-3 rounded-xl border border-border">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input 
            className="pl-8 bg-background border-border rounded-lg h-9 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Tabel Karyawan & Pengaturan Gaji */}
      <div className="responsive-table-container">
        <Table className="min-w-[850px]">
          <TableHeader className="bg-muted/50 table-header-glass">
            <TableRow className="border-border">
              <TableHead className="font-black text-[10px] uppercase tracking-widest px-6 py-5">Karyawan</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Jabatan</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-emerald-600">Gaji Pokok</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-blue-600">Tunjangan/Hari</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-orange-600">Metode Bonus</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-purple-600">Skema / Nilai Bonus</TableHead>
              <TableHead className="text-right font-black text-[10px] uppercase tracking-widest px-6">Aksi & Kalkulasi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-40 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                    <p className="text-xs text-muted-foreground">Memuat data gaji...</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell colSpan={7} className="h-40 text-center">
                  <div className="bg-destructive/10 p-6 rounded-2xl max-w-md mx-auto border border-destructive/20">
                    <p className="text-destructive font-bold mb-2 text-sm">Gagal memuat tabel database!</p>
                    <p className="text-xs text-muted-foreground mb-4">
                      Tabel <code className="bg-muted px-1.5 py-0.5 rounded text-foreground">payroll_settings</code> tidak ditemukan atau akses ditolak.
                    </p>
                    <Button 
                      variant="outline" 
                      className="rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10"
                      onClick={() => queryClient.invalidateQueries({ queryKey: ['staff_payroll'] })}
                    >
                      Coba Segarkan Halaman
                    </Button>
                    <p className="mt-2 text-[10px] text-muted-foreground italic">Error: {(error as any)?.message}</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : filteredStaff?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-40 text-center text-muted-foreground italic">
                  Tidak ada data karyawan ditemukan.
                </TableCell>
              </TableRow>
            ) : (
              filteredStaff?.map((profile: any) => {
                const payroll = profile.payroll_settings?.[0] || {};
                const targetSales = Number(payroll.target_sales) || 0;
                const targetBonus = Number(payroll.target_bonus) || 0;
                const fixedBonus = Number(payroll.fixed_bonus) || 0;
                const bonusMode = payroll.bonus_mode || 'auto_commission';

                return (
                  <TableRow key={profile.id} className="hover:bg-muted/30 transition-colors border-border group">
                    <TableCell className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center font-black text-primary">
                          {profile.full_name?.[0]?.toUpperCase() || 'S'}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">{profile.full_name || 'Tanpa Nama'}</p>
                          <p className="text-[10px] text-muted-foreground">{profile.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-[10px] font-black uppercase tracking-tighter bg-secondary px-2.5 py-1 rounded-lg">
                        {profile.role}
                      </span>
                    </TableCell>
                    <TableCell className="font-bold text-emerald-600">
                      Rp {(payroll.base_salary || 0).toLocaleString('id-ID')}
                    </TableCell>
                    <TableCell className="font-bold text-blue-600">
                      Rp {(payroll.daily_allowance || 0).toLocaleString('id-ID')}
                    </TableCell>
                    <TableCell>
                      {bonusMode === 'manual_fixed' ? (
                        <Badge variant="outline" className="text-purple-600 border-purple-300 font-bold text-[10px]">
                          Manual Tetap
                        </Badge>
                      ) : bonusMode === 'hybrid' ? (
                        <Badge variant="outline" className="text-blue-600 border-blue-300 font-bold text-[10px]">
                          Kombinasi
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-orange-600 border-orange-300 font-bold text-[10px]">
                          Otomatis POS ({payroll.commission_rate || 0}%)
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5 text-xs">
                        {bonusMode === 'manual_fixed' ? (
                          <div>
                            <span className="font-bold text-purple-600">Rp {fixedBonus.toLocaleString('id-ID')}</span>
                            {payroll.manual_bonus_note && (
                              <p className="text-[9px] text-muted-foreground italic truncate max-w-[180px]">{payroll.manual_bonus_note}</p>
                            )}
                          </div>
                        ) : (
                          <>
                            {targetSales > 0 ? (
                              <div className="flex items-center gap-1.5 text-purple-600 font-semibold">
                                <Target className="h-3 w-3" />
                                <span>Target: Rp {targetSales.toLocaleString('id-ID')}</span>
                              </div>
                            ) : null}
                            {targetBonus > 0 && (
                              <div className="text-[10px] text-muted-foreground">
                                Bonus Target: <span className="font-bold text-emerald-600">+Rp {targetBonus.toLocaleString('id-ID')}</span>
                              </div>
                            )}
                            {fixedBonus > 0 && (
                              <div className="text-[10px] text-muted-foreground">
                                Bonus Tetap: <span className="font-bold text-blue-600">Rp {fixedBonus.toLocaleString('id-ID')}</span>
                              </div>
                            )}
                            {targetSales === 0 && targetBonus === 0 && fixedBonus === 0 && (
                              <span className="text-[10px] text-muted-foreground italic">Hanya Komisi POS</span>
                            )}
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right px-6">
                      <div className="flex items-center justify-end gap-2">
                        {/* Tombol Hitung Bonus */}
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-xl border-primary/30 text-primary hover:bg-primary hover:text-white font-bold text-xs gap-1.5 h-9 px-3"
                          onClick={() => handleOpenCalculator(profile)}
                        >
                          <Calculator className="h-3.5 w-3.5" />
                          <span>Hitung Bonus</span>
                        </Button>

                        {/* Tombol Edit Pengaturan */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors h-9 w-9"
                          onClick={() => handleEdit(profile)}
                          title="Edit Pengaturan Komponen Gaji & Bonus"
                        >
                          <Edit2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* DIALOG 1: EDIT PENGATURAN GAJI & SKEMA BONUS */}
      <Dialog open={!!editingPayroll} onOpenChange={(open) => !open && setEditingPayroll(null)}>
        <DialogContent className="w-[95vw] sm:max-w-[650px] max-h-[90vh] overflow-y-auto bg-card border-border p-0 rounded-3xl">
          <div className="bg-zinc-900 px-6 py-4 text-white">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Wallet className="h-4 w-4" /> Pengaturan Gaji & Bonus
              </DialogTitle>
              <p className="text-xs text-zinc-400">{editingPayroll?.full_name} &bull; {editingPayroll?.role}</p>
            </DialogHeader>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {/* Bagian 1: Komponen Dasar & Tunjangan */}
            <div className="space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-primary flex items-center gap-2">
                <Banknote className="h-4 w-4" /> Komponen Dasar & Tunjangan
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Gaji Pokok (Bulanan)</Label>
                  <div className="relative">
                    <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="number"
                      min="0"
                      value={formData.base_salary}
                      onChange={(e) => setFormData({...formData, base_salary: e.target.value})}
                      className="pl-10 bg-secondary border-border h-11 rounded-xl font-bold"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tunjangan Harian (Makan/Transport)</Label>
                  <div className="relative">
                    <TrendingUp className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="number"
                      min="0"
                      value={formData.daily_allowance}
                      onChange={(e) => setFormData({...formData, daily_allowance: e.target.value})}
                      className="pl-10 bg-secondary border-border h-11 rounded-xl font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bagian 2: Skema Bonus (Manual vs Otomatis vs Kombinasi) */}
            <div className="space-y-4 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-widest text-orange-600 flex items-center gap-2">
                  <Coins className="h-4 w-4" /> Skema & Metode Hitungan Bonus
                </h3>
              </div>

              {/* Pemilihan Metode Bonus */}
              <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Metode Perhitungan Bonus</Label>
                <Select
                  value={formData.bonus_mode}
                  onValueChange={(val) => setFormData({...formData, bonus_mode: val})}
                >
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-lg font-semibold text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="auto_commission">Otomatis POS (Komisi % & Target)</SelectItem>
                    <SelectItem value="manual_fixed">Manual Tetap</SelectItem>
                    <SelectItem value="hybrid">Kombinasi (POS + Manual)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Jika Metode Manual atau Kombinasi: Input Bonus Manual Tetap */}
              {(formData.bonus_mode === 'manual_fixed' || formData.bonus_mode === 'hybrid') && (
                <div className="p-3.5 bg-purple-500/5 rounded-xl border border-purple-500/20 space-y-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-semibold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                      Bonus Manual Rutin (Rp / Bulan)
                    </Label>
                    <div className="relative">
                      <Award className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-purple-600" />
                      <Input
                        type="number"
                        min="0"
                        value={formData.fixed_bonus}
                        onChange={(e) => setFormData({...formData, fixed_bonus: e.target.value})}
                        className="pl-10 bg-background border-purple-500/30 h-9 rounded-lg font-bold text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Keterangan
                    </Label>
                    <Input
                      value={formData.manual_bonus_note}
                      onChange={(e) => setFormData({...formData, manual_bonus_note: e.target.value})}
                      className="bg-background border-border h-9 rounded-lg text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Jika Metode Otomatis atau Kombinasi: Input Komisi & Target */}
              {(formData.bonus_mode === 'auto_commission' || formData.bonus_mode === 'hybrid') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Komisi Penjualan (%)</Label>
                    <div className="relative">
                      <Percent className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={formData.commission_rate}
                        onChange={(e) => setFormData({...formData, commission_rate: e.target.value})}
                        className="pl-9 bg-secondary border-border h-9 rounded-lg font-bold text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Target Omset (Rp)</Label>
                    <div className="relative">
                      <Target className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        type="number"
                        min="0"
                        value={formData.target_sales}
                        onChange={(e) => setFormData({...formData, target_sales: e.target.value})}
                        className="pl-9 bg-secondary border-border h-9 rounded-lg font-bold text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Bonus Target (Rp)</Label>
                    <div className="relative">
                      <Coins className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        type="number"
                        min="0"
                        value={formData.target_bonus}
                        onChange={(e) => setFormData({...formData, target_bonus: e.target.value})}
                        className="pl-9 bg-secondary border-border h-9 rounded-lg font-bold text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bagian 3: Simulasi Interaktif Perhitungan Bonus */}
            <div className="bg-muted/40 p-4 rounded-2xl border border-border space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-primary" /> Simulasi Perhitungan Bonus
                </span>
                <span className="text-[10px] text-muted-foreground">Preview Real-Time</span>
              </div>

              {formData.bonus_mode !== 'manual_fixed' && (
                <div className="space-y-1">
                  <Label className="text-[9px] font-bold text-muted-foreground uppercase">Simulasi Total Omset Karyawan (Rp)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="500000"
                    value={simulatedSales}
                    onChange={(e) => setSimulatedSales(e.target.value)}
                    className="bg-background border-border h-9 text-xs font-bold"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 text-xs">
                {formData.bonus_mode !== 'manual_fixed' && (
                  <>
                    <div className="p-2.5 bg-background rounded-xl border border-border">
                      <p className="text-[9px] text-muted-foreground uppercase">Komisi ({simCommRate}%)</p>
                      <p className="font-bold text-orange-600">Rp {simCommission.toLocaleString('id-ID')}</p>
                    </div>

                    <div className="p-2.5 bg-background rounded-xl border border-border">
                      <p className="text-[9px] text-muted-foreground uppercase">Bonus Target</p>
                      <p className={`font-bold ${simTargetEarned > 0 ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                        {simTargetEarned > 0 ? `+Rp ${simTargetEarned.toLocaleString('id-ID')}` : 'Belum Capai'}
                      </p>
                    </div>
                  </>
                )}

                <div className={`p-2.5 bg-background rounded-xl border border-border ${formData.bonus_mode === 'manual_fixed' ? 'col-span-2' : 'col-span-2 sm:col-span-1'}`}>
                  <p className="text-[9px] text-muted-foreground uppercase">Total Bonus</p>
                  <p className="font-black text-primary">Rp {simTotalBonus.toLocaleString('id-ID')}</p>
                </div>
              </div>

              <div className="p-2.5 bg-primary/10 rounded-xl border border-primary/20 flex items-center justify-between text-xs">
                <span className="font-bold text-foreground">Estimasi Total Gaji (+26 hari kerja):</span>
                <span className="font-black text-primary text-sm">Rp {simTotalTakeHome.toLocaleString('id-ID')}</span>
              </div>
            </div>

            <DialogFooter>
              <Button 
                type="submit" 
                className="w-full h-11 gradient-primary text-white font-black rounded-xl shadow-lg pos-shadow gap-2"
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Save className="h-4 w-4" /> SIMPAN PENGATURAN</>}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: KALKULATOR & PERHITUNGAN BONUS RIIL (DENGAN PENGATURAN MANUAL) */}
      <Dialog open={!!calculatingStaff} onOpenChange={(open) => !open && setCalculatingStaff(null)}>
        <DialogContent className="w-[95vw] sm:max-w-[780px] max-h-[92vh] overflow-y-auto bg-card border-border p-0 rounded-3xl">
          {/* Header Dialog */}
          <div className="gradient-primary p-6 text-white sticky top-0 z-20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                  <Calculator className="h-6 w-6" />
                </div>
                <div>
                  <DialogTitle className="text-xl font-black uppercase tracking-tighter">Perhitungan Bonus & Estimasi Gaji</DialogTitle>
                  <p className="text-sm opacity-90 font-medium">{calculatingStaff?.full_name} &bull; <span className="uppercase text-xs font-bold">{calculatingStaff?.role}</span></p>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handlePrintSlip()}
                className="bg-white/10 hover:bg-white text-white hover:text-black border-white/30 rounded-xl font-black text-xs gap-1.5 h-10 px-4 transition-all shrink-0"
              >
                <Printer className="h-4 w-4" />
                <span>Cetak Slip Gaji & Bonus</span>
              </Button>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Filter Periode Transaksi */}
            <div className="bg-muted/40 p-4 rounded-2xl border border-border space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-primary" /> Periode Perhitungan
                </span>
                
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button
                    type="button"
                    variant={periodPreset === 'this_month' ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 text-[11px] rounded-lg px-2.5 font-bold"
                    onClick={() => applyPeriodPreset('this_month')}
                  >
                    Bulan Ini
                  </Button>
                  <Button
                    type="button"
                    variant={periodPreset === 'last_month' ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 text-[11px] rounded-lg px-2.5 font-bold"
                    onClick={() => applyPeriodPreset('last_month')}
                  >
                    Bulan Lalu
                  </Button>
                  <Button
                    type="button"
                    variant={periodPreset === 'last7' ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 text-[11px] rounded-lg px-2.5 font-bold"
                    onClick={() => applyPeriodPreset('last7')}
                  >
                    7 Hari
                  </Button>
                  <Button
                    type="button"
                    variant={periodPreset === 'today' ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 text-[11px] rounded-lg px-2.5 font-bold"
                    onClick={() => applyPeriodPreset('today')}
                  >
                    Hari Ini
                  </Button>
                </div>
              </div>

              {/* Input Tanggal Kustom */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <Label className="text-[10px] text-muted-foreground uppercase font-bold">Dari Tanggal</Label>
                  <Input
                    type="date"
                    value={dateRange.from}
                    onChange={(e) => {
                      setDateRange({...dateRange, from: e.target.value});
                      setPeriodPreset('custom');
                    }}
                    className="h-9 bg-background border-border text-xs rounded-xl font-medium mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] text-muted-foreground uppercase font-bold">Sampai Tanggal</Label>
                  <Input
                    type="date"
                    value={dateRange.to}
                    onChange={(e) => {
                      setDateRange({...dateRange, to: e.target.value});
                      setPeriodPreset('custom');
                    }}
                    className="h-9 bg-background border-border text-xs rounded-xl font-medium mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Metrik Penjualan Aktual Karyawan */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 bg-card rounded-2xl border border-border shadow-sm">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Total Transaksi POS</p>
                <div className="flex items-baseline gap-2 mt-1">
                  {isFetchingTx ? (
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  ) : (
                    <p className="text-2xl font-black text-foreground">{realMetrics.totalTx.toLocaleString('id-ID')} <span className="text-xs font-normal text-muted-foreground">Order</span></p>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">Selesai di kasir pada periode ini</p>
              </div>

              <div className="p-4 bg-orange-500/5 rounded-2xl border border-orange-500/20 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">Omset Penjualan</p>
                  <span className="text-[9px] text-muted-foreground">{useManualSales ? 'Manual' : 'Otomatis POS'}</span>
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  {isFetchingTx ? (
                    <Loader2 className="h-5 w-5 animate-spin text-orange-500" />
                  ) : (
                    <p className="text-2xl font-black text-orange-600">Rp {realMetrics.totalSales.toLocaleString('id-ID')}</p>
                  )}
                </div>
                {useManualSales && (
                  <p className="text-[9px] text-purple-600 mt-0.5 font-semibold">Omset POS riil: Rp {realMetrics.posSales.toLocaleString('id-ID')}</p>
                )}
              </div>

              <div className="p-4 bg-primary/5 rounded-2xl border border-primary/20 shadow-sm">
                <p className="text-[10px] font-bold text-primary uppercase tracking-wider">Metode Bonus Staf</p>
                <p className="text-lg font-black text-foreground capitalize mt-1">
                  {activeBonusMode === 'manual_fixed' ? 'Manual Tetap' : activeBonusMode === 'hybrid' ? 'Kombinasi' : 'Otomatis POS'}
                </p>
                <p className="text-[10px] text-muted-foreground mt-0.5">Komisi: {activeCommRate}% &bull; Target: {activeTargetSales > 0 ? `Rp ${activeTargetSales.toLocaleString('id-ID')}` : 'Tidak ada'}</p>
              </div>
            </div>

            {/* PENGATURAN MANUAL / OVERRIDE KHUSUS */}
            <div className="p-5 bg-purple-500/5 rounded-2xl border border-purple-500/20 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-widest text-purple-700 dark:text-purple-300 flex items-center gap-2">
                  <Sliders className="h-4 w-4" /> Pengaturan Manual & Penyesuaian Hitungan
                </h3>
                <span className="text-[10px] text-muted-foreground font-semibold">Opsi fleksibel manajemen</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* 1. Pengaturan Manual Omset Penjualan */}
                <div className="p-3 bg-background rounded-xl border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold text-foreground">Gunakan Omset Manual</Label>
                    <Switch
                      checked={useManualSales}
                      onCheckedChange={(checked) => {
                        setUseManualSales(checked);
                        if (checked && manualSalesInput === '0') {
                          setManualSalesInput(realMetrics.posSales.toString());
                        }
                      }}
                    />
                  </div>
                  {useManualSales && (
                    <div className="space-y-1 pt-1 animate-fade-in">
                      <Label className="text-[9px] text-muted-foreground uppercase">Input Omset Penjualan Manual (Rp)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={manualSalesInput}
                        onChange={(e) => setManualSalesInput(e.target.value)}
                        className="h-8 bg-secondary border-border font-bold text-xs"
                      />
                    </div>
                  )}
                </div>

                {/* 2. Pengaturan Manual Komisi */}
                <div className="p-3 bg-background rounded-xl border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold text-foreground">Override Nominal Komisi</Label>
                    <Switch
                      checked={overrideCommission}
                      onCheckedChange={(checked) => {
                        setOverrideCommission(checked);
                        if (checked && manualCommissionInput === '0') {
                          setManualCommissionInput(calculatedCommission.toString());
                        }
                      }}
                    />
                  </div>
                  {overrideCommission && (
                    <div className="space-y-1 pt-1 animate-fade-in">
                      <Label className="text-[9px] text-muted-foreground uppercase">Input Nominal Komisi Manual (Rp)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={manualCommissionInput}
                        onChange={(e) => setManualCommissionInput(e.target.value)}
                        className="h-8 bg-secondary border-border font-bold text-xs text-orange-600"
                      />
                    </div>
                  )}
                </div>

                {/* 3. Paksa Target Tercapai */}
                {activeTargetSales > 0 && (
                  <div className="p-3 bg-background rounded-xl border border-border space-y-2 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-[11px] font-bold text-foreground">Tandai Target Tercapai Secara Manual</Label>
                        <p className="text-[10px] text-muted-foreground">Berikan bonus target (Rp {activeTargetBonus.toLocaleString('id-ID')}) meskipun omset belum mencapai target</p>
                      </div>
                      <Switch
                        checked={forceTargetMet}
                        onCheckedChange={setForceTargetMet}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* DAFTAR KOMPONEN BONUS MANUAL */}
            <div className="p-4 bg-card rounded-2xl border border-border space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                  <Coins className="h-4 w-4 text-orange-500" /> Rincian Bonus
                </h3>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddBonusItem}
                  className="rounded-lg border-dashed border-primary/40 text-primary hover:bg-primary/10 text-xs font-semibold gap-1 h-8 px-2.5"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah Item
                </Button>
              </div>

              <div className="space-y-3 text-sm">
                {/* 1. Bonus Komisi Penjualan */}
                {activeBonusMode !== 'manual_fixed' && (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-secondary/50 border border-border/50">
                    <div>
                      <p className="font-bold text-foreground">
                        Bonus Komisi Penjualan ({activeCommRate}%)
                        {overrideCommission && <Badge className="ml-2 bg-purple-500 text-white text-[9px]">Manual</Badge>}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {overrideCommission 
                          ? 'Ditetapkan nominal manual oleh manajemen' 
                          : `${activeCommRate}% × Rp ${realMetrics.totalSales.toLocaleString('id-ID')}`}
                      </p>
                    </div>
                    <p className="font-black text-foreground">Rp {finalCommissionEarned.toLocaleString('id-ID')}</p>
                  </div>
                )}

                {/* 2. Bonus Capaian Target */}
                {activeBonusMode !== 'manual_fixed' && activeTargetSales > 0 && (
                  <div className="p-3 rounded-xl bg-secondary/50 border border-border/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-bold text-foreground flex items-center gap-2">
                          Bonus Capaian Target Penjualan
                          {isTargetMet ? (
                            <Badge className="bg-emerald-500 text-white font-bold text-[10px]">
                              {forceTargetMet ? 'Disetujui Manual' : 'Target Tercapai!'}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-amber-600 border-amber-300 font-bold text-[10px]">
                              {targetProgressPercent}% Tercapai
                            </Badge>
                          )}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Target: Rp {activeTargetSales.toLocaleString('id-ID')} &bull; Bonus: Rp {activeTargetBonus.toLocaleString('id-ID')}
                        </p>
                      </div>
                      <p className={`font-black ${isTargetMet ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                        Rp {finalTargetBonusEarned.toLocaleString('id-ID')}
                      </p>
                    </div>

                    <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                      <div 
                        className={`h-full transition-all duration-500 ${isTargetMet ? 'bg-emerald-500' : 'bg-primary'}`}
                        style={{ width: `${forceTargetMet ? 100 : targetProgressPercent}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* 3. Daftar Item Bonus Manual Dinamis */}
                {manualBonusItems.map((item) => (
                  <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-secondary/30 border border-border/50 gap-2">
                    <div className="flex-1">
                      <Input
                        value={item.name}
                        onChange={(e) => handleUpdateBonusItem(item.id, 'name', e.target.value)}
                        className="h-8 bg-background border-border text-xs font-bold"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground font-bold">Rp</span>
                      <Input
                        type="number"
                        min="0"
                        value={item.amount}
                        onChange={(e) => handleUpdateBonusItem(item.id, 'amount', e.target.value)}
                        className="w-32 h-8 bg-background border-border text-right font-black text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 rounded-lg shrink-0"
                        onClick={() => handleRemoveBonusItem(item.id)}
                        title="Hapus item bonus ini"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* OVERRIDE LANGSUNG TOTAL BONUS (OPSI TERAKHIR) */}
              <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {isTotalBonusOverridden ? <Lock className="h-4 w-4 text-purple-600" /> : <Unlock className="h-4 w-4 text-muted-foreground" />}
                    <Label className="text-[11px] font-bold text-foreground">Tetapkan Total Bonus Langsung</Label>
                  </div>
                  <Switch
                    checked={isTotalBonusOverridden}
                    onCheckedChange={(checked) => {
                      setIsTotalBonusOverridden(checked);
                      if (checked && finalTotalBonusOverride === '0') {
                        setFinalTotalBonusOverride(sumCalculatedBonus.toString());
                      }
                    }}
                  />
                </div>

                {isTotalBonusOverridden && (
                  <div className="pt-2 flex items-center justify-end gap-2 animate-fade-in">
                    <Label className="text-xs font-bold text-purple-600">Total Bonus Final (Rp):</Label>
                    <Input
                      type="number"
                      min="0"
                      value={finalTotalBonusOverride}
                      onChange={(e) => setFinalTotalBonusOverride(e.target.value)}
                      className="w-44 h-9 bg-background border-purple-500 font-black text-sm text-right text-purple-600"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-border">
                <span className="text-xs font-bold text-foreground">Total Keseluruhan Bonus:</span>
                <span className="text-base font-black text-primary">Rp {totalCalculatedBonus.toLocaleString('id-ID')}</span>
              </div>
            </div>

            {/* Rincian Komponen Gaji Pokok & Tunjangan */}
            <div className="p-5 bg-card rounded-2xl border border-border space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-foreground flex items-center gap-2">
                <Banknote className="h-4 w-4 text-emerald-600" /> Komponen Gaji & Tunjangan
              </h3>

              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between p-3 rounded-xl bg-secondary/50 border border-border/50">
                  <div>
                    <p className="font-bold text-foreground">Gaji Pokok</p>
                    <p className="text-[11px] text-muted-foreground">Gaji pokok bulanan staf</p>
                  </div>
                  <p className="font-black text-foreground">Rp {activeBaseSalary.toLocaleString('id-ID')}</p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-secondary/50 border border-border/50 gap-2">
                  <div>
                    <p className="font-bold text-foreground">Tunjangan Harian (Makan/Transport)</p>
                    <p className="text-[11px] text-muted-foreground">
                      Rp {activeDailyAllowance.toLocaleString('id-ID')} / hari &times; {realWorkDaysNum} hari
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground font-bold">Hari Kerja:</span>
                    <Input
                      type="number"
                      min="0"
                      max="31"
                      value={workDays}
                      onChange={(e) => setWorkDays(e.target.value)}
                      className="w-16 h-8 bg-background border-border text-center font-bold text-xs"
                    />
                    <span className="font-black text-foreground ml-2">Rp {totalAllowanceEarned.toLocaleString('id-ID')}</span>
                  </div>
                </div>

                {/* Potongan / Kasbon */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-secondary/50 border border-border/50 gap-2">
                  <div>
                    <p className="font-bold text-destructive">Potongan / Kasbon / Denda (Jika Ada)</p>
                    <p className="text-[11px] text-muted-foreground">Akan mengurangi total gaji yang diterima</p>
                  </div>
                  <div className="w-36">
                    <Input
                      type="number"
                      min="0"
                      value={deductions}
                      onChange={(e) => setDeductions(e.target.value)}
                      className="h-8 bg-background border-destructive/40 text-right font-bold text-xs text-destructive"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Ringkasan Akhir: Grand Total Take Home Pay */}
            <div className="p-6 rounded-2xl gradient-primary text-white space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/20 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-white/80 font-bold">Total Gaji Bersih & Bonus (Take Home Pay)</p>
                  <p className="text-3xl font-black mt-1">Rp {grandTotalTakeHome.toLocaleString('id-ID')}</p>
                </div>
                <div className="text-right sm:text-right">
                  <p className="text-xs opacity-80">Periode Perhitungan:</p>
                  <p className="font-bold text-sm">
                    {format(new Date(dateRange.from), 'dd MMM yyyy', { locale: idLocale })} - {format(new Date(dateRange.to), 'dd MMM yyyy', { locale: idLocale })}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs opacity-90 pt-1">
                <div>
                  <p className="text-white/70 text-[10px] uppercase font-bold">Gaji Pokok</p>
                  <p className="font-bold">Rp {activeBaseSalary.toLocaleString('id-ID')}</p>
                </div>
                <div>
                  <p className="text-white/70 text-[10px] uppercase font-bold">Total Tunjangan</p>
                  <p className="font-bold">Rp {totalAllowanceEarned.toLocaleString('id-ID')}</p>
                </div>
                <div>
                  <p className="text-white/70 text-[10px] uppercase font-bold">Total Bonus</p>
                  <p className="font-bold text-emerald-300">Rp {totalCalculatedBonus.toLocaleString('id-ID')}</p>
                </div>
                <div>
                  <p className="text-white/70 text-[10px] uppercase font-bold">Potongan</p>
                  <p className="font-bold text-rose-300">-Rp {realDeductionsNum.toLocaleString('id-ID')}</p>
                </div>
              </div>
            </div>

            {/* Input Catatan Tambahan */}
            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase text-muted-foreground">Catatan</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="bg-secondary border-border h-9 rounded-lg text-xs"
              />
            </div>
          </div>

          <DialogFooter className="p-6 bg-muted/20 border-t border-border flex justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl border-border h-11 px-5"
              onClick={() => setCalculatingStaff(null)}
            >
              Tutup
            </Button>
            <Button
              type="button"
              onClick={() => handlePrintSlip()}
              className="gradient-primary text-white font-black rounded-xl h-11 px-6 gap-2 shadow-lg"
            >
              <Printer className="h-4 w-4" /> CETAK SLIP GAJI & BONUS
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TEMPLATE CETAK SLIP GAJI & BONUS (Hidden dari layar, dirender saat print) */}
      <div className="hidden">
        <div ref={printSlipRef} className="p-10 bg-white text-black font-sans max-w-2xl mx-auto">
          {/* Header Toko */}
          <div className="text-center pb-6 border-b-2 border-black space-y-1">
            <h1 className="text-2xl font-black uppercase tracking-tight text-black">
              {storeConfig?.store_name || 'WUDSANDY POS'}
            </h1>
            {storeConfig?.store_address && (
              <p className="text-xs text-gray-700">{storeConfig.store_address}</p>
            )}
            {storeConfig?.store_phone && (
              <p className="text-xs text-gray-700">Telp/WA: {storeConfig.store_phone}</p>
            )}
            <div className="pt-2">
              <span className="text-sm font-black uppercase tracking-widest px-3 py-1 border border-black rounded">
                SLIP RINCIAN GAJI & BONUS KARYAWAN
              </span>
            </div>
          </div>

          {/* Info Staf & Periode */}
          <div className="grid grid-cols-2 gap-4 py-6 border-b border-gray-300 text-xs">
            <div className="space-y-1">
              <p><span className="text-gray-500">Nama Karyawan:</span> <strong className="text-black uppercase">{calculatingStaff?.full_name || '-'}</strong></p>
              <p><span className="text-gray-500">Jabatan / Role:</span> <strong className="text-black uppercase">{calculatingStaff?.role || '-'}</strong></p>
              <p><span className="text-gray-500">Email:</span> {calculatingStaff?.email || '-'}</p>
            </div>
            <div className="space-y-1 text-right">
              <p><span className="text-gray-500">Tanggal Cetak:</span> <strong>{format(new Date(), 'dd MMMM yyyy HH:mm', { locale: idLocale })}</strong></p>
              <p><span className="text-gray-500">Periode:</span> <strong>{format(new Date(dateRange.from), 'dd/MM/yyyy')} s/d {format(new Date(dateRange.to), 'dd/MM/yyyy')}</strong></p>
              <p><span className="text-gray-500">Metode Bonus:</span> <strong className="uppercase">{activeBonusMode === 'manual_fixed' ? 'Manual Tetap' : activeBonusMode === 'hybrid' ? 'Kombinasi' : 'Otomatis POS'}</strong></p>
            </div>
          </div>

          {/* Rincian Komponen Bonus */}
          <div className="py-5 border-b border-gray-300 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-black">1. Rincian Komponen Bonus</h3>
            <table className="w-full text-xs">
              <tbody>
                {activeBonusMode !== 'manual_fixed' && (
                  <>
                    <tr className="border-b border-gray-100">
                      <td className="py-1.5 text-gray-600">
                        Total Omset Penjualan {useManualSales ? '(Manual)' : '(POS)'}
                      </td>
                      <td className="py-1.5 text-right font-bold">Rp {realMetrics.totalSales.toLocaleString('id-ID')}</td>
                    </tr>
                    <tr className="border-b border-gray-100">
                      <td className="py-1.5 text-gray-600">
                        Bonus Komisi Penjualan ({activeCommRate}%) {overrideCommission ? '[Override Manual]' : ''}
                      </td>
                      <td className="py-1.5 text-right font-bold text-black">Rp {finalCommissionEarned.toLocaleString('id-ID')}</td>
                    </tr>
                    {activeTargetSales > 0 && (
                      <tr className="border-b border-gray-100">
                        <td className="py-1.5 text-gray-600">
                          Bonus Target Omset (Target: Rp {activeTargetSales.toLocaleString('id-ID')}) 
                          {isTargetMet ? (forceTargetMet ? ' [DISETUJUI MANUAL]' : ' [TERCAPAI]') : ' [TIDAK TERCAPAI]'}
                        </td>
                        <td className="py-1.5 text-right font-bold text-black">
                          Rp {finalTargetBonusEarned.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    )}
                  </>
                )}

                {/* Komponen Item Manual Dinamis */}
                {manualBonusItems.filter(item => item.amount > 0).map((item) => (
                  <tr key={item.id} className="border-b border-gray-100">
                    <td className="py-1.5 text-gray-600">{item.name}</td>
                    <td className="py-1.5 text-right font-bold text-black">Rp {item.amount.toLocaleString('id-ID')}</td>
                  </tr>
                ))}

                {isTotalBonusOverridden && (
                  <tr className="border-b border-gray-100">
                    <td className="py-1.5 text-purple-700 font-bold">[Penyesuaian Total Bonus Manual Manajemen]</td>
                    <td className="py-1.5 text-right font-bold text-purple-700">Rp {totalCalculatedBonus.toLocaleString('id-ID')}</td>
                  </tr>
                )}

                <tr className="bg-gray-50 font-black">
                  <td className="py-2 px-2 text-black">Subtotal Bonus Diterima</td>
                  <td className="py-2 px-2 text-right text-black">Rp {totalCalculatedBonus.toLocaleString('id-ID')}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Rincian Gaji Pokok & Tunjangan */}
          <div className="py-5 border-b border-gray-300 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-black">2. Gaji Pokok & Tunjangan</h3>
            <table className="w-full text-xs">
              <tbody>
                <tr className="border-b border-gray-100">
                  <td className="py-1.5 text-gray-600">Gaji Pokok</td>
                  <td className="py-1.5 text-right font-bold">Rp {activeBaseSalary.toLocaleString('id-ID')}</td>
                </tr>
                <tr className="border-b border-gray-100">
                  <td className="py-1.5 text-gray-600">
                    Tunjangan Harian (Rp {activeDailyAllowance.toLocaleString('id-ID')} &times; {realWorkDaysNum} Hari Kerja)
                  </td>
                  <td className="py-1.5 text-right font-bold">Rp {totalAllowanceEarned.toLocaleString('id-ID')}</td>
                </tr>
                {realDeductionsNum > 0 && (
                  <tr className="border-b border-gray-100">
                    <td className="py-1.5 text-red-600">Potongan / Kasbon / Denda</td>
                    <td className="py-1.5 text-right font-bold text-red-600">-Rp {realDeductionsNum.toLocaleString('id-ID')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Grand Total */}
          <div className="py-4 bg-gray-100 p-4 rounded-lg my-4 flex justify-between items-center border border-gray-300">
            <div>
              <p className="text-[10px] uppercase font-bold text-gray-500 tracking-wider">Total Gaji Bersih Diterima</p>
              <p className="text-2xl font-black text-black">Rp {grandTotalTakeHome.toLocaleString('id-ID')}</p>
            </div>
            {notes && (
              <div className="text-right text-xs max-w-xs text-gray-600 italic">
                Ket: "{notes}"
              </div>
            )}
          </div>

          {/* Tanda Tangan */}
          <div className="grid grid-cols-2 gap-8 pt-12 text-center text-xs">
            <div>
              <p className="text-gray-500 mb-16">Penerima (Karyawan),</p>
              <p className="font-black text-black border-t border-black pt-1 inline-block min-w-[150px] uppercase">
                {calculatingStaff?.full_name || 'Karyawan'}
              </p>
            </div>
            <div>
              <p className="text-gray-500 mb-16">Bagian Keuangan / Pimpinan,</p>
              <p className="font-black text-black border-t border-black pt-1 inline-block min-w-[150px]">
                ( ........................................ )
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
