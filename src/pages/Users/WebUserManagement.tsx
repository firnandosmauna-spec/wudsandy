import { useState } from 'react';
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
import { UserPlus, UserCircle, Shield, Trash2, Loader2, Search, Mail, Lock, User, Check, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

export default function WebUserManagement() {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    fullName: '',
    role: 'web_admin'
  });
  
  const queryClient = useQueryClient();

  // Fetch Web Users (Profiles with role web_admin)
  const { data: users, isLoading } = useQuery({
    queryKey: ['profiles', 'web_users'],
    queryFn: async () => {
      const { data, error } = await (supabase.from('profiles') as any)
        .select('*')
        .in('role', ['web_admin', 'web_manager'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
  });

  // Create User Mutation
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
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
      if (error) throw error;
      return authData;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      setIsAddOpen(false);
      resetForm();
      toast.success('Admin Web berhasil didaftarkan.');
    },
    onError: (error: any) => {
      toast.error('Gagal mendaftarkan admin', { description: error.message });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase.from('profiles') as any).delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profiles'] });
      toast.success('Akses admin web dihapus');
    }
  });

  const resetForm = () => {
    setFormData({ email: '', password: '', fullName: '', role: 'web_admin' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(formData);
  };

  const filteredUsers = (users as any[])?.filter(u => 
    u.full_name?.toLowerCase().includes(search.toLowerCase()) || 
    u.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black text-foreground uppercase tracking-tight">Admin Web Toko</h2>
          <p className="text-muted-foreground text-xs font-bold uppercase tracking-widest">Pengguna khusus pengelola tampilan website</p>
        </div>
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button className="bg-zinc-900 hover:bg-black text-white rounded-xl shadow-md shadow-black/10">
              <UserPlus className="mr-2 h-4 w-4" /> Tambah Admin Web
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-white border-border">
            <DialogHeader>
              <DialogTitle className="text-foreground font-black uppercase">Admin Web Baru</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label className="text-foreground font-bold">Nama Lengkap</Label>
                <Input
                  value={formData.fullName}
                  onChange={(e) => setFormData({...formData, fullName: e.target.value})}
                  className="bg-muted/40 border-border rounded-xl"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label className="text-foreground font-bold">Email Login</Label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="bg-muted/40 border-border rounded-xl"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label className="text-foreground font-bold">Password</Label>
                <Input
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({...formData, password: e.target.value})}
                  className="bg-muted/40 border-border rounded-xl"
                  required
                />
              </div>
              <Button type="submit" className="w-full bg-zinc-900 hover:bg-black text-white h-12 rounded-xl font-black" disabled={createMutation.isPending}>
                {createMutation.isPending ? <Loader2 className="animate-spin" /> : 'DAFTARKAN ADMIN'}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4">
        {isLoading ? (
          <Loader2 className="animate-spin mx-auto" />
        ) : filteredUsers?.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-3xl border-2 border-dashed border-border">
            <Globe className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-foreground font-bold opacity-40">Belum ada admin web khusus.</p>
          </div>
        ) : (
          filteredUsers?.map((u) => (
            <div key={u.id} className="flex items-center justify-between p-4 bg-white rounded-2xl border border-border shadow-sm">
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-full bg-zinc-900 text-white flex items-center justify-center font-black">
                  {u.full_name?.[0].toUpperCase()}
                </div>
                <div>
                  <div className="font-bold text-foreground">{u.full_name}</div>
                  <div className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest">{u.email}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                 <div className="px-3 py-1 rounded-full bg-secondary text-foreground text-[9px] font-black uppercase tracking-widest border border-border">
                    {u.role}
                 </div>
                 <Button variant="ghost" size="icon" onClick={() => deleteMutation.mutate(u.id)} className="text-muted-foreground hover:text-rose-500">
                   <Trash2 className="h-4 w-4" />
                 </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
