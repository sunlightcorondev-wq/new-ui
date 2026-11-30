import { useState, useEffect, useCallback } from 'react';
import { InventoryItem, Requisition, Department } from '../../types';
import { 
  initDatabase, 
  getInventory, 
  getRequisitions, 
  getDepartmentConfig,
  saveDepartmentConfig,
  getDatabaseStatus,
  DEFAULT_DEPARTMENT_HEADS
} from '../../services/database';
import { getDepartmentInventory } from '../../services/deptInventory';
import { DEPARTMENTS } from '../../constants';

export function useDatabaseInit() {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [deptInventory, setDeptInventory] = useState<InventoryItem[]>([]);
  const [requisitions, setRequisitions] = useState<Requisition[]>([]);
  const [availableDepartments, setAvailableDepartments] = useState<Department[]>([...DEPARTMENTS]);
  const [departmentHeads, setDepartmentHeads] = useState<Record<string, string>>({...DEFAULT_DEPARTMENT_HEADS});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [dbStatus, setDbStatus] = useState(getDatabaseStatus());

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    
    try {
      await initDatabase();
      setDbStatus(getDatabaseStatus());
      const [invData, reqData, deptConfig, deptInvData] = await Promise.all([
        getInventory(),
        getRequisitions(),
        getDepartmentConfig(),
        getDepartmentInventory()
      ]);
      setInventory(invData);
      setDeptInventory(deptInvData);
      setRequisitions(reqData);
      if (deptConfig.departments && deptConfig.departments.length > 0) {
        setAvailableDepartments(deptConfig.departments as Department[]);
      }
      if (deptConfig.departmentHeads) {
        setDepartmentHeads(deptConfig.departmentHeads);
      }
    } catch (err) {
      console.error("Failed to load data:", err);
      if (!silent) setError(err instanceof Error ? err : new Error('Failed to initialize database'));
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  const updateDepartmentsAndHeads = async (newDepts: string[], newHeads: Record<string, string>) => {
    await saveDepartmentConfig(newDepts, newHeads);
    setAvailableDepartments(newDepts as Department[]);
    setDepartmentHeads(newHeads);
  };

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  return { 
    inventory, 
    deptInventory,
    setInventory, 
    setDeptInventory,
    requisitions, 
    setRequisitions, 
    availableDepartments, 
    setAvailableDepartments,
    departmentHeads,
    setDepartmentHeads,
    updateDepartmentsAndHeads,
    isLoading, 
    error,
    dbStatus,
    refresh: loadData
  };
}
