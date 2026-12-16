import { useState, type FormEvent } from 'react';
import { Lock, ArrowRight, ShieldCheck } from 'lucide-react';
import { VersaLogo } from './VersaLogo';
import { useVersa } from '../context/VersaContext';

export function PinLockScreen() {
  const { unlockSession } = useVersa();
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await unlockSession(pin.trim());
    } catch (err) {
      setError((err as Error).message || 'PIN inválido.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-3xl bg-[#131930]/90 border border-slate-700/50 p-8 shadow-2xl backdrop-blur-xl">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-16 h-16 rounded-2xl bg-[#0D1224] border border-indigo-500/30 flex items-center justify-center mb-4 shadow-lg shadow-indigo-950/50">
            <VersaLogo size={42} />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Versa</h1>
          <p className="text-xs font-semibold tracking-[0.25em] text-slate-400 uppercase mt-1">
            Daily Utility Suite
          </p>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl bg-indigo-950/40 border border-indigo-500/20 px-3.5 py-2.5 text-xs text-indigo-200 mb-6">
          <ShieldCheck className="w-4 h-4 text-[#15B8DF] shrink-0" />
          <span>Instancia protegida por PIN de acceso privado.</span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="versa-pin" className="block text-xs font-medium text-slate-300 mb-1.5">
              Clave o PIN de acceso
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="versa-pin"
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Introduce tu PIN..."
                autoFocus
                className="w-full rounded-xl bg-[#0B1020] border border-slate-700/70 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#15B8DF] focus:ring-1 focus:ring-[#15B8DF]"
              />
            </div>
            {error && <p className="text-xs text-rose-400 mt-2">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={submitting || !pin.trim()}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#15B8DF] via-[#5B48CE] to-[#22C883] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-cyan-950/40 hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
          >
            <span>{submitting ? 'Verificando...' : 'Desbloquear Suite'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
