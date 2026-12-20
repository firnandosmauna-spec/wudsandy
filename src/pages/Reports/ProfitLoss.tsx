import { useState, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  Loader2, 
  TrendingUp, 
  TrendingDown, 
  PieChart as PieChartIcon, 
  BarChart3,
  Calendar as CalendarIcon,
  Filter,
  ChevronDown,
  Eye,
  Printer,
  Download,
  Table as TableIcon,
  FileText
} from 'lucide-react';
import { toast } from 'sonner';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend,
  PieChart,
  Cell,
  Pie
} from 'recharts';
import { format, startOfDay, endOfDay, subDays, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay } from 'date-fns';
import { id } from 'date-fns/locale';
import { Calendar } from "@/components/ui/calendar";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { DateRange as DateRangeType } from "react-day-picker";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import * as XLSX from 'xlsx';
import { useReactToPrint } from 'react-to-print';

export default function ProfitLoss() {
  const [dateRange, setDateRange] = useState<DateRangeType | undefined>({
    from: startOfDay(new Date()),
    to: endOfDay(new Date()),
  });
  const [rangePreset, setRangePreset] = useState<string>('today');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const COFFEE_POWDER_CATEGORY_ID = 'ccde4373-c563-4339-b0fe-efa2ef007129';

  // Fetch Sales
  const { data: sales = [], isLoading: isLoadingSales } = useQuery({
    queryKey: ['sales_report_pl', dateRange],
    queryFn: async () => {
      let query = (supabase as any)
        .from('transactions')
        .select('total_amount, created_at, transaction_items(price, quantity, products(category_id))')
        .order('created_at', { ascending: true })
        .limit(50000);

      if (dateRange?.from) {
        query = query.gte('created_at', startOfDay(dateRange.from).toISOString());
      }
      if (dateRange?.to) {
        query = query.lte('created_at', endOfDay(dateRange.to).toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
  });

  // Fetch Purchases
  const { data: purchases = [], isLoading: isLoadingPurchases } = useQuery({
    queryKey: ['purchases_report_pl', dateRange],
    queryFn: async () => {
      let query = (supabase as any)
        .from('purchases')
        .select('total_amount, created_at')
        .order('created_at', { ascending: true })
        .limit(50000);

      if (dateRange?.from) {
        query = query.gte('created_at', startOfDay(dateRange.from).toISOString());
      }
      if (dateRange?.to) {
        query = query.lte('created_at', endOfDay(dateRange.to).toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
  });

  const totalSales = useMemo(() => {
    return sales.reduce((sum, s) => {
      const bubukKopiTotal = (s.transaction_items || [])
        .filter((item: any) => item.products?.category_id === COFFEE_POWDER_CATEGORY_ID)
        .reduce((itemSum: number, item: any) => itemSum + (item.price * item.quantity), 0);
      return sum + (Number(s.total_amount) - bubukKopiTotal);
    }, 0);
  }, [sales]);
  const totalPurchases = useMemo(() => purchases.reduce((sum, p) => sum + Number(p.total_amount), 0), [purchases]);
  const grossProfit = useMemo(() => totalSales - totalPurchases, [totalSales, totalPurchases]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Laporan_Laba_Rugi_${format(new Date(), 'yyyyMMdd')}`,
  });

  const handleExportExcel = () => {
    try {
      const data = [
        { 'Kategori': 'Pendapatan (Penjualan)', 'Keterangan': 'Total Penjualan Bersih', 'Jumlah (Rp)': totalSales },
        { 'Kategori': 'Pengeluaran (Belanja Stok)', 'Keterangan': 'Total Belanja Stok/COGS', 'Jumlah (Rp)': totalPurchases },
        { 'Kategori': 'Laba Kotor', 'Keterangan': 'Pendapatan - Pengeluaran', 'Jumlah (Rp)': grossProfit },
        { 'Kategori': 'Margin Keuntungan', 'Keterangan': 'Persentase Profit', 'Jumlah (Rp)': totalSales > 0 ? `${((grossProfit / totalSales) * 100).toFixed(2)}%` : '0%' }
      ];

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Ringkasan Laba Rugi");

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

      XLSX.writeFile(wb, `Laporan_Laba_Rugi_${format(new Date(), 'yyyyMMdd')}.xlsx`);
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
      case 'today': setDateRange({ from: today, to: today }); break;
      case 'yesterday': setDateRange({ from: subDays(today, 1), to: subDays(today, 1) }); break;
      case 'last7days': setDateRange({ from: subDays(today, 7), to: today }); break;
      case 'last30days': setDateRange({ from: subDays(today, 30), to: today }); break;
    }
  };

  // Process data for Chart
  const chartData = useMemo(() => {
    if (!sales || !purchases || !dateRange?.from || !dateRange?.to) return [];
    try {
        const days = eachDayOfInterval({ start: dateRange.from, end: dateRange.to });
        const limitedDays = days.slice(-31);
        return limitedDays.map(day => {
          const daySales = sales.filter(s => isSameDay(new Date(s.created_at), day));
          const adjustedSValue = daySales.reduce((sum, s) => {
            const bubukKopiTotal = (s.transaction_items || [])
              .filter((item: any) => item.products?.category_id === COFFEE_POWDER_CATEGORY_ID)
              .reduce((itemSum: number, item: any) => itemSum + (item.price * item.quantity), 0);
            return sum + (Number(s.total_amount) - bubukKopiTotal);
          }, 0);
          
          const pValue = purchases.filter(p => isSameDay(new Date(p.created_at), day)).reduce((sum, p) => sum + Number(p.total_amount), 0);
          return { name: format(day, 'dd MMM'), Penjualan: adjustedSValue, Pembelian: pValue, Profit: adjustedSValue - pValue };
        });
    } catch (e) { return []; }
  }, [sales, purchases, dateRange]);

  const pieData = useMemo(() => [
    { name: 'Penjualan', value: totalSales, color: 'hsl(var(--primary))' },
    { name: 'Pembelian', value: totalPurchases, color: 'hsl(var(--destructive))' }
  ], [totalSales, totalPurchases]);

  if (isLoadingSales || isLoadingPurchases) {
    return (
        <div className="flex flex-col h-96 items-center justify-center gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm font-black text-muted-foreground animate-pulse uppercase tracking-widest">Menghitung Profit...</p>
        </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Laporan Laba Rugi</h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" className="rounded-lg border-border bg-card font-medium h-9 px-3 text-xs" onClick={() => setIsPreviewOpen(true)}>
              <Eye className="mr-1.5 h-3.5 w-3.5" /> Preview
            </Button>
            <Button variant="outline" size="sm" className="rounded-lg border-border bg-card font-medium h-9 px-3 text-xs" onClick={handleExportExcel}>
              <TableIcon className="mr-1.5 h-3.5 w-3.5" /> Excel
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-lg border-border bg-card font-medium h-9 px-3 text-xs"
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

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
        <Card className="rounded-xl border-border bg-card shadow-none">
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Pendapatan Bersih</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">Rp {totalSales.toLocaleString('id-ID')}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-border bg-card shadow-none">
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Pengeluaran</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-xl sm:text-2xl font-bold text-rose-600 tabular-nums">Rp {totalPurchases.toLocaleString('id-ID')}</div>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-zinc-800 bg-zinc-900 text-white shadow-none">
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-xs font-medium text-zinc-400">Estimasi Profit</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-xl sm:text-2xl font-bold tabular-nums">Rp {grossProfit.toLocaleString('id-ID')}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
        <Card className="border-border bg-card shadow-none rounded-xl p-4 h-[280px] sm:h-[340px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid hsl(var(--border))' }} />
              <Legend iconType="circle" wrapperStyle={{ paddingTop: '12px', fontSize: '11px' }} />
              <Bar dataKey="Penjualan" fill="#18181b" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Pembelian" fill="#e11d48" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card className="border-border bg-card shadow-none rounded-xl p-4 h-[280px] sm:h-[340px] flex items-center justify-center relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={65} outerRadius={95} paddingAngle={6} dataKey="value">
                {pieData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />)}
              </Pie>
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid hsl(var(--border))' }} />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute flex flex-col items-center pointer-events-none">
            <p className="text-[11px] text-muted-foreground font-medium">Margin</p>
            <p className="text-2xl font-bold tabular-nums">{totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(1) : 0}%</p>
          </div>
        </Card>
      </div>

      {/* Report Preview Dialog */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:rounded-2xl border-border bg-card p-0">
          <DialogHeader className="px-5 py-3.5 bg-zinc-900 text-white border-b border-zinc-800 sticky top-0 z-10">
            <DialogTitle className="flex justify-between items-center pr-6">
              <span className="flex items-center gap-2 font-bold text-sm"><Eye className="h-4 w-4 text-zinc-400" /> Pratinjau Laporan Laba Rugi</span>
              <Button onClick={() => handlePrint()} size="sm" className="bg-white text-zinc-900 hover:bg-zinc-200 rounded-lg h-8 px-4 text-xs font-semibold">
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Cetak
              </Button>
            </DialogTitle>
          </DialogHeader>
          <div className="p-16 bg-white text-black">
              <div className="text-center space-y-4 mb-16 pb-10 border-b-4 border-gray-900 border-double">
                  <h2 className="text-4xl font-black uppercase tracking-tighter">Laporan Laba Rugi Perusahaan</h2>
                  <div className="flex justify-center gap-6 text-sm font-bold text-gray-500 uppercase tracking-widest">
                      <span>Periode: {dateRange?.from ? format(dateRange.from, 'dd/MM/yyyy') : '-'} s/d {dateRange?.to ? format(dateRange.to, 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}</span>
                  </div>
              </div>

              <div className="space-y-10 uppercase font-black tracking-widest">
                  <div className="flex justify-between items-end border-b-2 border-gray-200 pb-4">
                      <span className="text-sm">TOTAL PENDAPATAN (SALES)</span>
                      <span className="text-xl text-gray-900">RP {totalSales.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-end border-b-2 border-gray-200 pb-4">
                      <span className="text-sm text-rose-500">TOTAL PENGELUARAN (COGS)</span>
                      <span className="text-xl text-rose-500">RP {totalPurchases.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-end bg-gray-900 text-white p-6 rounded-2xl">
                      <span className="text-lg">ESTIMASI LABA BERSIH</span>
                      <span className="text-3xl">RP {grossProfit.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-end border-t-2 border-gray-100 pt-4 text-xs text-gray-400">
                      <span>MARGIN PROFITABILITAS</span>
                      <span>{totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(2) : 0}%</span>
                  </div>
              </div>

              <div className="mt-32 grid grid-cols-2 gap-24 px-10">
                  <div className="text-center">
                      <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Internal Auditor</p>
                      <div className="w-full border-b border-gray-300"></div>
                      <p className="text-[10px] font-black mt-2">PARAF & NAMA TERANG</p>
                  </div>
                  <div className="text-center">
                      <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Direktur / Owner</p>
                      <div className="w-full border-b border-gray-900"></div>
                      <p className="text-[10px] font-black mt-2">CAP & TANDA TANGAN</p>
                  </div>
              </div>
          </div>
        </DialogContent>
      </Dialog>
      <div style={{ position: 'absolute', left: '-10000px', top: 0 }}>
          <div className="p-16 bg-white text-black min-h-[1000px]" ref={printRef}>
              <div className="text-center space-y-4 mb-16 pb-10 border-b-4 border-gray-900 border-double">
                  <h2 className="text-4xl font-black uppercase tracking-tighter">Laporan Laba Rugi Perusahaan</h2>
                  <div className="flex justify-center gap-6 text-sm font-bold text-gray-500 uppercase tracking-widest">
                      <span>Periode: {dateRange?.from ? format(dateRange.from, 'dd/MM/yyyy') : '-'} s/d {dateRange?.to ? format(dateRange.to, 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')}</span>
                  </div>
              </div>

              <div className="space-y-10 uppercase font-black tracking-widest">
                  <div className="flex justify-between items-end border-b-2 border-gray-200 pb-4">
                      <span className="text-sm">TOTAL PENDAPATAN (SALES)</span>
                      <span className="text-xl text-gray-900">RP {totalSales.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-end border-b-2 border-gray-200 pb-4">
                      <span className="text-sm text-rose-500">TOTAL PENGELUARAN (COGS)</span>
                      <span className="text-xl text-rose-500">RP {totalPurchases.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-end bg-gray-900 text-white p-6 rounded-2xl">
                      <span className="text-lg">ESTIMASI LABA BERSIH</span>
                      <span className="text-3xl">RP {grossProfit.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-end border-t-2 border-gray-100 pt-4 text-xs text-gray-400">
                      <span>MARGIN PROFITABILITAS</span>
                      <span>{totalSales > 0 ? ((grossProfit / totalSales) * 100).toFixed(2) : 0}%</span>
                  </div>
              </div>

              <div className="mt-32 grid grid-cols-2 gap-24 px-10">
                  <div className="text-center">
                      <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Internal Auditor</p>
                      <div className="w-full border-b border-gray-300"></div>
                      <p className="text-[10px] font-black mt-2">PARAF & NAMA TERANG</p>
                  </div>
                  <div className="text-center">
                      <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Direktur / Owner</p>
                      <div className="w-full border-b border-gray-900"></div>
                      <p className="text-[10px] font-black mt-2">CAP & TANDA TANGAN</p>
                  </div>
              </div>
          </div>
      </div>
    </div>
  );
}
