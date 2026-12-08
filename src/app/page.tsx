import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck, Smartphone, ArrowRight } from 'lucide-react';
import { getAuthenticatedProfile } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  try {
    const auth = await getAuthenticatedProfile();
    if (auth?.profile.role === 'mr') {
      redirect('/mr');
    }
    if (auth?.profile.role === 'admin') {
      redirect('/admin');
    }
  } catch {
    // Env not configured or no active session — render landing portal choice
  }

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-teal-700 text-white font-bold text-xl shadow-sm">
            MR
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            MR Daily Tracking
          </h1>
          <p className="text-sm text-slate-600">
            Fast field visit reporting &amp; live territory visibility
          </p>
        </div>

        <div className="space-y-3">
          <Link
            href="/mr/login"
            className="flex items-center justify-between p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-teal-600 transition"
          >
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-teal-50 text-teal-700">
                <Smartphone className="w-6 h-6" />
              </div>
              <div>
                <div className="font-semibold text-slate-900">MR Field App</div>
                <div className="text-xs text-slate-500">Log in with mobile number &amp; 4-digit PIN</div>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-slate-400" />
          </Link>

          <Link
            href="/admin/login"
            className="flex items-center justify-between p-5 rounded-2xl bg-white border border-slate-200 shadow-sm hover:border-slate-400 transition"
          >
            <div className="flex items-center gap-4">
              <div className="p-3 rounded-xl bg-slate-100 text-slate-700">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="font-semibold text-slate-900">Admin Dashboard</div>
                <div className="text-xs text-slate-500">Live field tracking, reports &amp; Excel export</div>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-slate-400" />
          </Link>
        </div>
      </div>
    </main>
  );
}
