import { useState, useEffect } from 'react';
import { useAuth, getDefaultRouteForRole } from '@/hooks/useAuth';
import { useStoreConfig } from '@/hooks/useStoreConfig';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Store, Mail, Lock, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function Login() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const { user, signIn, signUp, signOut } = useAuth();
  const { data: config } = useStoreConfig();
  const navigate = useNavigate();

  const storeName = config?.store_name || 'WUDkopi';
  const logoSrc = logoError ? "/wudkopi-logo.png" : (config?.logo_url || "/wudkopi-logo.png");

  useEffect(() => {
    // Hanya bersihkan sesi jika sebelumnya memang ada user yang login
    if (user) {
      signOut();
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { data, error, profile } = await signIn(email.trim(), password);
        if (error) {
          toast.error('Login gagal', { description: error.message });
        } else {
          toast.success('Selamat Datang!', { description: 'Berhasil masuk ke sistem.' });

          const role = profile?.role || data?.user?.user_metadata?.role;
          navigate(getDefaultRouteForRole(role), { replace: true });
        }
      } else {
        const { error } = await signUp(email.trim(), password);
        if (error) {
          toast.error('Registrasi gagal', { description: error.message });
        } else {
          toast.success('Registrasi berhasil!', {
            description: 'Silakan cek email untuk verifikasi akun.',
          });
          setIsLogin(true);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4 font-sans">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card p-1.5 overflow-hidden">
            <img
              src={logoSrc}
              onError={() => setLogoError(true)}
              alt={storeName}
              className="h-full w-full object-contain"
            />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">{storeName}</h1>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-base font-bold text-foreground mb-4">
            {isLogin ? 'Masuk' : 'Daftar Akun'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-medium text-foreground">
                Email
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="pl-9 h-10 bg-background border-border rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-medium text-foreground">
                Password
              </Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="pl-9 h-10 bg-background border-border rounded-xl text-sm"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-10 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-xl mt-1"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isLogin ? (
                'Masuk'
              ) : (
                'Daftar'
              )}
            </Button>
          </form>

          <div className="mt-4 pt-4 border-t border-border text-center">
            <button
              type="button"
              onClick={() => setIsLogin(!isLogin)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              {isLogin ? 'Daftar akun baru' : 'Sudah punya akun? Masuk'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
