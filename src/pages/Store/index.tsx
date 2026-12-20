import { useState, useMemo, useEffect } from 'react';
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
  DialogFooter,
  DialogDescription
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Store, 
  Plus, 
  Edit2, 
  Trash2, 
  Loader2, 
  MapPin, 
  Phone, 
  Building2,
  Settings2,
  Save,
  Clock,
  MessageSquare,
  Upload,
  X,
  Image as ImageIcon,
  Hash
} from 'lucide-react';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function StoreManagement() {
  const [activeTab, setActiveTab] = useState('identity');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: '',
    address: '',
    phone: ''
  });
  
  const [storeConfig, setStoreConfig] = useState<any>(null);
  const queryClient = useQueryClient();

  // 1. Fetch Global Store Identity (store_configs)
  const { data: config, isLoading: isLoadingConfig, refetch } = useQuery({
    queryKey: ['store_config_global'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('store_configs')
        .select('*')
        .is('branch_id', null) // Selalu ambil konfigurasi global
        .order('created_at', { ascending: false }) // Ambil yang paling baru
        .limit(1)
        .maybeSingle();
      
      if (error) {
          console.error("Fetch store_config error:", error);
          throw error;
      }
      
      return data || { 
          store_name: 'WUDkopi',
          store_address: '',
          store_phone: '',
          open_time: '08:00',
          close_time: '22:00',
          footer_message: 'Terima kasih atas kunjungan Anda!',
          transaction_id_mode: 'auto',
          transaction_prefix: 'TRX',
          settings: { showTable: true, showRecall: true, showGuest: true, showManual: true }
      };
    }
  });

  useEffect(() => {
    // Initial load: sync fetched config to local state
    if (config && !storeConfig) {
        setStoreConfig(config);
    }
    // After save/mutation: ensure we have the ID to avoid duplicate row inserts on next save
    if (config?.id && storeConfig && !storeConfig.id) {
        setStoreConfig(prev => ({ ...prev, id: config.id }));
    }
  }, [config, storeConfig]);

  // 2. Fetch Branches
  const { data: branches = [], isLoading: isLoadingBranches } = useQuery({
    queryKey: ['branches_management'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('branches')
        .select('*')
        .order('name');
      if (error) throw error;
      return data;
    }
  });

  // Mutasi Identitas
  const configMutation = useMutation({
    mutationFn: async (newData: any) => {
      const { created_at, updated_at, ...cleanData } = newData;
      if (cleanData.branch_id === "") cleanData.branch_id = null;
      
      console.log("Upserting store_config:", cleanData);
      
      const query = (supabase as any).from('store_configs');
      const { data, error } = cleanData.id 
        ? await query.upsert(cleanData, { onConflict: 'id' }).select().single()
        : await query.insert([cleanData]).select().single();
        
      if (error) {
          console.error("Upsert error details:", error);
          throw error;
      }
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['store_config_global'], data);
      setStoreConfig(data);
      toast.success('Identitas toko berhasil disimpan');
    },
    onError: (err: any) => {
        console.error("Save store_config error:", err);
        toast.error('Gagal simpan identitas', { description: err.message });
    }
  });

  // Mutasi Cabang
  const branchMutation = useMutation({
    mutationFn: async (data: any) => {
      if (editingBranch) {
        const { error } = await (supabase as any)
          .from('branches')
          .update(data)
          .eq('id', editingBranch.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from('branches')
          .insert([data]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['branches_management'] });
      setIsAddOpen(false);
      setEditingBranch(null);
      resetForm();
      toast.success(editingBranch ? 'Data cabang diperbarui' : 'Cabang ditambahkan');
    }
  });

  const deleteBranchSub = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('branches').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['branches_management'] })
  });

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error('File terlalu besar', { description: 'Maksimal ukuran file adalah 2MB' });
      return;
    }

    const fileExt = file.name.split('.').pop();
    const fileName = `logo-${Math.random()}.${fileExt}`;
    const filePath = `${fileName}`;

    try {
      // 1. First ensure bucket exists or handle bucket not found gracefully
      const { error: uploadError } = await supabase.storage
        .from('store-logos')
        .upload(filePath, file, { 
            cacheControl: '3600',
            upsert: false 
        });

      if (uploadError) {
          if (uploadError.message.includes('bucket not found')) {
              throw new Error("Penyimpanan logo belum aktif di server. Silakan hubungi admin atau jalankan migrasi SQL yang tersedia.");
          }
          throw uploadError;
      }

      const { data: { publicUrl } } = supabase.storage
        .from('store-logos')
        .getPublicUrl(filePath);

      // Create a fresh config object to avoid state race conditions
      const updatedConfig = { ...storeConfig, logo_url: publicUrl };
      setStoreConfig(updatedConfig);
      
      // Auto save the config with new logo immediately
      await configMutation.mutateAsync(updatedConfig);
      
    } catch (error: any) {
      console.error("Logo upload error details:", error);
      toast.error('Gagal memproses logo', { 
          description: error.message || 'Pastikan kolom "logo_url" sudah ada di database.'
      });
    }
  };

  const removeLogo = () => {
    const updatedConfig = { ...storeConfig, logo_url: null };
    setStoreConfig(updatedConfig);
    configMutation.mutate(updatedConfig);
  };

  const resetForm = () => setFormData({ name: '', address: '', phone: '' });

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Kelola Toko & Cabang</h1>
      </div>

      <Tabs defaultValue="identity" className="w-full">
        <TabsList className="grid w-full grid-cols-2 bg-muted/40 p-1 rounded-xl h-10 max-w-[360px] border border-border">
          <TabsTrigger value="identity" className="rounded-lg text-xs font-medium data-[state=active]:bg-zinc-900 data-[state=active]:text-white text-muted-foreground">
            <Store className="h-3.5 w-3.5 mr-1.5" /> Identitas Toko
          </TabsTrigger>
          <TabsTrigger value="branches" className="rounded-lg text-xs font-medium data-[state=active]:bg-zinc-900 data-[state=active]:text-white text-muted-foreground">
            <Building2 className="h-3.5 w-3.5 mr-1.5" /> Daftar Cabang
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Identitas Utama Toko */}
        <TabsContent value="identity" className="mt-4">
          <div className="w-full grid gap-4 md:grid-cols-2">
            <div className="space-y-4">
              <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
                <CardHeader className="bg-muted/30 px-4 py-3 border-b border-border">
                  <CardTitle className="text-sm flex items-center gap-2 text-foreground font-semibold">
                    <Store className="h-4 w-4" /> Informasi Bisnis
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-3.5">
                  {isLoadingConfig || !storeConfig ? (
                    <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                  ) : (
                    <>
                      {/* Logo Upload Section */}
                      <div className="flex items-center gap-4 p-3 rounded-xl bg-muted/20 border border-dashed border-border">
                        <div className="relative group shrink-0">
                          <div className="h-16 w-16 rounded-xl bg-white border border-border flex items-center justify-center overflow-hidden">
                            {storeConfig.logo_url ? (
                              <img
                                src={storeConfig.logo_url}
                                alt="Logo Toko"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <ImageIcon className="h-6 w-6 text-muted-foreground/40" />
                            )}
                          </div>
                          {storeConfig.logo_url && (
                            <button
                              onClick={removeLogo}
                              className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <div>
                          <Label htmlFor="logo-upload" className="cursor-pointer">
                            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 transition-colors text-xs font-medium">
                              <Upload className="h-3.5 w-3.5" />
                              {storeConfig.logo_url ? 'Ganti Logo' : 'Unggah Logo'}
                            </div>
                            <input
                              id="logo-upload"
                              type="file"
                              className="hidden"
                              accept="image/*"
                              onChange={handleLogoUpload}
                            />
                          </Label>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Nama Toko</Label>
                        <Input
                          value={storeConfig.store_name}
                          onChange={(e) => setStoreConfig({...storeConfig, store_name: e.target.value})}
                          className="rounded-xl border-border h-10 text-sm font-medium"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Alamat</Label>
                        <Input
                          value={storeConfig.store_address}
                          onChange={(e) => setStoreConfig({...storeConfig, store_address: e.target.value})}
                          className="rounded-xl border-border h-10 text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Telepon / WhatsApp</Label>
                        <Input
                          value={storeConfig.store_phone}
                          onChange={(e) => setStoreConfig({...storeConfig, store_phone: e.target.value})}
                          className="rounded-xl border-border h-10 text-sm"
                        />
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
                <CardHeader className="bg-muted/30 px-4 py-3 border-b border-border">
                  <CardTitle className="text-sm flex items-center gap-2 text-foreground font-semibold">
                    <Clock className="h-4 w-4" /> Jam Operasional
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 grid grid-cols-2 gap-3">
                  {!storeConfig ? <Loader2 className="animate-spin h-5 w-5" /> : (
                    <>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Jam Buka</Label>
                        <Input
                          type="time"
                          value={storeConfig.open_time}
                          onChange={(e) => setStoreConfig({...storeConfig, open_time: e.target.value})}
                          className="rounded-xl border-border h-10 text-sm font-medium"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Jam Tutup</Label>
                        <Input
                          type="time"
                          value={storeConfig.close_time}
                          onChange={(e) => setStoreConfig({...storeConfig, close_time: e.target.value})}
                          className="rounded-xl border-border h-10 text-sm font-medium"
                        />
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-4">
              <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
                <CardHeader className="bg-muted/30 px-4 py-3 border-b border-border">
                  <CardTitle className="text-sm flex items-center gap-2 text-foreground font-semibold">
                    <Hash className="h-4 w-4" /> Penomoran Transaksi
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-3.5">
                  {!storeConfig ? <Loader2 className="animate-spin h-5 w-5" /> : (
                    <>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Mode Penomoran</Label>
                        <Select
                          value={storeConfig.transaction_id_mode || 'auto'}
                          onValueChange={(val) => setStoreConfig({...storeConfig, transaction_id_mode: val})}
                        >
                          <SelectTrigger className="rounded-xl border-border h-10 text-sm font-medium">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-border bg-card">
                            <SelectItem value="auto" className="text-xs font-medium">Otomatis</SelectItem>
                            <SelectItem value="manual" className="text-xs font-medium">Manual</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {storeConfig.transaction_id_mode !== 'manual' && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Prefix ID Transaksi</Label>
                          <Input
                            value={storeConfig.transaction_prefix || 'TRX'}
                            onChange={(e) => setStoreConfig({...storeConfig, transaction_prefix: e.target.value.toUpperCase()})}
                            className="rounded-xl border-border h-10 font-mono text-sm font-semibold"
                          />
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>

              <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
                <CardHeader className="bg-muted/30 px-4 py-3 border-b border-border">
                  <CardTitle className="text-sm flex items-center gap-2 text-foreground font-semibold">
                    <MessageSquare className="h-4 w-4" /> Footer Struk
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  {!storeConfig ? <Loader2 className="animate-spin h-5 w-5" /> : (
                    <textarea
                      value={storeConfig.footer_message}
                      onChange={(e) => setStoreConfig({...storeConfig, footer_message: e.target.value})}
                      className="w-full p-3 rounded-xl bg-background border border-border text-sm min-h-[110px] focus:outline-none focus:ring-1 focus:ring-zinc-400 text-foreground"
                    />
                  )}
                </CardContent>
              </Card>

              <div className="flex justify-end">
                <Button
                  onClick={() => configMutation.mutate(storeConfig)}
                  className="w-full sm:w-auto bg-zinc-900 hover:bg-zinc-800 text-white font-medium rounded-xl h-10 px-6 text-xs gap-2"
                  disabled={configMutation.isPending}
                >
                  {configMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Simpan
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Tab 2: Daftar Cabang/Outlet */}
        <TabsContent value="branches" className="mt-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-4">
            <h2 className="text-base font-semibold flex items-center gap-2"><Building2 className="h-4 w-4" /> Daftar Cabang</h2>
            <Dialog open={isAddOpen || !!editingBranch} onOpenChange={(open) => {
              if (!open) {
                setIsAddOpen(false);
                setEditingBranch(null);
                resetForm();
              }
            }}>
              <DialogTrigger asChild>
                <Button size="sm" onClick={() => setIsAddOpen(true)} className="w-full sm:w-auto bg-zinc-900 hover:bg-zinc-800 text-white font-medium rounded-lg h-9 px-3.5 text-xs">
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Tambah Cabang
                </Button>
              </DialogTrigger>
              <DialogContent className="w-[95vw] sm:max-w-[420px] bg-card border-border rounded-2xl p-0 overflow-hidden">
                <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
                  <DialogTitle className="text-base font-bold text-white">
                    {editingBranch ? 'Edit Cabang' : 'Tambah Cabang'}
                  </DialogTitle>
                </DialogHeader>
                <form onSubmit={(e) => { e.preventDefault(); branchMutation.mutate(formData); }} className="space-y-3.5 p-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="name" className="text-xs font-medium">Nama Cabang</Label>
                    <Input id="name" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} required className="border-border rounded-xl h-10 text-sm font-medium" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="address" className="text-xs font-medium">Alamat</Label>
                    <Input id="address" value={formData.address} onChange={(e) => setFormData({...formData, address: e.target.value})} required className="border-border rounded-xl h-10 text-sm" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className="text-xs font-medium">Telepon</Label>
                    <Input id="phone" value={formData.phone} onChange={(e) => setFormData({...formData, phone: e.target.value})} className="border-border rounded-xl h-10 text-sm" />
                  </div>
                  <DialogFooter className="pt-2">
                    <Button type="submit" className="w-full bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-10 text-xs font-medium" disabled={branchMutation.isPending}>
                      {branchMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Simpan'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {isLoadingBranches ? (
                Array(3).fill(0).map((_, i) => <div key={i} className="h-32 bg-muted animate-pulse rounded-xl" />)
            ) : branches.length === 0 ? (
                <div className="col-span-full py-10 text-center bg-card border border-dashed border-border rounded-xl">
                    <p className="text-muted-foreground text-xs">Belum ada cabang.</p>
                </div>
            ) : branches.map((branch: any) => (
              <div key={branch.id} className="relative bg-card border border-border p-4 rounded-xl group">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center"><Building2 className="h-4 w-4 text-foreground" /></div>
                    <h3 className="text-sm font-bold text-foreground">{branch.name}</h3>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg" onClick={() => {
                      setEditingBranch(branch);
                      setFormData({ name: branch.name, address: branch.address || '', phone: branch.phone || '' });
                    }}><Edit2 className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-red-600" onClick={() => {
                      if (confirm('Hapus cabang ini?')) deleteBranchSub.mutate(branch.id);
                    }}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
                <div className="space-y-1.5 text-xs text-muted-foreground">
                  <div className="flex items-start gap-2"><MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0" /><p className="line-clamp-2">{branch.address || '-'}</p></div>
                  <div className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 shrink-0" /><p>{branch.phone || '-'}</p></div>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
