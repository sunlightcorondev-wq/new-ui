
import React, { useState, useEffect } from 'react';
import { Department } from '../types';
import { DEPARTMENTS } from '../constants';
import { verifyAdminPassword, verifyDepartmentPassword, isDepartmentPasswordSet, updateDepartmentPassword } from '../services/database';
import { Save, Lock, ShieldCheck, ShieldAlert, KeyRound, Shield, Eye, EyeOff, X, HelpCircle, Moon, Sun, Image as ImageIcon, LogIn, User as UserIcon, RefreshCw, Zap, Volume2, VolumeX, Play, Check } from 'lucide-react';
import { toast } from 'sonner';
import { playNotificationChime, ChimeType } from '../src/utils/audioChime';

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
    <div className="max-w-6xl mx-auto space-y-6 animate-in fade-in duration-500 pb-10">
      <div className="flex justify-between items-end px-1">
        <div>
          <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100 tracking-tight">Preferences</h2>
          <p className="text-xs text-stone-500 dark:text-stone-400 font-medium italic mt-1">Global configuration</p>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-1 px-2 py-1 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded-full border border-red-100 dark:border-red-900/50 shadow-sm animate-pulse">
            <ShieldCheck size={12} />
            <span className="text-[9px] font-black uppercase tracking-widest">Admin</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column - General, Appearance, Backgrounds */}
        <div className="space-y-6">
          {/* General Card */}
          <div className="bg-white/70 dark:bg-stone-900/70 p-5 rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm space-y-6 transition-colors backdrop-blur-sm">
            <section className="space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-1 h-4 maroon-bg rounded-full"></div>
                <h3 className="text-[9px] font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em]">General</h3>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-[8px] font-black text-stone-400 uppercase mb-1.5 ml-1 tracking-wider">Access Department</label>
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
                  className="w-full py-3.5 maroon-accent-bg gold-text rounded-xl font-black text-[9px] uppercase tracking-widest shadow-lg active:scale-[0.98] disabled:opacity-50 transition-all flex items-center justify-center gap-2 border border-red-900/10 dark:border-white/5"
                >
                  <Save size={14} /> Save Preferences
                </button>
              </div>
            </section>
          </div>

          {/* Appearance Card */}
          <div className="bg-white/70 dark:bg-stone-900/70 p-5 rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm space-y-6 transition-colors backdrop-blur-sm">
            <section className="space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-1 h-4 maroon-bg rounded-full"></div>
                <h3 className="text-[9px] font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em]">Appearance</h3>
              </div>

              <div className="p-3 bg-stone-50 dark:bg-stone-950 rounded-xl border border-stone-100 dark:border-stone-800 flex items-center justify-between transition-colors">
                <div>
                  <h4 className="text-[10px] font-black text-stone-800 dark:text-stone-200 uppercase tracking-tight">Dark Mode</h4>
                  <p className="text-[8px] text-stone-500 dark:text-stone-400 font-medium italic">Adjust visual theme</p>
                </div>
                <button 
                  onClick={() => onThemeToggle(!isDarkMode)}
                  className={`w-12 h-6 rounded-full transition-all relative ${isDarkMode ? 'bg-stone-800' : 'bg-stone-200'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full transition-all flex items-center justify-center ${isDarkMode ? 'left-7 bg-indigo-500' : 'left-1 bg-white shadow-sm'}`}>
                    {isDarkMode ? <Moon size={10} className="text-white" /> : <Sun size={10} className="text-amber-500" />}
                  </div>
                </button>
              </div>

              <div className="p-4 bg-stone-50 dark:bg-stone-950 rounded-2xl border border-stone-200 dark:border-stone-800 flex items-start justify-between gap-4 transition-colors">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-black text-stone-900 dark:text-stone-100 uppercase tracking-tight">
                      Lightest Mode (Lenovo Tab M8 HD Profile)
                    </h4>
                    {isLightestMode && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-stone-950 text-[8px] font-black uppercase tracking-wider">
                        ⚡ Active
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-stone-600 dark:text-stone-400 font-medium leading-relaxed">
                    Designed for <strong className="text-stone-800 dark:text-stone-200">Lenovo Tab M8 HD (2nd Gen) TB-8505F</strong> and low-spec tablets. Completely removes GPU blur filters (<code className="text-[9px] bg-stone-200 dark:bg-stone-800 px-1 py-0.5 rounded">backdrop-blur</code>), disables fixed background repaints, turns off heavy animations, flattens shadows, and limits DOM table sizes for zero-lag 60fps operation.
                  </p>
                  {typeof window !== 'undefined' && /TB-?8505|Lenovo\s+Tab\s+M8/i.test(navigator.userAgent || '') && (
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[9px] font-black uppercase tracking-wider border border-emerald-300 dark:border-emerald-800">
                        ✓ Lenovo Tab M8 (TB-8505F) Detected
                      </span>
                    </div>
                  )}
                </div>
                <button 
                  type="button"
                  onClick={() => onLightestModeToggle(!isLightestMode)}
                  className={`w-14 h-7 rounded-full transition-all relative shrink-0 cursor-pointer ${isLightestMode ? 'bg-amber-500 ring-2 ring-amber-300/50' : 'bg-stone-200 dark:bg-stone-800'}`}
                  title={isLightestMode ? "Disable Lightest Mode" : "Enable Lightest Mode (Lenovo Tab M8 Optimized)"}
                >
                  <div className={`absolute top-1 w-5 h-5 rounded-full transition-all flex items-center justify-center ${isLightestMode ? 'left-8 bg-stone-950 shadow-sm' : 'left-1 bg-white shadow-sm'}`}>
                    <Zap size={11} className={isLightestMode ? 'text-amber-400 fill-amber-400' : 'text-stone-400'} />
                  </div>
                </button>
              </div>
            </section>
          </div>

          {/* Backgrounds Card */}
          {defaultDept === 'Purchasing' && (
            <div className="bg-white/70 dark:bg-stone-900/70 p-5 rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm space-y-6 transition-colors backdrop-blur-sm animate-in slide-in-from-bottom-2 duration-300">
              <section className="space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-1 h-4 maroon-bg rounded-full"></div>
                  <h3 className="text-[9px] font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em]">Backgrounds</h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-wider">Dark Mode URL</label>
                    <input 
                      type="text" 
                      value={bgDark}
                      onChange={e => setBgDark(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-3 py-2 rounded-lg text-[10px] font-bold focus:ring-2 focus:ring-maroon-bg/20 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-wider">Light Mode URL</label>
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
                    className="w-full py-2 bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-stone-200 dark:hover:bg-stone-700 transition-all flex items-center justify-center gap-2 border border-stone-200 dark:border-stone-700"
                  >
                    <ImageIcon size={12} /> Update Backgrounds
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Warehouse Inventory Control Card (Purchasing Only) */}
          {defaultDept === 'Purchasing' && (
            <div className="bg-white/70 dark:bg-stone-900/70 p-5 rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm space-y-6 transition-colors backdrop-blur-sm animate-in slide-in-from-bottom-2 duration-300">
              <section className="space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-1 h-4 maroon-bg rounded-full"></div>
                  <h3 className="text-[9px] font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em]">Warehouse Inventory Control</h3>
                </div>

                <div className="flex items-center justify-between p-3.5 bg-stone-50 dark:bg-stone-950 rounded-xl border border-stone-200 dark:border-stone-800">
                  <div>
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">Warehouse Inventory for All Departments</p>
                    <p className="text-[9px] text-stone-500 dark:text-stone-400">Turn on or off warehouse inventory access globally</p>
                  </div>
                  <button 
                    onClick={() => onWarehouseInventoryToggle && onWarehouseInventoryToggle(!warehouseInventoryEnabled)}
                    className={`w-12 h-6 rounded-full transition-all relative ${warehouseInventoryEnabled ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-stone-700'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 rounded-full transition-all bg-white shadow-sm ${warehouseInventoryEnabled ? 'left-7' : 'left-1'}`} />
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Right Column - Notification Sounds, Security */}
        <div className="space-y-6">
          {/* Notification Sounds Card */}
          <div className="bg-white/70 dark:bg-stone-900/70 p-5 rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm space-y-6 transition-colors backdrop-blur-sm">
            <section className="space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-1 h-4 bg-indigo-500 rounded-full"></div>
                <h3 className="text-[9px] font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em]">Notification Sounds</h3>
              </div>

              <div className="p-3 bg-stone-50 dark:bg-stone-950 rounded-xl border border-stone-100 dark:border-stone-800 flex items-center justify-between transition-colors">
                <div>
                  <h4 className="text-[10px] font-black text-stone-800 dark:text-stone-200 uppercase tracking-tight">Chime Audio Alerts</h4>
                  <p className="text-[8px] text-stone-500 dark:text-stone-400 font-medium italic">Play sound on new notifications</p>
                </div>
                <button 
                  onClick={() => onChimeEnabledToggle(!chimeEnabled)}
                  className={`w-12 h-6 rounded-full transition-all relative ${chimeEnabled ? 'bg-indigo-500' : 'bg-stone-200 dark:bg-stone-800'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 rounded-full transition-all flex items-center justify-center ${chimeEnabled ? 'left-7 bg-white shadow-sm' : 'left-1 bg-white shadow-sm'}`}>
                    {chimeEnabled ? <Volume2 size={10} className="text-indigo-500" /> : <VolumeX size={10} className="text-stone-400" />}
                  </div>
                </button>
              </div>

              {chimeEnabled && (
                <div className="space-y-3.5 p-3 bg-stone-50 dark:bg-stone-950/40 rounded-xl border border-stone-100 dark:border-stone-900/60 transition-all animate-in slide-in-from-top-2 duration-300">
                  <div>
                    <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-wider">Chime Tone Style</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['bell', 'executive', 'marimba', 'ping'] as const).map((type) => {
                        const labels: Record<string, string> = {
                          bell: '🛎️ Concierge Bell',
                          executive: '✨ Luxe Chime',
                          marimba: '🎵 Marimba Trio',
                          ping: '🔈 Minimal Ping'
                        };
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => onChimeTypeChange(type)}
                            className={`py-2 px-2.5 rounded-lg text-[9px] font-black uppercase tracking-wider border transition-all text-left flex items-center justify-between ${
                              chimeType === type
                                ? 'bg-white dark:bg-stone-900 border-indigo-500 text-stone-900 dark:text-indigo-400 shadow-sm'
                                : 'bg-stone-100/60 dark:bg-stone-900/40 border-transparent text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-900'
                            }`}
                          >
                            <span>{labels[type]}</span>
                            {chimeType === type && <Check size={10} className="text-indigo-500 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1 ml-1">
                      <label className="block text-[8px] font-black text-stone-400 uppercase tracking-wider">Chime Volume</label>
                      <span className="text-[8px] font-black text-stone-400 uppercase">{Math.round(chimeVolume * 100)}%</span>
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
                        className="flex-1 accent-indigo-500 h-1 bg-stone-200 dark:bg-stone-800 rounded-lg appearance-none cursor-pointer"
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
                    className="w-full py-2 bg-indigo-500 text-white rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-indigo-600 transition-all flex items-center justify-center gap-1.5 shadow-md active:scale-[0.98]"
                  >
                    <Play size={10} className="fill-current" /> Test Notification Sound
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* Department Security & Password */}
          {defaultDept && (
            <div className="bg-white/70 dark:bg-stone-900/70 p-5 rounded-[24px] border border-stone-200/50 dark:border-stone-800/50 shadow-sm space-y-6 transition-colors backdrop-blur-sm">
              <section className="space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-1 h-4 bg-red-500 rounded-full"></div>
                  <h3 className="text-[9px] font-black text-stone-900 dark:text-stone-100 uppercase tracking-[0.2em]">Security</h3>
                </div>

                <div className="p-3 bg-stone-50 dark:bg-stone-950 rounded-xl border border-stone-100 dark:border-stone-800 space-y-3">
                  <div>
                    <h4 className="text-[10px] font-black text-stone-800 dark:text-stone-200 uppercase tracking-tight">Change Department Password</h4>
                    <p className="text-[8px] text-stone-500 dark:text-stone-400 font-medium italic">Update access token for {defaultDept}</p>
                  </div>

                  <form onSubmit={handleChangeDeptPassword} className="space-y-2.5">
                    {hasDeptPassword && (
                      <div>
                        <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-wider">Current Password</label>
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
                      <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-wider">New Password</label>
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
                      <label className="block text-[8px] font-black text-stone-400 uppercase mb-1 ml-1 tracking-wider">Confirm New Password</label>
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
                      className="w-full py-2 bg-indigo-500 text-white rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-indigo-600 transition-all flex items-center justify-center gap-1.5 shadow-md disabled:opacity-50 active:scale-[0.98]"
                    >
                      {isUpdatingPassword ? <RefreshCw size={10} className="animate-spin" /> : <Lock size={10} />} Update Password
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
              <form onSubmit={handleVerify} className="space-y-3 p-5 maroon-accent-bg rounded-[24px] gold-text shadow-2xl border border-red-900/10 dark:border-white/5">
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-1.5">
                    <Lock size={12} />
                    <span className="text-[9px] font-black uppercase tracking-widest">Verify Admin</span>
                  </div>
                  <button type="button" onClick={() => setVerifyingAction(null)} className="p-1 hover:bg-white/10 rounded-full"><X size={12} /></button>
                </div>
                <div className="relative">
                  <KeyRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
                  <input required autoFocus type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Token..." className="w-full bg-black/30 border border-white/10 pl-9 pr-10 py-2.5 rounded-lg focus:ring-4 focus:ring-gold-text/10 outline-none text-xs font-bold text-white placeholder:text-white/20 transition-all" />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white">{showPassword ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
                <button type="submit" className="w-full py-2.5 gold-bg text-red-950 rounded-lg font-black text-[9px] uppercase tracking-widest active:scale-95 transition-all shadow-lg">Authorize</button>
              </form>
            </div>
          )}

          {feedback && (
            <div className={`p-4 rounded-[20px] flex items-center gap-3 animate-in slide-in-from-bottom-1 duration-300 ${feedback.type === 'success' ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 border border-green-100 dark:border-green-900/50 shadow-lg' : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-100 dark:border-red-900/50 shadow-lg'}`}>
              <div className={`p-1.5 rounded-lg ${feedback.type === 'success' ? 'bg-green-100 dark:bg-green-900/50' : 'bg-red-100 dark:bg-red-900/50'}`}>
                {feedback.type === 'success' ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
              </div>
              <span className="text-[10px] font-black uppercase tracking-widest">{feedback.message}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
