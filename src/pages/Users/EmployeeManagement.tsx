import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useReactToPrint } from 'react-to-print';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Users,
  UserPlus,
  Search,
  Edit2,
  Trash2,
  Eye,
  Printer,
  RefreshCw,
  Loader2,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  Building2,
  Calendar,
  ShieldCheck,
  UserCheck,
  UserX,
  Clock,
  Wallet,
  Camera,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import { format, differenceInMonths, differenceInYears } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

interface EmployeeRecord {
  id: string;
  user_id?: string | null;
  employee_code?: string;
  full_name: string;
  email?: string;
  phone?: string;
  position: string;
  department: string;
  branch_id?: string | null;
  employment_status: 'active' | 'probation' | 'leave' | 'resigned';
  employment_type: 'full_time' | 'part_time' | 'contract' | 'internship';
  join_date: string;
  address?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  notes?: string;
  created_at?: string;
}

const LOCAL_EMPLOYEES_KEY = 'wudsandy_employees_fallback';
const EXCLUDED_SYNC_USERS_KEY = 'wudsandy_excluded_sync_user_ids';

const getExcludedSyncUserIds = (): string[] => {
  try {
    const raw = localStorage.getItem(EXCLUDED_SYNC_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const addExcludedSyncUserId = (userId: string) => {
  try {
    const current = new Set(getExcludedSyncUserIds());
    current.add(userId);
    localStorage.setItem(EXCLUDED_SYNC_USERS_KEY, JSON.stringify(Array.from(current)));
  } catch {}
};

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  active: { label: 'Aktif', className: 'bg-emerald-500/10 text-emerald-600 border-emerald-300' },
  probation: { label: 'Probation', className: 'bg-amber-500/10 text-amber-600 border-amber-300' },
  leave: { label: 'Cuti', className: 'bg-blue-500/10 text-blue-600 border-blue-300' },
  resigned: { label: 'Non-Aktif', className: 'bg-rose-500/10 text-rose-600 border-rose-300' },
};

const TYPE_LABELS: Record<string, string> = {
  full_time: 'Full Time',
  part_time: 'Part Time',
  contract: 'Kontrak',
  internship: 'Magang',
};

const POSITION_OPTIONS = ['Kasir', 'Barista', 'Kitchen / Dapur', 'Pelayan / Waiter', 'Supervisor', 'Manager', 'Admin', 'Staff'];
const DEPARTMENT_OPTIONS = ['Operasional', 'Bar / Minuman', 'Kitchen / Dapur', 'Pelayanan', 'Manajemen', 'Keuangan'];

const getLocalEmployees = (): EmployeeRecord[] => {
  try {
    const raw = localStorage.getItem(LOCAL_EMPLOYEES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveLocalEmployees = (list: EmployeeRecord[]) => {
  try {
    localStorage.setItem(LOCAL_EMPLOYEES_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
};

const formatTenure = (joinDateStr?: string) => {
  if (!joinDateStr) return '-';
  const join = new Date(joinDateStr);
  if (isNaN(join.getTime())) return '-';
  const now = new Date();
  const years = differenceInYears(now, join);
  const months = differenceInMonths(now, join) % 12;
  if (years > 0) return `${years} thn ${months} bln`;
  if (months > 0) return `${months} bln`;
  return 'Baru bergabung';
};

const emptyForm = (nextCode: string) => ({
  id: '',
  user_id: 'none',
  create_login_account: false,
  login_password: '',
  login_role: 'staff',
  employee_code: nextCode,
  full_name: '',
  email: '',
  phone: '',
  position: 'Kasir',
  department: 'Operasional',
  branch_id: 'none',
  employment_status: 'active' as EmployeeRecord['employment_status'],
  employment_type: 'full_time' as EmployeeRecord['employment_type'],
  join_date: format(new Date(), 'yyyy-MM-dd'),
  address: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  notes: '',
});

export default function EmployeeManagement() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [positionFilter, setPositionFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState(() => emptyForm('KRY-001'));
  const [detailEmployee, setDetailEmployee] = useState<EmployeeRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeRecord | null>(null);

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: storeConfig } = useStoreConfig();
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Daftar_Karyawan_${format(new Date(), 'yyyyMMdd')}`,
  });

  // 1. Fetch Profiles (akun login sistem)
  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles_for_employees'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('profiles')
        .select('id, full_name, email, role, created_at')
        .order('full_name');
      if (error) return [];
      return data || [];
    },
  });

  // 2. Fetch Branches
  const { data: branches = [] } = useQuery({
    queryKey: ['branches_for_employees'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('branches')
        .select('id, name')
        .order('name');
      if (error) return [];
      return data || [];
    },
  });

  // 3. Fetch Employees (Supabase + local fallback)
  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees_list'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('employees')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        saveLocalEmployees(data);
        return data as EmployeeRecord[];
      }
      return getLocalEmployees();
    },
  });

  // 4. Fetch Detail Payroll & Attendance for selected employee in Detail Dialog
  const { data: detailExtras } = useQuery({
    queryKey: ['employee_detail_extras', detailEmployee?.user_id],
    enabled: !!detailEmployee?.user_id,
    queryFn: async () => {
      if (!detailEmployee?.user_id) return null;
      const startMonth = format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd');

      const [{ data: payroll }, { data: attendances }] = await Promise.all([
        (supabase as any)
          .from('payroll_settings')
          .select('*')
          .eq('user_id', detailEmployee.user_id)
          .maybeSingle(),
        (supabase as any)
          .from('attendances')
          .select('id, date, status')
          .eq('user_id', detailEmployee.user_id)
          .gte('date', startMonth),
      ]);

      return {
        payroll: payroll || null,
        attendanceCount: Array.isArray(attendances) ? attendances.length : 0,
      };
    },
  });

  // Generate next NIP code
  const nextEmployeeCode = useMemo(() => {
    const num = employees.length + 1;
    return `KRY-${String(num).padStart(3, '0')}`;
  }, [employees.length]);

  // Save Mutation (Create / Update)
  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      let resolvedUserId = payload.user_id === 'none' || !payload.user_id ? null : payload.user_id;

      // Jika admin memilih "Buat Akun Login Sekaligus" (saat tambah baru atau edit karyawan yang belum punya akun)
      if (payload.create_login_account && (!isEditing || !resolvedUserId)) {
        if (!payload.email?.trim()) {
          throw new Error('Email login wajib diisi jika membuat akun login.');
        }
        if (!payload.login_password || payload.login_password.length < 6) {
          throw new Error('Password login minimal 6 karakter.');
        }

        const { data: currentSessionData } = await supabase.auth.getSession();
        const adminSession = currentSessionData?.session;

        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: payload.email.trim(),
          password: payload.login_password,
          options: {
            data: {
              full_name: payload.full_name.trim(),
              role: payload.login_role || 'staff',
            },
          },
        });

        if (authError) {
          const isAlreadyRegistered =
            authError.status === 422 ||
            authError.message?.toLowerCase().includes('already registered') ||
            authError.message?.toLowerCase().includes('already exists');

          if (isAlreadyRegistered) {
            const { data: syncedId, error: syncErr } = await (supabase as any).rpc('admin_sync_existing_user_by_email', {
              target_email: payload.email.trim(),
              new_password: payload.login_password,
              new_full_name: payload.full_name.trim(),
              new_role: payload.login_role || 'staff',
            });
            if (syncErr) throw syncErr;
            resolvedUserId = syncedId;
          } else {
            throw authError;
          }
        } else if (authData?.user?.id) {
          resolvedUserId = authData.user.id;
        }

        if (authData?.session && adminSession) {
          await supabase.auth.setSession({
            access_token: adminSession.access_token,
            refresh_token: adminSession.refresh_token,
          });
        }
      }

      const cleanRecord: any = {
        user_id: resolvedUserId,
        employee_code: payload.employee_code?.trim() || nextEmployeeCode,
        full_name: payload.full_name.trim(),
        email: payload.email?.trim() || null,
        phone: payload.phone?.trim() || null,
        position: payload.position,
        department: payload.department,
        branch_id: payload.branch_id === 'none' || !payload.branch_id ? null : payload.branch_id,
        employment_status: payload.employment_status,
        employment_type: payload.employment_type,
        join_date: payload.join_date || format(new Date(), 'yyyy-MM-dd'),
        address: payload.address?.trim() || null,
        emergency_contact_name: payload.emergency_contact_name?.trim() || null,
        emergency_contact_phone: payload.emergency_contact_phone?.trim() || null,
        notes: payload.notes?.trim() || null,
      };

      if (isEditing && payload.id) {
        const { data, error } = await (supabase as any)
          .from('employees')
          .update(cleanRecord)
          .eq('id', payload.id)
          .select()
          .single();

        // Sinkronkan juga perubahan nama/email/role ke tabel profiles jika terhubung ke akun pengguna
        if (cleanRecord.user_id) {
          const mappedRole =
            cleanRecord.position === 'Admin'
              ? 'admin'
              : cleanRecord.position === 'Pelayan / Waiter'
                ? 'waiter'
                : cleanRecord.position === 'Staff'
                  ? 'staff'
                  : 'cashier';
          await (supabase as any)
            .from('profiles')
            .update({
              full_name: cleanRecord.full_name,
              role: mappedRole,
              ...(cleanRecord.email ? { email: cleanRecord.email } : {}),
            })
            .eq('id', cleanRecord.user_id);
        }

        if (error) {
          // Fallback local storage
          const local = getLocalEmployees().map((e) =>
            e.id === payload.id ? { ...e, ...cleanRecord } : e
          );
          saveLocalEmployees(local);
          return { fallback: true };
        }
        return data;
      } else {
        const query = (supabase as any).from('employees');
        const { data, error } = cleanRecord.user_id
          ? await query.upsert(cleanRecord, { onConflict: 'user_id' }).select().single()
          : await query.insert(cleanRecord).select().single();

        if (cleanRecord.user_id) {
          await (supabase as any)
            .from('profiles')
            .update({
              full_name: cleanRecord.full_name,
              ...(cleanRecord.email ? { email: cleanRecord.email } : {}),
            })
            .eq('id', cleanRecord.user_id);
        }

        if (error) {
          const local = [
            { ...cleanRecord, id: `local-${Date.now()}`, created_at: new Date().toISOString() },
            ...getLocalEmployees(),
          ];
          saveLocalEmployees(local);
          return { fallback: true };
        }
        return data;
      }
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      queryClient.invalidateQueries({ queryKey: ['profiles_for_employees'] });
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      setIsFormOpen(false);
      if (res?.fallback) {
        toast.info('Data karyawan tersimpan secara lokal (Jalankan migrasi SQL employees untuk sinkronisasi cloud).');
      } else {
        toast.success(isEditing ? 'Data karyawan berhasil diperbarui' : 'Karyawan baru berhasil ditambahkan');
      }
    },
    onError: (err: any) => {
      toast.error('Gagal menyimpan data karyawan', { description: err.message });
    },
  });

  // Delete Mutation (sinkron hapus profile jika terhubung)
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const targetEmp = employees.find((e) => e.id === id);
      const { error } = await (supabase as any).from('employees').delete().eq('id', id);
      if (error) {
        if (error.code === '42P01' || error.message?.includes('does not exist')) {
          const local = getLocalEmployees().filter((e) => e.id !== id);
          saveLocalEmployees(local);
          return;
        }
        throw error;
      }

      saveLocalEmployees(getLocalEmployees().filter((e) => e.id !== id));

      if (targetEmp?.user_id) {
        const { error: profileErr } = await (supabase as any)
          .from('profiles')
          .delete()
          .eq('id', targetEmp.user_id);
        if (profileErr) {
          // Jika profiles gagal dihapus karena relasi transaksi POS, tandai agar tidak di-auto-sync kembali
          addExcludedSyncUserId(targetEmp.user_id);
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      queryClient.invalidateQueries({ queryKey: ['profiles_for_employees'] });
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      setDeleteTarget(null);
      toast.success('Data karyawan dihapus');
    },
    onError: (err: any) => {
      toast.error('Gagal menghapus data karyawan', { description: err.message });
    },
  });

  // Auto-sync akun pengguna (profiles), hubungkan karyawan tanpa user_id, & bersihkan duplikat tanpa user_id
  const autoSyncedProfilesRef = useRef(false);
  useEffect(() => {
    if (autoSyncedProfilesRef.current || isLoading || profiles.length === 0) return;
    const excludedIds = new Set(getExcludedSyncUserIds());
    const linkedEmployees = employees.filter((e) => Boolean(e.user_id));
    const linkedUserIds = new Set(linkedEmployees.map((e) => e.user_id));
    const unlinkedEmployees = employees.filter((e) => !e.user_id);
    const unlinkedProfiles = profiles.filter((p: any) => !linkedUserIds.has(p.id) && !excludedIds.has(p.id));

    // Cek apakah ada duplikat (baris tanpa user_id yang email/namanya sama dengan baris yang sudah punya user_id)
    const duplicateUnlinked = unlinkedEmployees.filter((u) => {
      const uEmail = (u.email || '').trim().toLowerCase();
      const uName = (u.full_name || '').trim().toLowerCase();
      return linkedEmployees.some((l) => {
        const lEmail = (l.email || '').trim().toLowerCase();
        const lName = (l.full_name || '').trim().toLowerCase();
        return (uEmail && lEmail && uEmail === lEmail) || (uName && lName && uName === lName);
      });
    });

    if (unlinkedProfiles.length === 0 && duplicateUnlinked.length === 0) return;

    autoSyncedProfilesRef.current = true;

    (async () => {
      // 0. Hapus duplikat yang belum punya user_id jika versi terhubungnya sudah ada (pertahankan tanggal masuk terlama)
      for (const dup of duplicateUnlinked) {
        const uEmail = (dup.email || '').trim().toLowerCase();
        const uName = (dup.full_name || '').trim().toLowerCase();
        const linked = linkedEmployees.find((l) => {
          const lEmail = (l.email || '').trim().toLowerCase();
          const lName = (l.full_name || '').trim().toLowerCase();
          return (uEmail && lEmail && uEmail === lEmail) || (uName && lName && uName === lName);
        });
        if (linked && dup.join_date && (!linked.join_date || dup.join_date < linked.join_date)) {
          await (supabase as any)
            .from('employees')
            .update({ join_date: dup.join_date })
            .eq('id', linked.id);
        }
        await (supabase as any).from('employees').delete().eq('id', dup.id);
      }

      const matchedProfileIds = new Set<string>();

      // 1. Cocokkan karyawan yang user_id-nya masih null dengan akun profiles via email atau nama
      const remainingUnlinked = unlinkedEmployees.filter((u) => !duplicateUnlinked.some((d) => d.id === u.id));
      for (const emp of remainingUnlinked) {
        const empEmail = (emp.email || '').trim().toLowerCase();
        const empName = (emp.full_name || '').trim().toLowerCase();
        const match = unlinkedProfiles.find((p: any) => {
          if (matchedProfileIds.has(p.id)) return false;
          const pEmail = (p.email || '').trim().toLowerCase();
          const pName = (p.full_name || '').trim().toLowerCase();
          return (empEmail && pEmail && empEmail === pEmail) || (empName && pName && empName === pName);
        });
        if (match) {
          matchedProfileIds.add(match.id);
          await (supabase as any)
            .from('employees')
            .update({
              user_id: match.id,
              email: emp.email || match.email || null,
            })
            .eq('id', emp.id);
        }
      }

      // 2. Buat baris karyawan baru untuk profil yang benar-benar belum ada di employees
      const stillMissing = unlinkedProfiles.filter((p: any) => !matchedProfileIds.has(p.id));
      if (stillMissing.length > 0) {
        const baseIndex = employees.length + 1;
        const newRows = stillMissing.map((p: any, idx: number) => ({
          user_id: p.id,
          employee_code: `KRY-${String(baseIndex + idx).padStart(3, '0')}`,
          full_name: p.full_name || p.email?.split('@')[0] || 'Karyawan',
          email: p.email || null,
          position:
            p.role === 'admin' || p.role === 'owner'
              ? 'Admin'
              : p.role === 'waiter'
                ? 'Pelayan / Waiter'
                : p.role === 'staff'
                  ? 'Staff'
                  : 'Kasir',
          department: p.role === 'admin' || p.role === 'owner' ? 'Manajemen' : 'Operasional',
          employment_status: 'active',
          employment_type: 'full_time',
          join_date: p.created_at ? format(new Date(p.created_at), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
        }));

        await (supabase as any)
          .from('employees')
          .upsert(newRows, { onConflict: 'user_id' });
      }

      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
    })();
  }, [employees, profiles, isLoading, queryClient]);

  // Sync from profiles (import accounts that don't have an employee record yet)
  const syncFromProfilesMutation = useMutation({
    mutationFn: async () => {
      const linkedUserIds = new Set(employees.map((e) => e.user_id).filter(Boolean));
      const missingProfiles = profiles.filter((p: any) => !linkedUserIds.has(p.id));

      if (missingProfiles.length === 0) {
        return { count: 0 };
      }

      const baseIndex = employees.length + 1;
      const newRows = missingProfiles.map((p: any, idx: number) => ({
        user_id: p.id,
        employee_code: `KRY-${String(baseIndex + idx).padStart(3, '0')}`,
        full_name: p.full_name || p.email?.split('@')[0] || 'Karyawan',
        email: p.email || null,
        position:
          p.role === 'admin'
            ? 'Admin'
            : p.role === 'waiter'
              ? 'Pelayan / Waiter'
              : 'Kasir',
        department: p.role === 'admin' ? 'Manajemen' : 'Operasional',
        employment_status: 'active',
        employment_type: 'full_time',
        join_date: p.created_at ? format(new Date(p.created_at), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
      }));

      const { error } = await (supabase as any).from('employees').insert(newRows);
      if (error) {
        const local = [
          ...newRows.map((r: any, i: number) => ({
            ...r,
            id: `local-${Date.now()}-${i}`,
            created_at: new Date().toISOString(),
          })),
          ...getLocalEmployees(),
        ];
        saveLocalEmployees(local);
      }

      return { count: newRows.length };
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      queryClient.invalidateQueries({ queryKey: ['profiles_for_employees'] });
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      if (res.count === 0) {
        toast.info('Semua akun pengguna sudah terdaftar di modul karyawan.');
      } else {
        toast.success(`${res.count} karyawan berhasil diimpor dari Akun Pengguna.`);
      }
    },
    onError: (err: any) => {
      toast.error('Gagal sinkronisasi akun', { description: err.message });
    },
  });

  const handleOpenAdd = () => {
    setIsEditing(false);
    setFormData(emptyForm(nextEmployeeCode));
    setIsFormOpen(true);
  };

  const handleOpenEdit = (emp: EmployeeRecord) => {
    setIsEditing(true);
    setFormData({
      id: emp.id,
      user_id: emp.user_id || 'none',
      create_login_account: false,
      login_password: '',
      login_role: 'staff',
      employee_code: emp.employee_code || '',
      full_name: emp.full_name || '',
      email: emp.email || '',
      phone: emp.phone || '',
      position: emp.position || 'Kasir',
      department: emp.department || 'Operasional',
      branch_id: emp.branch_id || 'none',
      employment_status: emp.employment_status || 'active',
      employment_type: emp.employment_type || 'full_time',
      join_date: emp.join_date || format(new Date(), 'yyyy-MM-dd'),
      address: emp.address || '',
      emergency_contact_name: emp.emergency_contact_name || '',
      emergency_contact_phone: emp.emergency_contact_phone || '',
      notes: emp.notes || '',
    });
    setIsFormOpen(true);
  };

  const handleLinkProfileChange = (profileId: string) => {
    if (profileId === 'none') {
      setFormData((prev) => ({ ...prev, user_id: 'none' }));
      return;
    }
    const found = profiles.find((p: any) => p.id === profileId);
    setFormData((prev) => ({
      ...prev,
      user_id: profileId,
      full_name: prev.full_name || found?.full_name || '',
      email: prev.email || found?.email || '',
    }));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.full_name.trim()) {
      toast.error('Nama lengkap karyawan wajib diisi');
      return;
    }
    saveMutation.mutate(formData);
  };

  const handleExportCSV = () => {
    if (filteredEmployees.length === 0) {
      toast.error('Tidak ada data karyawan untuk diekspor');
      return;
    }
    const headers = ['Kode', 'Nama Lengkap', 'Jabatan', 'Divisi', 'Cabang', 'Tipe', 'Status', 'Tanggal Masuk', 'No. HP', 'Email'];
    const rows = filteredEmployees.map((e) => {
      const branchName = branches.find((b: any) => b.id === e.branch_id)?.name || 'Pusat';
      return [
        e.employee_code || '-',
        `"${(e.full_name || '').replace(/"/g, '""')}"`,
        e.position,
        e.department,
        `"${branchName}"`,
        TYPE_LABELS[e.employment_type] || e.employment_type,
        STATUS_CONFIG[e.employment_status]?.label || e.employment_status,
        e.join_date || '-',
        e.phone || '-',
        e.email || '-',
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `data_karyawan_${format(new Date(), 'yyyyMMdd')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredEmployees = useMemo(() => {
    return employees.filter((e) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        e.full_name?.toLowerCase().includes(q) ||
        e.employee_code?.toLowerCase().includes(q) ||
        e.email?.toLowerCase().includes(q) ||
        e.phone?.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || e.employment_status === statusFilter;
      const matchPosition = positionFilter === 'all' || e.position === positionFilter;
      const matchBranch = branchFilter === 'all' || e.branch_id === branchFilter;
      return matchSearch && matchStatus && matchPosition && matchBranch;
    });
  }, [employees, search, statusFilter, positionFilter, branchFilter]);

  const stats = useMemo(() => {
    const total = employees.length;
    const active = employees.filter((e) => e.employment_status === 'active').length;
    const probation = employees.filter((e) => e.employment_status === 'probation').length;
    const inactive = employees.filter((e) => e.employment_status === 'leave' || e.employment_status === 'resigned').length;
    return { total, active, probation, inactive };
  }, [employees]);

  const uniquePositions = useMemo(() => {
    const set = new Set<string>(POSITION_OPTIONS);
    employees.forEach((e) => e.position && set.add(e.position));
    return Array.from(set);
  }, [employees]);

  return (
    <div className="space-y-4 animate-fade-in pb-10">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> Modul Karyawan
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncFromProfilesMutation.mutate()}
            disabled={syncFromProfilesMutation.isPending}
            className="rounded-lg border-border font-semibold text-xs gap-1.5 h-9 px-3"
            title="Impor karyawan dari akun pengguna yang sudah terdaftar"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncFromProfilesMutation.isPending ? 'animate-spin' : ''}`} />
            <span>Sinkron</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCSV}
            className="rounded-lg border-border font-semibold text-xs gap-1.5 h-9 px-3"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePrint()}
            className="rounded-lg border-border font-semibold text-xs gap-1.5 h-9 px-3"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cetak</span>
          </Button>

          <Button
            size="sm"
            onClick={handleOpenAdd}
            className="bg-zinc-900 hover:bg-black text-white font-semibold rounded-lg h-9 px-3.5 gap-1.5 text-xs"
          >
            <UserPlus className="h-3.5 w-3.5" /> Tambah Karyawan
          </Button>
        </div>
      </div>

      {/* Ringkasan Statistik */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Total Karyawan</p>
            <p className="text-lg font-bold text-foreground mt-0.5">{stats.total}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center shrink-0">
            <Users className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Aktif</p>
            <p className="text-lg font-bold text-emerald-600 mt-0.5">{stats.active}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
            <UserCheck className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Probation</p>
            <p className="text-lg font-bold text-amber-600 mt-0.5">{stats.probation}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Cuti / Non-Aktif</p>
            <p className="text-lg font-bold text-rose-600 mt-0.5">{stats.inactive}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
            <UserX className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-card p-3 rounded-xl border border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-9 bg-background border-border rounded-lg text-xs"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 bg-background border-border rounded-lg text-xs font-medium">
            <SelectValue placeholder="Semua Status" />
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            <SelectItem value="all">Semua Status</SelectItem>
            <SelectItem value="active">Aktif</SelectItem>
            <SelectItem value="probation">Probation</SelectItem>
            <SelectItem value="leave">Cuti</SelectItem>
            <SelectItem value="resigned">Non-Aktif / Resign</SelectItem>
          </SelectContent>
        </Select>

        <Select value={positionFilter} onValueChange={setPositionFilter}>
          <SelectTrigger className="h-9 bg-background border-border rounded-lg text-xs font-medium">
            <SelectValue placeholder="Semua Jabatan" />
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            <SelectItem value="all">Semua Jabatan</SelectItem>
            {uniquePositions.map((pos) => (
              <SelectItem key={pos} value={pos}>
                {pos}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={branchFilter} onValueChange={setBranchFilter}>
          <SelectTrigger className="h-9 bg-background border-border rounded-lg text-xs font-medium">
            <SelectValue placeholder="Semua Cabang" />
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            <SelectItem value="all">Semua Cabang</SelectItem>
            {branches.map((b: any) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Tabel Data Karyawan */}
      <div className="responsive-table-container">
        <Table className="min-w-[900px]">
          <TableHeader className="bg-muted/50 table-header-glass">
            <TableRow className="border-border">
              <TableHead className="font-black text-[10px] uppercase tracking-widest px-6 py-5">Karyawan</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Jabatan & Divisi</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Kontak</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Masa Kerja</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Akun Sistem</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Status</TableHead>
              <TableHead className="text-right font-black text-[10px] uppercase tracking-widest px-6">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="h-40 text-center">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-xs text-muted-foreground mt-2">Memuat data karyawan...</p>
                </TableCell>
              </TableRow>
            ) : filteredEmployees.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-44 text-center">
                  <p className="text-xs font-semibold text-muted-foreground">Belum ada data karyawan</p>
                </TableCell>
              </TableRow>
            ) : (
              filteredEmployees.map((emp) => {
                const statusInfo = STATUS_CONFIG[emp.employment_status] || STATUS_CONFIG.active;
                const branchName = branches.find((b: any) => b.id === emp.branch_id)?.name || 'Pusat';
                const linkedProfile = profiles.find((p: any) => p.id === emp.user_id);

                return (
                  <TableRow key={emp.id} className="hover:bg-muted/30 transition-colors border-border">
                    <TableCell className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center font-black text-primary shrink-0">
                          {emp.full_name?.[0]?.toUpperCase() || 'K'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-sm text-foreground">{emp.full_name}</p>
                            {emp.employee_code && (
                              <span className="text-[10px] font-mono font-bold bg-secondary px-1.5 py-0.5 rounded text-muted-foreground">
                                {emp.employee_code}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground">{branchName} &bull; {TYPE_LABELS[emp.employment_type] || emp.employment_type}</p>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <p className="font-bold text-xs text-foreground">{emp.position}</p>
                      <p className="text-[10px] text-muted-foreground">{emp.department}</p>
                    </TableCell>

                    <TableCell>
                      <div className="space-y-0.5 text-xs">
                        {emp.phone ? (
                          <div className="flex items-center gap-1.5 text-foreground font-medium">
                            <Phone className="h-3 w-3 text-muted-foreground" /> {emp.phone}
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground italic">No. HP belum diisi</span>
                        )}
                        {emp.email && (
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <Mail className="h-3 w-3" /> {emp.email}
                          </div>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      <p className="font-bold text-xs text-foreground">{formatTenure(emp.join_date)}</p>
                      <p className="text-[10px] text-muted-foreground">
                        Masuk: {emp.join_date ? format(new Date(emp.join_date), 'dd MMM yyyy', { locale: idLocale }) : '-'}
                      </p>
                    </TableCell>

                    <TableCell>
                      {linkedProfile ? (
                        <Badge variant="outline" className="text-blue-600 border-blue-300 bg-blue-500/5 font-bold text-[10px] gap-1">
                          <ShieldCheck className="h-3 w-3" /> {linkedProfile.role}
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground italic">Tanpa Akun Login</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <Badge variant="outline" className={`font-bold text-[10px] ${statusInfo.className}`}>
                        {statusInfo.label}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-right px-6">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDetailEmployee(emp)}
                          className="h-8 w-8 rounded-lg hover:bg-primary/10 hover:text-primary"
                          title="Lihat Detail Karyawan"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenEdit(emp)}
                          className="h-8 w-8 rounded-lg hover:bg-muted"
                          title="Edit Data Karyawan"
                        >
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(emp)}
                          className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10"
                          title="Hapus Karyawan"
                        >
                          <Trash2 className="h-4 w-4" />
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

      {/* DIALOG 1: TAMBAH / EDIT KARYAWAN */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="w-[95vw] sm:max-w-[680px] max-h-[90vh] overflow-y-auto bg-card border-border p-0 rounded-3xl">
          <div className="bg-zinc-900 px-6 py-4 text-white">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <UserPlus className="h-4 w-4" />
                {isEditing ? 'Edit Karyawan' : 'Tambah Karyawan'}
              </DialogTitle>
            </DialogHeader>
          </div>

          <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
            {/* Informasi Utama */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">NIP / Kode</Label>
                <Input
                  value={formData.employee_code}
                  onChange={(e) => setFormData({ ...formData, employee_code: e.target.value })}
                  className="bg-secondary border-border h-9 rounded-lg font-mono font-bold text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Nama Lengkap *</Label>
                <Input
                  required
                  value={formData.full_name}
                  onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                  className="bg-secondary border-border h-9 rounded-lg font-semibold text-xs"
                />
              </div>
            </div>

            {/* Jabatan, Divisi, Cabang */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Jabatan</Label>
                <Select value={formData.position} onValueChange={(v) => setFormData({ ...formData, position: v })}>
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {POSITION_OPTIONS.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Divisi</Label>
                <Select value={formData.department} onValueChange={(v) => setFormData({ ...formData, department: v })}>
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {DEPARTMENT_OPTIONS.map((d) => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Penempatan Cabang</Label>
                <Select value={formData.branch_id} onValueChange={(v) => setFormData({ ...formData, branch_id: v })}>
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-xl text-xs font-bold">
                    <SelectValue placeholder="Pilih Cabang" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="none">Toko Pusat</SelectItem>
                    {branches.map((b: any) => (
                      <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Status, Tipe Kerja, Tanggal Masuk */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Status Kepegawaian</Label>
                <Select
                  value={formData.employment_status}
                  onValueChange={(v: any) => setFormData({ ...formData, employment_status: v })}
                >
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="active">Aktif</SelectItem>
                    <SelectItem value="probation">Probation</SelectItem>
                    <SelectItem value="leave">Cuti</SelectItem>
                    <SelectItem value="resigned">Non-Aktif / Resign</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipe Kerja</Label>
                <Select
                  value={formData.employment_type}
                  onValueChange={(v: any) => setFormData({ ...formData, employment_type: v })}
                >
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-xl text-xs font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="full_time">Full Time</SelectItem>
                    <SelectItem value="part_time">Part Time</SelectItem>
                    <SelectItem value="contract">Kontrak</SelectItem>
                    <SelectItem value="internship">Magang</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tanggal Bergabung</Label>
                <Input
                  type="date"
                  value={formData.join_date}
                  onChange={(e) => setFormData({ ...formData, join_date: e.target.value })}
                  className="bg-secondary border-border h-10 rounded-xl text-xs font-bold"
                />
              </div>
            </div>

            {/* Kontak & Hubungkan Akun */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">No. HP / WhatsApp</Label>
                <Input
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Email</Label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="bg-secondary border-border h-9 rounded-lg text-xs font-semibold"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  Hubungkan ke Akun Login (Kasir / Portal Karyawan)
                </Label>
                <Select
                  value={formData.user_id}
                  onValueChange={handleLinkProfileChange}
                  disabled={formData.create_login_account}
                >
                  <SelectTrigger className="bg-secondary border-border h-10 rounded-xl text-xs font-bold">
                    <SelectValue placeholder="Pilih Akun Pengguna (Opsional)" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="none">Tidak Terhubung ke Akun Login</SelectItem>
                    {profiles.map((p: any) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name || p.email} ({p.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {(!isEditing || !formData.user_id || formData.user_id === 'none') && (
                <div className="p-3.5 rounded-2xl bg-primary/5 border border-primary/20 space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formData.create_login_account}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          create_login_account: e.target.checked,
                          user_id: e.target.checked ? 'none' : formData.user_id,
                        })
                      }
                      className="h-4 w-4 rounded border-border accent-primary"
                    />
                    <span className="text-xs font-bold text-foreground">
                      Sekaligus Buatkan Akun Login (untuk Portal & Absensi Selfie)
                    </span>
                  </label>

                  {formData.create_login_account && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Password Login *
                        </Label>
                        <Input
                          type="password"
                          value={formData.login_password}
                          onChange={(e) => setFormData({ ...formData, login_password: e.target.value })}
                          className="bg-background border-border h-9 rounded-lg text-xs font-semibold"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Peran Akun (Role)
                        </Label>
                        <Select
                          value={formData.login_role}
                          onValueChange={(v) => setFormData({ ...formData, login_role: v })}
                        >
                          <SelectTrigger className="bg-background border-border h-10 rounded-xl text-xs font-bold">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-card border-border">
                            <SelectItem value="staff">Karyawan / Staff (Portal & Absensi)</SelectItem>
                            <SelectItem value="cashier">Kasir (Portal, Absensi & POS)</SelectItem>
                            <SelectItem value="waiter">Pelayan (Portal & Absensi)</SelectItem>
                            <SelectItem value="admin">Administrator</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Alamat & Kontak Darurat */}
            <div className="space-y-1.5">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Alamat</Label>
              <Textarea
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="bg-secondary border-border rounded-lg text-xs min-h-[60px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Kontak Darurat</Label>
                <Input
                  value={formData.emergency_contact_name}
                  onChange={(e) => setFormData({ ...formData, emergency_contact_name: e.target.value })}
                  className="bg-secondary border-border h-9 rounded-lg text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">No. HP Darurat</Label>
                <Input
                  value={formData.emergency_contact_phone}
                  onChange={(e) => setFormData({ ...formData, emergency_contact_phone: e.target.value })}
                  className="bg-secondary border-border h-9 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Catatan</Label>
              <Input
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="bg-secondary border-border h-9 rounded-lg text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFormOpen(false)}
                className="rounded-xl h-11 px-5"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={saveMutation.isPending}
                className="gradient-primary text-white font-black rounded-xl h-11 px-6 gap-2"
              >
                {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEditing ? 'SIMPAN PERUBAHAN' : 'TAMBAH KARYAWAN'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: DETAIL PROFIL KARYAWAN */}
      <Dialog open={!!detailEmployee} onOpenChange={(open) => !open && setDetailEmployee(null)}>
        <DialogContent className="w-[95vw] sm:max-w-[540px] max-h-[90vh] overflow-y-auto bg-card border-border p-0 rounded-3xl">
          {detailEmployee && (
            <>
              <div className="gradient-primary p-6 text-white">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-white/20 flex items-center justify-center font-black text-2xl shrink-0">
                    {detailEmployee.full_name?.[0]?.toUpperCase() || 'K'}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-black uppercase tracking-tight">{detailEmployee.full_name}</h2>
                      {detailEmployee.employee_code && (
                        <span className="text-[10px] font-mono bg-white/20 px-2 py-0.5 rounded">
                          {detailEmployee.employee_code}
                        </span>
                      )}
                    </div>
                    <p className="text-xs opacity-90 font-medium">
                      {detailEmployee.position} &bull; {detailEmployee.department}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-secondary/50 border border-border">
                    <p className="text-[10px] text-muted-foreground uppercase font-bold">Status & Tipe</p>
                    <p className="font-bold text-foreground mt-0.5">
                      {STATUS_CONFIG[detailEmployee.employment_status]?.label} &bull; {TYPE_LABELS[detailEmployee.employment_type]}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-secondary/50 border border-border">
                    <p className="text-[10px] text-muted-foreground uppercase font-bold">Masa Kerja</p>
                    <p className="font-bold text-foreground mt-0.5">{formatTenure(detailEmployee.join_date)}</p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-secondary/30 border border-border space-y-2">
                  <div className="flex items-center gap-2 text-foreground">
                    <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Cabang: <strong>{branches.find((b: any) => b.id === detailEmployee.branch_id)?.name || 'Toko Pusat'}</strong></span>
                  </div>
                  <div className="flex items-center gap-2 text-foreground">
                    <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Tanggal Masuk: <strong>{detailEmployee.join_date ? format(new Date(detailEmployee.join_date), 'dd MMMM yyyy', { locale: idLocale }) : '-'}</strong></span>
                  </div>
                  <div className="flex items-center gap-2 text-foreground">
                    <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>No. HP: <strong>{detailEmployee.phone || '-'}</strong></span>
                  </div>
                  <div className="flex items-center gap-2 text-foreground">
                    <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>Email: <strong>{detailEmployee.email || '-'}</strong></span>
                  </div>
                  <div className="flex items-start gap-2 text-foreground">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <span>Alamat: <strong>{detailEmployee.address || '-'}</strong></span>
                  </div>
                </div>

                {(detailEmployee.emergency_contact_name || detailEmployee.emergency_contact_phone) && (
                  <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20">
                    <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-400">Kontak Darurat</p>
                    <p className="font-bold text-foreground mt-0.5">
                      {detailEmployee.emergency_contact_name || '-'} ({detailEmployee.emergency_contact_phone || '-'})
                    </p>
                  </div>
                )}

                {detailEmployee.user_id && (
                  <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 space-y-2">
                    <p className="text-[10px] font-black uppercase text-primary">Ringkasan Integrasi Sistem (Bulan Ini)</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Kehadiran Bulan Ini</p>
                        <p className="text-sm font-black text-foreground">{detailExtras?.attendanceCount ?? 0} Hari</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Gaji Pokok</p>
                        <p className="text-sm font-black text-emerald-600">
                          Rp {(Number(detailExtras?.payroll?.base_salary) || 0).toLocaleString('id-ID')}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDetailEmployee(null);
                          navigate('/users/payroll');
                        }}
                        className="h-8 text-[11px] rounded-lg gap-1 flex-1"
                      >
                        <Wallet className="h-3.5 w-3.5" /> Pengaturan Gaji
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDetailEmployee(null);
                          navigate('/attendance');
                        }}
                        className="h-8 text-[11px] rounded-lg gap-1 flex-1"
                      >
                        <Camera className="h-3.5 w-3.5" /> Absensi
                      </Button>
                    </div>
                  </div>
                )}

                {detailEmployee.notes && (
                  <div className="p-3 rounded-xl bg-muted/40 border border-border italic text-muted-foreground">
                    Catatan: "{detailEmployee.notes}"
                  </div>
                )}
              </div>

              <DialogFooter className="p-4 border-t border-border">
                <Button variant="outline" onClick={() => setDetailEmployee(null)} className="rounded-xl">
                  Tutup
                </Button>
                <Button
                  onClick={() => {
                    const target = detailEmployee;
                    setDetailEmployee(null);
                    handleOpenEdit(target);
                  }}
                  className="gradient-primary text-white font-bold rounded-xl gap-1.5"
                >
                  <Edit2 className="h-3.5 w-3.5" /> Edit Data
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG 3: KONFIRMASI HAPUS */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="w-[92vw] sm:max-w-[400px] rounded-3xl bg-card border-border">
          <DialogHeader>
            <DialogTitle className="font-black text-lg text-destructive">Hapus Data Karyawan?</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Apakah Anda yakin ingin menghapus data karyawan <strong>{deleteTarget?.full_name}</strong>? Tindakan ini tidak menghapus riwayat transaksi atau akun login yang sudah ada.
          </p>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} className="rounded-xl">
              Batal
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              className="rounded-xl font-bold"
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Ya, Hapus'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PRINT TEMPLATE */}
      <div className="hidden">
        <div ref={printRef} className="p-10 bg-white text-black font-sans max-w-4xl mx-auto">
          <div className="text-center pb-6 border-b-2 border-black space-y-1">
            <h1 className="text-2xl font-black uppercase tracking-tight">{storeConfig?.store_name || 'WUDSANDY POS'}</h1>
            <p className="text-xs font-bold uppercase tracking-widest">Daftar Karyawan Perusahaan</p>
            <p className="text-[11px] text-gray-600">Dicetak pada: {format(new Date(), 'dd MMMM yyyy HH:mm', { locale: idLocale })}</p>
          </div>

          <table className="w-full text-xs mt-6 border-collapse">
            <thead>
              <tr className="border-b-2 border-black text-left font-black uppercase text-[10px]">
                <th className="py-2">Kode</th>
                <th className="py-2">Nama Lengkap</th>
                <th className="py-2">Jabatan</th>
                <th className="py-2">Cabang</th>
                <th className="py-2">No. HP</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredEmployees.map((emp) => {
                const branchName = branches.find((b: any) => b.id === emp.branch_id)?.name || 'Pusat';
                return (
                  <tr key={emp.id} className="border-b border-gray-200">
                    <td className="py-2 font-mono">{emp.employee_code || '-'}</td>
                    <td className="py-2 font-bold">{emp.full_name}</td>
                    <td className="py-2">{emp.position}</td>
                    <td className="py-2">{branchName}</td>
                    <td className="py-2">{emp.phone || '-'}</td>
                    <td className="py-2 font-bold">{STATUS_CONFIG[emp.employment_status]?.label || emp.employment_status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
