import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { 
  Card, 
  CardContent, 
  CardHeader, 
  CardTitle 
} from "@/components/ui/card";
import { 
  Settings, 
  Printer, 
  CreditCard, 
  Layout, 
  Save, 
  Loader2
} from 'lucide-react';
import { toast } from 'sonner';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<any>(null);

  // Fetch Current Settings
  const { data: config, isLoading } = useQuery({
    queryKey: ['store_config_global'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('store_configs')
        .select('*')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      
      if (error) {
          console.error("Fetch store_config error:", error);
          throw error;
      }
      
      return data || { 
          auto_print: false,
          enable_qris: true,
          enable_transfer: true,
          show_table_number: true,
          show_customer_name: true,
          paper_size: '58mm',
          settings: { showTable: true, showRecall: true, showGuest: true, showManual: true }
      };
    }
  });

  useEffect(() => {
    if (config && !formData) {
      setFormData(config);
    }
  }, [config, formData]);

  // Update Mutation
  const mutation = useMutation({
    mutationFn: async (newData: any) => {
      const { created_at, updated_at, ...cleanData } = newData;
      if (cleanData.branch_id === "") cleanData.branch_id = null;
      
      const { data, error } = await (supabase as any)
        .from('store_configs')
        .upsert(cleanData, { onConflict: 'id' })
        .select()
        .single();
        
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['store_config_global'], data);
      setFormData(data);
      toast.success('Konfigurasi sistem berhasil disimpan');
    },
    onError: (error: any) => {
      console.error("Save system config error:", error);
      toast.error('Gagal menyimpan konfigurasi', { description: error.message });
    }
  });

  if (isLoading || !formData) {
    return <div className="flex h-96 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  const handleToggle = (key: string) => {
    setFormData((prev: any) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = () => {
    mutation.mutate(formData);
  };

  return (
    <div className="w-full space-y-4 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Pengaturan Sistem</h1>
        <Button onClick={handleSave} size="sm" className="bg-zinc-900 hover:bg-black text-white font-medium rounded-lg h-9 px-4 text-xs w-fit" disabled={mutation.isPending}>
          {mutation.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
          Simpan
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
            <CardHeader className="border-b border-border px-4 py-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <Printer className="h-4 w-4 text-muted-foreground" /> Printer & Struk
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Ukuran Kertas</Label>
                <select 
                  value={formData.paper_size}
                  onChange={(e) => setFormData({...formData, paper_size: e.target.value})}
                  className="w-full h-9 px-3 rounded-lg bg-background border border-border text-xs text-foreground font-medium"
                >
                  <option value="58mm">58mm (Thermal Standar)</option>
                  <option value="80mm">80mm (Thermal Lebar)</option>
                </select>
              </div>
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-muted/30 border border-border">
                <Label className="text-xs text-foreground font-medium">Auto Cetak Struk</Label>
                <Switch checked={formData.auto_print} onCheckedChange={() => handleToggle('auto_print')} className="data-[state=checked]:bg-zinc-900" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
            <CardHeader className="border-b border-border px-4 py-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <CreditCard className="h-4 w-4 text-muted-foreground" /> Metode Pembayaran
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-muted/30 border border-border">
                <Label className="text-xs text-foreground font-medium">QRIS</Label>
                <Switch checked={formData.enable_qris} onCheckedChange={() => handleToggle('enable_qris')} className="data-[state=checked]:bg-zinc-900" />
              </div>
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-muted/30 border border-border">
                <Label className="text-xs text-foreground font-medium">Transfer Bank</Label>
                <Switch checked={formData.enable_transfer} onCheckedChange={() => handleToggle('enable_transfer')} className="data-[state=checked]:bg-zinc-900" />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
            <CardHeader className="border-b border-border px-4 py-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <Layout className="h-4 w-4 text-muted-foreground" /> Tampilan Kasir
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5">
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-muted/30 border border-border">
                <Label className="text-xs text-foreground font-medium">Input Nomor Meja</Label>
                <Switch checked={formData.show_table_number} onCheckedChange={() => handleToggle('show_table_number')} className="data-[state=checked]:bg-zinc-900" />
              </div>
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-muted/30 border border-border">
                <Label className="text-xs text-foreground font-medium">Input Nama Pelanggan</Label>
                <Switch checked={formData.show_customer_name} onCheckedChange={() => handleToggle('show_customer_name')} className="data-[state=checked]:bg-zinc-900" />
              </div>
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-muted/30 border border-border">
                <Label className="text-xs text-foreground font-medium">Nama Kasir di Struk</Label>
                <Switch checked={formData.show_cashier_name} onCheckedChange={() => handleToggle('show_cashier_name')} className="data-[state=checked]:bg-zinc-900" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-card rounded-xl overflow-hidden shadow-none">
            <CardHeader className="border-b border-border px-4 py-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <Settings className="h-4 w-4 text-muted-foreground" /> ID Transaksi
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Mode ID</Label>
                <select 
                  value={formData.transaction_id_mode || 'auto'}
                  onChange={(e) => setFormData({...formData, transaction_id_mode: e.target.value})}
                  className="w-full h-9 px-3 rounded-lg bg-background border border-border text-xs text-foreground font-medium"
                >
                  <option value="auto">Otomatis</option>
                  <option value="manual">Manual</option>
                </select>
              </div>
              
              {formData.transaction_id_mode !== 'manual' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Prefix ID</Label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input 
                      type="text"
                      value={formData.transaction_prefix || ''}
                      onChange={(e) => setFormData({...formData, transaction_prefix: e.target.value.toUpperCase()})}
                      className="flex-1 h-9 px-3 rounded-lg bg-background border border-border text-xs font-semibold text-foreground"
                    />
                    <div className="h-9 px-3 flex items-center rounded-lg bg-muted/40 border border-border text-xs font-mono text-muted-foreground">
                      {formData.transaction_prefix || 'TRX'}-...
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
