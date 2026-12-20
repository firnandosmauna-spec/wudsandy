import { useState, useRef } from 'react';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  Loader2, 
  History, 
  Calendar, 
  User, 
  DollarSign,
  Search,
  Eye,
  CheckCircle2,
  Clock,
  TrendingUp,
  ShoppingCart,
  AlertCircle,
  ArrowRight,
  Printer,
  FileText
} from 'lucide-react';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter
} from "@/components/ui/dialog";
import { format, isWithinInterval, startOfDay, endOfDay } from 'date-fns';
import { id } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useReactToPrint } from 'react-to-print';
import { toast } from 'sonner';

export default function ShiftHistory() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [selectedShift, setSelectedShift] = useState<any>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Laporan_Shift_${format(new Date(), 'yyyyMMdd')}`,
  });

  // Fetch Shift History
  const { data: shifts, isLoading } = useQuery({
    queryKey: ['shifts'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('cash_registers')
        .select('*, profiles(full_name)')
        .order('opening_time', { ascending: false });
      if (error) throw error;
      return data;
    }
  });

  // Fetch Transactions for a specific shift
  const { data: shiftTransactions, isLoading: isLoadingTransactions } = useQuery({
    queryKey: ['shift_transactions', selectedShift?.id],
    enabled: !!selectedShift,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('transactions')
        .select('*')
        .eq('cash_register_id', selectedShift.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
  });

  const filteredShifts = shifts?.filter(s => {
    const matchesSearch = s.profiles?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
                         s.id.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
    
    let matchesDate = true;
    if (dateFilter) {
      const shiftDate = new Date(s.opening_time);
      matchesDate = isWithinInterval(shiftDate, {
        start: startOfDay(new Date(dateFilter)),
        end: endOfDay(new Date(dateFilter))
      });
    }

    return matchesSearch && matchesStatus && matchesDate;
  });

  // Calculate Totals
  const totalSales = filteredShifts?.reduce((sum, s) => sum + Number(s.total_sales || 0), 0) || 0;
  const totalExpected = filteredShifts?.filter(s => s.status === 'closed').reduce((sum, s) => sum + Number(s.expected_balance || 0), 0) || 0;
  const totalActual = filteredShifts?.filter(s => s.status === 'closed').reduce((sum, s) => sum + Number(s.actual_balance || 0), 0) || 0;
  const totalDiff = totalActual - totalExpected;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-6 mb-2">
        <div className="space-y-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tighter text-foreground uppercase italic leading-none">Shift Kasir</h1>
            <p className="text-muted-foreground text-[10px] md:text-xs font-bold uppercase tracking-widest opacity-70">Pantau sesi kerja kasir dan rekonsiliasi uang tunai secara riil-time.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button 
              variant="outline" 
              className="rounded-xl border-border bg-card shadow-sm font-bold text-xs hover:bg-accent transition-all h-10 px-3"
              onClick={() => setIsPreviewOpen(true)}
              disabled={isLoading || !filteredShifts?.length}
            >
              <Eye className="mr-2 h-3.5 w-3.5 text-primary" /> Preview
            </Button>
            <Button 
              variant="outline"
              className="rounded-xl border-red-200 bg-red-50/50 text-red-600 hover:bg-red-50 hover:text-red-700 shadow-sm font-bold text-xs transition-all h-10 px-3"
              onClick={() => {
                setIsPreviewOpen(true);
                setTimeout(() => handlePrint(), 500);
              }}
              disabled={isLoading || !filteredShifts?.length}
            >
              <FileText className="mr-2 h-3.5 w-3.5 text-red-500" /> Export PDF
            </Button>
          </div>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-card border border-border p-3.5 sm:p-5 rounded-2xl shadow-sm hover:border-primary/50 transition-colors">
          <p className="text-[10px] sm:text-xs font-bold text-muted-foreground uppercase mb-1 sm:mb-2 flex items-center gap-1.5 sm:gap-2 truncate">
            <TrendingUp className="h-3 w-3 text-primary shrink-0" /> Total Penjualan
          </p>
          <h3 className="text-lg sm:text-2xl font-black text-foreground truncate">
            Rp {totalSales.toLocaleString('id-ID')}
          </h3>
          <p className="text-[9px] sm:text-[10px] text-muted-foreground mt-1 truncate">{filteredShifts?.length || 0} sesi terfilter</p>
        </div>
        <div className="bg-card border border-border p-3.5 sm:p-5 rounded-2xl shadow-sm">
          <p className="text-[10px] sm:text-xs font-bold text-muted-foreground uppercase mb-1 sm:mb-2 flex items-center gap-1.5 sm:gap-2 truncate">
             <DollarSign className="h-3 w-3 text-blue-500 shrink-0" /> Saldo Aktual
          </p>
          <h3 className="text-lg sm:text-2xl font-black text-blue-500 truncate">
            Rp {totalActual.toLocaleString('id-ID')}
          </h3>
          <p className="text-[9px] sm:text-[10px] text-muted-foreground mt-1 text-blue-400 truncate">Uang dilaporkan</p>
        </div>
        <div className="bg-card border border-border p-3.5 sm:p-5 rounded-2xl shadow-sm">
          <p className="text-[10px] sm:text-xs font-bold text-muted-foreground uppercase mb-1 sm:mb-2 flex items-center gap-1.5 sm:gap-2 truncate">
             <AlertCircle className="h-3 w-3 text-amber-500 shrink-0" /> Selisih
          </p>
          <h3 className={cn(
            "text-lg sm:text-2xl font-black truncate",
            totalDiff < 0 ? "text-destructive" : totalDiff > 0 ? "text-emerald-500" : "text-foreground"
          )}>
            {totalDiff > 0 ? '+' : ''}{totalDiff.toLocaleString('id-ID')}
          </h3>
          <p className="text-[9px] sm:text-[10px] text-muted-foreground mt-1 truncate">Aktual vs Sistem</p>
        </div>
        <div className="bg-card border border-border p-3.5 sm:p-5 rounded-2xl shadow-sm flex flex-col justify-center items-center text-center">
            <div className="flex -space-x-2 mb-1 sm:mb-2">
                {[1,2,3].map(i => (
                    <div key={i} className="h-7 w-7 sm:h-8 sm:w-8 rounded-full border-2 border-card bg-secondary flex items-center justify-center font-bold text-[10px]">
                        {filteredShifts?.filter(s => s.status === 'open').length || 0}
                    </div>
                ))}
            </div>
            <p className="text-[10px] sm:text-xs font-bold uppercase text-emerald-500">Sesi Aktif</p>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Cari kasir atau ID..." 
            className="pl-11 bg-card border-border shadow-sm rounded-xl h-11 text-sm font-semibold"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="bg-card border-border shadow-sm rounded-xl h-11 w-full md:w-[180px] font-semibold">
            <SelectValue placeholder="Semua Status" />
          </SelectTrigger>
          <SelectContent className="bg-card border-border rounded-xl">
            <SelectItem value="all">Semua Status</SelectItem>
            <SelectItem value="open">Terbuka (Aktif)</SelectItem>
            <SelectItem value="closed">Ditutup</SelectItem>
          </SelectContent>
        </Select>

        <div className="relative w-full md:w-[200px]">
          <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input 
            type="date"
            className="pl-11 bg-card border-border shadow-sm rounded-xl h-11 text-sm font-semibold"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </div>

        <Button 
          variant="outline" 
          onClick={() => {setSearch(''); setStatusFilter('all'); setDateFilter('');}}
          className="rounded-xl h-11 border-border bg-card shadow-sm text-xs font-bold uppercase tracking-widest hover:bg-accent px-6"
        >
            Reset
        </Button>
      </div>

      {/* Shifts Table */}
      <div className="responsive-table-container">
        <Table className="min-w-[650px]">
          <TableHeader className="bg-muted/50 table-header-glass">
            <TableRow className="border-border">
              <TableHead className="font-bold text-xs uppercase text-muted-foreground">Waktu</TableHead>
              <TableHead className="font-bold text-xs uppercase text-muted-foreground">Kasir</TableHead>
              <TableHead className="font-bold text-xs uppercase text-muted-foreground">Status</TableHead>
              <TableHead className="font-bold text-xs uppercase text-muted-foreground">Modal</TableHead>
              <TableHead className="font-bold text-xs uppercase text-muted-foreground">Penjualan</TableHead>
              <TableHead className="text-right font-bold text-xs uppercase text-muted-foreground">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">Memuat riwayat...</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : filteredShifts?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-48 text-center text-muted-foreground">
                  <div className="flex flex-col items-center gap-2 opacity-50">
                    <History className="h-10 w-10 mb-2" />
                    <p className="font-semibold">Tidak ada riwayat ditemukan</p>
                    <p className="text-xs">Ubah filter atau cari kata kunci lain</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredShifts?.map((s) => (
                <TableRow key={s.id} className="hover:bg-muted/30 transition-colors border-border group">
                  <TableCell>
                    <div className="space-y-1">
                        <p className="text-sm font-bold text-foreground">{format(new Date(s.opening_time), 'HH:mm')}</p>
                        <p className="text-[10px] text-muted-foreground uppercase">{format(new Date(s.opening_time), 'dd MMM yyyy', { locale: id })}</p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                       <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center font-black text-primary text-[10px]">
                            {s.profiles?.full_name?.substring(0, 2).toUpperCase() || 'ST'}
                       </div>
                       <span className="font-semibold text-sm">{s.profiles?.full_name || 'System'}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-wider",
                      s.status === 'open' ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" : "bg-muted text-muted-foreground border border-border"
                    )}>
                      {s.status === 'open' ? <div className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> : <CheckCircle2 className="h-3 w-3" />}
                      {s.status === 'open' ? 'Aktif' : 'Selesai'}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm font-medium">
                    Rp {Number(s.opening_balance).toLocaleString('id-ID')}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                        <p className="font-black text-primary text-sm">Rp {Number(s.total_sales || 0).toLocaleString('id-ID')}</p>
                        <p className="text-[10px] text-muted-foreground">Diharapkan: {Number(s.expected_balance || 0).toLocaleString('id-ID')}</p>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="rounded-xl hover:bg-primary/10 hover:text-primary gap-2 h-9 px-4 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => setSelectedShift(s)}
                    >
                      <Eye className="h-4 w-4" /> <span className="text-xs font-bold uppercase">Detail</span>
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Shift Detail Dialog */}
      <Dialog open={!!selectedShift} onOpenChange={(open) => !open && setSelectedShift(null)}>
        <DialogContent className="w-[95vw] sm:max-w-[540px] max-h-[88vh] overflow-y-auto bg-card border-border p-0 rounded-2xl">
          <div className="bg-zinc-900 px-5 py-3.5 text-white border-b border-zinc-800">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3 pr-6">
                <div className="flex items-center gap-2.5 min-w-0">
                  <History className="h-4 w-4 text-zinc-400 shrink-0" />
                  <DialogTitle className="text-base font-bold tracking-tight text-white">Detail Sesi Kasir</DialogTitle>
                </div>
                <span className="text-[11px] font-mono text-zinc-400 truncate">#{selectedShift?.id?.substring(0, 8)}</span>
              </div>
            </DialogHeader>
          </div>

          {selectedShift && (
            <div className="p-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="px-3 py-2.5 rounded-xl bg-muted/40 border border-border">
                  <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                    <Calendar className="h-3 w-3" /> Buka
                  </p>
                  <p className="font-semibold text-xs mt-0.5">{format(new Date(selectedShift.opening_time), 'dd MMM yyyy, HH:mm', { locale: id })}</p>
                </div>
                <div className="px-3 py-2.5 rounded-xl bg-muted/40 border border-border">
                  <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
                    <Clock className="h-3 w-3" /> Tutup
                  </p>
                  <p className="font-semibold text-xs mt-0.5">
                    {selectedShift.closing_time ? format(new Date(selectedShift.closing_time), 'dd MMM yyyy, HH:mm', { locale: id }) : 'Aktif'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="px-3.5 py-3 rounded-xl bg-zinc-900 text-white">
                  <p className="text-[11px] font-medium text-zinc-400">Total Omzet</p>
                  <p className="text-lg font-bold tracking-tight mt-0.5">Rp {Number(selectedShift.total_sales || 0).toLocaleString('id-ID')}</p>
                </div>
                <div className="px-3.5 py-3 rounded-xl bg-card border border-border">
                  <p className="text-[11px] font-medium text-muted-foreground">Modal Laci</p>
                  <p className="text-lg font-bold tracking-tight text-foreground mt-0.5">Rp {Number(selectedShift.opening_balance).toLocaleString('id-ID')}</p>
                </div>
              </div>

              {selectedShift.status === 'closed' && (
                <div className="rounded-xl p-3.5 bg-muted/30 border border-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">Saldo Sistem</p>
                      <p className="font-semibold text-sm">Rp {Number(selectedShift.expected_balance || 0).toLocaleString('id-ID')}</p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <div className="text-right">
                      <p className="text-[11px] font-medium text-muted-foreground">Saldo Aktual</p>
                      <p className="font-bold text-sm text-foreground">Rp {Number(selectedShift.actual_balance || 0).toLocaleString('id-ID')}</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border flex justify-between items-center">
                    <span className={cn(
                      "text-xs font-semibold",
                      selectedShift.difference < 0 ? "text-destructive" : "text-emerald-600"
                    )}>
                      Selisih ({selectedShift.difference > 0 ? 'Surplus' : selectedShift.difference < 0 ? 'Minus' : 'Sesuai'})
                    </span>
                    <span className={cn(
                      "text-sm font-bold",
                      selectedShift.difference < 0 ? "text-destructive" : "text-emerald-600"
                    )}>
                      {selectedShift.difference > 0 ? '+' : ''}Rp {Number(selectedShift.difference || 0).toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-xs text-muted-foreground flex items-center gap-1.5">
                    <ShoppingCart className="h-3.5 w-3.5" /> Rincian Transaksi
                  </h3>
                  <span className="text-[11px] font-medium bg-muted px-2 py-0.5 rounded-md text-muted-foreground">
                    {shiftTransactions?.length || 0} Trx
                  </span>
                </div>
                <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1 custom-scrollbar">
                  {isLoadingTransactions ? (
                    <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
                  ) : shiftTransactions?.length === 0 ? (
                    <div className="text-center py-6 border border-dashed border-border rounded-xl text-muted-foreground">
                      <p className="text-xs font-medium">Tidak ada transaksi</p>
                    </div>
                  ) : shiftTransactions?.map((tr: any) => (
                    <div key={tr.id} className="flex justify-between items-center px-3 py-2 rounded-xl bg-card border border-border/70">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-semibold tabular-nums">{format(new Date(tr.created_at), 'HH:mm:ss')}</span>
                        <span className="text-[11px] font-mono text-muted-foreground">{tr.id.substring(0, 8)}</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground">{tr.payment_method}</span>
                        <span className="font-semibold text-xs tabular-nums">Rp {Number(tr.total_amount).toLocaleString('id-ID')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Report Preview Dialog */}
      {/* Printable Content (Off-screen) */}
      <div style={{ position: 'absolute', left: '-10000px', top: 0 }}>
          <div className="p-12 bg-white text-black min-h-[1000px]" ref={printRef}>
            <div className="text-center space-y-3 mb-10 pb-8 border-b-4 border-double border-gray-900">
              <h2 className="text-3xl font-black uppercase tracking-tighter text-gray-900">Laporan Rekapitulasi Shift Kasir</h2>
              <div className="flex justify-center gap-4 text-xs font-bold text-gray-500 uppercase tracking-widest">
                <span>Dicetak pada: {format(new Date(), 'dd MMMM yyyy HH:mm', { locale: id })}</span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-4 mb-10">
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl">
                <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Sesi</p>
                <p className="text-xl font-black text-gray-900">{filteredShifts?.length || 0}</p>
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-2xl">
                <p className="text-[8px] font-black text-emerald-600/60 uppercase tracking-widest mb-1">Total Penjualan</p>
                <p className="text-xl font-black text-emerald-600">Rp {totalSales.toLocaleString('id-ID')}</p>
              </div>
              <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl">
                <p className="text-[8px] font-black text-blue-600/60 uppercase tracking-widest mb-1">Saldo Aktual</p>
                <p className="text-xl font-black text-blue-600">Rp {totalActual.toLocaleString('id-ID')}</p>
              </div>
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl">
                <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Selisih</p>
                <p className={cn("text-xl font-black", totalDiff < 0 ? "text-red-600" : "text-emerald-600")}>
                  Rp {totalDiff.toLocaleString('id-ID')}
                </p>
              </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b-2 border-gray-900 text-left font-black uppercase tracking-widest">
                  <th className="py-4 pr-2">Waktu Buka</th>
                  <th className="py-4 px-2">Kasir</th>
                  <th className="py-4 px-2 text-center">Status</th>
                  <th className="py-4 px-2 text-right">Modal</th>
                  <th className="py-4 px-2 text-right">Penjualan</th>
                  <th className="py-4 pl-2 text-right">Aktual</th>
                </tr>
              </thead>
              <tbody className="font-bold text-gray-800">
                {filteredShifts?.map((s) => (
                  <tr key={s.id} className="border-b border-gray-100">
                    <td className="py-4 pr-2">{format(new Date(s.opening_time), 'dd/MM/yy HH:mm')}</td>
                    <td className="py-4 px-2">{s.profiles?.full_name || 'System'}</td>
                    <td className="py-4 px-2 text-center uppercase text-[8px]">{s.status === 'open' ? 'Aktif' : 'Tutup'}</td>
                    <td className="py-4 px-2 text-right">Rp {Number(s.opening_balance).toLocaleString('id-ID')}</td>
                    <td className="py-4 px-2 text-right font-black">Rp {Number(s.total_sales || 0).toLocaleString('id-ID')}</td>
                    <td className="py-4 pl-2 text-right">Rp {Number(s.actual_balance || 0).toLocaleString('id-ID')}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-24 grid grid-cols-2 gap-20 px-10">
              <div className="text-center">
                <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Kasir / Pelapor</p>
                <div className="w-full border-b border-gray-300"></div>
              </div>
              <div className="text-center">
                <p className="text-xs font-bold text-gray-500 mb-20 uppercase tracking-widest">Manager / Owner</p>
                <div className="w-full border-b border-gray-900"></div>
              </div>
            </div>
          </div>
      </div>
    </div>
  );
}
