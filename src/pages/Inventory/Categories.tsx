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
import { Plus, Edit2, Trash2, Loader2, Tags, Search } from 'lucide-react';
import { toast } from 'sonner';

export default function Categories() {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any>(null);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();

  // Fetch Categories
  const { data: categories, isLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('name');
      if (error) throw error;
      return data;
    }
  });

  // Create Category
  const createMutation = useMutation({
    mutationFn: async (newName: string) => {
      const { error } = await supabase
        .from('categories')
        .insert([{ name: newName }]);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      setIsAddOpen(false);
      setName('');
      toast.success('Kategori berhasil ditambahkan');
    },
    onError: (error: any) => {
      toast.error('Gagal menambahkan kategori', { description: error.message });
    }
  });

  // Update Category
  const updateMutation = useMutation({
    mutationFn: async ({ id, newName }: { id: string, newName: string }) => {
      const { error } = await supabase
        .from('categories')
        .update({ name: newName })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      setEditingCategory(null);
      setName('');
      toast.success('Kategori berhasil diperbarui');
    },
    onError: (error: any) => {
      toast.error('Gagal memperbarui kategori', { description: error.message });
    }
  });

  // Delete Category
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('categories')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      toast.success('Kategori berhasil dihapus');
    },
    onError: (error: any) => {
      toast.error('Gagal menghapus kategori', { description: error.message });
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingCategory) {
      updateMutation.mutate({ id: editingCategory.id, newName: name });
    } else {
      createMutation.mutate(name);
    }
  };

  const filteredCategories = categories?.filter(cat => 
    cat.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Kelola Kategori</h1>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Cari kategori"
              className="pl-9 bg-card border-border rounded-xl h-9 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Dialog open={isAddOpen || !!editingCategory} onOpenChange={(open) => {
            if (!open) {
              setIsAddOpen(false);
              setEditingCategory(null);
              setName('');
            }
          }}>
            <DialogTrigger asChild>
              <Button size="sm" onClick={() => setIsAddOpen(true)} className="bg-zinc-900 hover:bg-zinc-800 text-white font-medium text-xs rounded-lg h-9 px-3.5 shrink-0">
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Tambah
              </Button>
            </DialogTrigger>
            <DialogContent className="w-[95vw] sm:max-w-[400px] bg-card border-border rounded-2xl p-0 overflow-hidden">
              <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800">
                <DialogTitle className="text-base font-bold text-white">{editingCategory ? 'Edit Kategori' : 'Tambah Kategori'}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-3.5 p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-xs font-medium">Nama Kategori</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="border-border rounded-xl h-10 text-sm"
                  />
                </div>
                <DialogFooter className="pt-2">
                  <Button
                    type="submit"
                    className="w-full bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl h-10 text-xs font-medium"
                    disabled={createMutation.isPending || updateMutation.isPending}
                  >
                    {(createMutation.isPending || updateMutation.isPending) ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Simpan'
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Table */}
      <div className="responsive-table-container rounded-xl border border-border bg-card overflow-hidden">
        <Table className="min-w-[500px]">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="w-[70px] text-xs font-medium">No.</TableHead>
              <TableHead className="text-xs font-medium">Nama Kategori</TableHead>
              <TableHead className="text-xs font-medium">Dibuat</TableHead>
              <TableHead className="text-right text-xs font-medium">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : filteredCategories?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-xs text-muted-foreground">
                  Tidak ada kategori.
                </TableCell>
              </TableRow>
            ) : (
              filteredCategories?.map((cat, index) => (
                <TableRow key={cat.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell className="text-xs font-medium text-muted-foreground tabular-nums py-2.5">{index + 1}</TableCell>
                  <TableCell className="text-xs font-semibold text-foreground py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Tags className="h-3.5 w-3.5 text-muted-foreground" />
                      {cat.name}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground py-2.5">
                    {new Date(cat.created_at).toLocaleDateString('id-ID', {
                      day: 'numeric', month: 'short', year: 'numeric'
                    })}
                  </TableCell>
                  <TableCell className="text-right py-2.5">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setEditingCategory(cat);
                          setName(cat.name);
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-red-600"
                        onClick={() => {
                          if (confirm('Hapus kategori ini?')) {
                            deleteMutation.mutate(cat.id);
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
  );
}
