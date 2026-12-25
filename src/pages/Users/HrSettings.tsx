import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Time24Input } from '@/components/ui/time-24-input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Wifi,
  Clock,
  Banknote,
  Coins,
  Save,
  Loader2,
  RefreshCw,
  CheckCircle2,
  Sliders,
  Plus,
  Edit2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

export interface HrSettingsData {
  work_start_time: string;
  work_end_time: string;
  shift2_start_time: string;
  shift2_end_time: string;
  late_tolerance_minutes: number;
  require_selfie: boolean;
  require_company_wifi: boolean;
  company_wifi_name: string;
  allowed_wifi_ips: string;
  default_work_days: number;
  default_base_salary: number;
  default_daily_allowance: number;
  late_deduction_amount: number;
  early_reward_amount: number;
  early_reward_min_minutes: number;
  default_bonus_mode: string;
  default_commission_rate: number;
  default_target_sales: number;
  default_target_bonus: number;
  default_fixed_bonus: number;
}

export const DEFAULT_HR_SETTINGS: HrSettingsData = {
  work_start_time: '08:00',
  work_end_time: '17:00',
  shift2_start_time: '15:00',
  shift2_end_time: '23:00',
  late_tolerance_minutes: 15,
  require_selfie: true,
  require_company_wifi: false,
  company_wifi_name: '',
  allowed_wifi_ips: '',
  default_work_days: 26,
  default_base_salary: 0,
  default_daily_allowance: 0,
  late_deduction_amount: 0,
  early_reward_amount: 0,
  early_reward_min_minutes: 5,
  default_bonus_mode: 'auto_commission',
  default_commission_rate: 0,
  default_target_sales: 0,
  default_target_bonus: 0,
  default_fixed_bonus: 0,
};

export const LOCAL_HR_SETTINGS_KEY = 'wudsandy_hr_settings';

export function getLocalEmployeeWorkHours(userId: string): { work_start_time?: string; work_end_time?: string } {
  try {
    const raw = localStorage.getItem(`emp_work_hours_${userId}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function setLocalEmployeeWorkHours(userId: string, work_start_time: string, work_end_time: string) {
  try {
    localStorage.setItem(
      `emp_work_hours_${userId}`,
      JSON.stringify({ work_start_time: work_start_time || '', work_end_time: work_end_time || '' })
    );
  } catch {}
}

export function getLocalHrSettings(): HrSettingsData {
  try {
    const raw = localStorage.getItem(LOCAL_HR_SETTINGS_KEY);
    return raw ? { ...DEFAULT_HR_SETTINGS, ...JSON.parse(raw) } : DEFAULT_HR_SETTINGS;
  } catch {
    return DEFAULT_HR_SETTINGS;
  }
}

export async function fetchPublicIpAddress(): Promise<string | null> {
  const endpoints = [
    'https://api.ipify.org?format=json',
    'https://api64.ipify.org?format=json',
  ];
  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.ip) return json.ip;
    } catch {
      // try next endpoint
    }
  }
  return null;
}

export function isIpAllowed(currentIp: string | null, allowedIpsStr: string): boolean {
  if (!currentIp) return false;
  const list = (allowedIpsStr || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return false;
  return list.some((allowed) => currentIp === allowed || currentIp.startsWith(allowed));
}

export function resolveShiftStartTime(
  checkInIso: string | null | undefined,
  customStartTime: string | null | undefined,
  hrSettings: HrSettingsData
): string {
  const pagiStart = hrSettings.work_start_time || '08:00';
  const soreStart = hrSettings.shift2_start_time || '15:00';

  if (checkInIso) {
    const checkIn = new Date(checkInIso);
    if (!isNaN(checkIn.getTime())) {
      const hour = checkIn.getHours();
      if (hour >= 12) {
        if (customStartTime) {
          const [ch] = customStartTime.split(':').map(Number);
          if (ch >= 12) return customStartTime;
        }
        return soreStart;
      }
      if (customStartTime) {
        const [ch] = customStartTime.split(':').map(Number);
        if (ch < 12) return customStartTime;
      }
      return pagiStart;
    }
  }
  return customStartTime || pagiStart;
}

export function isCheckInEarly(
  checkInIso: string | null | undefined,
  dateStr: string | null | undefined,
  scheduledStartStr: string,
  minEarlyMinutes = 0
): boolean {
  if (!checkInIso || !dateStr) return false;
  const checkIn = new Date(checkInIso);
  if (isNaN(checkIn.getTime())) return false;
  const [h, m] = (scheduledStartStr || '08:00').split(':').map(Number);
  const [yr, mo, dy] = dateStr.split('-').map(Number);
  if (!yr || !mo || !dy) return false;
  const scheduled = new Date(yr, mo - 1, dy, h || 8, m || 0, 0, 0);
  const diffMs = scheduled.getTime() - checkIn.getTime();
  if (minEarlyMinutes > 0) {
    return diffMs >= minEarlyMinutes * 60_000;
  }
  return diffMs > 0;
}

export default function HrSettings() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'attendance' | 'salary' | 'bonus'>('attendance');
  const [formData, setFormData] = useState<HrSettingsData>(DEFAULT_HR_SETTINGS);
  const [detectingIp, setDetectingIp] = useState(false);
  const [currentIp, setCurrentIp] = useState<string | null>(null);
  const [empSchedules, setEmpSchedules] = useState<Record<string, { work_start_time: string; work_end_time: string }>>({});
  const [isSchedDialogOpen, setIsSchedDialogOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string>('');
  const [schedForm, setSchedForm] = useState({ employee_id: '', work_start_time: '08:00', work_end_time: '17:00' });

  const scheduleMutation = useMutation({
    mutationFn: async ({ employeeId, userId, start, end }: { employeeId: string; userId?: string; start: string | null; end: string | null }) => {
      if (userId) {
        setLocalEmployeeWorkHours(userId, start || '', end || '');
      }
      const { error } = await (supabase as any)
        .from('employees')
        .update({ work_start_time: start, work_end_time: end })
        .eq('id', employeeId);
      return { fallback: !!error, employeeId, start: start || '', end: end || '' };
    },
    onSuccess: (res) => {
      setEmpSchedules((prev) => ({
        ...prev,
        [res.employeeId]: { work_start_time: res.start, work_end_time: res.end },
      }));
      queryClient.invalidateQueries({ queryKey: ['hr_employees_schedules'] });
      setIsSchedDialogOpen(false);
      setEditingEmpId('');
      if (!res.start && !res.end) {
        toast.success('Jam kerja khusus dihapus');
      } else if (res.fallback) {
        toast.info('Tersimpan lokal (jalankan migrasi SQL agar tersimpan ke cloud).');
      } else {
        toast.success('Jam kerja khusus disimpan');
      }
    },
    onError: (err: any) => {
      toast.error('Gagal menyimpan jadwal', { description: err.message });
    },
  });

  const openAddSchedule = () => {
    const firstAvailable = (employees as any[]).find((e) => {
      const s = empSchedules[e.id];
      return !s?.work_start_time && !s?.work_end_time;
    });
    setEditingEmpId('');
    setSchedForm({
      employee_id: firstAvailable?.id || (employees[0]?.id ?? ''),
      work_start_time: formData.work_start_time || '08:00',
      work_end_time: formData.work_end_time || '17:00',
    });
    setIsSchedDialogOpen(true);
  };

  const openEditSchedule = (emp: any) => {
    const s = empSchedules[emp.id] || { work_start_time: '', work_end_time: '' };
    setEditingEmpId(emp.id);
    setSchedForm({
      employee_id: emp.id,
      work_start_time: s.work_start_time || formData.work_start_time || '08:00',
      work_end_time: s.work_end_time || formData.work_end_time || '17:00',
    });
    setIsSchedDialogOpen(true);
  };

  const handleSaveSchedule = () => {
    if (!schedForm.employee_id || !schedForm.work_start_time || !schedForm.work_end_time) {
      toast.error('Pilih karyawan dan isi jam masuk & pulang');
      return;
    }
    const emp = (employees as any[]).find((e) => e.id === schedForm.employee_id);
    scheduleMutation.mutate({
      employeeId: schedForm.employee_id,
      userId: emp?.user_id,
      start: schedForm.work_start_time,
      end: schedForm.work_end_time,
    });
  };

  const handleDeleteSchedule = (emp: any) => {
    if (!confirm(`Hapus jam kerja khusus untuk ${emp.full_name}?`)) return;
    scheduleMutation.mutate({
      employeeId: emp.id,
      userId: emp.user_id,
      start: null,
      end: null,
    });
  };

  const { data: employees = [] } = useQuery({
    queryKey: ['hr_employees_schedules'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('employees')
        .select('id, user_id, full_name, position, work_start_time, work_end_time')
        .order('full_name');
      if (!error && data) return data;

      const { data: fallbackData, error: fallbackError } = await (supabase as any)
        .from('employees')
        .select('id, user_id, full_name, position')
        .order('full_name');
      if (!fallbackError && fallbackData) return fallbackData;
      return [];
    },
  });

  const customScheduleEmployees = (employees as any[]).filter((emp) => {
    const s = empSchedules[emp.id];
    return Boolean(s?.work_start_time || s?.work_end_time);
  });

  useEffect(() => {
    if (employees.length > 0) {
      const next: Record<string, { work_start_time: string; work_end_time: string }> = {};
      employees.forEach((emp: any) => {
        const local = emp.user_id ? getLocalEmployeeWorkHours(emp.user_id) : {};
        next[emp.id] = {
          work_start_time: emp.work_start_time ?? local.work_start_time ?? '',
          work_end_time: emp.work_end_time ?? local.work_end_time ?? '',
        };
      });
      setEmpSchedules(next);
    }
  }, [employees]);

  const { data: settings, isLoading } = useQuery({
    queryKey: ['hr_settings'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('hr_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        localStorage.setItem(LOCAL_HR_SETTINGS_KEY, JSON.stringify(data));
        return { ...DEFAULT_HR_SETTINGS, ...data } as HrSettingsData;
      }
      return getLocalHrSettings();
    },
  });

  useEffect(() => {
    if (settings) {
      setFormData(settings);
    }
  }, [settings]);

  useEffect(() => {
    fetchPublicIpAddress().then((ip) => setCurrentIp(ip));
  }, []);

  const handleDetectCurrentIp = async () => {
    setDetectingIp(true);
    try {
      const ip = await fetchPublicIpAddress();
      if (!ip) {
        toast.error('Gagal mendeteksi IP WiFi saat ini');
        return;
      }
      setCurrentIp(ip);
      const existing = formData.allowed_wifi_ips
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!existing.includes(ip)) {
        const nextList = [...existing, ip].join(', ');
        setFormData((prev) => ({ ...prev, allowed_wifi_ips: nextList }));
      }
      toast.success(`IP WiFi terdeteksi: ${ip}`);
    } finally {
      setDetectingIp(false);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: HrSettingsData) => {
      localStorage.setItem(LOCAL_HR_SETTINGS_KEY, JSON.stringify(payload));
      const { error } = await (supabase as any)
        .from('hr_settings')
        .upsert({ id: 1, ...payload, updated_at: new Date().toISOString() }, { onConflict: 'id' });

      // Simpan jam kerja khusus per karyawan
      let scheduleFallback = false;
      for (const emp of employees as any[]) {
        const sched = empSchedules[emp.id];
        if (!sched) continue;
        if (emp.user_id) {
          setLocalEmployeeWorkHours(emp.user_id, sched.work_start_time, sched.work_end_time);
        }
        const { error: empErr } = await (supabase as any)
          .from('employees')
          .update({
            work_start_time: sched.work_start_time || null,
            work_end_time: sched.work_end_time || null,
          })
          .eq('id', emp.id);
        if (empErr) scheduleFallback = true;
      }

      if (error || scheduleFallback) {
        return { fallback: true };
      }
      return { fallback: false };
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['hr_settings'] });
      queryClient.invalidateQueries({ queryKey: ['hr_employees_schedules'] });
      if (res.fallback) {
        toast.info('Tersimpan lokal (jalankan migrasi SQL agar tersimpan ke cloud).');
      } else {
        toast.success('Pengaturan absensi, gaji & bonus disimpan');
      }
    },
    onError: (err: any) => {
      toast.error('Gagal menyimpan pengaturan', { description: err.message });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.require_company_wifi && !formData.allowed_wifi_ips.trim()) {
      toast.error('Isi atau deteksi IP WiFi perusahaan terlebih dahulu');
      return;
    }
    saveMutation.mutate(formData);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <>
    <form onSubmit={handleSubmit} className="w-full space-y-4 animate-fade-in pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-foreground tracking-tight flex items-center gap-2">
          <Sliders className="h-4 w-4 text-foreground" /> Pengaturan Absensi, Gaji & Bonus
        </h1>

        <Button
          type="submit"
          disabled={saveMutation.isPending}
          className="bg-zinc-900 hover:bg-black text-white font-semibold rounded-lg h-9 px-4 gap-1.5 text-xs w-full sm:w-auto"
        >
          {saveMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Simpan
        </Button>
      </div>

      {/* Segmented Tabs */}
      <div className="flex items-center p-1 bg-secondary rounded-xl border border-border">
        <button
          type="button"
          onClick={() => setActiveTab('attendance')}
          className={`flex-1 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'attendance'
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>Absensi & WiFi</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('salary')}
          className={`flex-1 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'salary'
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Banknote className="h-3.5 w-3.5" />
          <span>Gaji</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bonus')}
          className={`flex-1 py-2 rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-all ${
            activeTab === 'bonus'
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Coins className="h-3.5 w-3.5" />
          <span>Bonus</span>
        </button>
      </div>

      {/* TAB 1: ABSENSI & WIFI PERUSAHAAN */}
      {activeTab === 'attendance' && (
        <div className="bg-card p-5 rounded-2xl border border-border space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Jam Masuk (Shift Pagi)</Label>
              <Time24Input
                value={formData.work_start_time}
                onChange={(val) => setFormData({ ...formData, work_start_time: val })}
                className="h-9 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Jam Pulang (Shift Pagi)</Label>
              <Time24Input
                value={formData.work_end_time}
                onChange={(val) => setFormData({ ...formData, work_end_time: val })}
                className="h-9 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Toleransi (Menit)</Label>
              <Input
                type="number"
                min="0"
                value={formData.late_tolerance_minutes}
                onChange={(e) => setFormData({ ...formData, late_tolerance_minutes: parseInt(e.target.value, 10) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Jam Masuk (Shift Sore)</Label>
              <Time24Input
                value={formData.shift2_start_time}
                onChange={(val) => setFormData({ ...formData, shift2_start_time: val })}
                className="h-9 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Jam Pulang (Shift Sore)</Label>
              <Time24Input
                value={formData.shift2_end_time}
                onChange={(val) => setFormData({ ...formData, shift2_end_time: val })}
                className="h-9 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-secondary/40 border border-border">
            <Label className="text-xs font-semibold text-foreground">Wajib Foto Selfie</Label>
            <Switch
              checked={formData.require_selfie}
              onCheckedChange={(checked) => setFormData({ ...formData, require_selfie: checked })}
            />
          </div>

          <div className="pt-1 space-y-3">
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-secondary/40 border border-border">
              <div className="flex items-center gap-2">
                <Wifi className="h-4 w-4 text-foreground" />
                <Label className="text-xs font-semibold text-foreground">Wajib WiFi Perusahaan</Label>
              </div>
              <Switch
                checked={formData.require_company_wifi}
                onCheckedChange={(checked) => setFormData({ ...formData, require_company_wifi: checked })}
              />
            </div>

            {formData.require_company_wifi && (
              <div className="space-y-3 p-4 rounded-xl bg-muted/40 border border-border animate-fade-in">
                <div className="space-y-1">
                  <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Nama WiFi</Label>
                  <Input
                    value={formData.company_wifi_name}
                    onChange={(e) => setFormData({ ...formData, company_wifi_name: e.target.value })}
                    className="bg-background border-border h-9 rounded-lg text-xs font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      IP WiFi Diizinkan
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={detectingIp}
                      onClick={handleDetectCurrentIp}
                      className="h-7 px-2.5 rounded-lg text-[11px] font-semibold gap-1"
                    >
                      <RefreshCw className={`h-3 w-3 ${detectingIp ? 'animate-spin' : ''}`} />
                      Gunakan IP Saat Ini
                    </Button>
                  </div>
                  <Input
                    value={formData.allowed_wifi_ips}
                    onChange={(e) => setFormData({ ...formData, allowed_wifi_ips: e.target.value })}
                    className="bg-background border-border h-9 rounded-lg font-mono text-xs font-semibold"
                  />
                  {currentIp && (
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 font-mono">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" /> {currentIp}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold text-foreground">Jam Kerja Khusus per Karyawan</Label>
              <Button
                type="button"
                size="sm"
                onClick={openAddSchedule}
                disabled={employees.length === 0}
                className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg h-8 px-3 text-xs font-medium gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah
              </Button>
            </div>

            {employees.length === 0 ? (
              <div className="py-5 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                Belum ada data karyawan.
              </div>
            ) : customScheduleEmployees.length === 0 ? (
              <div className="py-5 text-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                Belum ada jam kerja khusus.
              </div>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                {customScheduleEmployees.map((emp: any) => {
                  const sched = empSchedules[emp.id] || { work_start_time: '', work_end_time: '' };
                  return (
                    <div key={emp.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-background">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{emp.full_name}</p>
                        <p className="text-[11px] text-muted-foreground">{emp.position || 'Staff'}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold tabular-nums bg-muted px-2.5 py-1 rounded-lg">
                          {sched.work_start_time || formData.work_start_time} - {sched.work_end_time || formData.work_end_time}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditSchedule(emp)}
                          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteSchedule(emp)}
                          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GAJI */}
      {activeTab === 'salary' && (
        <div className="bg-card p-5 rounded-2xl border border-border">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Hari Kerja / Bulan</Label>
              <Input
                type="number"
                min="1"
                max="31"
                value={formData.default_work_days}
                onChange={(e) => setFormData({ ...formData, default_work_days: parseInt(e.target.value, 10) || 26 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Potongan Telat (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.late_deduction_amount}
                onChange={(e) => setFormData({ ...formData, late_deduction_amount: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Reward Datang Lebih Awal (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.early_reward_amount}
                onChange={(e) => setFormData({ ...formData, early_reward_amount: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Minimal Lebih Awal (Menit)</Label>
              <Input
                type="number"
                min="1"
                value={formData.early_reward_min_minutes}
                onChange={(e) => setFormData({ ...formData, early_reward_min_minutes: parseInt(e.target.value, 10) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Gaji Pokok Default (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.default_base_salary}
                onChange={(e) => setFormData({ ...formData, default_base_salary: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Tunjangan Harian Default (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.default_daily_allowance}
                onChange={(e) => setFormData({ ...formData, default_daily_allowance: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BONUS */}
      {activeTab === 'bonus' && (
        <div className="bg-card p-5 rounded-2xl border border-border space-y-3.5">
          <div className="space-y-1">
            <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Metode Bonus Default</Label>
            <Select
              value={formData.default_bonus_mode}
              onValueChange={(v) => setFormData({ ...formData, default_bonus_mode: v })}
            >
              <SelectTrigger className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="auto_commission">Otomatis POS (Komisi % & Target)</SelectItem>
                <SelectItem value="manual_fixed">Manual Tetap</SelectItem>
                <SelectItem value="hybrid">Kombinasi (POS + Manual)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Komisi Default (%)</Label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={formData.default_commission_rate}
                onChange={(e) => setFormData({ ...formData, default_commission_rate: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Bonus Tetap Default (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.default_fixed_bonus}
                onChange={(e) => setFormData({ ...formData, default_fixed_bonus: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Target Omset Default (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.default_target_sales}
                onChange={(e) => setFormData({ ...formData, default_target_sales: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Bonus Target Default (Rp)</Label>
              <Input
                type="number"
                min="0"
                value={formData.default_target_bonus}
                onChange={(e) => setFormData({ ...formData, default_target_bonus: parseFloat(e.target.value) || 0 })}
                className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
              />
            </div>
          </div>
        </div>
      )}
    </form>

    <Dialog open={isSchedDialogOpen} onOpenChange={setIsSchedDialogOpen}>
      <DialogContent className="w-[95vw] sm:max-w-[400px] bg-card border-border rounded-2xl p-0 overflow-hidden">
        <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
          <DialogTitle className="text-base font-bold text-white">
            {editingEmpId ? 'Edit Jam Kerja' : 'Tambah Jam Kerja Khusus'}
          </DialogTitle>
        </DialogHeader>
        <div className="p-4 space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Karyawan</Label>
            <Select
              value={schedForm.employee_id}
              onValueChange={(val) => setSchedForm((prev) => ({ ...prev, employee_id: val }))}
              disabled={!!editingEmpId}
            >
              <SelectTrigger className="border-border rounded-xl h-10 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-card border-border rounded-xl">
                {(employees as any[]).map((emp) => (
                  <SelectItem key={emp.id} value={emp.id} className="text-xs">
                    {emp.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Jam Masuk</Label>
              <Time24Input
                value={schedForm.work_start_time}
                onChange={(val) => setSchedForm((prev) => ({ ...prev, work_start_time: val }))}
                className="bg-card"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Jam Pulang</Label>
              <Time24Input
                value={schedForm.work_end_time}
                onChange={(val) => setSchedForm((prev) => ({ ...prev, work_end_time: val }))}
                className="bg-card"
              />
            </div>
          </div>
        </div>
        <DialogFooter className="px-4 py-3 border-t border-border">
          <Button type="button" variant="outline" className="rounded-xl h-9 text-xs" onClick={() => setIsSchedDialogOpen(false)}>
            Batal
          </Button>
          <Button
            type="button"
            onClick={handleSaveSchedule}
            disabled={scheduleMutation.isPending}
            className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-9 px-5 text-xs font-medium"
          >
            {scheduleMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
