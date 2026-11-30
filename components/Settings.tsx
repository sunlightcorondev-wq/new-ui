
import React, { useState, useEffect } from 'react';
import { Department } from '../types';
import { DEPARTMENTS } from '../constants';
import { verifyAdminPassword, verifyDepartmentPassword, isDepartmentPasswordSet, updateDepartmentPassword } from '../services/database';
import { Save, Lock, ShieldCheck, ShieldAlert, KeyRound, Shield, Eye, EyeOff, X, HelpCircle, Moon, Sun, Image as ImageIcon, LogIn, User as UserIcon, RefreshCw, Zap, Volume2, VolumeX, Play, Check } from 'lucide-react';
import { toast } from 'sonner';
import { playNotificationChime, ChimeType } from '../src/utils/audioChime';
import { PageHeader } from '../src/components/PageHeader';
import { Switch } from '../src/components/Switch';

interface SettingsProps {
  defaultDept: Department | null;
  availableDepartments: Department[];
  onSave: (dept: Department | null) => void;
  isAdmin: boolean;
  onAdminToggle: (active: boolean) => void;
  isDarkMode: boolean;
  onThemeToggle: (active: boolean) => void;
  bgConfig: { bgUrlDark?: string; bgUrlLight?: string };
  onUpdateBgConfig: (config: { bgUrlDark?: string; bgUrlLight?: string }) => void;
  isLightestMode: boolean;
  onLightestModeToggle: (active: boolean) => void;
  chimeEnabled: boolean;
  onChimeEnabledToggle: (active: boolean) => void;
  chimeType: ChimeType;
  onChimeTypeChange: (type: ChimeType) => void;
  chimeVolume: number;
  onChimeVolumeChange: (vol: number) => void;
  warehouseInventoryEnabled?: boolean;
  onWarehouseInventoryToggle?: (enabled: boolean) => void;
}

type VerifyingAction = 'save_settings' | 'activate_admin' | null;

export default function Settings({ 
  defaultDept, 
  availableDepartments,
  onSave, 
  isAdmin, 
  onAdminToggle,
  isDarkMode,
  onThemeToggle,
  bgConfig,
  onUpdateBgConfig,
  isLightestMode,
  onLightestModeToggle,
  chimeEnabled,
  onChimeEnabledToggle,
  chimeType,
  onChimeTypeChange,
  chimeVolume,
  onChimeVolumeChange,
  warehouseInventoryEnabled = true,
  onWarehouseInventoryToggle
}: SettingsProps) {
  const [selectedDept, setSelectedDept] = useState<Department | null>(defaultDept);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verifyingAction, setVerifyingAction] = useState<VerifyingAction>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  const [bgDark, setBgDark] = useState(bgConfig.bgUrlDark || '');
  const [bgLight, setBgLight] = useState(bgConfig.bgUrlLight || '');

  // Department password change states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [hasDeptPassword, setHasDeptPassword] = useState(true);

  useEffect(() => {
    const checkDeptPass = async () => {
      if (defaultDept) {
        const hasSet = await isDepartmentPasswordSet(defaultDept);
        setHasDeptPassword(hasSet);
      }
    };
    checkDeptPass();
  }, [defaultDept]);

  const handleChangeDeptPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!defaultDept) {
      toast.error('No department selected/logged in.');
      return;
    }
    if (!newPassword.trim()) {
      toast.error('New password cannot be empty.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      if (hasDeptPassword) {
        const isCurrentValid = await verifyDepartmentPassword(defaultDept, currentPassword);
        if (!isCurrentValid) {
          toast.error('Incorrect current password.');
          setIsUpdatingPassword(false);
          return;
        }
      }

      const success = await updateDepartmentPassword(defaultDept, newPassword);
      if (success) {
        toast.success(`Password for ${defaultDept} updated successfully!`);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setHasDeptPassword(true);
      } else {
        toast.error('Failed to update department password.');
      }
    } catch (err: any) {
      toast.error('Error changing password: ' + err.message);
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  useEffect(() => {
    setBgDark(bgConfig.bgUrlDark || '');
    setBgLight(bgConfig.bgUrlLight || '');
  }, [bgConfig]);

  const startVerification = (action: VerifyingAction) => {
    setVerifyingAction(action);
    setFeedback(null);
    setPassword('');
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isValid = await verifyAdminPassword(password);
      
      if (isValid) {
        if (verifyingAction === 'save_settings') {
          onSave(selectedDept);
          setFeedback({ type: 'success', message: 'Preferences updated!' });
        } else if (verifyingAction === 'activate_admin') {
          onAdminToggle(true);
          setFeedback({ type: 'success', message: 'Admin Access granted!' });
        }
        setVerifyingAction(null);
        setPassword('');
        setTimeout(() => setFeedback(null), 3000);
      } else {
        setFeedback({ type: 'error', message: 'Unauthorized token.' });
      }
    } catch (error) {
      console.error(error);
      setFeedback({ type: 'error', message: 'Verification error.' });
    }
  };

  return (
    <div className="view-shell mx-auto max-w-5xl space-y-5 pb-10 animate-in fade-in duration-300">
      <PageHeader
        eyebrow="Account & system"
        title="Settings"
        description="Department access, appearance, notification sounds and warehouse permissions."
        actions={
          isAdmin ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-maroon-bg/15 bg-maroon-bg/[0.06] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-maroon-text dark:border-gold-bg/20 dark:bg-gold-bg/10 dark:text-[#e2c15c]">
              <ShieldCheck size={12} />
              Administrator
            </span>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column - General, Appearance, Backgrounds */}
        <div className="space-y-6">
          {/* General Card */}
          <div className="space-y-5 rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85">
            <section className="space-y-3">
              <div className="mb-1 border-b border-stone-100 pb-2.5 dark:border-white/[0.06]">
                <h3 className="section-label">General</h3>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Access Department</label>
                  <div className="relative">
                    <select 
                      value={selectedDept || ""} 
                      onChange={e => setSelectedDept(e.target.value ? (e.target.value as Department) : null)}
                      className={`w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-4 py-3 rounded-xl text-xs font-bold focus:ring-4 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 outline-none appearance-none transition-all ${
                        selectedDept ? 'text-stone-900 dark:text-stone-100' : 'text-stone-400 dark:text-stone-500'
                      }`}
                    >
                      <option value="">Select Department...</option>
                      {availableDepartments.map(d => <option key={d} value={d} className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100">{d}</option>)}
                    </select>
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-stone-300 dark:text-stone-600">
                      {selectedDept ? <Shield size={12} /> : <HelpCircle size={12} />}
                    </div>
                  </div>
                </div>
                
                <button 
                  disabled={!!verifyingAction}
                  onClick={() => startVerification('save_settings')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-maroon-bg py-3 text-xs font-semibold text-[#f2dd9b] transition-colors hover:bg-[#5d0606] disabled:opacity-50 active:scale-[0.99]"
                >
                  <Save size={14} /> Save preferences
                </button>
              </div>
            </section>
          </div>

          {/* Appearance Card */}
          <div className="space-y-5 rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85">
            <section className="space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <h3 className="section-label">Appearance</h3>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-stone-200/70 bg-stone-50/60 px-4 py-3 transition-colors dark:border-white/[0.06] dark:bg-white/[0.03]">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-stone-500 shadow-sm dark:bg-white/10 dark:text-gold-bg">
                    {isDarkMode ? <Moon size={15} /> : <Sun size={15} />}
                  </span>
                  <div>
                    <h4 className="text-[13px] font-medium text-stone-900 dark:text-stone-100">Dark mode</h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">Easier on the eyes during night shifts</p>
                  </div>
                </div>
                <Switch checked={isDarkMode} onChange={(next) => onThemeToggle(next)} label="Dark mode" />
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-stone-50/60 p-4 transition-colors dark:border-white/[0.06] dark:bg-white/[0.03]">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-[13px] font-medium text-stone-900 dark:text-stone-100">Lightest mode</h4>
                      <span className="rounded-md bg-stone-200/70 px-1.5 py-0.5 text-[10px] font-medium text-stone-500 dark:bg-white/10 dark:text-stone-400">
                        Lenovo Tab M8 HD
                      </span>
                      {isLightestMode && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-gold-bg/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#8a6a12] dark:text-[#e2c15c]">
                          <Zap size={9} className="fill-current" /> On
                        </span>
                      )}
                    </div>
                    <p className="max-w-prose text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
                      For low-spec tablets. Removes backdrop blur, paints a solid backdrop, drops heavy animations and
                      shadows, and keeps long tables smooth — no visual debt if you leave it off.
                    </p>
                    {typeof window !== 'undefined' && /TB-?8505|Lenovo\s+Tab\s+M8/i.test(navigator.userAgent || '') && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                        <Check size={10} /> Tablets profile detected
                      </span>
                    )}
                  </div>
                  <Switch checked={isLightestMode} onChange={(next) => onLightestModeToggle(next)} label="Lightest mode" />
                </div>
              </div>
            </section>
          </div>

          {/* Backgrounds Card */}
          {defaultDept === 'Purchasing' && (
            <div className="space-y-5 rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85">
              <section className="space-y-3">
                <div className="mb-1 border-b border-stone-100 pb-2.5 dark:border-white/[0.06]">
                  <h3 className="section-label">Backdrop</h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="mb-1 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Dark Mode URL</label>
                    <input 
                      type="text" 
                      value={bgDark}
                      onChange={e => setBgDark(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-3 py-2 rounded-lg text-[10px] font-bold focus:ring-2 focus:ring-maroon-bg/20 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="mb-1 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Light Mode URL</label>
                    <input 
                      type="text" 
                      value={bgLight}
                      onChange={e => setBgLight(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-3 py-2 rounded-lg text-[10px] font-bold focus:ring-2 focus:ring-maroon-bg/20 outline-none transition-all"
                    />
                  </div>
                  <button 
                    onClick={() => onUpdateBgConfig({ bgUrlDark: bgDark, bgUrlLight: bgLight })}
                    className="w-full py-2 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-lg text-[11px] font-semibold uppercase tracking-[0.12em] hover:bg-stone-200 dark:hover:bg-stone-700 transition-all flex items-center justify-center gap-2 border border-stone-200 dark:border-stone-700"
                  >
                    <ImageIcon size={12} /> Update Backgrounds
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Warehouse Inventory Control Card (Purchasing Only) */}
          {defaultDept === 'Purchasing' && (
            <div className="space-y-5 rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85">
              <section className="space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="section-label">Warehouse Inventory Control</h3>
                </div>

                <div className="flex items-center justify-between p-3.5 bg-stone-50 dark:bg-stone-950 rounded-xl border border-stone-200 dark:border-stone-800">
                  <div>
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">Warehouse Inventory for All Departments</p>
                    <p className="text-[10px] text-stone-500 dark:text-stone-400">Turn on or off warehouse inventory access globally</p>
                  </div>
                  <Switch checked={warehouseInventoryEnabled} onChange={(next) => onWarehouseInventoryToggle && onWarehouseInventoryToggle(next)} label="Warehouse inventory access" />
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Right Column - Notification Sounds, Security */}
        <div className="space-y-6">
          {/* Notification Sounds Card */}
          <div className="space-y-5 rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85">
            <section className="space-y-3">
              <div className="mb-1 border-b border-stone-100 pb-2.5 dark:border-white/[0.06]">
                <h3 className="section-label">Notification sounds</h3>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-stone-200/70 bg-stone-50/60 px-4 py-3 transition-colors dark:border-white/[0.06] dark:bg-white/[0.03]">
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-stone-500 shadow-sm dark:bg-white/10 dark:text-stone-300">
                    {chimeEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  </span>
                  <div>
                    <h4 className="text-[13px] font-medium text-stone-900 dark:text-stone-100">Chime on new requests</h4>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">A soft tone plays when a request needs you</p>
                  </div>
                </div>
                <Switch checked={chimeEnabled} onChange={(next) => onChimeEnabledToggle(next)} label="Notification chime" />
              </div>

              {chimeEnabled && (
                <div className="space-y-3.5 rounded-xl border border-stone-200/70 bg-stone-50/60 p-3.5 animate-in slide-in-from-top-1 duration-200 dark:border-white/[0.06] dark:bg-white/[0.02]">
                  <div>
                    <label className="mb-1 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Chime Tone Style</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['bell', 'executive', 'marimba', 'ping'] as const).map((type) => {
                        const labels: Record<string, string> = {
                          bell: 'Concierge bell',
                          executive: 'Luxe chime',
                          marimba: 'Marimba trio',
                          ping: 'Minimal ping'
                        };
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => onChimeTypeChange(type)}
                            className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[11px] font-medium transition-colors ${
                              chimeType === type
                                ? 'border-maroon-bg/30 bg-white text-stone-900 shadow-sm dark:border-gold-bg/30 dark:bg-white/10 dark:text-stone-100'
                                : 'border-transparent bg-stone-100/70 text-stone-500 hover:bg-stone-100 dark:bg-white/[0.04] dark:text-stone-400 dark:hover:bg-white/[0.07]'
                            }`}
                          >
                            <span>{labels[type]}</span>
                            {chimeType === type && <Check size={10} className="shrink-0 text-maroon-bg dark:text-gold-bg" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1 ml-1">
                      <label className="block text-[11px] font-medium text-stone-500 dark:text-stone-400">Chime volume</label>
                      <span className="font-mono text-[10px] text-stone-400">{Math.round(chimeVolume * 100)}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <VolumeX size={11} className="text-stone-400" />
                      <input 
                        type="range" 
                        min="0" 
                        max="1" 
                        step="0.05"
                        value={chimeVolume}
                        onChange={e => onChimeVolumeChange(parseFloat(e.target.value))}
                        className="h-1 flex-1 cursor-pointer appearance-none rounded-lg bg-stone-200 accent-maroon-bg dark:bg-white/15"
                      />
                      <Volume2 size={11} className="text-stone-400" />
                    </div>
                  </div>

                  <button 
                    type="button"
                    onClick={() => {
                      playNotificationChime(chimeType, chimeVolume);
                      toast.success('Notification chime tested!');
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white py-2 text-[11px] font-semibold text-stone-700 transition-colors hover:bg-stone-50 active:scale-[0.99] dark:border-white/10 dark:bg-white/[0.05] dark:text-stone-200 dark:hover:bg-white/10"
                  >
                    <Play size={10} className="fill-current" /> Play test chime
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* Department Security & Password */}
          {defaultDept && (
            <div className="space-y-5 rounded-xl border border-stone-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:border-white/[0.07] dark:bg-stone-900/85">
              <section className="space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-1 h-4 bg-red-500 rounded-full"></div>
                  <h3 className="section-label">Security</h3>
                </div>

                <div className="p-3 bg-stone-50 dark:bg-stone-950 rounded-xl border border-stone-100 dark:border-stone-800 space-y-3">
                  <div>
                    <h4 className="text-[10px] font-extrabold text-stone-800 dark:text-stone-200 uppercase tracking-tight">Change Department Password</h4>
                    <p className="text-[10px] text-stone-500 dark:text-stone-400 font-medium italic">Update access token for {defaultDept}</p>
                  </div>

                  <form onSubmit={handleChangeDeptPassword} className="space-y-2.5">
                    {hasDeptPassword && (
                      <div>
                        <label className="mb-1 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Current Password</label>
                        <div className="relative">
                          <input 
                            required
                            type={showCurrentPassword ? "text" : "password"} 
                            value={currentPassword}
                            onChange={e => setCurrentPassword(e.target.value)}
                            placeholder="Enter current password..."
                            className="w-full bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 py-2 rounded-lg text-[10px] font-bold outline-none transition-all"
                          />
                          <button 
                            type="button" 
                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                          >
                            {showCurrentPassword ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">New Password</label>
                      <div className="relative">
                        <input 
                          required
                          type={showNewPassword ? "text" : "password"} 
                          value={newPassword}
                          onChange={e => setNewPassword(e.target.value)}
                          placeholder="Enter new password..."
                          className="w-full bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 py-2 rounded-lg text-[10px] font-bold outline-none transition-all"
                        />
                        <button 
                          type="button" 
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                        >
                          {showNewPassword ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 ml-0.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Confirm New Password</label>
                      <div className="relative">
                        <input 
                          required
                          type={showConfirmPassword ? "text" : "password"} 
                          value={confirmPassword}
                          onChange={e => setConfirmPassword(e.target.value)}
                          placeholder="Confirm new password..."
                          className="w-full bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 py-2 rounded-lg text-[10px] font-bold outline-none transition-all"
                        />
                        <button 
                          type="button" 
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                        >
                          {showConfirmPassword ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                      </div>
                    </div>

                    <button 
                      type="submit"
                      disabled={isUpdatingPassword}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-maroon-bg py-2.5 text-[11px] font-semibold text-[#f2dd9b] transition-colors hover:bg-[#5d0606] disabled:opacity-50 active:scale-[0.99]"
                    >
                      {isUpdatingPassword ? <RefreshCw size={11} className="animate-spin" /> : <Lock size={11} />} Update password
                    </button>
                  </form>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Popovers, authorization forms, and feedback banners span elegantly */}
      {(verifyingAction || feedback) && (
        <div className="max-w-2xl mx-auto space-y-4">
          {verifyingAction && (
            <div className="animate-in zoom-in-95 fade-in duration-300">
              <form onSubmit={handleVerify} className="space-y-3 rounded-xl border border-maroon-bg/40 bg-[#2d0202] p-5 text-stone-100 shadow-xl">
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-1.5">
                    <Lock size={12} />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em]">Verify Admin</span>
                  </div>
                  <button type="button" onClick={() => setVerifyingAction(null)} className="p-1 hover:bg-white/10 rounded-full"><X size={12} /></button>
                </div>
                <div className="relative">
                  <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                  <input required autoFocus type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Token..."  className="w-full bg-black/30 border border-white/10 pl-9 pr-10 py-2.5 rounded-lg focus:ring-4 focus:ring-gold-text/10 outline-none text-xs font-bold text-white placeholder:text-white/20 transition-all" />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white">{showPassword ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
                <button type="submit" className="w-full rounded-lg bg-gold-bg py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[#2d0202] transition-all hover:brightness-105 active:scale-[0.99]">Authorize</button>
              </form>
            </div>
          )}

          {feedback && (
            <div className={`p-4 rounded-xl flex items-center gap-3 animate-in slide-in-from-bottom-1 duration-300 ${feedback.type === 'success' ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 border border-green-100 dark:border-green-900/50 shadow-lg' : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-100 dark:border-red-900/50 shadow-lg'}`}>
              <div className={`p-1.5 rounded-lg ${feedback.type === 'success' ? 'bg-green-100 dark:bg-green-900/50' : 'bg-red-100 dark:bg-red-900/50'}`}>
                {feedback.type === 'success' ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em]">{feedback.message}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
