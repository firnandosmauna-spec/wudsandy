import { useState, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useReactToPrint } from 'react-to-print';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { Time24Input } from "@/components/ui/time-24-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Camera, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  AlertCircle, 
  Search, 
  Printer, 
  RefreshCw, 
  Loader2, 
  Users, 
  Maximize2, 
  X,
  FileText,
  Plus,
  Edit2,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DEFAULT_HR_SETTINGS,
  getLocalHrSettings,
  getLocalEmployeeWorkHours,
  isCheckInEarly,
  resolveShiftStartTime,
} from '@/pages/Users/HrSettings';
import { format, startOfDay, endOfDay, differenceInMinutes } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

export default function AttendanceList() {
  const [selectedDate, setSelectedDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [selectedStaffId, setSelectedStaffId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [zoomedImage, setZoomedImage] = useState<{ url: string; title: string } | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingStaffName, setEditingStaffName] = useState<string>('');
  const [dbSyncError, setDbSyncError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    user_id: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    check_in_time: '08:00',
    check_out_time: '',
    status: 'present',
    notes: '',
  });

  const queryClient = useQueryClient();
  const { data: storeConfig } = useStoreConfig();
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `Laporan_Absensi_${selectedDate}`,
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: typeof formData) => {
      if (!payload.user_id) throw new Error('Pilih karyawan terlebih dahulu');
      const toIso = (d: string, t: string) => (t ? new Date(`${d}T${t}:00`).toISOString() : null);
      const record = {
        user_id: payload.user_id,
        date: payload.date,
        check_in_time: toIso(payload.date, payload.check_in_time),
        check_out_time: toIso(payload.date, payload.check_out_time),
        status: payload.status,
        notes: payload.notes || null,
      };
      const { error } = await (supabase as any)
        .from('attendances')
        .upsert(record, { onConflict: 'user_id,date' });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin_attendances'] });
      setIsFormOpen(false);
      toast.success('Data absensi disimpan');
    },
    onError: (err: any) => {
      toast.error('Gagal menyimpan absensi', { description: err.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ id, userId, date }: { id?: string; userId: string; date: string }) => {
      if (id) {
        const { error } = await (supabase as any).from('attendances').delete().eq('id', id);
        if (error) throw error;
      }
      try {
        const raw = localStorage.getItem(`attendances_${userId}`);
        if (raw) {
          const list = JSON.parse(raw).filter((a: any) => a.date !== date);
          localStorage.setItem(`attendances_${userId}`, JSON.stringify(list));
        }
      } catch {}
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin_attendances'] });
      toast.success('Data absensi dihapus');
    },
    onError: (err: any) => {
      toast.error('Gagal menghapus absensi', { description: err.message });
    },
  });

  const openAddDialog = () => {
    setEditingStaffName('');
    setFormData({
      user_id: profiles[0]?.id || '',
      date: selectedDate,
      check_in_time: '08:00',
      check_out_time: '',
      status: 'present',
      notes: '',
    });
    setIsFormOpen(true);
  };

  const openEditDialog = (item: any) => {
    const att = item.attendance;
    setEditingStaffName(item.full_name || item.email || '');
    setFormData({
      user_id: item.id,
      date: selectedDate,
      check_in_time: att?.check_in_time ? format(new Date(att.check_in_time), 'HH:mm') : '08:00',
      check_out_time: att?.check_out_time ? format(new Date(att.check_out_time), 'HH:mm') : '',
      status: att?.status || 'present',
      notes: att?.notes || '',
    });
    setIsFormOpen(true);
  };

  // 1. Fetch Staff Profiles
  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles_attendance_list'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('profiles')
        .select('id, full_name, email, role')
        .order('full_name');
      if (error) throw error;
      return data || [];
    }
  });

  // 1b. Fetch HR settings & employee work schedules for early arrival indicator
  const { data: hrSettings = DEFAULT_HR_SETTINGS } = useQuery({
    queryKey: ['hr_settings'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('hr_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (!error && data) return { ...DEFAULT_HR_SETTINGS, ...data };
      return getLocalHrSettings();
    },
  });

  const { data: employeeSchedules = [] } = useQuery({
    queryKey: ['employees_schedules_attendance'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('employees')
        .select('user_id, work_start_time');
      if (error) return [];
      return data || [];
    },
  });

  // 2. Fetch Attendances for selected date (Supabase + localStorage merge)
  const { data: attendances = [], isLoading, error: attendanceDbError } = useQuery({
    queryKey: ['admin_attendances', selectedDate, profiles],
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      let dbRows: any[] = [];
      setDbSyncError(null);
      try {
        const { data, error } = await (supabase as any)
          .from('attendances')
          .select('*')
          .eq('date', selectedDate);

        if (error) {
          console.warn('Error fetching attendances from DB:', error);
          setDbSyncError(error.message || 'Gagal membaca tabel attendances');
        } else if (Array.isArray(data)) {
          dbRows = data;
        }
      } catch (err: any) {
        console.warn('Error fetching attendances:', err);
        setDbSyncError(err?.message || 'Gagal membaca tabel attendances');
      }

      // Gabungkan dengan localStorage fallback untuk user_id yang belum ada di dbRows
      const dbUserIds = new Set(dbRows.map((r: any) => r.user_id));
      const localRows: any[] = [];
      profiles.forEach((p: any) => {
        if (dbUserIds.has(p.id)) return;
        try {
          const raw = localStorage.getItem(`attendances_${p.id}`);
          if (raw) {
            const list = JSON.parse(raw);
            const match = list.find((a: any) => a.date === selectedDate);
            if (match) localRows.push(match);
          }
        } catch {}
      });

      return [...dbRows, ...localRows];
    }
  });

  // Merge staff profiles with attendance for complete view (including who hasn't checked in)
  const mergedStaffAttendance = useMemo(() => {
    const profileIds = new Set(profiles.map((p: any) => p.id));
    const list = profiles.map((p: any) => {
      const att = attendances.find((a: any) => a.user_id === p.id);
      return {
        ...p,
        attendance: att || null
      };
    });
    // Sertakan juga absensi yang user_id-nya belum ada di profiles agar tidak pernah tersembunyi
    attendances.forEach((att: any) => {
      if (att.user_id && !profileIds.has(att.user_id)) {
        list.push({
          id: att.user_id,
          full_name: att.user_id.substring(0, 8),
          email: '-',
          role: 'staff',
          attendance: att,
        });
      }
    });
    return list;
  }, [profiles, attendances]);

  // Filtered by search and selected staff
  const filteredList = useMemo(() => {
    return mergedStaffAttendance.filter((item: any) => {
      const matchStaff = selectedStaffId === 'all' || item.id === selectedStaffId;
      const matchSearch = item.full_name?.toLowerCase().includes(search.toLowerCase()) ||
                          item.email?.toLowerCase().includes(search.toLowerCase());
      return matchStaff && matchSearch;
    });
  }, [mergedStaffAttendance, selectedStaffId, search]);

  // Quick Stats
  const stats = useMemo(() => {
    const totalStaff = profiles.length;
    const presentCount = attendances.filter((a: any) => a.check_in_time).length;
    const onTimeCount = attendances.filter((a: any) => a.status !== 'late' && a.check_in_time).length;
    const lateCount = attendances.filter((a: any) => a.status === 'late').length;
    const absentCount = Math.max(0, totalStaff - presentCount);

    return { totalStaff, presentCount, onTimeCount, lateCount, absentCount };
  }, [profiles, attendances]);

  return (
    <div className="space-y-4 animate-fade-in pb-10 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" /> Absensi Karyawan
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={openAddDialog}
            className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg font-medium text-xs gap-1.5 h-9 px-3.5"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePrint()}
            className="rounded-lg border-border font-semibold text-xs gap-1.5 h-9 px-3"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak</span>
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={() => queryClient.invalidateQueries({ queryKey: ['admin_attendances'] })}
            className="h-9 w-9 rounded-lg"
            title="Segarkan Data"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Total Karyawan</p>
            <p className="text-lg font-bold text-foreground mt-0.5">{stats.totalStaff}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
            <Users className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Hadir</p>
            <p className="text-lg font-bold text-emerald-600 mt-0.5">{stats.presentCount}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Terlambat</p>
            <p className="text-lg font-bold text-amber-600 mt-0.5">{stats.lateCount}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600">
            <Clock className="h-4 w-4" />
          </div>
        </div>

        <div className="bg-card px-4 py-3 rounded-xl border border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium">Belum Absen</p>
            <p className="text-lg font-bold text-rose-600 mt-0.5">{stats.absentCount}</p>
          </div>
          <div className="h-8 w-8 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-600">
            <AlertCircle className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* DB Error Banner if any */}
      {dbSyncError && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-700 px-4 py-2.5 rounded-xl text-xs flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>Gagal memuat absensi dari server: {dbSyncError}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-card p-3 rounded-xl border border-border flex flex-col sm:flex-row items-center gap-2.5">
        <div className="w-full sm:w-auto flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-9 bg-background border-border text-xs font-medium rounded-lg"
          />
        </div>

        <div className="w-full sm:w-52">
          <Select value={selectedStaffId} onValueChange={setSelectedStaffId}>
            <SelectTrigger className="h-9 bg-background border-border text-xs font-medium rounded-lg">
              <SelectValue placeholder="Pilih Karyawan" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="all">Semua Karyawan</SelectItem>
              {profiles.map((p: any) => (
                <SelectItem key={p.id} value={p.id}>{p.full_name || p.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-9 bg-background border-border text-xs rounded-lg"
          />
        </div>
      </div>

      {/* Tabel Absensi */}
      <div className="responsive-table-container">
        <Table className="min-w-[850px]">
          <TableHeader className="bg-muted/50 table-header-glass">
            <TableRow className="border-border">
              <TableHead className="font-black text-[10px] uppercase tracking-widest px-6 py-5">Karyawan</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Jabatan</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-emerald-600">Absen Masuk</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest text-blue-600">Absen Pulang</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Durasi Kerja</TableHead>
              <TableHead className="font-black text-[10px] uppercase tracking-widest">Status</TableHead>
              <TableHead className="text-right font-black text-[10px] uppercase tracking-widest px-4">Foto Selfie</TableHead>
              <TableHead className="text-right font-black text-[10px] uppercase tracking-widest px-6">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="h-40 text-center">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="text-xs text-muted-foreground mt-2">Memuat absensi karyawan...</p>
                </TableCell>
              </TableRow>
            ) : filteredList.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-40 text-center text-muted-foreground italic text-xs">
                  Tidak ada data karyawan ditemukan.
                </TableCell>
              </TableRow>
            ) : (
              filteredList.map((item: any) => {
                const att = item.attendance;
                const inTime = att?.check_in_time ? new Date(att.check_in_time) : null;
                const outTime = att?.check_out_time ? new Date(att.check_out_time) : null;

                let durationStr = '-';
                if (inTime && outTime) {
                  const diff = differenceInMinutes(outTime, inTime);
                  durationStr = `${Math.floor(diff / 60)}j ${diff % 60}m`;
                } else if (inTime) {
                  const diff = differenceInMinutes(new Date(), inTime);
                  durationStr = `${Math.floor(diff / 60)}j ${diff % 60}m (Aktif)`;
                }

                return (
                  <TableRow key={item.id} className="hover:bg-muted/30 transition-colors border-border">
                    <TableCell className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center font-black text-primary">
                          {item.full_name?.[0]?.toUpperCase() || 'K'}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-foreground">{item.full_name || 'Tanpa Nama'}</p>
                          <p className="text-[10px] text-muted-foreground">{item.email}</p>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <span className="text-[10px] font-black uppercase tracking-tighter bg-secondary px-2.5 py-1 rounded-lg">
                        {item.role || 'Staff'}
                      </span>
                    </TableCell>

                    <TableCell className="font-bold text-emerald-600">
                      {inTime ? format(inTime, 'HH:mm') : '--:--'}
                      {inTime && <span className="text-[10px] font-normal text-muted-foreground ml-1">WIB</span>}
                    </TableCell>

                    <TableCell className="font-bold text-blue-600">
                      {outTime ? format(outTime, 'HH:mm') : '--:--'}
                      {outTime && <span className="text-[10px] font-normal text-muted-foreground ml-1">WIB</span>}
                    </TableCell>

                    <TableCell className="font-bold text-foreground">
                      {durationStr}
                    </TableCell>

                    <TableCell>
                      {(() => {
                        const empSched = employeeSchedules.find((e: any) => e.user_id === item.id);
                        const localSched = getLocalEmployeeWorkHours(item.id);
                        const customStart = empSched?.work_start_time || localSched.work_start_time || '';
                        const empStartTime = resolveShiftStartTime(att?.check_in_time, customStart, hrSettings);
                        const isEarly = isCheckInEarly(att?.check_in_time, selectedDate, empStartTime, Number(hrSettings.early_reward_min_minutes ?? 5));

                        if (!inTime) {
                          return (
                            <Badge variant="outline" className="text-muted-foreground border-border text-[10px]">
                              Belum Absen
                            </Badge>
                          );
                        }
                        if (att?.status === 'late') {
                          return (
                            <Badge className="bg-amber-500/10 text-amber-600 border-amber-300 font-bold text-[10px]" variant="outline">
                              Terlambat
                            </Badge>
                          );
                        }
                        if (isEarly) {
                          return (
                            <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-400 font-bold text-[10px]" variant="outline">
                              Lebih Awal
                            </Badge>
                          );
                        }
                        return (
                          <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-300 font-bold text-[10px]" variant="outline">
                            Tepat Waktu
                          </Badge>
                        );
                      })()}
                    </TableCell>

                    {/* Foto Selfie Masuk & Pulang */}
                    <TableCell className="text-right px-4">
                      <div className="flex items-center justify-end gap-2">
                        {att?.check_in_photo && (
                          <div
                            onClick={() => setZoomedImage({ url: att.check_in_photo, title: `Selfie Masuk - ${item.full_name}` })}
                            className="h-9 w-9 rounded-xl overflow-hidden cursor-pointer border border-border shadow-sm hover:scale-110 transition-transform"
                            title="Klik untuk melihat foto selfie masuk"
                          >
                            <img src={att.check_in_photo} alt="Foto Masuk" className="h-full w-full object-cover" />
                          </div>
                        )}

                        {att?.check_out_photo && (
                          <div
                            onClick={() => setZoomedImage({ url: att.check_out_photo, title: `Selfie Pulang - ${item.full_name}` })}
                            className="h-9 w-9 rounded-xl overflow-hidden cursor-pointer border border-border shadow-sm hover:scale-110 transition-transform"
                            title="Klik untuk melihat foto selfie pulang"
                          >
                            <img src={att.check_out_photo} alt="Foto Pulang" className="h-full w-full object-cover" />
                          </div>
                        )}

                        {!att?.check_in_photo && !att?.check_out_photo && (
                          <span className="text-[10px] text-muted-foreground italic">-</span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="text-right px-6">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                          onClick={() => openEditDialog(item)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        {att && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-lg text-muted-foreground hover:text-red-600"
                            onClick={() => {
                              if (confirm(`Hapus absensi ${item.full_name || 'karyawan'} tanggal ${selectedDate}?`)) {
                                deleteMutation.mutate({ id: att.id, userId: item.id, date: selectedDate });
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Modal Tambah / Edit Absensi */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="w-[95vw] sm:max-w-[420px] bg-card border-border rounded-2xl p-0 overflow-hidden">
          <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
            <DialogTitle className="text-base font-bold text-white">
              {editingStaffName ? `Edit Absensi - ${editingStaffName}` : 'Tambah Absensi'}
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate(formData);
            }}
            className="p-4 space-y-3.5"
          >
            {!editingStaffName && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Karyawan</Label>
                <Select value={formData.user_id} onValueChange={(v) => setFormData({ ...formData, user_id: v })}>
                  <SelectTrigger className="border-border rounded-xl h-10 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border rounded-xl">
                    {profiles.map((p: any) => (
                      <SelectItem key={p.id} value={p.id} className="text-xs">
                        {p.full_name || p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Tanggal</Label>
                <Input
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  required
                  className="border-border rounded-xl h-10 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Status</Label>
                <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                  <SelectTrigger className="border-border rounded-xl h-10 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border rounded-xl">
                    <SelectItem value="present" className="text-xs">Tepat Waktu</SelectItem>
                    <SelectItem value="late" className="text-xs">Terlambat</SelectItem>
                    <SelectItem value="half_day" className="text-xs">Setengah Hari</SelectItem>
                    <SelectItem value="absent" className="text-xs">Tidak Hadir</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Jam Masuk</Label>
                <Time24Input
                  value={formData.check_in_time}
                  onChange={(val) => setFormData({ ...formData, check_in_time: val })}
                  allowEmpty
                  className="bg-card"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Jam Pulang</Label>
                <Time24Input
                  value={formData.check_out_time}
                  onChange={(val) => setFormData({ ...formData, check_out_time: val })}
                  allowEmpty
                  className="bg-card"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Catatan</Label>
              <Input
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="border-border rounded-xl h-10 text-sm"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" className="rounded-xl h-9 text-xs" onClick={() => setIsFormOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={saveMutation.isPending}
                className="bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-9 px-5 text-xs font-medium"
              >
                {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Zoom Foto Selfie */}
      {zoomedImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setZoomedImage(null)}
        >
          <div className="bg-card max-w-sm w-full rounded-3xl overflow-hidden border border-border shadow-2xl space-y-3 p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h4 className="text-xs font-black uppercase text-foreground">{zoomedImage.title}</h4>
              <button onClick={() => setZoomedImage(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-black">
              <img src={zoomedImage.url} alt="Selfie Zoomed" className="w-full h-full object-cover" />
            </div>
          </div>
        </div>
      )}

      {/* Print Template (Hidden) */}
      <div className="hidden">
        <div ref={printRef} className="p-10 bg-white text-black font-sans max-w-4xl mx-auto">
          <div className="text-center pb-6 border-b-2 border-black space-y-1">
            <h1 className="text-2xl font-black uppercase tracking-tight text-black">{storeConfig?.store_name || 'WUDSANDY POS'}</h1>
            <p className="text-xs text-gray-700">REKAP KEHADIRAN & ABSENSI KARYAWAN</p>
            <p className="text-xs font-bold text-gray-600">Tanggal: {format(new Date(selectedDate), 'EEEE, dd MMMM yyyy', { locale: idLocale })}</p>
          </div>

          <table className="w-full text-xs mt-6 border-collapse">
            <thead>
              <tr className="border-b-2 border-black text-left font-black uppercase text-[10px]">
                <th className="py-2">No</th>
                <th className="py-2">Nama Karyawan</th>
                <th className="py-2">Jabatan</th>
                <th className="py-2">Jam Masuk</th>
                <th className="py-2">Jam Pulang</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((item: any, idx: number) => {
                const att = item.attendance;
                const inTime = att?.check_in_time ? format(new Date(att.check_in_time), 'HH:mm') : '-';
                const outTime = att?.check_out_time ? format(new Date(att.check_out_time), 'HH:mm') : '-';
                const status = !att?.check_in_time ? 'Belum Hadir' : att?.status === 'late' ? 'Terlambat' : 'Hadir';

                return (
                  <tr key={item.id} className="border-b border-gray-200">
                    <td className="py-2">{idx + 1}</td>
                    <td className="py-2 font-bold">{item.full_name || item.email}</td>
                    <td className="py-2 uppercase">{item.role || 'Staff'}</td>
                    <td className="py-2">{inTime}</td>
                    <td className="py-2">{outTime}</td>
                    <td className="py-2 font-bold">{status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="pt-12 grid grid-cols-2 text-center text-xs">
            <div>
              <p className="text-gray-500 mb-14">Mengetahui,</p>
              <p className="font-bold border-t border-black inline-block min-w-[150px]">Pimpinan / Manajer</p>
            </div>
            <div>
              <p className="text-gray-500 mb-14">Dibuat oleh,</p>
              <p className="font-bold border-t border-black inline-block min-w-[150px]">Bagian Personalia / HR</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
