import React, { useState, useEffect } from 'react';
import { Save, Users, Key, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { Department } from '../../types';
import { getDepartmentPassword } from '../../services/database';
import { toast } from 'sonner';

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
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100 tracking-tight flex items-center gap-2">
            <Users className="text-maroon-bg dark:text-gold-bg" />
            Departments & Department Heads
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">Manage departments, head of departments, and access passwords</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowAddModal(true)}
            className="px-5 py-3 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-xl font-bold text-sm flex items-center gap-2 active:scale-95 transition-transform shadow-md"
          >
            <Plus size={18} />
            Add Department
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-6 py-3 maroon-bg gold-text rounded-xl font-bold text-sm flex items-center gap-2 active:scale-95 transition-transform disabled:opacity-50 shadow-md"
          >
            <Save size={18} />
            {isSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Add Department Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-5"
          >
            <div className="flex justify-between items-center border-b border-stone-100 dark:border-stone-800 pb-3">
              <h3 className="text-base font-black text-stone-900 dark:text-stone-100 uppercase tracking-wider">Add New Department</h3>
              <button 
                onClick={() => setShowAddModal(false)}
                className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddDepartment} className="space-y-4">
              <div>
                <label className="block text-[9px] font-black text-stone-400 uppercase mb-1.5 tracking-wider">Department Name</label>
                <input
                  type="text"
                  required
                  value={newDeptName}
                  onChange={e => setNewDeptName(e.target.value)}
                  placeholder="e.g. Wellness & Spa"
                  className="w-full px-4 py-3 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-maroon-bg/20 text-stone-900 dark:text-stone-100 uppercase"
                />
              </div>

              <div>
                <label className="block text-[9px] font-black text-stone-400 uppercase mb-1.5 tracking-wider">Department Head Name</label>
                <input
                  type="text"
                  value={newDeptHead}
                  onChange={e => setNewDeptHead(e.target.value)}
                  placeholder="e.g. Dr. Jane Smith"
                  className="w-full px-4 py-3 bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-maroon-bg/20 text-stone-900 dark:text-stone-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold text-xs hover:bg-stone-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl maroon-bg gold-text font-bold text-xs shadow-md hover:opacity-95 transition-all"
                >
                  Create Department
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 p-6">
          {localDepts.map(dept => (
            <div key={dept} className="p-4 bg-stone-50/60 dark:bg-stone-950/40 rounded-2xl border border-stone-150 dark:border-stone-850 space-y-3.5 transition-all hover:shadow-sm relative group">
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-900 pb-2">
                <span className="text-[11px] font-black text-stone-700 dark:text-stone-300 uppercase tracking-wider">{dept}</span>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1 bg-stone-200/60 dark:bg-stone-900/60 px-2 py-0.5 rounded-lg text-[9px] font-mono text-stone-500 dark:text-stone-400">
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
                <label className="block text-[8px] font-black text-stone-400 uppercase tracking-wider pl-1">Head of Department</label>
                <input
                  type="text"
                  value={localHeads[dept] || ''}
                  onChange={(e) => handleChange(dept, e.target.value)}
                  placeholder={`Head of ${dept}`}
                  className="w-full px-3.5 py-2 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-maroon-bg/20 dark:focus:ring-gold-bg/20 transition-all text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Delete Department Confirmation Modal */}
      {confirmDeleteDept && (
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-8 w-full max-w-sm shadow-2xl text-center space-y-6"
          >
            <div className="w-20 h-20 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mx-auto shadow-sm">
              <Trash2 size={40} />
            </div>
            
            <div className="space-y-2">
              <h3 className="text-xl font-black text-stone-900 dark:text-stone-100 uppercase tracking-tight">Delete Department?</h3>
              <p className="text-stone-500 dark:text-stone-400 text-xs font-medium leading-relaxed">
                Are you sure you want to remove <span className="font-bold text-stone-900 dark:text-stone-100 uppercase">"{confirmDeleteDept}"</span>? This will also remove the assigned head and access records for this department.
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={executeDeleteDepartment}
                className="w-full py-4 rounded-2xl bg-rose-600 text-white font-black text-[10px] uppercase tracking-widest shadow-lg shadow-rose-600/20 active:scale-[0.98] transition-all hover:bg-rose-700"
              >
                Confirm Delete
              </button>
              <button
                onClick={() => setConfirmDeleteDept(null)}
                className="w-full py-4 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-black text-[10px] uppercase tracking-widest active:scale-[0.98] transition-all hover:bg-stone-200 dark:hover:bg-stone-700"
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
