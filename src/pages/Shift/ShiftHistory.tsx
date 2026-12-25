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

  const activeShiftCount = filteredShifts?.filter(s => s.status === 'open').length || 0;

  return (
    <div className="w-full space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Shift Kasir</h1>
        <Button
          variant="outline"
          size="sm"
          className="rounded-lg h-9 px-3 text-xs font-medium w-fit"
          onClick={() => handlePrint()}
          disabled={isLoading || !filteredShifts?.length}
        >
          <Printer className="mr-1.5 h-3.5 w-3.5" /> Cetak PDF
        </Button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-zinc-900 text-white border border-zinc-900 p-3.5 rounded-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-zinc-300 truncate">Total Penjualan</p>
            <p className="text-lg sm:text-xl font-bold tracking-tight tabular-nums mt-1 truncate">
              Rp {totalSales.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            <TrendingUp className="h-4 w-4 text-white" />
          </div>
        </div>

        <div className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground truncate">Saldo Aktual</p>
            <p className="text-lg sm:text-xl font-bold tracking-tight tabular-nums text-foreground mt-1 truncate">
              Rp {totalActual.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0 text-foreground">
            <DollarSign className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground truncate">Selisih</p>
            <p className={cn(
              "text-lg sm:text-xl font-bold tracking-tight tabular-nums mt-1 truncate",
              totalDiff < 0 ? "text-destructive" : totalDiff > 0 ? "text-emerald-600" : "text-foreground"
            )}>
              {totalDiff > 0 ? '+' : ''}Rp {totalDiff.toLocaleString('id-ID')}
            </p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0 text-foreground">
            <AlertCircle className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card border border-border p-3.5 rounded-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-muted-foreground truncate">Sesi Aktif</p>
            <p className="text-lg sm:text-xl font-bold tracking-tight tabular-nums text-foreground mt-1">
              {activeShiftCount}
            </p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0 text-foreground">
            <Clock className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Cari kasir atau ID..." 
            className="pl-9 bg-card border-border rounded-lg h-9 text-xs font-medium"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="bg-card border-border rounded-lg h-9 w-full md:w-[160px] text-xs font-medium">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent className="bg-card border-border rounded-lg">
            <SelectItem value="all">Semua Status</SelectItem>
            <SelectItem value="open">Aktif</SelectItem>
            <SelectItem value="closed">Selesai</SelectItem>
          </SelectContent>
        </Select>

        <div className="relative w-full md:w-[170px]">
          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input 
            type="date"
            className="pl-8 bg-card border-border rounded-lg h-9 text-xs font-medium"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </div>

        {(search || statusFilter !== 'all' || dateFilter) && (
          <Button 
            variant="ghost" 
            size="sm"
            onClick={() => {setSearch(''); setStatusFilter('all'); setDateFilter('');}}
            className="rounded-lg h-9 text-xs font-medium px-3 text-muted-foreground hover:text-foreground"
          >
            Reset
          </Button>
        )}
      </div>

      {/* Shifts Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="min-w-[640px]">
            <TableHeader className="bg-muted/40">
              <TableRow className="border-border hover:bg-transparent">
                <TableHead className="text-xs font-semibold text-muted-foreground h-10">Waktu</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground h-10">Kasir</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground h-10">Status</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground h-10 text-right">Modal</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground h-10 text-right">Penjualan</TableHead>
                <TableHead className="text-right text-xs font-semibold text-muted-foreground h-10">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mx-auto" />
                  </TableCell>
                </TableRow>
              ) : filteredShifts?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground text-xs">
                    Tidak ada riwayat shift.
                  </TableCell>
                </TableRow>
              ) : (
                filteredShifts?.map((s) => (
                  <TableRow key={s.id} className="hover:bg-muted/30 transition-colors border-border">
                    <TableCell className="py-2.5">
                      <p className="text-xs font-semibold text-foreground tabular-nums">{format(new Date(s.opening_time), 'HH:mm')}</p>
                      <p className="text-[11px] text-muted-foreground">{format(new Date(s.opening_time), 'dd MMM yyyy', { locale: id })}</p>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center font-semibold text-foreground text-[11px] shrink-0">
                          {s.profiles?.full_name?.substring(0, 2).toUpperCase() || 'ST'}
                        </div>
                        <span className="font-medium text-xs text-foreground">{s.profiles?.full_name || 'System'}</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium border",
                        s.status === 'open'
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                          : "bg-muted text-muted-foreground border-border"
                      )}>
                        {s.status === 'open' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
                        {s.status === 'open' ? 'Aktif' : 'Selesai'}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5 text-right text-xs font-medium tabular-nums text-foreground">
                      Rp {Number(s.opening_balance).toLocaleString('id-ID')}
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <p className="font-semibold text-foreground text-xs tabular-nums">Rp {Number(s.total_sales || 0).toLocaleString('id-ID')}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">Sistem: {Number(s.expected_balance || 0).toLocaleString('id-ID')}</p>
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-lg h-8 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                        onClick={() => setSelectedShift(s)}
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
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
