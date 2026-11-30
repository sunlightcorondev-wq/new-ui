import React, { useState, useEffect } from 'react';
import { Save, Users, Key, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { Department } from '../../types';
import { getDepartmentPassword } from '../../services/database';
import { toast } from 'sonner';
import { PageHeader } from './PageHeader';

interface DepartmentHeadProps {
  availableDepartments: string[];
  departmentHeads: Record<string, string>;
  onSave: (heads: Record<string, string>) => Promise<void>;
  onUpdateDepartments?: (depts: string[], heads: Record<string, string>) => Promise<void>;
}

const DepartmentHead: React.FC<DepartmentHeadProps> = ({ availableDepartments, departmentHeads, onSave, onUpdateDepartments }) => {
  const [localHeads, setLocalHeads] = useState<Record<string, string>>(departmentHeads);
  const [localDepts, setLocalDepts] = useState<string[]>(availableDepartments);
  const [isSaving, setIsSaving] = useState(false);
  const [deptPasswords, setDeptPasswords] = useState<Record<string, string>>({});
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});

  // New Department form state
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptHead, setNewDeptHead] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  
  // Delete confirmation state
  const [confirmDeleteDept, setConfirmDeleteDept] = useState<string | null>(null);

  useEffect(() => {
    setLocalHeads(departmentHeads);
  }, [departmentHeads]);

  useEffect(() => {
    setLocalDepts(availableDepartments);
  }, [availableDepartments]);

  useEffect(() => {
    const loadPasswords = async () => {
      const passes: Record<string, string> = {};
      for (const dept of localDepts) {
        const pass = await getDepartmentPassword(dept as Department);
        passes[dept] = pass;
      }
      setDeptPasswords(passes);
    };
    loadPasswords();
  }, [localDepts]);

  const handleChange = (dept: string, value: string) => {
    setLocalHeads(prev => ({ ...prev, [dept]: value }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    if (onUpdateDepartments) {
      await onUpdateDepartments(localDepts, localHeads);
    } else {
      await onSave(localHeads);
    }
    setIsSaving(false);
    toast.success('Departments and Department Heads updated successfully!');
  };

  const handleAddDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newDeptName.trim();
    if (!trimmedName) {
      toast.error('Department name cannot be empty.');
      return;
    }
    if (localDepts.some(d => d.toLowerCase() === trimmedName.toLowerCase())) {
      toast.error('Department already exists.');
      return;
    }

    const updatedDepts = [...localDepts, trimmedName];
    const updatedHeads = { ...localHeads, [trimmedName]: newDeptHead.trim() || 'Unassigned' };
    
    setLocalDepts(updatedDepts);
    setLocalHeads(updatedHeads);
    setNewDeptName('');
    setNewDeptHead('');
    setShowAddModal(false);

    if (onUpdateDepartments) {
      onUpdateDepartments(updatedDepts, updatedHeads);
    }
    toast.success(`Department "${trimmedName}" added successfully!`);
  };

  const handleDeleteDepartment = (deptToDelete: string) => {
    if (localDepts.length <= 1) {
      toast.error('Cannot delete the last remaining department.');
      return;
    }
    setConfirmDeleteDept(deptToDelete);
  };

  const executeDeleteDepartment = () => {
    if (!confirmDeleteDept) return;
    const deptToDelete = confirmDeleteDept;
    const updatedDepts = localDepts.filter(d => d !== deptToDelete);
    const updatedHeads = { ...localHeads };
    delete updatedHeads[deptToDelete];

    setLocalDepts(updatedDepts);
    setLocalHeads(updatedHeads);

    if (onUpdateDepartments) {
      onUpdateDepartments(updatedDepts, updatedHeads);
    }
    toast.success(`Department "${deptToDelete}" deleted.`);
    setConfirmDeleteDept(null);
  };

  return (
    <div className="view-shell mx-auto max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Purchasing · Structure"
        title="Departments"
        description="Department heads, access tokens and desktop-only administration."
        actions={
          <>
            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-[11px] font-semibold text-stone-600 transition-colors hover:text-stone-900 dark:border-white/[0.08] dark:bg-transparent dark:text-stone-300 dark:hover:text-white"
            >
              <Plus size={13} />
              Add department
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-maroon-bg px-3.5 text-[11px] font-semibold text-[#f2dd9b] transition-colors hover:bg-[#5d0606] disabled:opacity-50 active:scale-[0.99]"
            >
              <Save size={13} />
              {isSaving ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      />

      {/* Add Department Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md space-y-5 rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-white/[0.08] dark:bg-stone-900"
          >
            <div className="flex justify-between items-center border-b border-stone-100 dark:border-stone-800 pb-3">
              <h3 className="font-serif text-xl text-stone-900 dark:text-stone-100">Add department</h3>
              <button 
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-white/10 dark:hover:text-stone-200"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddDepartment} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Department Name</label>
                <input
                  type="text"
                  required
                  value={newDeptName}
                  onChange={e => setNewDeptName(e.target.value)}
                  placeholder="e.g. Wellness & Spa"
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-[12px] font-medium text-stone-900 outline-none transition-colors focus:border-amber-400 dark:border-white/[0.09] dark:bg-stone-950 dark:text-stone-100"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-stone-500 dark:text-stone-400">Department Head Name</label>
                <input
                  type="text"
                  value={newDeptHead}
                  onChange={e => setNewDeptHead(e.target.value)}
                  placeholder="e.g. Dr. Jane Smith"
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-[12px] font-medium text-stone-900 outline-none transition-colors focus:border-amber-400 dark:border-white/[0.09] dark:bg-stone-950 dark:text-stone-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg px-3 py-2 text-[11px] font-medium text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-maroon-bg px-3.5 py-2 text-[11px] font-semibold text-[#f2dd9b] transition-colors hover:bg-[#5d0606]"
                >
                  Create Department
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-stone-200/80 bg-white dark:border-white/[0.07] dark:bg-stone-900/70">
        <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 lg:grid-cols-3">
          {localDepts.map(dept => (
            <div key={dept} className="group relative space-y-3 rounded-xl border border-stone-200/70 bg-stone-50/50 p-4 transition-colors hover:border-stone-300 dark:border-white/[0.06] dark:bg-white/[0.02] dark:hover:border-white/[0.12]">
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-900 pb-2">
                <span className="text-[12px] font-semibold text-stone-900 dark:text-stone-100">{dept}</span>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] text-stone-500 ring-1 ring-stone-200/80 dark:bg-white/[0.05] dark:text-stone-400 dark:ring-white/10">
                    <Key size={10} className="text-stone-400 shrink-0" />
                    <span className="font-bold text-stone-800 dark:text-stone-200 select-all tracking-wide">
                      {showPasswords[dept] ? (deptPasswords[dept] || 'None') : '••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPasswords(prev => ({ ...prev, [dept]: !prev[dept] }))}
                      className="ml-1 p-0.5 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 transition-colors shrink-0"
                      title={showPasswords[dept] ? "Hide Password" : "Show Password"}
                    >
                      {showPasswords[dept] ? <EyeOff size={10} /> : <Eye size={10} />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteDepartment(dept)}
                    className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 transition-colors rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
                    title="Delete Department"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block pl-0.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">Head of Department</label>
                <input
                  type="text"
                  value={localHeads[dept] || ''}
                  onChange={(e) => handleChange(dept, e.target.value)}
                  placeholder={`Head of ${dept}`}
                  className="w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-[12px] font-medium text-stone-900 outline-none transition-colors placeholder:text-stone-400 focus:border-amber-400 dark:border-white/[0.09] dark:bg-stone-950 dark:text-stone-100"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Delete Department Confirmation Modal */}
      {confirmDeleteDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-6 w-full max-w-sm shadow-2xl text-center space-y-5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-white/[0.08]"
          >
            <div className="w-20 h-20 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto shadow-sm">
              <Trash2 size={40} />
            </div>
            
            <div className="space-y-2">
              <h3 className="text-xl font-extrabold text-stone-900 dark:text-stone-100 uppercase tracking-tight">Delete Department?</h3>
              <p className="text-stone-500 dark:text-stone-400 text-xs font-medium leading-relaxed">
                Are you sure you want to remove <span className="font-bold text-stone-900 dark:text-stone-100 uppercase">"{confirmDeleteDept}"</span>? This will also remove the assigned head and access records for this department.
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={executeDeleteDepartment}
                className="w-full py-4 rounded-2xl bg-rose-600 text-white font-extrabold text-[10px] uppercase tracking-widest shadow-lg shadow-rose-600/20 active:scale-[0.98] transition-all hover:bg-rose-700"
              >
                Confirm Delete
              </button>
              <button
                onClick={() => setConfirmDeleteDept(null)}
                className="w-full py-4 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-extrabold text-[10px] uppercase tracking-widest active:scale-[0.98] transition-all hover:bg-stone-200 dark:hover:bg-stone-700"
              >
                Keep Department
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default DepartmentHead;
