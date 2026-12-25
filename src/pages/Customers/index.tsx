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
import { Plus, Edit2, Trash2, Loader2, Search, Phone, Mail, MapPin } from 'lucide-react';
import { toast } from 'sonner';

export default function Customers() {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: ''
  });
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();

  // Fetch Customers
  const { data: customers, isLoading } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('*')
        .order('name');
      if (error) throw error;
      return data;
    }
  });

  // Create/Update Mutation
  const mutation = useMutation({
    mutationFn: async (data: any) => {
      if (editingCustomer) {
        const { error } = await supabase
          .from('customers')
          .update(data)
          .eq('id', editingCustomer.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('customers')
          .insert([data]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      setIsAddOpen(false);
      setEditingCustomer(null);
      resetForm();
      toast.success(editingCustomer ? 'Data pelanggan diperbarui' : 'Pelanggan berhasil ditambahkan');
    },
    onError: (error: any) => {
      toast.error('Gagal menyimpan data pelanggan', { description: error.message });
    }
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('customers')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      toast.success('Pelanggan berhasil dihapus');
    }
  });

  const resetForm = () => {
    setFormData({ name: '', phone: '', email: '', address: '' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(formData);
  };

  const filteredCustomers = customers?.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.phone?.includes(search) ||
    c.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="w-full space-y-4 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Daftar Pelanggan</h1>
        <Dialog open={isAddOpen || !!editingCustomer} onOpenChange={(open) => {
          if (!open) {
            setIsAddOpen(false);
            setEditingCustomer(null);
            resetForm();
          }
        }}>
          <DialogTrigger asChild>
            <Button onClick={() => setIsAddOpen(true)} size="sm" className="bg-zinc-900 hover:bg-black text-white font-medium rounded-lg h-9 px-3.5 text-xs w-fit">
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Tambah Pelanggan
            </Button>
          </DialogTrigger>
          <DialogContent className="w-[95vw] sm:max-w-[420px] max-h-[90vh] overflow-y-auto bg-card border-border rounded-xl p-5">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">{editingCustomer ? 'Edit Pelanggan' : 'Tambah Pelanggan'}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-3 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-xs font-medium">Nama Lengkap</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  required
                  className="bg-background border-border rounded-lg h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone" className="text-xs font-medium">Nomor Telepon</Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  className="bg-background border-border rounded-lg h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-medium">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="bg-background border-border rounded-lg h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="address" className="text-xs font-medium">Alamat</Label>
                <Input
                  id="address"
                  value={formData.address}
                  onChange={(e) => setFormData({...formData, address: e.target.value})}
                  className="bg-background border-border rounded-lg h-9 text-xs"
                />
              </div>
              <DialogFooter className="pt-2">
                <Button 
                  type="submit" 
                  size="sm"
                  className="w-full bg-zinc-900 hover:bg-black text-white rounded-lg h-9 text-xs font-medium"
                  disabled={mutation.isPending}
                >
                  {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Simpan'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filter */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input 
          placeholder="Cari nama, telepon, atau email..." 
          className="pl-9 bg-card border-border rounded-lg h-9 text-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="min-w-[600px]">
            <TableHeader className="bg-muted/40">
              <TableRow className="border-border hover:bg-transparent">
                <TableHead className="text-xs font-semibold text-muted-foreground h-10">Pelanggan</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground h-10">Kontak</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground h-10">Alamat</TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground h-10">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-28 text-center">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : filteredCustomers?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-28 text-center text-muted-foreground text-xs">
                    Belum ada data pelanggan.
                  </TableCell>
                </TableRow>
              ) : (
                filteredCustomers?.map((c) => (
                  <TableRow key={c.id} className="hover:bg-muted/30 transition-colors border-border">
                    <TableCell className="py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center font-semibold text-foreground text-xs shrink-0">
                          {c.name?.[0]?.toUpperCase() || 'P'}
                        </div>
                        <span className="font-medium text-xs text-foreground">{c.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="space-y-0.5">
                        {c.phone && <div className="flex items-center gap-1.5 text-xs text-foreground tabular-nums"><Phone className="h-3 w-3 text-muted-foreground" /> {c.phone}</div>}
                        {c.email && <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Mail className="h-3 w-3" /> {c.email}</div>}
                        {!c.phone && !c.email && <span className="text-xs text-muted-foreground">-</span>}
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground max-w-[240px] truncate">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span>{c.address || '-'}</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            setEditingCustomer(c);
                            setFormData({
                              name: c.name,
                              phone: c.phone || '',
                              email: c.email || '',
                              address: c.address || ''
                            });
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive"
                          onClick={() => {
                            if (confirm('Hapus data pelanggan ini?')) {
                              deleteMutation.mutate(c.id);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
