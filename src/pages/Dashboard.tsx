import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { format, subDays, startOfDay, endOfDay, isWithinInterval, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { id } from 'date-fns/locale';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  TrendingUp, 
  ShoppingCart, 
  Users, 
  Package,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Calendar as CalendarIcon,
  ChevronDown,
  Loader2
} from 'lucide-react';
import { 
  AreaChart,
  Area,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer 
} from 'recharts';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { DateRange } from "react-day-picker";

export default function Dashboard() {
  const navigate = useNavigate();
  const { data: config } = useStoreConfig();
  const storeName = config?.store_name || 'WUDkopi';
  
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: startOfDay(new Date()),
    to: endOfDay(new Date()),
  });
  const [rangePreset, setRangePreset] = useState<string>('today');

  // Fetch Data
  const { data: transactions = [], isLoading: isLoadingTransactions } = useQuery({
    queryKey: ['dashboard_transactions', dateRange?.from?.toISOString(), dateRange?.to?.toISOString()],
    queryFn: async () => {
      let allData: any[] = [];
      let fromRow = 0;
      const batchSize = 1000;
      
      while (true) {
        let query = (supabase as any)
          .from('transactions')
          .select('*, transaction_items(*, products(category_id))')
          .order('created_at', { ascending: false })
          .range(fromRow, fromRow + batchSize - 1);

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
    }
  });

  const { data: customers = [], isLoading: isLoadingCustomers } = useQuery({
    queryKey: ['dashboard_customers'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('customers')
        .select('*');
      if (error) throw error;
      return data;
    }
  });

  const { data: products = [], isLoading: isLoadingProducts } = useQuery({
    queryKey: ['dashboard_products'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('products')
        .select('*');
      if (error) throw error;
      return data;
    }
  });

  const COFFEE_POWDER_CATEGORY_ID = 'ccde4373-c563-4339-b0fe-efa2ef007129';

  // Filtering & Calculations
  const filteredData = useMemo(() => {
    if (!dateRange?.from || !dateRange?.to) return { stats: [], chartData: [], recent: [] };

    const start = startOfDay(dateRange.from);
    const end = endOfDay(dateRange.to);

    const periodTransactions = transactions.map((t: any) => {
      const bubukKopiTotal = (t.transaction_items || [])
        .filter((item: any) => item.products?.category_id === COFFEE_POWDER_CATEGORY_ID)
        .reduce((sum: number, item: any) => sum + (item.price * item.quantity), 0);
      
      return {
        ...t,
        adjustedTotal: Number(t.total_amount) - bubukKopiTotal
      };
    }).filter((t: any) => t.adjustedTotal > 0);

    const totalSales = periodTransactions.reduce((acc, t) => acc + (t.adjustedTotal || 0), 0);
    const totalTransactions = periodTransactions.length;
    
    const newCustomers = customers.filter(c => {
      const date = parseISO(c.created_at);
      return isWithinInterval(date, { start, end });
    }).length;

    const lowStockCount = products.filter(p => (p.stock || 0) <= 10).length;

    // Chart Data (Group by date)
    const dailyData: Record<string, number> = {};
    periodTransactions.forEach(t => {
      const day = format(parseISO(t.created_at), 'dd MMM', { locale: id });
      dailyData[day] = (dailyData[day] || 0) + (t.adjustedTotal || 0);
    });

    const chartData = Object.entries(dailyData).map(([name, sales]) => ({ name, sales }));

    return {
      stats: [
        {
          title: "Total Penjualan",
          value: `Rp ${totalSales.toLocaleString('id-ID')}`,
          icon: TrendingUp,
          color: "text-emerald-500",
          bg: "bg-emerald-500/10"
        },
        {
          title: "Total Transaksi",
          value: totalTransactions.toString(),
          icon: ShoppingCart,
          color: "text-blue-500",
          bg: "bg-blue-500/10"
        },
        {
          title: "Pelanggan Baru",
          value: newCustomers.toString(),
          icon: Users,
          color: "text-orange-500",
          bg: "bg-orange-500/10"
        },
        {
          title: "Stok Menipis (<10)",
          value: lowStockCount.toString(),
          icon: Package,
          color: "text-rose-500",
          bg: "bg-rose-500/10"
        }
      ],
      chartData,
      recent: periodTransactions.slice(0, 5)
    };
  }, [transactions, customers, products, dateRange]);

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

  const isLoading = isLoadingTransactions || isLoadingCustomers || isLoadingProducts;

  return (
    <div className="w-full space-y-4 animate-fade-in pb-8">
      {/* Header & Date Filter */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Dashboard</h1>

        <div className="bg-card p-1.5 rounded-xl border border-border w-full xl:w-auto">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-muted/40 p-1 rounded-lg">
              {[
                { id: 'today', label: 'Hari Ini' },
                { id: 'yesterday', label: 'Kemarin' },
                { id: 'last7days', label: '7 Hari' },
                { id: 'last30days', label: '30 Hari' },
              ].map((p) => (
                <Button
                  key={p.id}
                  variant={rangePreset === p.id ? "default" : "ghost"}
                  size="sm"
                  onClick={() => handlePresetChange(p.id)}
                  className={cn(
                    "rounded-md h-7 font-semibold px-2.5 text-xs",
                    rangePreset === p.id ? "bg-zinc-900 text-white hover:bg-black" : "hover:bg-accent text-muted-foreground"
                  )}
                >
                  {p.label}
                </Button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-muted/40 p-1 rounded-lg flex-1 sm:flex-none">
              <div className="flex items-center gap-1.5 px-2 py-0.5 bg-background rounded-md">
                <Label className="text-[10px] font-semibold text-muted-foreground">Dari</Label>
                <Input 
                  type="date" 
                  className="h-6 w-full bg-transparent border-none font-semibold text-xs p-0 focus-visible:ring-0" 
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
              <div className="flex items-center gap-1.5 px-2 py-0.5 bg-background rounded-md">
                <Label className="text-[10px] font-semibold text-muted-foreground">Sampai</Label>
                <Input 
                  type="date" 
                  className="h-6 w-full bg-transparent border-none font-semibold text-xs p-0 focus-visible:ring-0" 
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
      </div>

      {isLoading ? (
        <div className="flex h-[320px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {filteredData.stats.map((stat, index) => (
              <Card key={index} className="border-border bg-card rounded-xl p-4 shadow-none">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">{stat.title}</p>
                    <p className="text-xl sm:text-2xl font-bold text-foreground tracking-tight mt-1">{stat.value}</p>
                  </div>
                  <div className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0 text-foreground">
                    <stat.icon className="h-4 w-4" />
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Charts Grid */}
          <div className="grid gap-4 grid-cols-1 lg:grid-cols-7">
            <Card className="lg:col-span-4 border-border bg-card rounded-xl overflow-hidden shadow-none">
              <CardHeader className="border-b border-border px-5 py-3.5">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">Tren Penjualan</CardTitle>
              </CardHeader>
              <CardContent className="h-[260px] md:h-[340px] pt-5 px-2 md:px-5">
                {filteredData.chartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={filteredData.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <defs>
                        <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.18}/>
                            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                        </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.5} />
                        <XAxis 
                        dataKey="name" 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11, fontWeight: 500 }}
                        dy={8}
                        />
                        <YAxis 
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11, fontWeight: 500 }}
                        tickFormatter={(val) => `Rp ${val >= 1000000 ? (val/1000000).toFixed(1)+'jt' : val.toLocaleString('id-ID')}`}
                        />
                        <Tooltip 
                        contentStyle={{ 
                            backgroundColor: 'hsl(var(--card))', 
                            borderColor: 'hsl(var(--border))',
                            borderRadius: '10px',
                            fontSize: '12px'
                        }} 
                        formatter={(val: number) => [`Rp ${val.toLocaleString('id-ID')}`, 'Penjualan']}
                        />
                        <Area 
                        type="monotone" 
                        dataKey="sales" 
                        stroke="hsl(var(--primary))" 
                        fillOpacity={1} 
                        fill="url(#colorSales)" 
                        strokeWidth={2}
                        />
                    </AreaChart>
                    </ResponsiveContainer>
                ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground text-xs">
                        Tidak ada data transaksi.
                    </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-3 border-border bg-card rounded-xl overflow-hidden shadow-none flex flex-col">
              <CardHeader className="border-b border-border px-5 py-3.5">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-foreground">Aktivitas Terakhir</CardTitle>
              </CardHeader>
              <CardContent className="p-4 flex-1 flex flex-col justify-between">
                <div className="space-y-3">
                  {filteredData.recent.length === 0 ? (
                    <div className="text-center py-10 text-muted-foreground text-xs">Belum ada transaksi.</div>
                  ) : filteredData.recent.map((t) => (
                    <div key={t.id} className="flex items-center gap-3 py-1.5 border-b border-border/50 last:border-none">
                      <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                        <ShoppingCart className="h-4 w-4 text-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">INV-{t.id.slice(0, 8).toUpperCase()}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {format(parseISO(t.created_at), 'HH:mm • dd MMM yyyy', { locale: id })}
                        </p>
                      </div>
                      <div className="text-xs font-bold text-emerald-600">
                        +Rp {(t.adjustedTotal || 0).toLocaleString('id-ID')}
                      </div>
                    </div>
                  ))}
                </div>
                
                <Button 
                  variant="outline" 
                  size="sm"
                  className="w-full mt-4 rounded-lg text-xs font-semibold"
                  onClick={() => navigate('/transactions')}
                >
                  Semua Transaksi
                </Button>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
