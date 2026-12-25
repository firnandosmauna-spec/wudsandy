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
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Plus, 
  Edit2, 
  Trash2, 
  Loader2, 
  Package, 
  Search, 
  Filter,
  AlertCircle
} from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { Upload, Download, FileSpreadsheet } from 'lucide-react';
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const LOCAL_MIN_STOCK_KEY = 'wudsandy_product_min_stock';

const getLocalMinStocks = (): Record<string, number> => {
  try {
    const raw = localStorage.getItem(LOCAL_MIN_STOCK_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const setLocalMinStock = (productId: string, minStock: number) => {
  try {
    const map = getLocalMinStocks();
    map[productId] = minStock;
    localStorage.setItem(LOCAL_MIN_STOCK_KEY, JSON.stringify(map));
  } catch {}
};

export default function Products() {
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: '',
    price: '',
    capital_price: '',
    stock: '',
    min_stock: '5',
    category_id: '',
    image_url: ''
  });
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const queryClient = useQueryClient();

  // Fetch Products with Categories
  const { data: products, isLoading: isLoadingProducts } = useQuery({
    queryKey: ['products'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('*, categories(name)')
        .order('name');
      if (error) throw error;
      return data;
    }
  });

  // Fetch Categories for Selection
  const { data: categories } = useQuery({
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

  // Create Product
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const { min_stock, ...baseData } = data;
      const { data: inserted, error } = await (supabase.from('products') as any)
        .insert([data])
        .select('id')
        .single();
      if (error) {
        if (error.message?.includes('min_stock') || error.code === '42703') {
          const { data: fallbackRow, error: fbErr } = await (supabase.from('products') as any)
            .insert([baseData])
            .select('id')
            .single();
          if (fbErr) throw fbErr;
          if (fallbackRow?.id) setLocalMinStock(fallbackRow.id, min_stock ?? 5);
          return;
        }
        throw error;
      }
      if (inserted?.id) setLocalMinStock(inserted.id, min_stock ?? 5);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setIsAddOpen(false);
      resetForm();
      toast.success('Produk berhasil ditambahkan');
    },
    onError: (error: any) => {
      toast.error('Gagal menambahkan produk', { description: error.message });
    }
  });

  // Update Product
  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string, data: any }) => {
      const { min_stock, ...baseData } = data;
      setLocalMinStock(id, min_stock ?? 5);
      const { error } = await (supabase.from('products') as any)
        .update(data)
        .eq('id', id);
      if (error) {
        if (error.message?.includes('min_stock') || error.code === '42703') {
          const { error: fbErr } = await (supabase.from('products') as any)
            .update(baseData)
            .eq('id', id);
          if (fbErr) throw fbErr;
          return;
        }
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setEditingProduct(null);
      resetForm();
      toast.success('Produk berhasil diperbarui');
    },
    onError: (error: any) => {
      toast.error('Gagal memperbarui produk', { description: error.message });
    }
  });

  // Delete Product
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.success('Produk berhasil dihapus');
    },
    onError: (error: any) => {
      toast.error('Gagal menghapus produk', { description: error.message });
    }
  });

  const resetForm = () => {
    setFormData({ name: '', price: '', capital_price: '', stock: '0', min_stock: '5', category_id: '', image_url: '' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = {
      name: formData.name,
      price: parseFloat(formData.price),
      capital_price: parseFloat(formData.capital_price || '0'),
      stock: parseInt(formData.stock || '0', 10),
      min_stock: parseInt(formData.min_stock || '5', 10),
      category_id: formData.category_id || null,
      image_url: formData.image_url || null
    };

    if (editingProduct) {
      updateMutation.mutate({ id: editingProduct.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const filteredProducts = products?.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || p.category_id === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData: any[] = XLSX.utils.sheet_to_json(worksheet);

        if (jsonData.length === 0) {
          toast.error('File kosong atau format tidak valid');
          return;
        }

        toast.info(`Memproses ${jsonData.length} produk...`);

        // Prepare data for upsert
        const productsToUpsert = jsonData.map(row => ({
          name: row.Nama || row.name || 'Produk Baru',
          price: parseFloat(row.Harga || row.price || 0),
          capital_price: parseFloat(row.HargaModal || row.capital_price || 0),
          stock: parseInt(row.Stok || row.stock || 0),
          category_id: row.KategoriID || row.category_id || null,
          image_url: row.Gambar || row.image_url || null,
          description: row.Deskripsi || row.description || ''
        }));

        const { error } = await supabase
          .from('products')
          .upsert(productsToUpsert, { onConflict: 'name' });

        if (error) throw error;

        queryClient.invalidateQueries({ queryKey: ['products'] });
        toast.success(`Berhasil mengimpor ${productsToUpsert.length} produk!`);
      } catch (err: any) {
        toast.error('Gagal mengimpor: ' + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const downloadTemplate = () => {
    const template = [
      { Nama: 'Nama Produk Contoh', Harga: 15000, HargaModal: 10000, Stok: 100, KategoriID: '', Gambar: '', Deskripsi: 'Deskripsi singkat' }
    ];
    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, "template-produk.xlsx");
  };

  const localMinStocks = getLocalMinStocks();
  const lowStockCount = (products || []).filter((p: any) => {
    const minStock = Number(p.min_stock ?? localMinStocks[p.id] ?? 5);
    return Number(p.stock || 0) <= minStock;
  }).length;

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Kelola Produk</h1>
            {lowStockCount > 0 && (
              <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-300 text-[11px] font-semibold">
                {lowStockCount} Stok Menipis
              </Badge>
            )}
          </div>
          <Dialog open={isAddOpen || !!editingProduct} onOpenChange={(open) => {
            if (!open) {
              setIsAddOpen(false);
              setEditingProduct(null);
              resetForm();
            }
          }}>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={downloadTemplate}
                className="rounded-lg border-border bg-card hidden sm:flex text-foreground font-medium text-xs h-9 px-3"
              >
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Template
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => document.getElementById('product-upload')?.click()}
                className="rounded-lg border-border bg-card text-foreground font-medium text-xs h-9 px-3"
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                Impor
                <input
                  id="product-upload"
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  className="hidden"
                  onChange={handleFileUpload}
                />
              </Button>
              <DialogTrigger asChild>
                <Button size="sm" onClick={() => setIsAddOpen(true)} className="bg-zinc-900 hover:bg-zinc-800 text-white font-medium text-xs rounded-lg h-9 px-3.5">
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Tambah
                </Button>
              </DialogTrigger>
            </div>
            <DialogContent className="w-[95vw] sm:max-w-[425px] max-h-[90vh] overflow-y-auto bg-card border-border rounded-2xl p-0">
              <DialogHeader className="bg-zinc-900 text-white px-5 py-3.5 border-b border-zinc-800 sticky top-0 z-10">
                <DialogTitle className="text-base font-bold text-white">
                  {editingProduct ? 'Edit Produk' : 'Tambah Produk'}
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-3.5 p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-xs font-medium">Nama Produk</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    required
                    className="border-border rounded-xl h-10 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="capital_price" className="text-xs font-medium">Harga Modal (Rp)</Label>
                    <Input
                      id="capital_price"
                      type="number"
                      value={formData.capital_price}
                      onChange={(e) => setFormData({...formData, capital_price: e.target.value})}
                      required
                      className="border-border rounded-xl h-10 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="price" className="text-xs font-medium">Harga Jual (Rp)</Label>
                    <Input
                      id="price"
                      type="number"
                      value={formData.price}
                      onChange={(e) => setFormData({...formData, price: e.target.value})}
                      required
                      className="border-border rounded-xl h-10 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="stock" className="text-xs font-medium">Stok</Label>
                    <Input
                      id="stock"
                      type="number"
                      min="0"
                      value={formData.stock}
                      onChange={(e) => setFormData({...formData, stock: e.target.value})}
                      required
                      className="border-border rounded-xl h-10 text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="min_stock" className="text-xs font-medium">Stok Minimum</Label>
                    <Input
                      id="min_stock"
                      type="number"
                      min="0"
                      value={formData.min_stock}
                      onChange={(e) => setFormData({...formData, min_stock: e.target.value})}
                      required
                      className="border-border rounded-xl h-10 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="category" className="text-xs font-medium">Kategori</Label>
                  <Select
                    value={formData.category_id}
                    onValueChange={(val) => setFormData({...formData, category_id: val})}
                  >
                    <SelectTrigger className="border-border rounded-xl h-10 text-sm font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border rounded-xl">
                      {categories?.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id} className="text-xs font-medium">{cat.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="image" className="text-xs font-medium">Foto</Label>
                  <div className="flex flex-col gap-3">
                    <div
                      onClick={() => document.getElementById('image-upload')?.click()}
                      className="h-32 w-full rounded-xl border border-dashed border-border bg-muted/30 flex items-center justify-center overflow-hidden relative group cursor-pointer hover:bg-muted/50 transition-colors"
                    >
                      {formData.image_url ? (
                        <>
                          <img src={formData.image_url} alt="Preview" className="h-full w-full object-cover" />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (confirm('Hapus foto ini?')) {
                                  setFormData({...formData, image_url: ''});
                                  toast.success('Foto dihapus');
                                }
                              }}
                              className="rounded-lg h-8 bg-white text-rose-600 hover:bg-rose-50 text-xs font-medium px-3 gap-1.5"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Hapus
                            </Button>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-muted-foreground">
                          <Upload className="h-5 w-5" />
                          <span className="text-xs font-medium">Upload Foto</span>
                        </div>
                      )}
                    </div>
                    <Input
                      id="image-upload"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;

                        try {
                          toast.info('Mengunggah gambar...');
                          const fileExt = file.name.split('.').pop();
                          const fileName = `${Math.random()}.${fileExt}`;
                          const filePath = `${fileName}`;

                          const { error: uploadError } = await supabase.storage
                            .from('store-logos')
                            .upload(filePath, file);

                          if (uploadError) throw uploadError;

                          const { data: { publicUrl } } = supabase.storage
                            .from('store-logos')
                            .getPublicUrl(filePath);

                          setFormData({ ...formData, image_url: publicUrl });
                          toast.success('Gambar berhasil diunggah');
                        } catch (error: any) {
                          toast.error('Gagal mengunggah gambar', { description: error.message });
                        }
                      }}
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  className="w-full bg-zinc-900 hover:bg-zinc-800 text-white h-10 rounded-xl text-xs font-medium"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {(createMutation.isPending || updateMutation.isPending) ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Simpan'
                  )}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-card p-1.5 rounded-xl border border-border w-full lg:w-auto">
          <div className="relative flex-1 sm:w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Cari produk"
              className="pl-9 bg-transparent border-none rounded-lg h-8 text-xs focus-visible:ring-0"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="hidden sm:block h-5 w-px bg-border" />
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full sm:w-[160px] bg-transparent border-none rounded-lg h-8 text-xs font-medium focus:ring-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-card border-border rounded-xl">
              <SelectItem value="all" className="text-xs font-medium">Semua Kategori</SelectItem>
              {categories?.map((cat) => (
                <SelectItem key={cat.id} value={cat.id} className="text-xs font-medium">{cat.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Product List */}
      <div className="responsive-table-container rounded-xl border border-border bg-card overflow-hidden">
        <Table className="min-w-[650px]">
          <TableHeader className="bg-muted/40">
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="text-xs font-medium">Produk</TableHead>
              <TableHead className="text-xs font-medium">Kategori</TableHead>
              <TableHead className="text-xs font-medium">Stok</TableHead>
              <TableHead className="text-xs font-medium">Harga Modal</TableHead>
              <TableHead className="text-xs font-medium">Harga Jual</TableHead>
              <TableHead className="text-right text-xs font-medium">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoadingProducts ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : filteredProducts?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                  Tidak ada produk.
                </TableCell>
              </TableRow>
            ) : (
              filteredProducts?.map((p) => (
                <TableRow key={p.id} className="border-border hover:bg-muted/30 transition-colors">
                  <TableCell className="py-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-lg bg-muted/40 flex items-center justify-center shrink-0 border border-border">
                        {p.image_url ? (
                          <img src={p.image_url} alt={p.name} className="h-full w-full object-cover rounded-lg" />
                        ) : (
                          <Package className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="text-xs font-medium text-foreground truncate max-w-[220px]">
                        {p.name}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="py-2.5">
                    <span className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {p.categories?.name || '-'}
                    </span>
                  </TableCell>
                  <TableCell className="py-2.5">
                    {(() => {
                      const stockVal = Number(p.stock || 0);
                      const minVal = Number((p as any).min_stock ?? localMinStocks[p.id] ?? 5);
                      return (
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "font-semibold text-xs tabular-nums",
                            stockVal <= 0 ? "text-rose-600" : stockVal <= minVal ? "text-amber-600" : "text-foreground"
                          )}>
                            {stockVal}
                          </span>
                          {stockVal <= 0 ? (
                            <Badge variant="outline" className="bg-rose-500/10 text-rose-600 border-rose-300 text-[10px] px-1.5 py-0 font-semibold">
                              Habis
                            </Badge>
                          ) : stockVal <= minVal ? (
                            <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-300 text-[10px] px-1.5 py-0 font-semibold">
                              Menipis (Min {minVal})
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-300 text-[10px] px-1.5 py-0 font-semibold">
                              Aman
                            </Badge>
                          )}
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground tabular-nums py-2.5">
                    Rp {p.capital_price ? p.capital_price.toLocaleString('id-ID') : '0'}
                  </TableCell>
                  <TableCell className="text-xs font-semibold text-foreground tabular-nums py-2.5">
                    Rp {p.price.toLocaleString('id-ID')}
                  </TableCell>
                  <TableCell className="text-right py-2.5">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setEditingProduct(p);
                          setFormData({
                            name: p.name,
                            price: p.price.toString(),
                            capital_price: (p.capital_price || 0).toString(),
                            stock: (p.stock || 0).toString(),
                            min_stock: String((p as any).min_stock ?? localMinStocks[p.id] ?? 5),
                            category_id: p.category_id || '',
                            image_url: p.image_url || ''
                          });
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-lg text-muted-foreground hover:text-red-600"
                        onClick={() => {
                          if (confirm('Hapus produk ini?')) {
                            deleteMutation.mutate(p.id);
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

// Simple cn helper for standard tailwind merging inside component
function cn(...inputs: any[]) {
    return inputs.filter(Boolean).join(' ');
}
