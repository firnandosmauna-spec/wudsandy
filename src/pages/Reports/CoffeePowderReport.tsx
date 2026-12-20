import { useState, useMemo, useRef } from 'react';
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Loader2, 
  Search, 
  Calendar as CalendarIcon, 
  FileText, 
  ChevronDown,
  Eye,
  Printer,
  Table as TableIcon,
  Coffee,
  Package,
  TrendingUp,
  Plus,
  Pencil,
  Trash2,
  Save,
  Trash,
  AlertCircle
} from 'lucide-react';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger,
  DialogFooter
} from "@/components/ui/dialog";
import { format, startOfDay, endOfDay, subDays, startOfMonth, endOfMonth } from 'date-fns';
import { id } from 'date-fns/locale';
import { toast } from 'sonner';
import { Calendar } from "@/components/ui/calendar";
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { DateRange as DateRangeType } from "react-day-picker";
import * as XLSX from 'xlsx';
import { useReactToPrint } from 'react-to-print';

const COFFEE_POWDER_CATEGORY_ID = 'ccde4373-c563-4339-b0fe-efa2ef007129';

export default function CoffeePowderReport() {
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeType | undefined>({
    from: startOfDay(new Date()),
    to: endOfDay(new Date()),
  });
  const [rangePreset, setRangePreset] = useState<string>('today');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [newItem, setNewItem] = useState({
    product_id: '',
    quantity: 1,
    price: 0,
    date: format(new Date(), 'yyyy-MM-dd')
  });
  const printRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<any>(null);

  // Fetch Coffee Powder products for Add/Edit
  const { data: coffeeProducts = [] } = useQuery({
    queryKey: ['coffee_powder_products'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('products')
        .select('id, name, price')
        .eq('category_id', COFFEE_POWDER_CATEGORY_ID);
      if (error) throw error;
      return data;
    }
  });

  const { data: coffeeSales = [], isLoading } = useQuery({
    queryKey: ['coffee_powder_sales', dateRange],
    queryFn: async () => {
      let query = (supabase as any)
        .from('transaction_items')
        .select(`
          *,
          products!inner(name, category_id),
          transactions!inner(created_at, status)
        `)
        .eq('products.category_id', COFFEE_POWDER_CATEGORY_ID)
        .eq('transactions.status', 'completed')
        .order('transactions(created_at)', { ascending: false });

      if (dateRange?.from) {
        query = query.gte('transactions.created_at', startOfDay(dateRange.from).toISOString());
      }
      if (dateRange?.to) {
        query = query.lte('transactions.created_at', endOfDay(dateRange.to).toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (item: any) => {
        const product = coffeeProducts.find(p => p.id === item.product_id);
        if (!product) throw new Error('Produk tidak ditemukan');

        const { data: transaction, error: tranError } = await (supabase as any)
            .from('transactions')
            .insert({
                total_amount: (item.price || product.price) * item.quantity,
                status: 'completed',
                payment_method: 'Tunai',
                created_at: new Date(item.date).toISOString()
            })
            .select()
            .single();
        
        if (tranError) throw tranError;

        const { error: itemError } = await (supabase as any)
            .from('transaction_items')
            .insert({
                transaction_id: transaction.id,
                product_id: product.id,
                product_name: product.name,
                quantity: item.quantity,
                price: item.price || product.price
            });
        
        if (itemError) throw itemError;
        return transaction;
    },
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['coffee_powder_sales'] });
        toast.success('Penjualan bubuk kopi berhasil dicatat');
        setIsAddOpen(false);
        setNewItem({ product_id: '', quantity: 1, price: 0, date: format(new Date(), 'yyyy-MM-dd') });
    },
    onError: (e: any) => toast.error('Gagal mencatat: ' + e.message)
  });

  const updateMutation = useMutation({
    mutationFn: async (item: any) => {
        const { error: itemError } = await (supabase as any)
            .from('transaction_items')
            .update({
                quantity: item.quantity,
                price: item.price
            })
            .eq('id', item.id);
        
        if (itemError) throw itemError;

        const { error: tranError } = await (supabase as any)
            .from('transactions')
            .update({
                total_amount: item.price * item.quantity
            })
            .eq('id', item.transaction_id);
        
        if (tranError) throw tranError;
    },
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['coffee_powder_sales'] });
        toast.success('Data diperbarui');
        setIsEditOpen(false);
    },
    onError: (e: any) => toast.error('Gagal memperbarui: ' + e.message)
  });

  const deleteMutation = useMutation({
    mutationFn: async (item: any) => {
        const { error: itemError } = await (supabase as any)
            .from('transaction_items')
            .delete()
            .eq('id', item.id);
        
        if (itemError) throw itemError;

        const { error: tranError } = await (supabase as any)
            .from('transactions')
            .delete()
            .eq('id', item.transaction_id);
            
        if (tranError) throw tranError;
    },
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['coffee_powder_sales'] });
        toast.success('Data dihapus');
        setIsDeleteOpen(false);
    },
    onError: (e: any) => toast.error('Gagal menghapus: ' + e.message)
  });

  const handleAddSale = () => {
    if (!newItem.product_id || newItem.quantity <= 0) {
      toast.error('Data tidak valid');
      return;
    }
    createMutation.mutate(newItem);
  };

  const handleEditSale = () => {
    if (!editingItem || editingItem.quantity <= 0) return;
    updateMutation.mutate(editingItem);
  };

  const openDeleteDialog = (item: any) => {
    setItemToDelete(item);
    setIsDeleteOpen(true);
  };

  const filteredItems = useMemo(() => {
    return coffeeSales.filter((item: any) => 
      (item.product_name || item.products?.name || '').toLowerCase().includes(search.toLowerCase()) ||
      item.transaction_id.toLowerCase().includes(search.toLowerCase())
    );
  }, [coffeeSales, search]);

  const totalQty = useMemo(() => {
    return filteredItems.reduce((sum: number, item: any) => sum + item.quantity, 0);
  }, [filteredItems]);

  const totalRevenue = useMemo(() => {
    return filteredItems.reduce((sum: number, item: any) => sum + (item.quantity * item.price), 0);
  }, [filteredItems]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Laporan_Bubuk_Kopi_${format(new Date(), 'yyyyMMdd')}`,
  });

  const handleExportExcel = () => {
    if (!filteredItems || filteredItems.length === 0) {
      toast.error('Tidak ada data untuk diekspor');
      return;
    }

    try {
      const data = filteredItems.map((item: any) => ({
        'Tanggal': format(new Date(item.transactions.created_at), 'dd/MM/yyyy HH:mm'),
        'Nama Produk': item.product_name || item.products?.name || 'Produk',
        'Qty': item.quantity,
        'Harga Satuan': item.price,
        'Subtotal': item.quantity * item.price,
        'ID Transaksi': item.transaction_id.substring(0, 8).toUpperCase()
      }));

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Laporan Bubuk Kopi");

      // Auto-size columns robustly
      if (data.length > 0) {
        const keys = Object.keys(data[0]);
        const maxWidths = keys.map(key => {
          let maxLen = key.length;
          for (const row of data) {
            const val = row[key as keyof typeof row];
            const len = val ? val.toString().length : 0;
            if (len > maxLen) maxLen = len;
          }
          return { wch: maxLen + 2 };
        });
        ws['!cols'] = maxWidths;
      }

      XLSX.writeFile(wb, `Laporan_Bubuk_Kopi_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`);
      toast.success('Laporan Excel berhasil diunduh');
    } catch (error) {
      console.error('Export Excel Error:', error);
      toast.error('Gagal mengekspor data ke Excel');
    }
  };

  const handlePresetChange = (preset: string) => {
    setRangePreset(preset);
    const today = new Date();
    switch (preset) {
      case 'today':
        setDateRange({ from: today, to: today });
        break;
      case 'last7days':
        setDateRange({ from: subDays(today, 7), to: today });
        break;
      case 'last30days':
        setDateRange({ from: subDays(today, 30), to: today });
        break;
      case 'yesterday':
        setDateRange({ from: subDays(today, 1), to: subDays(today, 1) });
        break;
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Laporan Bubuk</h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg h-9 px-3.5 text-xs font-medium">
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Tambah
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md rounded-2xl border-border bg-card p-0 overflow-hidden">
                <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
                  <DialogTitle className="text-base font-bold text-white">Catat Penjualan Bubuk</DialogTitle>
                </DialogHeader>
                <div className="p-4 space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Produk</Label>
                    <Select onValueChange={(val) => {
                        const product = coffeeProducts.find((p: any) => p.id === val);
                        if (product) {
                            setNewItem({...newItem, product_id: product.id, product_name: product.name, price: product.price});
                        }
                    }}>
                      <SelectTrigger className="w-full rounded-xl h-10 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-border bg-card">
                        {coffeeProducts.map((p: any) => (
                            <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Harga Satuan</Label>
                        <Input type="number" value={newItem.price} onChange={(e) => setNewItem({...newItem, price: parseInt(e.target.value) || 0})} className="rounded-xl h-10 text-sm" />
                    </div>
                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Qty (Pack)</Label>
                        <Input type="number" value={newItem.quantity} onChange={(e) => setNewItem({...newItem, quantity: parseInt(e.target.value) || 0})} className="rounded-xl h-10 text-sm" />
                    </div>
                  </div>
                </div>
                <DialogFooter className="px-4 py-3 border-t border-border">
                  <Button className="w-full bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-10 text-xs font-medium" onClick={handleAddSale} disabled={createMutation.isPending}>
                    {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                    Simpan
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Button variant="outline" size="sm" className="rounded-lg border-border bg-card font-medium text-xs h-9 px-3" onClick={() => setIsPreviewOpen(true)}>
              <Eye className="mr-1.5 h-3.5 w-3.5" /> Preview
            </Button>
            <Button variant="outline" size="sm" className="rounded-lg border-border bg-card font-medium text-xs h-9 px-3" onClick={handleExportExcel}>
              <TableIcon className="mr-1.5 h-3.5 w-3.5" /> Excel
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg border-border bg-card font-medium text-xs h-9 px-3"
              onClick={() => handlePrint()}
            >
              <FileText className="mr-1.5 h-3.5 w-3.5" /> PDF
            </Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-card p-1.5 rounded-xl border border-border">
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: 'today', label: 'Hari Ini' },
              { id: 'yesterday', label: 'Kemarin' },
              { id: 'last7days', label: '7 Hari' },
              { id: 'last30days', label: '30 Hari' },
            ].map((p) => (
              <Button
                key={p.id}
                variant="ghost"
                size="sm"
                onClick={() => handlePresetChange(p.id)}
                className={cn(
                  "rounded-lg h-8 font-medium px-2.5 text-xs transition-colors",
                  rangePreset === p.id ? "bg-zinc-900 text-white hover:bg-zinc-800 hover:text-white" : "text-muted-foreground hover:bg-muted"
                )}
              >
                {p.label}
              </Button>
            ))}
          </div>

          <div className="hidden sm:block h-5 w-px bg-border" />

          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex items-center gap-1.5 px-2 py-1 bg-muted/40 rounded-lg border border-border/60">
              <Label className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">Dari</Label>
              <Input
                type="date"
                className="h-6 w-full bg-transparent border-none font-medium text-xs p-0 focus-visible:ring-0"
                value={dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : ''}
                onChange={(e) => {
                  const newDate = e.target.value ? new Date(e.target.value) : undefined;
                  setDateRange(prev => ({ ...prev, from: newDate }));
                  setRangePreset('custom');
                }}
              />
            </div>
            <div className="flex items-center gap-1.5 px-2 py-1 bg-muted/40 rounded-lg border border-border/60">
              <Label className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">Sampai</Label>
              <Input
                type="date"
                className="h-6 w-full bg-transparent border-none font-medium text-xs p-0 focus-visible:ring-0"
                value={dateRange?.to ? format(dateRange.to, 'yyyy-MM-dd') : ''}
                onChange={(e) => {
                  const newDate = e.target.value ? new Date(e.target.value) : undefined;
                  setDateRange(prev => ({ ...prev, to: newDate }));
                  setRangePreset('custom');
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-card border border-border p-4 rounded-xl">
          <p className="text-[11px] font-medium text-muted-foreground">Unit Terjual</p>
          <p className="text-xl font-bold text-foreground tabular-nums mt-0.5">{totalQty.toLocaleString('id-ID')} <span className="text-xs font-medium text-muted-foreground">Pack</span></p>
        </div>
        <div className="bg-zinc-900 text-white p-4 rounded-xl">
          <p className="text-[11px] font-medium text-zinc-400">Total Omzet Bubuk</p>
          <p className="text-xl font-bold tabular-nums mt-0.5">Rp {totalRevenue.toLocaleString('id-ID')}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          aria-label="Cari bubuk kopi"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 bg-card border-border rounded-xl h-10 text-sm"
        />
      </div>

      <div className="responsive-table-container rounded-xl border border-border bg-card overflow-hidden">
        <Table className="min-w-[680px]">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="text-xs font-medium">Waktu</TableHead>
              <TableHead className="text-xs font-medium">Produk</TableHead>
              <TableHead className="text-xs font-medium text-center">Qty</TableHead>
              <TableHead className="text-xs font-medium text-right">Harga</TableHead>
              <TableHead className="text-xs font-medium text-right">Subtotal</TableHead>
              <TableHead className="text-xs font-medium text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : filteredItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                  Tidak ada penjualan bubuk kopi.
                </TableCell>
              </TableRow>
            ) : (
              filteredItems.map((item: any) => (
                <TableRow key={item.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="py-2.5 whitespace-nowrap">
                    <div className="text-xs font-medium text-foreground tabular-nums">
                      {format(new Date(item.transactions.created_at), 'dd/MM/yyyy HH:mm')}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-mono">
                      {item.transaction_id.substring(0, 8).toUpperCase()}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-medium text-foreground py-2.5">{item.product_name || item.products?.name || 'Produk'}</TableCell>
                  <TableCell className="text-center text-xs font-medium text-foreground tabular-nums py-2.5">{item.quantity}</TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground tabular-nums py-2.5">Rp {item.price.toLocaleString('id-ID')}</TableCell>
                  <TableCell className="text-right font-semibold text-xs text-foreground tabular-nums py-2.5">Rp {(item.quantity * item.price).toLocaleString('id-ID')}</TableCell>
                  <TableCell className="text-right py-2.5">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setEditingItem(item);
                          setIsEditOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-red-600"
                        onClick={() => openDeleteDialog(item)}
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

      {/* Edit Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border-border bg-card p-0 overflow-hidden">
          <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
            <DialogTitle className="text-base font-bold text-white">Edit Penjualan Bubuk</DialogTitle>
          </DialogHeader>
          {editingItem && (
            <div className="p-4 space-y-3.5">
              <div className="bg-muted/40 px-3 py-2.5 rounded-xl border border-border">
                <p className="text-[11px] font-medium text-muted-foreground">Produk</p>
                <p className="text-xs font-semibold text-foreground mt-0.5">{editingItem.product_name || editingItem.products?.name || 'Produk'}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Qty (Pack)</Label>
                  <Input
                    type="number"
                    className="rounded-xl border-border h-10 text-sm"
                    value={editingItem.quantity}
                    onChange={(e) => setEditingItem({ ...editingItem, quantity: parseInt(e.target.value) || 0 })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Harga (Rp)</Label>
                  <Input
                    type="number"
                    className="rounded-xl border-border h-10 text-sm"
                    value={editingItem.price}
                    onChange={(e) => setEditingItem({ ...editingItem, price: parseInt(e.target.value) || 0 })}
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="px-4 py-3 border-t border-border">
            <Button className="w-full bg-zinc-900 hover:bg-zinc-800 text-white h-10 rounded-xl text-xs font-medium" onClick={handleEditSale} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Alert */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent className="rounded-2xl border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold">Hapus Catatan?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              Data <span className="font-semibold text-foreground">{itemToDelete?.products?.name}</span> akan dihapus permanen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl h-9 text-xs">Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => itemToDelete && deleteMutation.mutate(itemToDelete)}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl h-9 text-xs font-medium"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Report Preview Dialog */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:rounded-2xl border-border bg-card p-0">
          <DialogHeader className="px-5 py-3.5 bg-zinc-900 text-white border-b border-zinc-800 sticky top-0 z-10">
            <DialogTitle className="flex justify-between items-center pr-6">
              <span className="flex items-center gap-2 font-bold text-sm"><Eye className="h-4 w-4 text-zinc-400" /> Pratinjau Laporan Bubuk</span>
              <Button onClick={() => handlePrint()} size="sm" className="bg-white text-zinc-900 hover:bg-zinc-200 rounded-lg h-8 px-4 text-xs font-semibold">
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Cetak
              </Button>
            </DialogTitle>
          </DialogHeader>
          <div className="p-12 bg-white text-black">
            <div className="text-center space-y-3 mb-10 pb-8 border-b-4 border-double border-gray-900">
               <h2 className="text-3xl font-black uppercase tracking-tighter">Laporan Penjualan Bubuk Kopi</h2>
               <div className="flex justify-center gap-4 text-xs font-bold text-gray-500 uppercase tracking-widest">
                  <span>Mulai: {dateRange?.from ? format(dateRange.from, 'dd/MM/yyyy') : '-'}</span>
                  <span>Sampai: {dateRange?.to ? format(dateRange.to, 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}</span>
               </div>
            </div>

            <div className="grid grid-cols-2 gap-8 mb-10">
                <div className="p-6 bg-gray-50 border-2 border-gray-100 rounded-3xl">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Volume Penjualan</p>
                    <p className="text-2xl font-black">{totalQty} Pack / Unit</p>
                </div>
                <div className="text-right p-6 bg-gray-50 border-2 border-gray-100 rounded-3xl">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Nilai Penjualan</p>
                    <p className="text-2xl font-black text-emerald-600">Rp {totalRevenue.toLocaleString('id-ID')}</p>
                </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b-2 border-gray-900 text-left font-black uppercase tracking-widest">
                  <th className="py-4">Waktu</th>
                  <th className="py-4">Produk</th>
                  <th className="py-4 text-center">Qty</th>
                  <th className="py-4 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="font-bold text-gray-800">
                {filteredItems.map((item: any) => (
                   <tr key={item.id} className="border-b border-gray-100">
                      <td className="py-4">{format(new Date(item.transactions.created_at), 'dd/MM/yy HH:mm')}</td>
                      <td className="py-4 uppercase">{item.product_name || item.products?.name || 'Produk'}</td>
                      <td className="py-4 text-center">{item.quantity}</td>
                      <td className="py-4 text-right">Rp {(item.quantity * item.price).toLocaleString('id-ID')}</td>
                   </tr>
                ))}
              </tbody>
              <tfoot>
                 <tr className="border-t-2 border-gray-900 bg-gray-50">
                    <td colSpan={3} className="py-6 text-right font-black uppercase tracking-widest">Grand Total Bubuk Kopi</td>
                    <td className="py-6 text-right font-black text-lg">Rp {totalRevenue.toLocaleString('id-ID')}</td>
                 </tr>
              </tfoot>
            </table>
          </div>
        </DialogContent>
      </Dialog>
      <div style={{ position: 'absolute', left: '-10000px', top: 0 }}>
        <div className="p-12 bg-white text-black min-h-[1000px]" ref={printRef}>
          <div className="text-center space-y-3 mb-10 pb-8 border-b-4 border-double border-gray-900">
             <h2 className="text-3xl font-black uppercase tracking-tighter">Laporan Penjualan Bubuk Kopi</h2>
             <div className="flex justify-center gap-4 text-xs font-bold text-gray-500 uppercase tracking-widest">
                <span>Mulai: {dateRange?.from ? format(dateRange.from, 'dd/MM/yyyy') : '-'}</span>
                <span>Sampai: {dateRange?.to ? format(dateRange.to, 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}</span>
             </div>
          </div>

          <div className="grid grid-cols-2 gap-8 mb-10">
              <div className="p-6 bg-gray-50 border-2 border-gray-100 rounded-3xl">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Volume Penjualan</p>
                  <p className="text-2xl font-black">{totalQty} Pack / Unit</p>
              </div>
              <div className="p-6 bg-gray-50 border-2 border-gray-100 rounded-3xl text-right">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Nilai Penjualan</p>
                  <p className="text-2xl font-black text-emerald-600">Rp {totalRevenue.toLocaleString('id-ID')}</p>
              </div>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b-2 border-gray-900 text-left font-black uppercase tracking-widest">
                <th className="py-4">Waktu</th>
                <th className="py-4">Produk</th>
                <th className="py-4 text-center">Qty</th>
                <th className="py-4 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="font-bold text-gray-800">
              {filteredItems.map((item: any) => (
                 <tr key={item.id} className="border-b border-gray-100">
                    <td className="py-4">{format(new Date(item.transactions.created_at), 'dd/MM/yy HH:mm')}</td>
                    <td className="py-4 uppercase">{item.product_name || item.products?.name || 'Produk'}</td>
                    <td className="py-4 text-center">{item.quantity}</td>
                    <td className="py-4 text-right">Rp {(item.quantity * item.price).toLocaleString('id-ID')}</td>
                 </tr>
              ))}
            </tbody>
            <tfoot>
               <tr className="border-t-2 border-gray-900 bg-gray-50">
                  <td colSpan={3} className="py-6 text-right font-black uppercase tracking-widest">Grand Total Bubuk Kopi</td>
                  <td className="py-6 text-right font-black text-lg">Rp {totalRevenue.toLocaleString('id-ID')}</td>
               </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
