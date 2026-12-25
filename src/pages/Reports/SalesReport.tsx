import { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { 
  Loader2, 
  Search, 
  Calendar as CalendarIcon, 
  FileText, 
  Download,
  Filter,
  ChevronDown,
  User,
  Eye,
  Printer,
  Table as TableIcon,
  ShoppingCart,
  Banknote,
  CreditCard
} from 'lucide-react';
import { format, startOfDay, endOfDay, subDays, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  Trash2, 
  Edit, 
  PlusCircle, 
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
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
import { Label } from "@/components/ui/label";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger,
  DialogFooter
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { DateRange as DateRangeType } from "react-day-picker";
import { useProfiles } from '@/hooks/useProfiles';
import * as XLSX from 'xlsx';
import { useReactToPrint } from 'react-to-print';

export default function SalesReport() {
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeType | undefined>({
    from: startOfDay(new Date()),
    to: endOfDay(new Date()),
  });
  const [rangePreset, setRangePreset] = useState<string>('today');
  const [cashierId, setCashierId] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [selectedTransaction, setSelectedTransaction] = useState<any>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [showManualOnly, setShowManualOnly] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [transactionToEdit, setTransactionToEdit] = useState<any>(null);
  const [transactionToDelete, setTransactionToDelete] = useState<any>(null);
  const [formData, setFormData] = useState({
    total_amount: '',
    payment_method: 'Tunai',
    created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm")
  });
  const printRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const { data: profiles = [] } = useProfiles();

  const { data: productList = [] } = useQuery({
    queryKey: ['products_filter_list'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('products')
        .select('id, name')
        .order('name');
      if (error) return [];
      return data || [];
    },
  });

  // Fetch Transactions
  const { data: transactions = [], isLoading, error: queryError } = useQuery({
    queryKey: ['transactions_report', dateRange, cashierId],
    queryFn: async () => {
      let allData: any[] = [];
      let fromRow = 0;
      const batchSize = 1000;
      
      while (true) {
        let query = (supabase as any)
          .from('transactions')
          .select('id, created_at, receipt_number, payment_method, total_amount, user_id, profiles(full_name), transaction_items(quantity, price, product_name, product_id, products(category_id))')
          .order('created_at', { ascending: false })
          .range(fromRow, fromRow + batchSize - 1);

        if (cashierId !== 'all') {
          query = query.eq('user_id', cashierId);
        }

        if (dateRange?.from) {
          query = query.gte('created_at', startOfDay(dateRange.from).toISOString());
        }
        if (dateRange?.to) {
          query = query.lte('created_at', endOfDay(dateRange.to).toISOString());
        }

        const { data, error } = await query;
        if (error) throw error;
        if (!data || data.length === 0) break;
        
        allData = allData.concat(data);
        if (data.length < batchSize) break;
        fromRow += batchSize;
      }
      return allData;
    },
    retry: 1
  });

  // Fetch Transaction Items
  const { data: transactionItems = [], isLoading: isLoadingItems } = useQuery({
    queryKey: ['transaction_items_report', selectedTransaction?.id],
    enabled: !!selectedTransaction,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('transaction_items')
        .select('*, products(name)')
        .eq('transaction_id', selectedTransaction.id);
      if (error) throw error;
      return data;
    }
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (newData: any) => {
      const { data, error } = await (supabase as any)
        .from('transactions')
        .insert([{
          ...newData,
          total_amount: Number(newData.total_amount),
          user_id: (await supabase.auth.getUser()).data.user?.id
        }])
        .select();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions_report'] });
      toast.success('Transaksi berhasil ditambahkan');
      setIsAddOpen(false);
    },
    onError: (error: any) => {
      toast.error('Gagal menambah transaksi: ' + error.message);
    }
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...updateData }: any) => {
      const { data, error } = await (supabase as any)
        .from('transactions')
        .update({
          ...updateData,
          total_amount: Number(updateData.total_amount)
        })
        .eq('id', id)
        .select();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions_report'] });
      toast.success('Transaksi berhasil diperbarui');
      setIsEditOpen(false);
    },
    onError: (error: any) => {
      toast.error('Gagal memperbarui transaksi: ' + error.message);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from('transactions')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions_report'] });
      toast.success('Transaksi berhasil dihapus');
      setIsDeleteOpen(false);
    },
    onError: (error: any) => {
      toast.error('Gagal menghapus transaksi: ' + error.message);
    }
  });

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate(formData);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (transactionToEdit) {
      updateMutation.mutate({
        id: transactionToEdit.id,
        total_amount: formData.total_amount,
        payment_method: formData.payment_method,
        created_at: formData.created_at
      });
    }
  };

  const openEditDialog = (t: any) => {
    setTransactionToEdit(t);
    setFormData({
      total_amount: t.total_amount.toString(),
      payment_method: t.payment_method,
      created_at: format(new Date(t.created_at), "yyyy-MM-dd'T'HH:mm")
    });
    setIsEditOpen(true);
  };

  const openAddDialog = () => {
    setFormData({
      total_amount: '',
      payment_method: 'Tunai',
      created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm")
    });
    setIsAddOpen(true);
  };

  const COFFEE_POWDER_CATEGORY_ID = 'ccde4373-c563-4339-b0fe-efa2ef007129';

  const processedTransactions = useMemo(() => {
    return transactions.map(t => {
      const bubukKopiTotal = (t.transaction_items || [])
        .filter((item: any) => item.products?.category_id === COFFEE_POWDER_CATEGORY_ID)
        .reduce((sum: number, item: any) => sum + (item.price * item.quantity), 0);

      return {
        ...t,
        adjustedTotal: Number(t.total_amount) - bubukKopiTotal
      };
    }).filter(t => t.adjustedTotal > 0);
  }, [transactions]);

  const [page, setPage] = useState(1);
  const ITEMS_PER_PAGE = 50;

  const filteredTransactions = useMemo(() => {
    return processedTransactions
      .filter(t => {
        const matchesSearch = t.id.toLowerCase().includes(search.toLowerCase()) ||
                              (t.receipt_number && t.receipt_number.toLowerCase().includes(search.toLowerCase())) ||
                              (t.payment_method || '').toLowerCase().includes(search.toLowerCase());

        const method = (t.payment_method || 'Tunai').toLowerCase().trim();
        const isTunai = method === 'tunai' || method === 'cash';
        const matchesPayment = paymentFilter === 'all' ||
                              (paymentFilter === 'tunai' && isTunai) ||
                              (paymentFilter === 'nontunai' && !isTunai);

        const hasManualItems = (t.transaction_items || []).some((item: any) => !item.product_id);
        const matchesManualFilter = !showManualOnly || hasManualItems;

        const matchesProduct = productFilter === 'all' ||
          (t.transaction_items || []).some((item: any) => item.product_id === productFilter);

        return matchesSearch && matchesPayment && matchesManualFilter && matchesProduct;
      })
      .map(t => {
        if (productFilter === 'all') return t;
        const singleItems = (t.transaction_items || []).filter((item: any) => item.product_id === productFilter);
        const singleTotal = singleItems.reduce((sum: number, item: any) => sum + ((Number(item.price) || 0) * (Number(item.quantity) || 0)), 0);
        return {
          ...t,
          transaction_items: singleItems,
          adjustedTotal: singleTotal,
        };
      });
  }, [processedTransactions, search, paymentFilter, showManualOnly, productFilter]);

  // Reset page when filters change (separate from useMemo to avoid re-render loop)
  useEffect(() => {
    setPage(1);
  }, [search, paymentFilter, showManualOnly, productFilter]);

  const totalSales = useMemo(() => {
    return filteredTransactions.reduce((sum, t) => sum + (Number(t.adjustedTotal) || 0), 0);
  }, [filteredTransactions]);

  const totalTunai = useMemo(() => {
    return filteredTransactions
      .filter(t => {
        const method = (t.payment_method || 'Tunai').toLowerCase().trim();
        return method === 'tunai' || method === 'cash';
      })
      .reduce((sum, t) => sum + (Number(t.adjustedTotal) || 0), 0);
  }, [filteredTransactions]);

  const totalNonTunai = useMemo(() => {
    return filteredTransactions
      .filter(t => {
        const method = (t.payment_method || 'Tunai').toLowerCase().trim();
        return method !== 'tunai' && method !== 'cash';
      })
      .reduce((sum, t) => sum + (Number(t.adjustedTotal) || 0), 0);
  }, [filteredTransactions]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Laporan_Penjualan_${format(new Date(), 'yyyyMMdd')}`,
  });

  const getCashierName = (transaction: any) => {
    if (transaction.profiles?.full_name) return transaction.profiles.full_name;
    const profile = profiles.find(p => p.id === transaction.user_id);
    return profile?.full_name || 'System';
  };

  const [isExporting, setIsExporting] = useState(false);

  const handleExportExcel = async () => {
    if (!dateRange?.from || !dateRange?.to) {
      toast.error('Pilih rentang tanggal terlebih dahulu');
      return;
    }

    setIsExporting(true);
    toast.loading('Mengambil semua data penjualan...', { id: 'export' });

    try {
      // Fetch ALL transactions for the date range directly (no limit)
      let allData: any[] = [];
      let from = 0;
      const batchSize = 1000;
      const startDate = startOfDay(dateRange.from).toISOString();
      const endDate = endOfDay(dateRange.to).toISOString();

      while (true) {
        let query = (supabase as any)
          .from('transactions')
          .select('id, created_at, receipt_number, payment_method, total_amount, user_id, profiles(full_name), transaction_items(quantity, price, product_name, product_id)')
          .gte('created_at', startDate)
          .lte('created_at', endDate)
          .order('created_at', { ascending: true })
          .range(from, from + batchSize - 1);

        if (cashierId !== 'all') {
          query = query.eq('user_id', cashierId);
        }

        const { data, error } = await query;
        if (error) throw error;
        if (!data || data.length === 0) break;
        allData = allData.concat(data);
        if (data.length < batchSize) break;
        from += batchSize;
      }

      if (allData.length === 0) {
        toast.error('Tidak ada data untuk diekspor', { id: 'export' });
        setIsExporting(false);
        return;
      }

      // Apply UI filters to Excel data
      const filteredExcelData = allData.filter(t => {
        const matchesSearch = t.id.toLowerCase().includes(search.toLowerCase()) ||
                              (t.receipt_number && t.receipt_number.toLowerCase().includes(search.toLowerCase())) ||
                              (t.payment_method || '').toLowerCase().includes(search.toLowerCase());
        
        const method = (t.payment_method || 'Tunai').toLowerCase().trim();
        const isTunai = method === 'tunai' || method === 'cash';
        const matchesPayment = paymentFilter === 'all' || 
                              (paymentFilter === 'tunai' && isTunai) ||
                              (paymentFilter === 'nontunai' && !isTunai);
        
        const hasManualItems = (t.transaction_items || []).some((item: any) => !item.product_id);
        const matchesManualFilter = !showManualOnly || hasManualItems;

        const matchesProduct = productFilter === 'all' ||
          (t.transaction_items || []).some((item: any) => item.product_id === productFilter);

        return matchesSearch && matchesPayment && matchesManualFilter && matchesProduct;
      });

      if (filteredExcelData.length === 0) {
        toast.error('Tidak ada data untuk diekspor (sesuai filter aktif)', { id: 'export' });
        setIsExporting(false);
        return;
      }

      // Group transactions by date — only Tanggal and Total
      const COFFEE_POWDER_CATEGORY_ID = 'ccde4373-c563-4339-b0fe-efa2ef007129';
      
      const groupedData = filteredExcelData.reduce((acc: Record<string, number>, t: any) => {
        let adjustedTotal = 0;
        if (productFilter !== 'all') {
          adjustedTotal = (t.transaction_items || [])
            .filter((item: any) => item.product_id === productFilter)
            .reduce((sum: number, item: any) => sum + ((Number(item.price) || 0) * (Number(item.quantity) || 0)), 0);
        } else {
          const bubukKopiTotal = (t.transaction_items || [])
            .filter((item: any) => item.products?.category_id === COFFEE_POWDER_CATEGORY_ID)
            .reduce((sum: number, item: any) => sum + (item.price * item.quantity), 0);
          adjustedTotal = Number(t.total_amount) - bubukKopiTotal;
        }

        if (adjustedTotal > 0) {
          const dateStr = format(new Date(t.created_at), 'dd/MM/yyyy');
          if (!acc[dateStr]) {
            acc[dateStr] = 0;
          }
          acc[dateStr] += adjustedTotal;
        }
        return acc;
      }, {});

      const excelData = Object.entries(groupedData).map(([date, total]) => ({
        'Tanggal': date,
        'Total (Rp)': total
      }));

      const ws = XLSX.utils.json_to_sheet(excelData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Laporan Penjualan");

      // Auto-size columns
      if (excelData.length > 0) {
        const keys = Object.keys(excelData[0]);
        const maxWidths = keys.map(key => {
          let maxLen = key.length;
          for (const row of excelData) {
            const val = row[key as keyof typeof row];
            const len = val ? val.toString().length : 0;
            if (len > maxLen) maxLen = len;
          }
          return { wch: Math.min(maxLen + 2, 50) };
        });
        ws['!cols'] = maxWidths;
      }

      const fromStr = format(dateRange.from, 'ddMMyyyy');
      const toStr = format(dateRange.to, 'ddMMyyyy');
      XLSX.writeFile(wb, `Laporan_Penjualan_${fromStr}_${toStr}.xlsx`);
      toast.success(`Berhasil export ${allData.length} transaksi ke Excel!`, { id: 'export' });
    } catch (error) {
      console.error('Export Excel Error:', error);
      toast.error('Gagal mengekspor data ke Excel', { id: 'export' });
    } finally {
      setIsExporting(false);
    }
  };

  const handlePresetChange = (preset: string) => {
    setRangePreset(preset);
    const today = new Date();
    switch (preset) {
      case 'today':
        setDateRange({ from: today, to: today });
        break;
      case 'yesterday':
        const yesterday = subDays(today, 1);
        setDateRange({ from: yesterday, to: yesterday });
        break;
      case 'last7days':
        setDateRange({ from: subDays(today, 7), to: today });
        break;
      case 'last30days':
        setDateRange({ from: subDays(today, 30), to: today });
        break;
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Laporan Penjualan</h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg border-border bg-card font-medium text-xs h-9 px-3"
              onClick={() => setIsPreviewOpen(true)}
              disabled={isLoading || filteredTransactions.length === 0}
            >
              <Eye className="mr-1.5 h-3.5 w-3.5" /> Preview
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg border-border bg-card font-medium text-xs h-9 px-3"
              onClick={handleExportExcel}
              disabled={isLoading || isExporting}
            >
              {isExporting ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <TableIcon className="mr-1.5 h-3.5 w-3.5" />
              )}
              {isExporting ? 'Mengambil...' : 'Excel'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg border-border bg-card font-medium text-xs h-9 px-3"
              onClick={() => handlePrint()}
              disabled={isLoading || filteredTransactions.length === 0}
            >
              <FileText className="mr-1.5 h-3.5 w-3.5" /> PDF
            </Button>
            <Button
              size="sm"
              className="bg-zinc-900 text-white hover:bg-zinc-800 rounded-lg h-9 px-3.5 text-xs font-medium"
              onClick={openAddDialog}
            >
              <PlusCircle className="mr-1.5 h-3.5 w-3.5" /> Tambah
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
                  let newDate = undefined;
                  if (e.target.value) {
                    const [year, month, day] = e.target.value.split('-');
                    newDate = new Date(Number(year), Number(month) - 1, Number(day));
                  }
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
                  let newDate = undefined;
                  if (e.target.value) {
                    const [year, month, day] = e.target.value.split('-');
                    newDate = new Date(Number(year), Number(month) - 1, Number(day));
                  }
                  setDateRange(prev => ({ ...prev, to: newDate }));
                  setRangePreset('custom');
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Summary Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-zinc-900 text-white p-4 rounded-xl">
          <p className="text-[11px] font-medium text-zinc-400">Total Pendapatan</p>
          <p className="text-xl font-bold tabular-nums mt-0.5">Rp {totalSales.toLocaleString('id-ID')}</p>
        </div>

        <div className="bg-card border border-border p-4 rounded-xl">
          <p className="text-[11px] font-medium text-muted-foreground">Tunai</p>
          <p className="text-xl font-bold text-foreground tabular-nums mt-0.5">Rp {totalTunai.toLocaleString('id-ID')}</p>
        </div>

        <div className="bg-card border border-border p-4 rounded-xl">
          <p className="text-[11px] font-medium text-muted-foreground">Non-Tunai</p>
          <p className="text-xl font-bold text-foreground tabular-nums mt-0.5">Rp {totalNonTunai.toLocaleString('id-ID')}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Cari transaksi"
            className="pl-9 bg-card border-border rounded-xl h-10 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <Select value={cashierId} onValueChange={setCashierId}>
          <SelectTrigger className="w-full md:w-[180px] h-10 rounded-xl bg-card border-border text-xs font-medium">
            <div className="flex items-center gap-2 text-muted-foreground">
              <User className="h-3.5 w-3.5" />
              <SelectValue />
            </div>
          </SelectTrigger>
          <SelectContent className="rounded-xl border-border bg-card">
            <SelectItem value="all" className="text-xs font-medium">Semua Kasir</SelectItem>
            {profiles.map(p => (
              <SelectItem key={p.id} value={p.id} className="text-xs">{p.full_name || p.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={productFilter} onValueChange={setProductFilter}>
          <SelectTrigger className="w-full md:w-[190px] h-10 rounded-xl bg-card border-border text-xs font-medium">
            <div className="flex items-center gap-2 text-muted-foreground truncate">
              <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
              <SelectValue />
            </div>
          </SelectTrigger>
          <SelectContent className="rounded-xl border-border bg-card max-h-[280px]">
            <SelectItem value="all" className="text-xs font-medium">Semua Produk</SelectItem>
            {productList.map((p: any) => (
              <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={paymentFilter} onValueChange={setPaymentFilter}>
          <SelectTrigger className="w-full md:w-[160px] h-10 rounded-xl bg-card border-border text-xs font-medium">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Banknote className="h-3.5 w-3.5" />
              <SelectValue />
            </div>
          </SelectTrigger>
          <SelectContent className="rounded-xl border-border bg-card">
            <SelectItem value="all" className="text-xs font-medium">Semua Metode</SelectItem>
            <SelectItem value="tunai" className="text-xs font-medium">Tunai</SelectItem>
            <SelectItem value="nontunai" className="text-xs font-medium">Non-Tunai</SelectItem>
          </SelectContent>
        </Select>

        <Button
          variant={showManualOnly ? "default" : "outline"}
          onClick={() => setShowManualOnly(!showManualOnly)}
          className={cn(
            "rounded-xl h-10 px-4 text-xs font-medium flex items-center gap-1.5",
            showManualOnly ? "bg-zinc-900 text-white hover:bg-zinc-800" : "bg-card border-border text-muted-foreground"
          )}
        >
          <Filter className="h-3.5 w-3.5" />
          Manual
        </Button>
      </div>

      {/* Table Content */}
      <div className="responsive-table-container rounded-xl border border-border bg-card overflow-hidden">
        <Table className="min-w-[820px]">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="text-xs font-medium">Waktu</TableHead>
              <TableHead className="text-xs font-medium">Metode</TableHead>
              <TableHead className="text-xs font-medium">Produk</TableHead>
              <TableHead className="text-xs font-medium">Kasir</TableHead>
              <TableHead className="text-xs font-medium text-right">Total</TableHead>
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
            ) : queryError ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-red-500 text-xs">
                  Gagal memuat data: {String((queryError as any)?.message || queryError)}
                </TableCell>
              </TableRow>
            ) : filteredTransactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                  Tidak ada transaksi.
                </TableCell>
              </TableRow>
            ) : (
              filteredTransactions.slice(0, page * ITEMS_PER_PAGE).map((t) => (
                <TableRow key={t.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="py-2.5 whitespace-nowrap">
                    <div className="text-xs font-medium text-foreground tabular-nums">
                      {format(new Date(t.created_at), 'dd/MM/yyyy HH:mm')}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-mono">
                      {(t.receipt_number || t.id.substring(0, 8)).toUpperCase()}
                    </div>
                  </TableCell>
                  <TableCell className="py-2.5">
                    <span className="px-2 py-0.5 rounded bg-muted text-[11px] font-medium text-muted-foreground">
                      {t.payment_method}
                    </span>
                  </TableCell>
                  <TableCell className="py-2.5">
                    <div className="max-w-[200px] space-y-0.5">
                      {(t.transaction_items || []).map((item: any, idx: number) => (
                        <div key={idx} className="text-xs leading-tight flex items-center gap-1.5">
                          <span className="text-foreground truncate">{item.product_name || item.products?.name || 'Produk'}</span>
                          {!item.product_id && (
                            <span className="bg-muted text-muted-foreground px-1 rounded text-[10px] font-medium">Manual</span>
                          )}
                          <span className="text-muted-foreground ml-auto tabular-nums">x{item.quantity}</span>
                        </div>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-medium text-muted-foreground py-2.5">
                    {getCashierName(t)}
                  </TableCell>
                  <TableCell className="font-semibold text-xs text-foreground text-right tabular-nums py-2.5 whitespace-nowrap">
                    Rp {t.adjustedTotal.toLocaleString('id-ID')}
                  </TableCell>
                  <TableCell className="text-right py-2.5 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-lg h-8 px-2.5 text-xs font-medium"
                        onClick={() => setSelectedTransaction(t)}
                      >
                        Detail
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                        onClick={() => openEditDialog(t)}
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-red-600"
                        onClick={() => {
                          setTransactionToDelete(t);
                          setIsDeleteOpen(true);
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
        {filteredTransactions.length > page * ITEMS_PER_PAGE && (
          <div className="flex justify-center p-3 border-t border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(p => p + 1)}
              className="rounded-lg text-xs font-medium"
            >
              Muat Lagi ({filteredTransactions.length - (page * ITEMS_PER_PAGE)})
            </Button>
          </div>
        )}
      </div>

      {/* Add Transaction Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border-border bg-card p-0 overflow-hidden">
          <div className="bg-zinc-900 px-5 py-3.5 text-white border-b border-zinc-800">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-white">Transaksi Baru</DialogTitle>
            </DialogHeader>
          </div>
          <form onSubmit={handleAddSubmit} className="p-4 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="add_total" className="text-xs font-medium">Total Pembayaran (Rp)</Label>
              <Input
                id="add_total"
                type="number"
                value={formData.total_amount}
                onChange={(e) => setFormData({...formData, total_amount: e.target.value})}
                required
                className="rounded-xl h-10 border-border text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add_method" className="text-xs font-medium">Metode Pembayaran</Label>
              <Select
                value={formData.payment_method}
                onValueChange={(val) => setFormData({...formData, payment_method: val})}
              >
                <SelectTrigger id="add_method" className="h-10 rounded-xl border-border text-sm font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-card">
                  <SelectItem value="Tunai" className="text-xs font-medium">Tunai</SelectItem>
                  <SelectItem value="QRIS" className="text-xs font-medium">QRIS</SelectItem>
                  <SelectItem value="Transfer" className="text-xs font-medium">Transfer Bank</SelectItem>
                  <SelectItem value="Debit" className="text-xs font-medium">Debit Card</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add_date" className="text-xs font-medium">Waktu Transaksi</Label>
              <Input
                id="add_date"
                type="datetime-local"
                value={formData.created_at}
                onChange={(e) => setFormData({...formData, created_at: e.target.value})}
                required
                className="rounded-xl h-10 border-border text-sm"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" className="rounded-xl h-9 text-xs" onClick={() => setIsAddOpen(false)}>Batal</Button>
              <Button type="submit" className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-9 px-5 text-xs font-medium" disabled={createMutation.isPending}>
                {createMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Transaction Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border-border bg-card p-0 overflow-hidden">
          <div className="bg-zinc-900 px-5 py-3.5 text-white border-b border-zinc-800">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-white">Edit Transaksi</DialogTitle>
            </DialogHeader>
          </div>
          <form onSubmit={handleEditSubmit} className="p-4 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit_total" className="text-xs font-medium">Total Pembayaran (Rp)</Label>
              <Input
                id="edit_total"
                type="number"
                value={formData.total_amount}
                onChange={(e) => setFormData({...formData, total_amount: e.target.value})}
                required
                className="rounded-xl h-10 border-border text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit_method" className="text-xs font-medium">Metode Pembayaran</Label>
              <Select
                value={formData.payment_method}
                onValueChange={(val) => setFormData({...formData, payment_method: val})}
              >
                <SelectTrigger id="edit_method" className="h-10 rounded-xl border-border text-sm font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-card">
                  <SelectItem value="Tunai" className="text-xs font-medium">Tunai</SelectItem>
                  <SelectItem value="QRIS" className="text-xs font-medium">QRIS</SelectItem>
                  <SelectItem value="Transfer" className="text-xs font-medium">Transfer Bank</SelectItem>
                  <SelectItem value="Debit" className="text-xs font-medium">Debit Card</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit_date" className="text-xs font-medium">Waktu Transaksi</Label>
              <Input
                id="edit_date"
                type="datetime-local"
                value={formData.created_at}
                onChange={(e) => setFormData({...formData, created_at: e.target.value})}
                required
                className="rounded-xl h-10 border-border text-sm"
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" className="rounded-xl h-9 text-xs" onClick={() => setIsEditOpen(false)}>Batal</Button>
              <Button type="submit" className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-9 px-5 text-xs font-medium" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Alert */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent className="rounded-2xl border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold">Hapus Transaksi?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              Transaksi <span className="font-mono font-semibold text-foreground">{(transactionToDelete?.id || '').substring(0, 8)}</span> akan dihapus permanen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl h-9 text-xs">Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => transactionToDelete && deleteMutation.mutate(transactionToDelete.id)}
              className="bg-red-600 hover:bg-red-700 text-white rounded-xl h-9 text-xs font-medium"
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Transaction Detail Dialog */}
      <Dialog open={!!selectedTransaction} onOpenChange={(open) => !open && setSelectedTransaction(null)}>
        <DialogContent className="w-[95vw] sm:max-w-md rounded-2xl overflow-hidden p-0 border-border bg-card">
          <div className="bg-zinc-900 px-5 py-3.5 text-white border-b border-zinc-800">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between pr-6 text-base font-bold text-white">
                <span>Detail Transaksi</span>
                <span className="text-[11px] font-mono text-zinc-400">#{selectedTransaction?.id?.substring(0, 8)}</span>
              </DialogTitle>
            </DialogHeader>
          </div>
          <div className="p-4 space-y-3.5">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Item</p>
              {isLoadingItems ? (
                <div className="flex justify-center p-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : (
                <div className="rounded-xl border border-border divide-y divide-border max-h-[220px] overflow-y-auto">
                  {transactionItems.map((item: any) => (
                    <div key={item.id} className="flex justify-between items-center px-3 py-2.5">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-medium text-foreground">{item.product_name || item.products?.name || 'Produk'}</p>
                          {!item.product_id && (
                            <span className="bg-muted text-muted-foreground px-1.5 py-0.5 rounded text-[10px] font-medium">Manual</span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground tabular-nums">{item.quantity}x @ Rp {Number(item.price).toLocaleString('id-ID')}</p>
                      </div>
                      <p className="font-semibold text-xs text-foreground tabular-nums">Rp {(item.quantity * item.price).toLocaleString('id-ID')}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-zinc-900 text-white px-4 py-3 rounded-xl flex justify-between items-center">
              <div>
                <p className="font-medium text-[11px] text-zinc-400">Total Bersih</p>
                <p className="text-lg font-bold tabular-nums">Rp {selectedTransaction?.adjustedTotal.toLocaleString('id-ID')}</p>
              </div>
              <div className="text-right">
                <p className="font-medium text-[11px] text-zinc-400">Grand Total</p>
                <p className="text-xs font-semibold text-zinc-200 tabular-nums">Rp {Number(selectedTransaction?.total_amount).toLocaleString('id-ID')}</p>
              </div>
            </div>
          </div>
          <DialogFooter className="px-4 py-3 bg-muted/20 border-t border-border">
            <Button variant="outline" className="w-full rounded-xl h-9 text-xs font-medium" onClick={() => setSelectedTransaction(null)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Report Preview Dialog */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:rounded-2xl border-border bg-card p-0">
          <DialogHeader className="px-5 py-3.5 bg-zinc-900 text-white border-b border-zinc-800 sticky top-0 z-10">
            <DialogTitle className="flex justify-between items-center pr-6">
              <span className="flex items-center gap-2 font-bold text-sm"><Eye className="h-4 w-4 text-zinc-400" /> Pratinjau Laporan Penjualan</span>
              <Button onClick={() => handlePrint()} size="sm" className="bg-white text-zinc-900 hover:bg-zinc-200 rounded-lg h-8 px-4 text-xs font-semibold">
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Cetak
              </Button>
            </DialogTitle>
          </DialogHeader>
          <div className="p-12 bg-white text-black">
            <div className="text-center space-y-3 mb-12 pb-8 border-b-4 border-double border-gray-900">
              <h2 className="text-3xl font-black uppercase tracking-tighter text-gray-900">Laporan Pendapatan Penjualan</h2>
              <div className="flex justify-center gap-4 text-sm font-bold text-gray-600 uppercase tracking-widest flex-wrap">
                <span>Mulai: {dateRange?.from ? format(dateRange.from, 'dd/MM/yyyy') : '-'}</span>
                <span>Sampai: {dateRange?.to ? format(dateRange.to, 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}</span>
                <span>Metode: {paymentFilter === 'all' ? 'Semua' : paymentFilter === 'tunai' ? 'Tunai' : 'Non-Tunai'}</span>
              </div>
              <p className="text-[10px] font-medium text-gray-400">Dicetak pada: {format(new Date(), 'dd MMMM yyyy HH:mm', { locale: id })}</p>
            </div>

            <div className="grid grid-cols-4 gap-4 mb-12">
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl">
                <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Transaksi</p>
                <p className="text-xl font-black text-gray-900">{filteredTransactions.length}</p>
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl">
                <p className="text-[8px] font-black text-emerald-600/60 uppercase tracking-widest mb-1">Total Tunai</p>
                <p className="text-xl font-black text-emerald-600">Rp {totalTunai.toLocaleString('id-ID')}</p>
              </div>
              <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl">
                <p className="text-[8px] font-black text-blue-600/60 uppercase tracking-widest mb-1">Non-Tunai</p>
                <p className="text-xl font-black text-blue-600">Rp {totalNonTunai.toLocaleString('id-ID')}</p>
              </div>
              <div className="p-4 bg-primary/5 border border-primary/20 rounded-2xl">
                <p className="text-[8px] font-black text-primary/60 uppercase tracking-widest mb-1">Total Omzet</p>
                <p className="text-xl font-black text-primary">Rp {totalSales.toLocaleString('id-ID')}</p>
              </div>
            </div>

            <table className="w-full">
              <thead>
                <tr className="border-b-2 border-gray-900 text-left text-[10px] font-black uppercase tracking-widest">
                  <th className="py-4 pr-2">Waktu Transaksi</th>
                  <th className="py-4 px-2 text-center">Metode</th>
                  <th className="py-4 px-2">Daftar Produk</th>
                  <th className="py-4 px-2 text-center">Kasir</th>
                  <th className="py-4 pl-2 text-right">Nilai (IDR)</th>
                </tr>
              </thead>
              <tbody className="text-xs font-bold text-gray-800">
                {filteredTransactions.map((t) => (
                  <tr key={t.id} className="border-b border-gray-100">
                    <td className="py-4 pr-2">{format(new Date(t.created_at), 'dd/MM/yy HH:mm')}</td>
                    <td className="py-4 px-2 text-center uppercase tracking-wider text-[8px]">{t.payment_method}</td>
                    <td className="py-4 px-2 text-[9px]">
                      {(t.transaction_items || []).map((item: any, idx: number) => (
                        <div key={idx}>{item.product_name || item.products?.name || 'Produk'} (x{item.quantity})</div>
                      ))}
                    </td>
                    <td className="py-4 px-2 text-center">{getCashierName(t)}</td>
                    <td className="py-4 pl-2 text-right">Rp {t.adjustedTotal.toLocaleString('id-ID')}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-900 bg-gray-50">
                  <td colSpan={3} className="py-6 font-black uppercase text-right text-xs pr-4">Total Akhir Periode</td>
                  <td className="py-6 pl-4 text-right font-black text-lg text-primary">Rp {totalSales.toLocaleString('id-ID')}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </DialogContent>
      </Dialog>
      <div style={{ position: 'absolute', left: '-10000px', top: 0 }}>
        <div className="p-12 bg-white text-black min-h-[1000px]" ref={printRef}>
          <div className="text-center space-y-3 mb-12 pb-8 border-b-4 border-double border-gray-900">
            <h2 className="text-3xl font-black uppercase tracking-tighter text-gray-900">Laporan Pendapatan Penjualan</h2>
            <div className="flex justify-center gap-4 text-sm font-bold text-gray-600 uppercase tracking-widest flex-wrap">
              <span>Mulai: {dateRange?.from ? format(dateRange.from, 'dd/MM/yyyy') : '-'}</span>
              <span>Sampai: {dateRange?.to ? format(dateRange.to, 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}</span>
              <span>Metode: {paymentFilter === 'all' ? 'Semua' : paymentFilter === 'tunai' ? 'Tunai' : 'Non-Tunai'}</span>
            </div>
            <p className="text-[10px] font-medium text-gray-400">Dicetak pada: {format(new Date(), 'dd MMMM yyyy HH:mm', { locale: id })}</p>
          </div>

          <div className="grid grid-cols-4 gap-4 mb-12">
            <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl">
              <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Transaksi</p>
              <p className="text-xl font-black text-gray-900">{filteredTransactions.length}</p>
            </div>
            <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl">
              <p className="text-[8px] font-black text-emerald-600/60 uppercase tracking-widest mb-1">Total Tunai</p>
              <p className="text-xl font-black text-emerald-600">Rp {totalTunai.toLocaleString('id-ID')}</p>
            </div>
            <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl">
              <p className="text-[8px] font-black text-blue-600/60 uppercase tracking-widest mb-1">Non-Tunai</p>
              <p className="text-xl font-black text-blue-600">Rp {totalNonTunai.toLocaleString('id-ID')}</p>
            </div>
            <div className="p-4 bg-primary/5 border border-primary/20 rounded-2xl">
              <p className="text-[8px] font-black text-primary/60 uppercase tracking-widest mb-1">Total Omzet</p>
              <p className="text-xl font-black text-primary">Rp {totalSales.toLocaleString('id-ID')}</p>
            </div>
          </div>

          <table className="w-full">
            <thead>
              <tr className="border-b-2 border-gray-900 text-left text-[10px] font-black uppercase tracking-widest">
                <th className="py-4 pr-2">Waktu Transaksi</th>
                <th className="py-4 px-2 text-center">Metode</th>
                <th className="py-4 px-2">Daftar Produk</th>
                <th className="py-4 px-2 text-center">Kasir</th>
                <th className="py-4 pl-2 text-right">Nilai (IDR)</th>
              </tr>
            </thead>
            <tbody className="text-xs font-bold text-gray-800">
              {filteredTransactions.map((t) => (
                <tr key={t.id} className="border-b border-gray-100">
                  <td className="py-4 pr-2">{format(new Date(t.created_at), 'dd/MM/yy HH:mm')}</td>
                  <td className="py-4 px-2 text-center uppercase tracking-wider text-[8px]">{t.payment_method}</td>
                  <td className="py-4 px-2 text-[9px]">
                    {(t.transaction_items || []).map((item: any, idx: number) => (
                      <div key={idx}>{item.product_name || item.products?.name || 'Produk'} (x{item.quantity})</div>
                    ))}
                  </td>
                  <td className="py-4 px-2 text-center">{getCashierName(t)}</td>
                  <td className="py-4 pl-2 text-right">Rp {t.adjustedTotal.toLocaleString('id-ID')}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-900 bg-gray-50">
                <td colSpan={3} className="py-6 font-black uppercase text-right text-xs pr-4">Total Akhir Periode</td>
                <td className="py-6 pl-4 text-right font-black text-lg text-primary">Rp {totalSales.toLocaleString('id-ID')}</td>
              </tr>
            </tfoot>
          </table>

          <div className="mt-24 grid grid-cols-2 gap-20 px-10">
            <div className="text-center">
              <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Kasir / Saksi</p>
              <div className="inline-block w-full border-b border-gray-300"></div>
              <p className="text-[10px] font-black mt-2 uppercase tracking-widest">Tanda Tangan</p>
            </div>
            <div className="text-center">
              <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Pimpinan / Pemilik</p>
              <div className="inline-block w-full border-b border-gray-900"></div>
              <p className="text-[10px] font-black mt-2 uppercase tracking-widest">Otorisasi Resmi</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
