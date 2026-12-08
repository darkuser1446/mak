'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Phone, Lock, Loader2, AlertCircle } from 'lucide-react';

export default function MRLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const submittedPhone = (phone || phoneRef.current?.value || '').trim();
    const submittedPin = (pin || pinRef.current?.value || '').replace(/\D/g, '').slice(0, 4);

    if (submittedPin.length !== 4) {
      setError('Enter your 4-digit PIN.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/mr-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: submittedPhone, pin: submittedPin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Login failed. Please check your number and PIN.');
        return;
      }
      router.replace('/mr');
      router.refresh();
    } catch {
      setError('Network error. Check your internet connection.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-8 max-w-md mx-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div className="space-y-1 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-teal-700 text-white font-bold text-lg flex items-center justify-center">
            MR
          </div>
          <h1 className="text-xl font-bold text-slate-900 pt-2">MR Login</h1>
          <p className="text-sm text-slate-500">Enter your registered mobile number and 4-digit PIN</p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="mr-phone" className="block text-sm font-medium text-slate-700">
              Mobile Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={phoneRef}
                id="mr-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={13}
                required
                placeholder="10-digit mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="mr-pin" className="block text-sm font-medium text-slate-700">
              4-Digit PIN
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={pinRef}
                id="mr-pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="current-password"
                maxLength={4}
                required
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 tracking-[0.5em] font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-semibold text-base flex items-center justify-center gap-2 transition"
          >
            {loading && <Loader2 className="w-5 h-5 animate-spin" />}
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <div className="pt-2 border-t border-slate-100 text-center">
          <Link href="/admin/login" className="text-xs text-slate-500 hover:text-slate-700">
            Admin login →
          </Link>
        </div>
      </div>
    </main>
  );
}
