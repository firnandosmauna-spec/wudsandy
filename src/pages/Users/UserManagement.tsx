import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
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
  DialogTrigger,
  DialogFooter
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { UserPlus, UserCircle, Shield, Trash2, Edit2, Loader2, Search, Mail, Lock, User, Check, RefreshCw, BadgeCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

export default function UserManagement() {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    fullName: '',
    role: 'cashier'
  });
  
  const queryClient = useQueryClient();

  // Fetch Users (Profiles)
  const { data: users, isLoading } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await (supabase.from('profiles') as any)
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
  });

  // Fetch linked employees untuk status sinkronisasi
  const { data: employees = [] } = useQuery({
    queryKey: ['employees_list'],
    queryFn: async () => {
      const { data, error } = await (supabase.from('employees') as any)
        .select('id, user_id, employee_code, position');
      if (error) return [];
      return data || [];
    }
  });

  // Auto-sync pengguna (profiles) yang belum ada di tabel employees
  const autoSyncedRef = useRef(false);
  useEffect(() => {
    if (autoSyncedRef.current || isLoading || !users || users.length === 0) return;
    let excludedIds = new Set<string>();
    try {
      const raw = localStorage.getItem('wudsandy_excluded_sync_user_ids');
      if (raw) excludedIds = new Set(JSON.parse(raw));
    } catch {}
    const linkedIds = new Set(employees.map((e: any) => e.user_id).filter(Boolean));
    const missing = (users as any[]).filter((u) => !linkedIds.has(u.id) && !excludedIds.has(u.id));
    if (missing.length === 0) return;

    autoSyncedRef.current = true;
    const rows = missing.map((u, idx) => ({
      user_id: u.id,
      employee_code: `KRY-${String(employees.length + idx + 1).padStart(3, '0')}`,
      full_name: u.full_name || u.email?.split('@')[0] || 'Karyawan',
      email: u.email || null,
      position:
        u.role === 'admin' || u.role === 'owner'
          ? 'Admin'
          : u.role === 'waiter'
            ? 'Pelayan / Waiter'
            : u.role === 'staff'
              ? 'Staff'
              : 'Kasir',
      department: u.role === 'admin' || u.role === 'owner' ? 'Manajemen' : 'Operasional',
      employment_status: 'active',
      employment_type: 'full_time',
      join_date: u.created_at ? format(new Date(u.created_at), 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
    }));

    (supabase.from('employees') as any)
      .upsert(rows, { onConflict: 'user_id' })
      .then(({ error }: any) => {
        if (!error) {
          queryClient.invalidateQueries({ queryKey: ['employees_list'] });
        }
      });
  }, [users, employees, isLoading, queryClient]);

  // Create User Mutation
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      // Simpan sesi admin saat ini agar tidak terganti oleh sesi user baru jika auto-confirm aktif
      const { data: currentSessionData } = await supabase.auth.getSession();
      const adminSession = currentSessionData?.session;

      const { data: authData, error } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          data: {
            full_name: data.fullName,
            role: data.role
          }
        }
      });
      let resolvedUserId = authData?.user?.id || null;

      if (error) {
        const isAlreadyRegistered =
          error.status === 422 ||
          error.message?.toLowerCase().includes('already registered') ||
          error.message?.toLowerCase().includes('already exists');

        if (isAlreadyRegistered) {
          const { data: syncedId, error: syncErr } = await (supabase as any).rpc('admin_sync_existing_user_by_email', {
            target_email: data.email.trim(),
            new_password: data.password,
            new_full_name: data.fullName,
            new_role: data.role,
          });
          if (syncErr) throw syncErr;
          resolvedUserId = syncedId;
        } else {
          throw error;
        }
      }

      // Sinkronkan langsung ke tabel employees jika user berhasil dibuat/disinkronkan
      if (resolvedUserId) {
        try {
          const rolePosition =
            data.role === 'admin'
              ? 'Admin'
              : data.role === 'waiter'
                ? 'Pelayan / Waiter'
                : data.role === 'staff'
                  ? 'Staff'
                  : 'Kasir';
          await (supabase.from('employees') as any).upsert({
            user_id: resolvedUserId,
            employee_code: `KRY-${String(employees.length + 1).padStart(3, '0')}`,
            full_name: data.fullName || data.email.split('@')[0],
            email: data.email,
            position: rolePosition,
            department: data.role === 'admin' ? 'Manajemen' : 'Operasional',
            employment_status: 'active',
            employment_type: 'full_time',
            join_date: format(new Date(), 'yyyy-MM-dd')
          }, { onConflict: 'user_id' });
        } catch (syncErr) {
          console.warn('Auto sync to employees failed:', syncErr);
        }
      }

      // Kembalikan sesi admin jika signUp otomatis membuat sesi baru
      if (authData?.session && adminSession) {
        await supabase.auth.setSession({
          access_token: adminSession.access_token,
          refresh_token: adminSession.refresh_token,
        });
      }

      return authData;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
      queryClient.invalidateQueries({ queryKey: ['profiles_for_employees'] });
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      setIsAddOpen(false);
      resetForm();
      toast.success('Pengguna & data karyawan berhasil didaftarkan.');
    },
    onError: (error: any) => {
      toast.error('Gagal mendaftarkan pengguna', { description: error.message });
    }
  });

  // Update User Mutation
  const updateMutation = useMutation({
    mutationFn: async ({ id, fullName, role, password }: { id: string; fullName: string; role: string; password?: string }) => {
      const { error } = await (supabase.from('profiles') as any)
        .update({ full_name: fullName, role })
        .eq('id', id);
      if (error) throw error;

      // Sinkronkan perubahan nama & jabatan ke tabel employees
      const rolePosition =
        role === 'admin' || role === 'owner'
          ? 'Admin'
          : role === 'waiter'
            ? 'Pelayan / Waiter'
            : role === 'staff'
              ? 'Staff'
              : 'Kasir';
      await (supabase.from('employees') as any)
        .upsert({
          user_id: id,
          employee_code: `KRY-${String(id).substring(0, 5).toUpperCase()}`,
          full_name: fullName,
          email: editingUser?.email || null,
          position: rolePosition,
          department: role === 'admin' || role === 'owner' ? 'Manajemen' : 'Operasional',
          employment_status: 'active',
          employment_type: 'full_time',
        }, { onConflict: 'user_id' });

      // Update password jika diisi
      let passwordUpdated = false;
      let passwordErrorMsg = '';
      if (password && password.trim().length > 0) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user?.id === id) {
          const { error: pwError } = await supabase.auth.updateUser({ password });
          if (pwError) throw pwError;
          passwordUpdated = true;
        } else {
          const { error: rpcError } = await (supabase as any).rpc('admin_update_user_password', {
            target_user_id: id,
            new_password: password,
          });
          if (rpcError) {
            passwordErrorMsg = rpcError.message || 'Jalankan migrasi SQL admin_update_user_password';
          } else {
            passwordUpdated = true;
          }
        }
      }

      return { passwordUpdated, passwordErrorMsg };
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
      queryClient.invalidateQueries({ queryKey: ['profiles_for_employees'] });
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      setEditingUser(null);
      resetForm();
      if (res?.passwordErrorMsg) {
        toast.warning('Nama & peran diperbarui, password gagal diubah', { description: res.passwordErrorMsg });
      } else if (res?.passwordUpdated) {
        toast.success('Data & password pengguna diperbarui');
      } else {
        toast.success('Data pengguna diperbarui');
      }
    },
    onError: (error: any) => {
      toast.error('Gagal memperbarui pengguna', { description: error.message });
    }
  });

  // Delete User Mutation (RPC admin_delete_user + fallback delete)
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user?.id === id) {
        throw new Error('Tidak dapat menghapus akun yang sedang digunakan untuk login');
      }

      const { error: rpcError } = await (supabase as any).rpc('admin_delete_user', {
        target_user_id: id,
      });

      if (rpcError) {
        const isMissingRpc =
          rpcError.code === '42883' ||
          rpcError.message?.includes('Could not find the function') ||
          rpcError.message?.includes('admin_delete_user');

        if (!isMissingRpc) {
          throw rpcError;
        }

        // Fallback jika migrasi RPC belum dijalankan di Supabase
        await (supabase.from('employees') as any).delete().eq('user_id', id);
        await (supabase.from('payroll_settings') as any).delete().eq('user_id', id);
        await (supabase.from('attendances') as any).delete().eq('user_id', id);

        const { error } = await (supabase.from('profiles') as any)
          .delete()
          .eq('id', id);
        if (error) {
          throw new Error(
            error.code === '23503'
              ? 'Pengguna memiliki riwayat transaksi POS. Jalankan migrasi SQL admin_delete_user agar bisa dihapus.'
              : error.message
          );
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      queryClient.invalidateQueries({ queryKey: ['employees_list'] });
      queryClient.invalidateQueries({ queryKey: ['profiles_for_employees'] });
      queryClient.invalidateQueries({ queryKey: ['staff_payroll'] });
      toast.success('Pengguna & data karyawan dihapus');
    },
    onError: (error: any) => {
      toast.error('Gagal menghapus pengguna', { description: error.message });
    }
  });

  const resetForm = () => {
    setFormData({ email: '', password: '', fullName: '', role: 'cashier' });
  };

  const handleOpenEdit = (user: any) => {
    setEditingUser(user);
    setFormData({
      email: user.email || '',
      password: '',
      fullName: user.full_name || '',
      role: user.role || 'cashier',
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingUser) {
      if (formData.password && formData.password.length < 6) {
        toast.error('Password minimal 6 karakter');
        return;
      }
      updateMutation.mutate({
        id: editingUser.id,
        fullName: formData.fullName,
        role: formData.role,
        password: formData.password || undefined,
      });
      return;
    }
    if (formData.password.length < 6) {
      toast.error('Password minimal 6 karakter');
      return;
    }
    createMutation.mutate(formData);
  };

  const filteredUsers = (users as any[])?.filter(u => 
    u.full_name?.toLowerCase().includes(search.toLowerCase()) || 
    u.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Kelola Pengguna</h1>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Cari pengguna"
              className="pl-9 bg-card border-border rounded-xl h-9 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Link to="/employees">
            <Button variant="outline" size="sm" className="rounded-lg border-border font-medium h-9 px-3 text-xs gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" /> Data Karyawan
            </Button>
          </Link>
          <Dialog open={isAddOpen || !!editingUser} onOpenChange={(open) => {
            if (!open) {
              setIsAddOpen(false);
              setEditingUser(null);
              resetForm();
            } else if (!editingUser) {
              setIsAddOpen(true);
            }
          }}>
            <DialogTrigger asChild>
              <Button size="sm" onClick={() => { setEditingUser(null); resetForm(); setIsAddOpen(true); }} className="bg-zinc-900 hover:bg-zinc-800 text-white font-medium rounded-lg h-9 px-3.5 text-xs">
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Tambah
              </Button>
            </DialogTrigger>
            <DialogContent className="w-[95vw] sm:max-w-[420px] max-h-[90vh] overflow-y-auto bg-card border-border rounded-2xl p-0 overflow-hidden">
              <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
                <DialogTitle className="text-base font-bold text-white">{editingUser ? 'Edit Pengguna' : 'Tambah Pengguna'}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-3.5 p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="fullName" className="text-xs font-medium">Nama Lengkap</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="fullName"
                      value={formData.fullName}
                      onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                      required
                      className="pl-9 border-border rounded-xl h-10 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs font-medium">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({...formData, email: e.target.value})}
                      required
                      disabled={!!editingUser}
                      className="pl-9 border-border rounded-xl h-10 text-sm disabled:opacity-60"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-xs font-medium">
                    {editingUser ? 'Password Baru (Opsional)' : 'Password'}
                  </Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type="password"
                      value={formData.password}
                      onChange={(e) => setFormData({...formData, password: e.target.value})}
                      required={!editingUser}
                      className="pl-9 border-border rounded-xl h-10 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="role" className="text-xs font-medium">Peran</Label>
                  <Select
                    value={formData.role}
                    onValueChange={(val) => setFormData({...formData, role: val})}
                  >
                    <SelectTrigger className="border-border rounded-xl h-10 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border rounded-xl">
                      <SelectItem value="staff" className="text-xs">Staff</SelectItem>
                      <SelectItem value="cashier" className="text-xs">Kasir</SelectItem>
                      <SelectItem value="waiter" className="text-xs">Pelayan</SelectItem>
                      <SelectItem value="admin" className="text-xs">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <DialogFooter className="pt-2">
                  <Button
                    type="submit"
                    className="w-full bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-10 text-xs font-medium"
                    disabled={createMutation.isPending || updateMutation.isPending}
                  >
                    {(createMutation.isPending || updateMutation.isPending) ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Simpan'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* User Cards Grid */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {isLoading ? (
          Array(3).fill(0).map((_, i) => (
            <div key={i} className="h-[110px] bg-muted animate-pulse rounded-xl" />
          ))
        ) : filteredUsers?.length === 0 ? (
          <div className="col-span-full py-12 text-center bg-card border border-dashed border-border rounded-xl">
            <UserCircle className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-xs text-muted-foreground">Tidak ada pengguna.</p>
          </div>
        ) : (
          filteredUsers?.map((user) => (
            <div key={user.id} className="bg-card border border-border p-4 rounded-xl">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-zinc-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                  {user.full_name ? user.full_name[0].toUpperCase() : '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-foreground truncate">{user.full_name || 'Tanpa Nama'}</h3>
                  <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted text-[11px] font-medium text-muted-foreground capitalize">
                  {user.role === 'admin' ? <Shield className="h-3 w-3" /> : <UserCircle className="h-3 w-3" />}
                  {user.role}
                </span>
              </div>

              <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground tabular-nums">{user.created_at ? format(new Date(user.created_at), 'dd/MM/yyyy') : '-'}</span>
                  {employees.some((e: any) => e.user_id === user.id) && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                      <BadgeCheck className="h-3 w-3" /> Tersinkron
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
                    onClick={() => handleOpenEdit(user)}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-muted-foreground hover:text-red-600"
                    onClick={() => {
                      if (confirm('Hapus profil pengguna ini?')) {
                        deleteMutation.mutate(user.id);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
