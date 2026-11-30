import React, { useState } from 'react';
import { ShieldCheck, KeyRound, Eye, EyeOff, LogIn, ChevronDown, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { Department } from '../../types';
import { verifyDepartmentPassword } from '../../services/database';
import { SunlightTextLogo } from './SunlightTextLogo';
import { toast } from 'sonner';

interface LoginGateProps {
  onLogin: (dept: Department) => void;
  availableDepartments: Department[];
}

export const LoginGate: React.FC<LoginGateProps> = ({ onLogin, availableDepartments }) => {
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDept) {
      toast.error('Please select your department');
      return;
    }
    
    setIsVerifying(true);
    try {
      const isValid = await verifyDepartmentPassword(selectedDept, password);
      if (isValid) {
        localStorage.setItem('sunlight_has_logged_in_once', 'true');
        onLogin(selectedDept);
        toast.success(`Access granted to ${selectedDept}`);
      } else {
        toast.error('Invalid authorization token');
      }
    } catch (error) {
      toast.error('Connection error');
      console.error(error);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#140303] p-5 sm:p-8">
      {/* A single, soft key light instead of layered blur orbs */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(55% 45% at 50% 30%, rgba(124, 14, 14, 0.5) 0%, rgba(20, 3, 3, 0) 72%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3"
        style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.45), rgba(0,0,0,0))' }}
        aria-hidden="true"
      />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-[380px]"
      >
        <div className="mb-8 flex flex-col items-center">
          <div className="scale-105">
            <SunlightTextLogo light />
          </div>
          <div className="mt-5 flex items-center gap-3">
            <span className="h-px w-10 bg-[#e2c15c]/25" aria-hidden="true" />
            <span className="text-[10px] font-medium uppercase tracking-[0.24em] text-[#e2c15c]/70">
              Purchasing Department
            </span>
            <span className="h-px w-10 bg-[#e2c15c]/25" aria-hidden="true" />
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.09] bg-white/[0.035] shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-md">
          <div className="border-b border-white/[0.07] px-6 py-4">
            <h1 className="font-serif text-lg leading-snug text-white">Sign in to your department</h1>
            <p className="mt-0.5 text-[11px] text-stone-400">Use the access token issued by the purchasing office.</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4 p-6">
            <div>
              <label htmlFor="login-dept" className="mb-1.5 block text-[11px] font-medium text-stone-400">
                Department
              </label>
              <div className="relative">
                <ShieldCheck size={15} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-stone-500" />
                <select
                  id="login-dept"
                  value={selectedDept || ''}
                  onChange={e => setSelectedDept(e.target.value as Department)}
                  className="w-full cursor-pointer appearance-none rounded-xl border border-white/10 bg-black/30 py-3 pl-10 pr-9 text-[13px] font-medium text-white outline-none transition-colors hover:border-white/20 focus:border-gold-bg/50"
                >
                  <option value="">Select department…</option>
                  {availableDepartments.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-500" />
              </div>
            </div>

            <div>
              <label htmlFor="login-token" className="mb-1.5 block text-[11px] font-medium text-stone-400">
                Access token
              </label>
              <div className="group relative">
                <KeyRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500 transition-colors group-focus-within:text-[#e2c15c]" />
                <input
                  id="login-token"
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-white/10 bg-black/30 py-3 pl-10 pr-11 text-[13px] font-medium text-white outline-none transition-colors placeholder:text-stone-500 hover:border-white/20 focus:border-gold-bg/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-500 transition-colors hover:text-white"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifying}
              className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#d8b545] to-gold-bg py-3 text-[12px] font-bold uppercase tracking-[0.12em] text-[#2d0202] shadow-[0_10px_24px_-14px_rgba(197,160,40,0.9)] transition-all hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isVerifying ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#2d0202]/25 border-t-[#2d0202]" />
              ) : (
                <>
                  <LogIn size={15} />
                  Enter workspace
                  <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-[10px] uppercase tracking-[0.2em] text-stone-600">
          Authorized personnel only
        </p>
      </motion.div>
    </div>
  );
};
