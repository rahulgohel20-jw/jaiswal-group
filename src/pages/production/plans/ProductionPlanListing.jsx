import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Plus,
  Scale,
  Lock,
  Utensils,
  Eye,
  ClipboardCheck,
  Pencil,
  Play,
  Loader2,
  X,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { KpiCard } from '@/components/production/KpiCard';
import { SearchBar } from '@/components/common/SearchBar';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  completeProductionExecution,
  getAllProductionExecutions,
  getAllProductionPlans,
  GetAllStoreByOrg,
  getProductionPlanById,
  updateProductionPlanStatus,
} from '@/services/apiServices';
import { getOrgIdFromToken, getOutletIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { ExecuteProductionModal } from './components/ExecuteProductionModal';
import { useOrgScope } from '@/hooks/useOrgScope';
import { useServerPagination } from '@/hooks/useServerPagination';
import { getUserPermissions } from '@/utils/permissions';
import { notify } from '@/utils/toast';

const formatDateDisplay = (dateVal) => {
  if (!dateVal) return '—';
  const str = String(dateVal).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  const dateObj = new Date(dateVal);
  if (isNaN(dateObj.getTime())) return str;
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}.${month}.${year}`;
};

export const ProductionPlanListing = () => {
  const navigate = useNavigate();

  const {
    isOutletUser,
    effectiveOutletId,
    selectedUnitId,
    selfOrg,
  } = useOrgScope();

  // Resolve organization ID for Unit User:
  // When logged in as Unit User (e.g. PDEU id 40), pass 40 in organizationId, NOT in subOutletId
  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId) {
      return Number(effectiveOutletId);
    }
    if (selectedUnitId && Number.isFinite(Number(selectedUnitId))) {
      return Number(selectedUnitId);
    }
    const unitFallback =
      effectiveOutletId ??
      getOutletIdFromToken() ??
      selfOrg?.id ??
      getOrgIdFromToken();
    return unitFallback ? Number(unitFallback) : 0;
  }, [isOutletUser, effectiveOutletId, selectedUnitId, selfOrg]);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedKitchenId, setSelectedKitchenId] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');

  // Granular rights checks for action buttons
  const { isAdmin, hasPermission } = useMemo(() => getUserPermissions(), []);

  const canExecute = useMemo(
    () =>
      isAdmin ||
      hasPermission('Production Execution', 'view') ||
      hasPermission('Production Execution', 'add') ||
      hasPermission('Production Execution', 'edit') ||
      hasPermission('Record Production Execution', 'view') ||
      hasPermission('Record Production Execution', 'add') ||
      hasPermission('Record Production Execution', 'edit') ||
      hasPermission('Production Plans', 'edit') ||
      hasPermission('Production Plan Listing', 'edit'),
    [isAdmin, hasPermission]
  );

  const canPreparationWaste = useMemo(
    () =>
      isAdmin ||
      hasPermission('Preparation Waste', 'view') ||
      hasPermission('Preparation Waste', 'add') ||
      hasPermission('Preparation Waste', 'edit'),
    [isAdmin, hasPermission]
  );

  const canPlateWaste = useMemo(
    () =>
      isAdmin ||
      hasPermission('Plate Waste', 'view') ||
      hasPermission('Plate Waste', 'add') ||
      hasPermission('Plate Waste', 'edit'),
    [isAdmin, hasPermission]
  );

  const canShiftClosing = useMemo(
    () =>
      isAdmin ||
      hasPermission('Shift Closing', 'view') ||
      hasPermission('Shift Closing', 'add') ||
      hasPermission('Shift Closing', 'edit'),
    [isAdmin, hasPermission]
  );

  const canViewPlan = useMemo(
    () =>
      isAdmin ||
      hasPermission('Production Plans', 'view') ||
      hasPermission('Production Plan', 'view') ||
      hasPermission('Production Plan Listing', 'view'),
    [isAdmin, hasPermission]
  );

  // Sorting state matching TanStack react-table pattern
  const [sorting, setSorting] = useState([{ id: 'id', desc: true }]);

  // Server Pagination hook matching PurchaseRequisitionList.jsx
  const {
    pagination,
    setPagination,
    totalElements,
    totalPages,
    updateFromResponse,
    resetPage,
  } = useServerPagination({ defaultPageSize: 10 });

  // Data & loading state
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [kitchenOptions, setKitchenOptions] = useState([]);

  // Fetch kitchen options for filter
  useEffect(() => {
    let isMounted = true;
    const loadKitchens = async () => {
      try {
        const targetOrg = resolvedOrgId || Number(getOrgIdFromToken()) || 40;
        const res = await GetAllStoreByOrg({ orgId: targetOrg, type: 'KITCHEN' });
        const data = res?.data?.data || res?.data || [];
        if (isMounted && Array.isArray(data) && data.length > 0) {
          const mapped = data.map((k) => ({
            id: k.id || k.subLocationId || k.subOutletId,
            name: k.name || k.subLocationName || k.subOutletName || `Kitchen #${k.id}`,
          }));
          setKitchenOptions(mapped);
        }
      } catch (err) {
        console.warn('Failed to load kitchens for production plan filter:', err);
      }
    };
    loadKitchens();
    return () => {
      isMounted = false;
    };
  }, [resolvedOrgId]);

  const [editingPlanId, setEditingPlanId] = useState(null);
  const [openingShiftPlanId, setOpeningShiftPlanId] = useState(null);
  const [isExecuteModalOpen, setIsExecuteModalOpen] = useState(false);
  const [selectedPlanForExecution, setSelectedPlanForExecution] = useState(null);
  const [executingPlan, setExecutingPlan] = useState(false);
  const [planToClose, setPlanToClose] = useState(null);
  const [closingPlanId, setClosingPlanId] = useState(null);

  const handleClosePlanClick = useCallback((rowPlan) => {
    setPlanToClose(rowPlan);
  }, []);

  const handleConfirmClosePlan = async () => {
    if (!planToClose || closingPlanId) return;
    const planId = Number(planToClose.raw?.productionPlanId ?? planToClose.id ?? 0);
    if (!planId) return;

    setClosingPlanId(planId);
    try {
      const userId = Number(getUserIdFromToken()) || Number(localStorage.getItem('userId')) || 1;
      const res = await completeProductionExecution({
        productionPlanId: planId,
        userId,
      });

      const body = res?.data;
      const isOk =
        body?.status !== undefined
          ? String(body.status).toUpperCase() === 'SUCCESS'
          : body?.success !== undefined
            ? Boolean(body.success)
            : res?.status >= 200 && res?.status < 300;

      if (!isOk) {
        notify.error(
          body?.message || body?.msg || 'Failed to close production plan.'
        );
        return;
      }

      notify.success(
        body?.message || body?.msg || `Production plan ${planToClose.planCode} closed successfully.`
      );
      setPlanToClose(null);
      fetchPlans();
    } catch (err) {
      console.error('Failed to close production plan:', err);
      notify.error(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to close production plan.'
      );
    } finally {
      setClosingPlanId(null);
    }
  };

  const handleExecuteClick = useCallback((rowPlan) => {
    setSelectedPlanForExecution(rowPlan);
    setIsExecuteModalOpen(true);
  }, []);

  const handleConfirmExecution = async (remarks) => {
    if (!selectedPlanForExecution) return;
    setExecutingPlan(true);
    try {
      const planId = Number(selectedPlanForExecution.productionPlanId ?? selectedPlanForExecution.id ?? 0);
      const userId = Number(getUserIdFromToken()) || Number(localStorage.getItem('userId')) || 1;
      const payload = {
        productionPlanId: planId,
        remarks: remarks || 'Execute production plan',
        status: 'EXECUTE',
        userId,
      };
      await updateProductionPlanStatus(payload);
      notify.success('Production plan status updated to EXECUTE.');
      setIsExecuteModalOpen(false);
      setSelectedPlanForExecution(null);
      fetchPlans();
    } catch (err) {
      console.error('Failed to update production plan status:', err);
      notify.error(err?.response?.data?.message || err?.message || 'Failed to execute production plan.');
    } finally {
      setExecutingPlan(false);
    }
  };

  // When clicking edit, load production plan directly from getProductionPlanById
  const handleEditPlan = useCallback(
    async (rowItem) => {
      if (!rowItem || !rowItem.id) return;
      const planId = rowItem.id;
      setEditingPlanId(planId);
      try {
        let fullPlan = rowItem.raw || {};
        try {
          const res = await getProductionPlanById(planId);
          const fetched = res?.data?.data ?? res?.data;
          if (fetched && (fetched.id || fetched.planCode)) {
            fullPlan = { ...fullPlan, ...fetched };
          }
        } catch (fetchErr) {
          console.warn('Could not fetch full plan by id, falling back to row raw data:', fetchErr);
        }

        notify.success(`Loaded Production Plan ${fullPlan.planCode || planId}`);
        navigate(`/production/plans/edit/${planId}`, {
          state: {
            planId,
            id: planId,
            productionPlanId: planId,
            isEdit: true,
            fullPlan,
            dayPlan: fullPlan,
            prefillData: fullPlan,
            savedPlan: fullPlan,
            ...fullPlan,
          },
        });
      } catch (err) {
        console.error('Failed to handle edit plan:', err);
        notify.error(err, 'Failed to open production plan for editing.');
        navigate(`/production/plans/edit/${planId}`, {
          state: { planId, id: planId, productionPlanId: planId, isEdit: true },
        });
      } finally {
        setEditingPlanId(null);
      }
    },
    [navigate]
  );

  const handleOpenShiftClosing = useCallback(
    async (rowItem) => {
      if (!rowItem || !rowItem.id) return;
      const planId = Number(rowItem.raw?.productionPlanId ?? rowItem.id ?? 0);
      const raw = rowItem.raw || {};
      let mealTypeId = Number(
        raw.mealTypeId ||
          raw.items?.[0]?.mealTypeId ||
          raw.mealTypes?.[0]?.id ||
          raw.mealTypes?.[0]?.mealTypeId ||
          0
      );
      let orgId = Number(
        raw.organizationId || raw.outletId || resolvedOrgId || getOrgIdFromToken() || 0
      );
      let subOutletId = Number(raw.subOutletId || 0);
      let mealTypeName = raw.mealTypeName || rowItem.shift || '';

      if ((!mealTypeId || !orgId) && planId > 0) {
        setOpeningShiftPlanId(planId);
        try {
          const res = await getProductionPlanById(planId);
          const fetched = res?.data?.data ?? res?.data ?? {};
          mealTypeId =
            mealTypeId ||
            Number(
              fetched.mealTypeId ||
                fetched.items?.[0]?.mealTypeId ||
                fetched.mealTypes?.[0]?.id ||
                fetched.mealTypes?.[0]?.mealTypeId ||
                0
            );
          orgId = orgId || Number(fetched.organizationId || fetched.outletId || 0);
          subOutletId = subOutletId || Number(fetched.subOutletId || 0);
          mealTypeName =
            mealTypeName ||
            fetched.mealTypeName ||
            fetched.items?.[0]?.mealTypeName ||
            '';
        } catch (err) {
          console.warn('Could not load plan details for shift closing:', err);
        } finally {
          setOpeningShiftPlanId(null);
        }
      }

      if (planId > 0 && mealTypeId > 0 && orgId > 0) {
        navigate('/production/shift-closing/entry', {
          state: {
            id: 0,
            shiftClosingId: 0,
            productionPlanId: planId,
            mealTypeId,
            organizationId: orgId,
            subOutletId: subOutletId > 0 ? subOutletId : 0,
            planCode: rowItem.planCode || raw.planCode || `PP-${planId}`,
            mealTypeName,
            organizationName: rowItem.site || raw.organizationName || '',
          },
        });
      } else {
        navigate('/production/shift-closing');
      }
    },
    [navigate, resolvedOrgId]
  );

  // Fetch Production Plans via POST /production/get-all
  const fetchPlans = useCallback(async () => {
    setLoading(true);
    try {
      const activeSort = sorting[0] || { id: 'id', desc: true };
      const payload = {
        direction: activeSort.desc ? 'DESC' : 'ASC',
        fromDate: fromDate || '',
        id: 0,
        mealTypeId: 0,
        menuPlanId: 0,
        organizationId: Number(resolvedOrgId || 0),
        page: pagination.pageIndex,
        pageNo: pagination.pageIndex,
        pageSize: pagination.pageSize,
        planCode: '',
        productionLocationId: selectedKitchenId !== 'All' ? Number(selectedKitchenId) : 0,
        search: (searchQuery || '').trim(),
        size: pagination.pageSize,
        sortBy: activeSort.id || 'id',
        status: selectedStatus === 'All' ? '' : selectedStatus,
        subOutletId: 0,
        toDate: toDate || '',
      };

      const [res, execRes] = await Promise.all([
        getAllProductionPlans(payload),
        getAllProductionExecutions({
          page: 0,
          size: 200,
          sortBy: 'createdAt',
          sortDirection: 'DESC',
        }).catch(() => null),
      ]);
      const resData = res?.data?.data ?? res?.data;

      const execData = execRes?.data?.data ?? execRes?.data ?? {};
      const execList = Array.isArray(execData?.content)
        ? execData.content
        : Array.isArray(execData?.items)
          ? execData.items
          : Array.isArray(execData)
            ? execData
            : [];

      const execAggByPlanId = new Map();
      execList.forEach((execItem) => {
        const pid = Number(execItem?.productionPlanId ?? execItem?.id ?? 0);
        if (pid <= 0) return;
        const pct = Number(execItem?.progressPct ?? execItem?.progress ?? 0);
        const compQty = Number(
          execItem?.totalCompletedQty ??
            execItem?.completedQty ??
            execItem?.actualOutputQty ??
            0
        );
        if (!execAggByPlanId.has(pid)) {
          execAggByPlanId.set(pid, { progressValues: [pct], completedQtySum: compQty });
        } else {
          const entry = execAggByPlanId.get(pid);
          entry.progressValues.push(pct);
          entry.completedQtySum += compQty;
        }
      });

      const execSummaryMap = new Map();
      execAggByPlanId.forEach((val, pid) => {
        const avgPct =
          val.progressValues.length > 0
            ? Math.round(
                val.progressValues.reduce((sum, v) => sum + v, 0) / val.progressValues.length
              )
            : 0;
        execSummaryMap.set(pid, {
          progressPct: Math.min(100, Math.max(0, avgPct)),
          completedQtySum: val.completedQtySum,
        });
      });

      const rawList = Array.isArray(resData?.content)
        ? resData.content
        : Array.isArray(resData?.items)
          ? resData.items
          : Array.isArray(resData?.plans)
            ? resData.plans
            : Array.isArray(resData?.data)
              ? resData.data
              : Array.isArray(resData)
                ? resData
                : [];

      const paginationSource =
        resData && typeof resData === 'object' && ('totalElements' in resData || 'totalRecords' in resData || 'totalPages' in resData)
          ? { data: resData }
          : res;
      updateFromResponse(paginationSource, rawList.length);

      if (rawList.length > 0) {
        const mapped = rawList.map((item, idx) => {
          const resolvedPlanId = Number(item.id || item.productionPlanId || 0);
          const execSummary = resolvedPlanId > 0 ? execSummaryMap.get(resolvedPlanId) : null;
          const rawProgress = Number(item.progressPct ?? item.progress ?? 0);
          const progressVal =
            rawProgress > 0
              ? rawProgress
              : execSummary && execSummary.progressPct > 0
                ? execSummary.progressPct
                : item.status === 'COMPLETED'
                  ? 100
                  : item.status === 'IN_PROGRESS'
                    ? 65
                    : 0;

          const rawMenuPlanCode =
            item.menuPlanCode ||
            item.mealPlanCode ||
            item.menuPlanPlanCode ||
            item.menuPlan?.planCode ||
            item.menuPlan?.menuPlanCode;

          const menuPlanIdVal =
            item.menuPlanId ??
            item.mealPlanId ??
            item.menuPlan?.id ??
            item.menuPlanDayId ??
            null;

          const menuPlanDisplay =
            rawMenuPlanCode ||
            (menuPlanIdVal
              ? `MPL-${new Date().getFullYear()}-${String(menuPlanIdVal).padStart(4, '0')}`
              : '—');

          const rawCompletedQty = Number(item.totalCompletedQty ?? item.completedQty ?? 0);
          const completedQtyDisplay =
            rawCompletedQty > 0
              ? `${rawCompletedQty} meals`
              : execSummary && execSummary.completedQtySum > 0
                ? `${execSummary.completedQtySum} meals`
                : item.totalCompletedQty != null
                  ? `${item.totalCompletedQty} meals`
                  : item.completedQty || '0 meals';

          return {
            id: item.id || item.productionPlanId || idx + 1,
            planCode: item.planCode || `PP-${new Date().getFullYear()}-${String(item.id || idx + 1).padStart(4, '0')}`,
            menuPlanId: menuPlanIdVal,
            menuPlanCode: rawMenuPlanCode,
            menuPlanDayId: item.menuPlanDayId || null,
            menuPlanDisplay,
            date: formatDateDisplay(item.productionDate || item.planDate || item.servingDate || item.createdAt),
            shift: item.mealTypeName || item.shiftName || item.shift || 'General',
            site: item.organizationName || item.siteName || item.site || 'Main Site',
            kitchen: item.productionLocationName || item.kitchenLocationName || item.kitchenName || item.subLocationName || item.kitchen || 'Central Kitchen',
            progress: Math.min(100, Math.max(0, progressVal)),
            plannedQty: item.totalPlannedQty != null ? `${item.totalPlannedQty} meals` : item.totalPlannedPax != null ? `${item.totalPlannedPax} pax` : (item.plannedQty || '0 meals'),
            completedQty: completedQtyDisplay,
            status: String(item.status || 'DRAFT').toUpperCase(),
            raw: item,
          };
        });
        setPlans(mapped);
      } else {
        setPlans([]);
      }
    } catch (err) {
      console.error('Failed to load production plans from API:', err);
      setPlans([]);
    } finally {
      setLoading(false);
    }
  }, [
    resolvedOrgId,
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    fromDate,
    toDate,
    selectedKitchenId,
    selectedStatus,
    sorting,
    updateFromResponse,
  ]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  // Reset page when filters change
  useEffect(() => {
    resetPage();
  }, [searchQuery, fromDate, toDate, selectedKitchenId, selectedStatus, resetPage]);

  // Dynamic KPI counts
  const totalCount = totalElements || plans.length;
  const inProgressCount = plans.filter((p) => p.status === 'IN_PROGRESS' || p.status === 'EXECUTE' || p.status === 'EXECUETE').length;
  const completedCount = plans.filter((p) => p.status === 'COMPLETED').length;
  const draftCount = plans.filter((p) => p.status === 'DRAFT' || p.status === 'CONFIRMED' || p.status === 'PENDING').length;

  // Table Columns Definition matching PurchaseRequisitionList.jsx design
  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 40,
      },
      {
        id: 'planCode',
        accessorFn: (row) => row.planCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="PLAN ID" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const rawStatus = (row.original.status || '').toUpperCase();
          const isDraft = rawStatus === 'DRAFT' || rawStatus === 'PENDING';
          const hasMenuPlan = row.original.menuPlanDisplay && row.original.menuPlanDisplay !== '—';

          return (
            <div className="py-1">
              <button
                type="button"
                onClick={() => {
                  if (isDraft) {
                    handleEditPlan(row.original);
                  } else {
                    navigate(`/production/plans/view/${row.original.id}`, {
                      state: { returnTo: '/production/plans' },
                    });
                  }
                }}
                className="font-bold text-xs text-[#084E92] hover:underline cursor-pointer text-left block whitespace-nowrap"
                title={`Production Plan: ${row.original.planCode}`}
              >
                {row.original.planCode}
              </button>

              {hasMenuPlan && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (row.original.menuPlanId) {
                      navigate(`/production/menu-planning/details/${row.original.menuPlanId}`, {
                        state: {
                          planId: row.original.menuPlanId,
                          dayId: row.original.menuPlanDayId,
                        },
                      });
                    }
                  }}
                  disabled={!row.original.menuPlanId}
                  className={`text-[11px] text-left block whitespace-nowrap mt-0.5 ${row.original.menuPlanId
                    ? 'text-slate-500 hover:text-[#084E92] hover:underline cursor-pointer'
                    : 'text-slate-400 cursor-default'
                    }`}
                  title={row.original.menuPlanId ? `View Menu Plan (${row.original.menuPlanDisplay})` : ''}
                >
                  <span className="font-normal text-slate-400">Meal: </span>
                  <span className="font-semibold text-slate-700">{row.original.menuPlanDisplay}</span>
                </button>
              )}
            </div>
          );
        },
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 130,
      },
      {
        id: 'productionDate',
        accessorFn: (row) => row.date,
        header: ({ column }) => (
          <DataGridColumnHeader title="PLAN DATE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 text-xs text-gray-800 whitespace-nowrap overflow-hidden">
            <Calendar size={13} className="text-gray-400 shrink-0" />
            <span className="font-semibold truncate">{row.original.date}</span>
          </div>
        ),
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 115,
      },
      {
        id: 'organizationName',
        accessorFn: (row) => row.site,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-gray-800 text-xs truncate block" title={row.original.site}>
            {row.original.site}
          </span>
        ),
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 80,
      },
      {
        id: 'progress',
        accessorFn: (row) => row.progress,
        header: ({ column }) => (
          <DataGridColumnHeader title="PROGRESS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const pct = Math.min(100, Math.max(0, Number(row.original.progress || 0)));
          const isDone = pct === 100 || row.original.status === 'COMPLETED';
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap overflow-hidden">
              <div className="w-10 bg-gray-100 rounded-full h-1.5 overflow-hidden shrink-0">
                <div
                  className={`h-full rounded-full transition-all ${isDone ? 'bg-emerald-500' : 'bg-[#084E92]'
                    }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-[11px] font-bold text-gray-700">{pct}%</span>
            </div>
          );
        },
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 80,
      },
      {
        id: 'totalPlannedQty',
        accessorFn: (row) => row.plannedQty,
        header: ({ column }) => (
          <DataGridColumnHeader title="PLANNED QTY" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-gray-900 text-xs whitespace-nowrap truncate block" title={row.original.plannedQty}>
            {row.original.plannedQty}
          </span>
        ),
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 98,
      },
      {
        id: 'totalCompletedQty',
        accessorFn: (row) => row.completedQty,
        header: ({ column }) => (
          <DataGridColumnHeader title="COMPLETED QTY" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-gray-900 text-xs whitespace-nowrap truncate block" title={row.original.completedQty}>
            {row.original.completedQty}
          </span>
        ),
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 112,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || 'DRAFT').toUpperCase();
          const color =
            rawStatus === 'COMPLETED'
              ? 'text-emerald-600'
              : rawStatus === 'IN_PROGRESS'
                ? 'text-blue-600'
                : rawStatus === 'EXECUTE' || rawStatus === 'EXECUETE' || rawStatus === 'EXECUTED'
                  ? 'text-indigo-600'
                  : rawStatus === 'CONFIRMED'
                    ? 'text-sky-600'
                    : rawStatus === 'CANCELLED' || rawStatus === 'FAILED'
                      ? 'text-rose-600'
                      : 'text-amber-600';
          return (
            <span className={`text-xs font-semibold uppercase tracking-wider whitespace-nowrap truncate block ${color}`}>
              {rawStatus.replace(/_/g, ' ')}
            </span>
          );
        },
        meta: { headerClassName: 'px-2 overflow-hidden', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 88,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs text-center justify-center" />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || 'DRAFT').toUpperCase();
          const isDraft = rawStatus === 'DRAFT';
          const isConfirmed = rawStatus === 'CONFIRMED';
          const isExecuted =
            rawStatus === 'EXECUTE' ||
            rawStatus === 'EXECUETE' ||
            rawStatus === 'EXECUTED' ||
            rawStatus === 'IN_PROGRESS' ||
            rawStatus === 'COMPLETED';

          // When draft or confirmed status: show Execute Production (Play) icon to move plan into EXECUTE state
          // Once in EXECUTE (or IN_PROGRESS / COMPLETED) state: hide Execute Production icon and show Fill Execution Details icon
          const showExecution = (isDraft || isConfirmed) && canExecute;
          const showRecordExecution = isExecuted && canExecute;
          const showPreparationWaste = (isConfirmed || isExecuted) && canPreparationWaste;
          const showPlateWaste = (isConfirmed || isExecuted) && canPlateWaste;
          const showShiftClosing = (isConfirmed || isExecuted) && canShiftClosing;

          // View plan is available across statuses (draft, executed, cancelled, etc.) based on user rights
          const showView = canViewPlan;

          // Edit plan is available for draft plans
          const showEdit = isDraft && canExecute;

          // Close production plan icon when execution progress reaches 100% and plan is not yet completed/closed
          const isPlanClosed =
            rawStatus === 'COMPLETED' ||
            rawStatus === 'CLOSED' ||
            rawStatus === 'CANCELLED';
          const showClosePlan =
            Math.round(Number(row.original.progress || 0)) >= 100 &&
            !isPlanClosed &&
            canExecute;

          const rowMealTypeId = row.original.raw?.mealTypeId;
          const executionRoute = `/production/execution/${row.original.id}${
            rowMealTypeId ? `?mealTypeId=${rowMealTypeId}` : ''
          }`;

          return (
            <div className="flex items-center justify-center gap-1 whitespace-nowrap">
              {showEdit && (
                <button
                  type="button"
                  title="Edit Plan"
                  disabled={editingPlanId === row.original.id}
                  onClick={() => handleEditPlan(row.original)}
                  className="p-1 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition cursor-pointer disabled:opacity-50"
                >
                  {editingPlanId === row.original.id ? (
                    <Loader2 size={15} className="animate-spin text-amber-600" />
                  ) : (
                    <Pencil size={15} />
                  )}
                </button>
              )}

              {showExecution && (
                <button
                  type="button"
                  title="Execute Production"
                  onClick={() => handleExecuteClick(row.original)}
                  className="p-1 rounded-lg text-[#084E92] hover:bg-blue-50 hover:text-[#00376C] transition cursor-pointer"
                >
                  <Play size={15} className="fill-[#084E92]" />
                </button>
              )}

              {showRecordExecution && (
                <button
                  type="button"
                  title={
                    rawStatus === 'COMPLETED'
                      ? 'View Execution Details'
                      : 'Record Production Execution'
                  }
                  onClick={() =>
                    navigate(executionRoute, {
                      state: {
                        productionPlanId: Number(row.original.id),
                        mealTypeId: rowMealTypeId ? Number(rowMealTypeId) : null,
                        executionSummary: row.original.raw,
                        returnTo: '/production/plans',
                      },
                    })
                  }
                  className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 transition cursor-pointer"
                >
                  <ClipboardCheck size={15} />
                </button>
              )}

              {showPreparationWaste && (
                <button
                  type="button"
                  title="Preparation Waste"
                  onClick={() =>
                    navigate(`/production/plans/${row.original.id}/prep-waste`, {
                      state: {
                        productionPlanId: Number(row.original.id || 0),
                        planCode: row.original.planCode || row.original.raw?.planCode || '',
                        mealTypeId: rowMealTypeId ? Number(rowMealTypeId) : undefined,
                        productionDate:
                          row.original.raw?.productionDate ||
                          row.original.raw?.planDate ||
                          undefined,
                        kitchenLocationName: row.original.kitchen || '',
                        returnTo: '/production/plans',
                      },
                    })
                  }
                  className="p-1 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                >
                  <Scale size={15} />
                </button>
              )}

              {showPlateWaste && (
                <button
                  type="button"
                  title="Plate Waste"
                  onClick={() =>
                    navigate(`/production/plate-waste/create`, {
                      state: {
                        productionPlanId: Number(row.original.id || 0),
                        mealTypeId: rowMealTypeId ? Number(rowMealTypeId) : undefined,
                        organizationId:
                          row.original.raw?.organizationId || row.original.raw?.outletId
                            ? Number(row.original.raw?.organizationId || row.original.raw?.outletId)
                            : undefined,
                        subOutletId: row.original.raw?.subOutletId
                          ? Number(row.original.raw.subOutletId)
                          : undefined,
                        planCode: row.original.planCode || row.original.raw?.planCode || '',
                      },
                    })
                  }
                  className="p-1 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                >
                  <Utensils size={15} />
                </button>
              )}

              {showShiftClosing && (
                <button
                  type="button"
                  title="Shift Closing"
                  disabled={openingShiftPlanId === Number(row.original.id)}
                  onClick={() => handleOpenShiftClosing(row.original)}
                  className="p-1 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer disabled:opacity-50"
                >
                  {openingShiftPlanId === Number(row.original.id) ? (
                    <Loader2 size={15} className="animate-spin text-[#084E92]" />
                  ) : (
                    <Lock size={15} />
                  )}
                </button>
              )}

              {showClosePlan && (
                <button
                  type="button"
                  title="Close Production Plan"
                  disabled={closingPlanId === Number(row.original.id)}
                  onClick={() => handleClosePlanClick(row.original)}
                  className="p-1 rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer disabled:opacity-50"
                >
                  {closingPlanId === Number(row.original.id) ? (
                    <Loader2 size={15} className="animate-spin text-emerald-600" />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                </button>
              )}

              {showView && (
                <button
                  type="button"
                  title="View Plan"
                  onClick={() =>
                    navigate(`/production/plans/view/${row.original.id}`, {
                      state: { returnTo: '/production/plans' },
                    })
                  }
                  className="p-1 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-slate-100 transition cursor-pointer"
                >
                  <Eye size={15} />
                </button>
              )}
            </div>
          );
        },
        meta: { headerClassName: 'px-2 overflow-hidden text-center', cellClassName: 'px-2 overflow-hidden' },
        enableSorting: false,
        size: 165,
      },
    ],
    [
      pagination.pageIndex,
      pagination.pageSize,
      navigate,
      canExecute,
      canPreparationWaste,
      canPlateWaste,
      canShiftClosing,
      canViewPlan,
      handleExecuteClick,
      handleEditPlan,
      handleOpenShiftClosing,
      handleClosePlanClick,
      editingPlanId,
      openingShiftPlanId,
      closingPlanId,
    ]
  );

  const table = useReactTable({
    data: plans,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    manualSorting: true,
    pageCount: totalPages,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        {/* Standardized PageHeader with HeaderActionButton */}
        <PageHeader
          title="Production Plan Listing"
          description=""
          actions=""
        />

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard icon={FileText} label="Total Plans" value={totalCount} tone="default" />
          <KpiCard icon={Clock} label="In Progress" value={inProgressCount} tone="default" />
          <KpiCard icon={CheckCircle2} label="Completed Today" value={completedCount} tone="emerald" />
          <KpiCard icon={AlertTriangle} label="Pending Actions" value={draftCount} tone="amber" />
        </div>

        {/* Search & Filters Bar: Aligned in One Clean Row Without Outer Double Border */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* SearchBar matching PurchaseRequisitionList.jsx */}
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search plan, meal plan, menu, kitchen..."
            />
          </div>

          {/* From Date - To Date */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center h-10 px-2.5 rounded-xl border border-[#C3C6D1] bg-white text-xs gap-1.5">
              <Calendar size={13} className="text-gray-400 shrink-0" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="text-xs text-gray-700 bg-transparent focus:outline-none"
                title="From Date"
              />
            </div>
            <span className="text-xs text-gray-400">to</span>
            <div className="flex items-center h-10 px-2.5 rounded-xl border border-[#C3C6D1] bg-white text-xs gap-1.5">
              <Calendar size={13} className="text-gray-400 shrink-0" />
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                className="text-xs text-gray-700 bg-transparent focus:outline-none"
                title="To Date"
              />
            </div>
          </div>

          {/* Kitchen Filter */}
          <div className="min-w-[180px]">
            <Select value={selectedKitchenId} onValueChange={setSelectedKitchenId}>
              <SelectTrigger className="h-10 rounded-xl border-[#C3C6D1] bg-white text-xs font-medium">
                <SelectValue placeholder="All Kitchens / Sites" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All" className="text-xs">
                  All Kitchens / Sites
                </SelectItem>
                {kitchenOptions.map((k) => (
                  <SelectItem key={k.id} value={String(k.id)} className="text-xs">
                    {k.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Status Filter */}
          <div className="min-w-[140px]">
            <Select value={selectedStatus} onValueChange={setSelectedStatus}>
              <SelectTrigger className="h-10 rounded-xl border-[#C3C6D1] bg-white text-xs font-medium">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All" className="text-xs">
                  All Status
                </SelectItem>
                <SelectItem value="DRAFT" className="text-xs">
                  Draft
                </SelectItem>
                <SelectItem value="CONFIRMED" className="text-xs">
                  Confirmed
                </SelectItem>
                <SelectItem value="EXECUTE" className="text-xs">
                  Execute
                </SelectItem>
                <SelectItem value="IN_PROGRESS" className="text-xs">
                  In Progress
                </SelectItem>
                <SelectItem value="COMPLETED" className="text-xs">
                  Completed
                </SelectItem>
                <SelectItem value="CANCELLED" className="text-xs">
                  Cancelled
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Plans Table: DataGrid + CardTable + DataGridPagination matching PurchaseRequisitionList.jsx */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin text-[#084E92]" />
              Loading production plans…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalElements || plans.length}
              className="rounded-2xl"
              emptyMessage="No Production Plans Found"
              tableLayout={{
                dense: true,
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                base: 'w-full',
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl shadow-none border-0">
                <CardTable className="w-full overflow-x-auto">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl border-t border-[#E7EAF0]">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>

      {/* Execute Production Confirmation Modal */}
      <ExecuteProductionModal
        isOpen={isExecuteModalOpen}
        onClose={() => {
          if (!executingPlan) {
            setIsExecuteModalOpen(false);
            setSelectedPlanForExecution(null);
          }
        }}
        onConfirm={handleConfirmExecution}
        loading={executingPlan}
        plan={selectedPlanForExecution}
      />

      {/* Close Production Plan Confirmation Modal */}
      {planToClose && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-100 shadow-2xl p-6 space-y-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200">
                  <CheckCircle2 size={18} />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900">
                    Close Production Plan
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Are you sure you want to close this production plan? This will finalize execution and mark it as completed.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={Boolean(closingPlanId)}
                onClick={() => setPlanToClose(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Plan Code:</span>
                <span className="font-bold text-[#084E92]">{planToClose.planCode}</span>
              </div>
              {planToClose.date && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Date:</span>
                  <span className="font-semibold text-slate-700">{planToClose.date}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Progress:</span>
                <span className="font-bold text-emerald-600">{planToClose.progress}%</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={Boolean(closingPlanId)}
                onClick={() => setPlanToClose(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(closingPlanId)}
                onClick={handleConfirmClosePlan}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {closingPlanId ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Closing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={13} />
                    <span>Yes, Close Plan</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </Container>
  );
};

export default ProductionPlanListing;
