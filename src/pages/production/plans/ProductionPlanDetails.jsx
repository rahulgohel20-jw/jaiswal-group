import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router';
import {
  ArrowLeft,
  Calendar,
  Clock,
  ChevronDown,
  ChevronUp,
  ChefHat,
  Building2,
  Store,
  User,
  Flag,
  FileText,
  Utensils,
  Package,
  Boxes,
  Truck,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Pencil,
  Loader2,
  AlertCircle,
  ChevronsUpDown,
  Layers,
  MapPin,
  Info,
  Archive,
  PlusCircle,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { getProductionPlanById } from '@/services/apiServices';

/* -------------------------------------------------------------------------- */
/* Formatting & Helper Utilities                                              */
/* -------------------------------------------------------------------------- */

const formatDateDot = (value) => {
  if (!value) return '—';
  const datePart = String(value).split('T')[0];
  const parts = datePart.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return datePart;
};

const formatDateTimeDot = (value) => {
  if (!value) return '—';
  const dateStr = formatDateDot(value);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const timeStr = parsed.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${dateStr}, ${timeStr}`;
};

const formatTime12h = (value) => {
  if (!value) return '—';
  const str = String(value).trim();
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return str;
  const hours = Number(match[1]);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(displayHour).padStart(2, '0')}:${minutes} ${period}`;
};

const formatNum = (value, maxDecimals = 3) => {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
};

const formatCurrency = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const STATUS_BADGE_MAP = {
  DRAFT: 'bg-amber-50 text-amber-700 border-amber-200',
  PLANNED: 'bg-sky-50 text-sky-700 border-sky-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  EXECUTE: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  EXECUTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  IN_PROGRESS: 'bg-blue-50 text-blue-700 border-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ISSUED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  PARTIAL: 'bg-orange-50 text-orange-700 border-orange-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
};

const getStatusClass = (status) => {
  const key = String(status || '').toUpperCase();
  return STATUS_BADGE_MAP[key] || 'bg-slate-100 text-slate-700 border-slate-200';
};

const PRIORITY_BADGE_MAP = {
  HIGH: 'bg-rose-50 text-rose-700 border-rose-200',
  URGENT: 'bg-rose-50 text-rose-700 border-rose-200',
  MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',
  NORMAL: 'bg-slate-100 text-slate-700 border-slate-200',
  LOW: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const getPriorityClass = (priority) => {
  const key = String(priority || '').toUpperCase();
  return PRIORITY_BADGE_MAP[key] || 'bg-slate-100 text-slate-700 border-slate-200';
};

const isRecipeAddedInProduction = (item) =>
  Boolean(item?.isAddedFromProduction) ||
  String(item?.changeType || '').toUpperCase().includes('ADDED');

const isRecipeRemovedInProduction = (item) =>
  Boolean(item?.isRemovedInProduction) ||
  String(item?.changeType || '').toUpperCase() === 'REMOVED_IN_PRODUCTION';

/* -------------------------------------------------------------------------- */
/* Reusable Collapsible Section & Field Primitives                            */
/* -------------------------------------------------------------------------- */

const CollapsibleSection = ({
  id,
  title,
  subtitle,
  icon: Icon,
  badge,
  isOpen,
  onToggle,
  headerExtra,
  children,
}) => {
  return (
    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden transition-all">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onToggle(id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle(id);
          }
        }}
        aria-expanded={isOpen}
        className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 hover:bg-slate-100/70 transition cursor-pointer select-none border-b border-transparent data-[open=true]:border-slate-200"
        data-open={isOpen}
      >
        <div className="flex items-center gap-3 min-w-0">
          {Icon && (
            <div className="w-9 h-9 rounded-xl bg-[#084E92]/10 text-[#084E92] flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">{title}</h2>
              {badge !== undefined && badge !== null && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0" onClick={(e) => e.stopPropagation()}>
          {headerExtra}
          <button
            type="button"
            onClick={() => onToggle(id)}
            aria-label={isOpen ? `Collapse ${title}` : `Expand ${title}`}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition cursor-pointer"
          >
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isOpen && <div className="p-5">{children}</div>}
    </section>
  );
};

const InfoItem = ({ label, value, icon: Icon, className = '', valueClassName = '' }) => (
  <div className={`rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 ${className}`}>
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
      {Icon && <Icon className="w-3.5 h-3.5 text-slate-400" />}
      <span>{label}</span>
    </div>
    <div className={`mt-1 text-sm font-semibold text-slate-800 break-words ${valueClassName}`}>
      {value !== null && value !== undefined && value !== '' ? value : '—'}
    </div>
  </div>
);

const EmptySectionState = ({ message }) => (
  <div className="flex items-center justify-center gap-2 py-6 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs font-medium text-slate-500">
    <Info className="w-4 h-4 text-slate-400 shrink-0" />
    <span>{message}</span>
  </div>
);

/* -------------------------------------------------------------------------- */
/* Generic Record List Renderer (for Transfers / Waste / Shift Closing)       */
/* -------------------------------------------------------------------------- */

const GenericRecordsTable = ({ records, columns, emptyMessage }) => {
  if (!records || records.length === 0) {
    return <EmptySectionState message={emptyMessage} />;
  }

  return (
    <div className="overflow-x-auto border border-slate-200 rounded-xl">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            <th className="py-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 w-12">
              #
            </th>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`py-2.5 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap ${col.align === 'right' ? 'text-right' : ''
                  }`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-xs">
          {records.map((row, idx) => (
            <tr key={row.id ?? idx} className="hover:bg-slate-50/60">
              <td className="py-2.5 px-3 font-medium text-slate-500">{idx + 1}</td>
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-2.5 px-3 text-slate-700 ${col.align === 'right' ? 'text-right tabular-nums' : ''
                    }`}
                >
                  {col.render ? col.render(row) : row[col.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Main Component                                                             */
/* -------------------------------------------------------------------------- */

const SECTION_KEYS = [
  'overview',
  'recipes',
  'additionalMaterials',
  'storeIndents',
  'transfers',
  'prepWaste',
  'plateWaste',
  'shiftClosing',
];

export const ProductionPlanDetails = () => {
  const { planId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const returnTo = location.state?.returnTo || '/production/plans';

  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Independently toggled collapsible sections
  const [openSections, setOpenSections] = useState({
    overview: true,
    recipes: true,
    additionalMaterials: true,
    storeIndents: true,
    transfers: false,
    prepWaste: false,
    plateWaste: false,
    shiftClosing: false,
  });

  // Track expanded recipe rows (allocations / raw materials / captain recipes / reused finished goods)
  const [expandedRecipes, setExpandedRecipes] = useState({});
  // Track expanded store indent rows (store splits)
  const [expandedIndents, setExpandedIndents] = useState({});

  const fetchPlan = useCallback(async () => {
    if (!planId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getProductionPlanById(planId);
      const rawData = res?.data?.data ?? res?.data ?? res;
      const data =
        rawData && typeof rawData === 'object' && rawData.data && !rawData.planCode && !rawData.id
          ? rawData.data
          : rawData;
      if (!data || typeof data !== 'object' || (!data.id && !data.planCode)) {
        throw new Error('Production plan data not found.');
      }
      setPlan(data);

      // Default open sections cleanly based on populated arrays
      setOpenSections({
        overview: true,
        recipes: true,
        additionalMaterials: (data.additionalMaterials?.length || 0) > 0,
        storeIndents: true,
        transfers: (data.generatedTransfers?.length || 0) > 0,
        prepWaste: (data.prepWasteDrafts?.length || 0) > 0,
        plateWaste: (data.plateWasteDrafts?.length || 0) > 0,
        shiftClosing: (data.shiftClosingDrafts?.length || 0) > 0,
      });

      // Expand first recipe & first indent automatically if present for immediate visibility
      if (Array.isArray(data.items) && data.items.length > 0) {
        const firstKey = data.items[0].id ?? 0;
        setExpandedRecipes({ [firstKey]: true });
      }
      if (Array.isArray(data.storeIndents) && data.storeIndents.length > 0) {
        const firstIndentKey = data.storeIndents[0].id ?? 0;
        setExpandedIndents({ [firstIndentKey]: true });
      }
    } catch (err) {
      console.error('Failed to fetch production plan details:', err);
      setError(err?.response?.data?.msg || err?.message || 'Unable to load production plan details.');
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    fetchPlan();
  }, [fetchPlan]);

  const toggleSection = (key) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const allExpanded = useMemo(
    () => SECTION_KEYS.every((key) => openSections[key]),
    [openSections]
  );

  const handleToggleAll = () => {
    const nextState = !allExpanded;
    const updated = {};
    SECTION_KEYS.forEach((key) => {
      updated[key] = nextState;
    });
    setOpenSections(updated);
  };

  const toggleRecipeRow = (key) => {
    setExpandedRecipes((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleIndentRow = (key) => {
    setExpandedIndents((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const rawItemsList = Array.isArray(plan?.items) ? plan.items : [];
  const items = useMemo(
    () => rawItemsList.filter((it) => !isRecipeRemovedInProduction(it)),
    [rawItemsList]
  );
  const removedItems = useMemo(() => {
    const fromRemovedProp = Array.isArray(plan?.removedItems) ? plan.removedItems : [];
    const fromItemsFlag = rawItemsList.filter(isRecipeRemovedInProduction);
    const merged = [...fromRemovedProp, ...fromItemsFlag];
    const seen = new Set();
    return merged.filter((it, idx) => {
      const key =
        it?.id != null
          ? `id:${it.id}`
          : `${it?.kitchenMenuItemId ?? ''}|${it?.menuPlanDayItemId ?? ''}|${idx}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [plan?.removedItems, rawItemsList]);
  const addedInProductionCount = useMemo(() => {
    if (plan?.addedInProductionCount != null) {
      return Number(plan.addedInProductionCount);
    }
    return items.filter(isRecipeAddedInProduction).length;
  }, [plan?.addedInProductionCount, items]);
  const removedInProductionCount = useMemo(() => {
    if (plan?.removedInProductionCount != null) {
      return Math.max(Number(plan.removedInProductionCount), removedItems.length);
    }
    return removedItems.length;
  }, [plan?.removedInProductionCount, removedItems.length]);
  const additionalMaterials = Array.isArray(plan?.additionalMaterials) ? plan.additionalMaterials : [];
  const storeIndents = Array.isArray(plan?.storeIndents) ? plan.storeIndents : [];
  const generatedTransfers = Array.isArray(plan?.generatedTransfers) ? plan.generatedTransfers : [];
  const prepWasteDrafts = Array.isArray(plan?.prepWasteDrafts) ? plan.prepWasteDrafts : [];
  const plateWasteDrafts = Array.isArray(plan?.plateWasteDrafts) ? plan.plateWasteDrafts : [];
  const shiftClosingDrafts = Array.isArray(plan?.shiftClosingDrafts) ? plan.shiftClosingDrafts : [];

  const indentSummary = useMemo(() => {
    let totalCost = 0;
    let shortfallCount = 0;
    let totalShortfallCost = 0;
    storeIndents.forEach((row) => {
      totalCost += Number(row.estimatedTotalCost || 0);
      totalShortfallCost += Number(row.estimatedShortfallCost || 0);
      if (row.isShortfall || Number(row.shortfallQty || 0) > 0) {
        shortfallCount += 1;
      }
    });
    return { totalCost, shortfallCount, totalShortfallCost };
  }, [storeIndents]);

  const totalRecipeMaterialCost = useMemo(() => {
    return items.reduce((acc, item) => {
      const mats = Array.isArray(item.rawMaterials) ? item.rawMaterials : [];
      return acc + mats.reduce((s, m) => s + Number(m.totalMaterialCost || 0), 0);
    }, 0);
  }, [items]);

  const headerActions = (
    <div className="flex items-center gap-3 flex-wrap">
      {plan && (
        <button
          type="button"
          onClick={handleToggleAll}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
        >
          <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500" />
          {allExpanded ? 'Collapse All Sections' : 'Expand All Sections'}
        </button>
      )}
      {plan && String(plan.status || '').toUpperCase() === 'DRAFT' && (
        <button
          type="button"
          onClick={() => navigate(`/production/plans/edit/${plan.id}`)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold hover:bg-[#063b6f] transition cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
          Edit Plan
        </button>
      )}
      <button
        type="button"
        onClick={() => navigate(returnTo)}
        className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to List
      </button>
    </div>
  );

  return (
    <Container>
      <div className="py-6 space-y-5">
        <PageHeader
          title={plan?.planCode ? `Production Plan: ${plan.planCode}` : 'Production Plan Details'}
          badge={
            plan?.status && (
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusClass(
                  plan.status
                )}`}
              >
                {plan.status}
              </span>
            )
          }
          actions={headerActions}
        />

        {loading && (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-[#084E92]" />
            <p className="text-sm font-medium">Loading production plan details...</p>
          </div>
        )}

        {!loading && error && (
          <div className="bg-white border border-rose-200 rounded-2xl p-8 flex flex-col items-center justify-center gap-3 text-center">
            <AlertCircle className="w-8 h-8 text-rose-500" />
            <p className="text-sm font-semibold text-rose-700">{error}</p>
            <button
              type="button"
              onClick={fetchPlan}
              className="px-4 py-2 rounded-xl bg-[#084E92] text-white text-xs font-semibold hover:bg-[#063b6f] transition cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && plan && (
          <div className="space-y-4">
            {/* Top Summary Strip */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <InfoItem label="Plan Code" value={plan.planCode} icon={FileText} />
                <InfoItem
                  label="Production Date"
                  value={formatDateDot(plan.productionDate || plan.planDate)}
                  icon={Calendar}
                />
                <InfoItem
                  label="Meal Type"
                  value={plan.mealTypeName || plan.mealStructureName}
                  icon={Utensils}
                />
                <InfoItem
                  label="Producing Kitchen"
                  value={plan.productionsuboutletName || plan.organizationName}
                  icon={ChefHat}
                />
                <InfoItem
                  label="Total Planned PAX"
                  value={formatNum(plan.totalPlannedPax, 0)}
                  icon={User}
                  valueClassName="text-[#084E92]"
                />
                <InfoItem
                  label="Total Planned Qty"
                  value={formatNum(plan.totalPlannedQty, 3)}
                  icon={Boxes}
                  valueClassName="text-[#084E92]"
                />
              </div>
            </div>

            {/* Section 1: Plan Scope, Kitchen, Stores & Timing */}
            <CollapsibleSection
              id="overview"
              title="General Setup, Scope, Stores & Timing"
              icon={Building2}
              badge={plan.priority ? `Priority: ${plan.priority}` : null}
              isOpen={openSections.overview}
              onToggle={toggleSection}
            >
              <div className="space-y-5">
                {/* Organization & Menu Plan Source */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Organization & Menu Source
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <InfoItem label="Organization / Unit" value={plan.organizationName} icon={Building2} />
                    <InfoItem label="Sub-Outlet" value={plan.subOutletName} icon={MapPin} />
                    <InfoItem label="Menu Plan Code" value={plan.menuPlanCode} icon={FileText} />
                    <InfoItem
                      label="Menu Plan Date"
                      value={formatDateDot(plan.planDate)}
                      icon={Calendar}
                    />
                    <InfoItem label="Meal Type" value={plan.mealTypeName} icon={Utensils} />
                    <InfoItem label="Meal Structure" value={plan.mealStructureName} icon={Layers} />
                    <InfoItem
                      label="Expected PAX"
                      value={plan.expectedPax !== null && plan.expectedPax !== undefined ? formatNum(plan.expectedPax, 0) : '—'}
                    />
                    <InfoItem
                      label="Buffer %"
                      value={plan.bufferPercentage !== null && plan.bufferPercentage !== undefined ? `${formatNum(plan.bufferPercentage, 2)}%` : '—'}
                    />
                  </div>
                </div>

                {/* Kitchen & Store Mapping */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Kitchen & Store Mapping
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <InfoItem
                      label="Producing Kitchen"
                      value={
                        [plan.productionsuboutletName, plan.productionLocationName]
                          .filter(Boolean)
                          .join(' • ') || '—'
                      }
                      icon={ChefHat}
                    />
                    <InfoItem
                      label="Raw Material Issue Store"
                      value={plan.rawMaterialIssueStoreName}
                      icon={Store}
                    />
                    <InfoItem
                      label="Stock-In Organization / Store"
                      value={
                        [plan.stockInOrganizationName, plan.stockInSubOutletName, plan.stockInLocationName]
                          .filter(Boolean)
                          .join(' • ') || '—'
                      }
                      icon={Boxes}
                    />
                  </div>
                </div>

                {/* Dates, Schedule, Totals & Notes */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Schedule, Supervisor & Cost Summary
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <InfoItem
                      label="Production Date"
                      value={formatDateDot(plan.productionDate)}
                      icon={Calendar}
                    />
                    <InfoItem
                      label="Serving Date"
                      value={formatDateDot(plan.servingDate)}
                      icon={Calendar}
                    />
                    <InfoItem
                      label="Start Time"
                      value={formatTime12h(plan.productionStartTime)}
                      icon={Clock}
                    />
                    <InfoItem
                      label="Completion Time"
                      value={formatTime12h(plan.productionCompletionTime)}
                      icon={Clock}
                    />
                    <InfoItem
                      label="Supervisor"
                      value={
                        plan.supervisorName ||
                        (plan.supervisorId ? `Supervisor #${plan.supervisorId}` : '—')
                      }
                      icon={User}
                    />
                    <InfoItem
                      label="Priority"
                      icon={Flag}
                      value={
                        plan.priority ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getPriorityClass(
                              plan.priority
                            )}`}
                          >
                            {plan.priority}
                          </span>
                        ) : (
                          '—'
                        )
                      }
                    />
                    <InfoItem
                      label="Total Recipes Count"
                      value={formatNum(plan.totalItemsCount ?? items.length, 0)}
                    />
                    <InfoItem
                      label="Menu Plan / Production Changes"
                      value={
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                            Menu Plan: {formatNum(plan.menuPlanItemsCount ?? items.length, 0)}
                          </span>
                          {addedInProductionCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                              +{formatNum(addedInProductionCount, 0)} Added
                            </span>
                          )}
                          {removedInProductionCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                              -{formatNum(removedInProductionCount, 0)} Deleted
                            </span>
                          )}
                        </div>
                      }
                    />
                    <InfoItem
                      label="Total Estimated Cost"
                      value={
                        Number(plan.totalEstimatedCost || 0) > 0
                          ? formatCurrency(plan.totalEstimatedCost)
                          : formatCurrency(totalRecipeMaterialCost || indentSummary.totalCost)
                      }
                      valueClassName="text-emerald-700"
                    />
                  </div>
                </div>

                {/* Notes & Audit Trail */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <InfoItem
                    label="Production Notes"
                    value={plan.productionNotes || 'No production notes'}
                  />
                  <InfoItem label="Remarks" value={plan.remarks || 'No remarks'} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <InfoItem label="Created At" value={formatDateTimeDot(plan.createdAt)} />
                  <InfoItem label="Last Updated" value={formatDateTimeDot(plan.updatedAt)} />
                </div>
              </div>
            </CollapsibleSection>

            {/* Section 2: Planned Recipes, Destination Allocations & BOM Raw Materials */}
            <CollapsibleSection
              id="recipes"
              title="Planned Recipes, Outlet Allocations & BOM Raw Materials"
              icon={Utensils}
              badge={`${items.length} ${items.length === 1 ? 'Recipe' : 'Recipes'}`}
              headerExtra={
                (addedInProductionCount > 0 || removedInProductionCount > 0) && (
                  <div className="hidden sm:flex items-center gap-2 text-xs">
                    {addedInProductionCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                        <PlusCircle className="w-3 h-3" />
                        {addedInProductionCount} Added at Production
                      </span>
                    )}
                    {removedInProductionCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                        <Trash2 className="w-3 h-3" />
                        {removedInProductionCount} Deleted
                      </span>
                    )}
                  </div>
                )
              }
              isOpen={openSections.recipes}
              onToggle={toggleSection}
            >
              {items.length === 0 && removedItems.length === 0 ? (
                <EmptySectionState message="No planned recipes recorded in this production plan." />
              ) : (
                <div className="space-y-4">
                  {items.length > 0 && (
                    <div className="space-y-3">
                      {items.map((item, idx) => {
                        const rowKey = item.id ?? idx;
                        const isRowExpanded = !!expandedRecipes[rowKey];
                        const isAddedAtProd = isRecipeAddedInProduction(item);
                        const allocations = Array.isArray(item.allocations) ? item.allocations : [];
                        const rawMaterials = Array.isArray(item.rawMaterials) ? item.rawMaterials : [];
                        const captainRecipes = Array.isArray(item.captainRecipes) ? item.captainRecipes : [];
                        const reusedGoods = Array.isArray(item.reusedFinishedGoods)
                          ? item.reusedFinishedGoods
                          : [];
                        const recipeCost = rawMaterials.reduce(
                          (sum, rm) => sum + Number(rm.totalMaterialCost || 0),
                          0
                        );

                        return (
                          <div
                            key={rowKey}
                            className={`border rounded-xl overflow-hidden bg-white ${
                              isAddedAtProd
                                ? 'border-emerald-200 border-l-4 border-l-emerald-500'
                                : 'border-slate-200'
                            }`}
                          >
                            {/* Recipe Summary Row */}
                            <div
                              onClick={() => toggleRecipeRow(rowKey)}
                              className={`px-5 py-4 transition cursor-pointer flex flex-wrap items-center justify-between gap-4 ${
                                isAddedAtProd
                                  ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                                  : 'bg-slate-50/60 hover:bg-slate-100/60'
                              }`}
                            >
                              <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-slate-400">
                                    #{String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <span className="text-sm font-bold text-slate-900">
                                    {item.recipeName || 'Unnamed Recipe'}
                                  </span>
                                  {isAddedAtProd ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      <PlusCircle className="w-3 h-3" />
                                      Added at Production
                                    </span>
                                  ) : (
                                    item.changeType === 'FROM_MENU_PLAN' && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                        From Menu Plan
                                      </span>
                                    )
                                  )}
                                  {item.recipeCategoryName && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-[#084E92] border border-blue-100">
                                      {item.recipeCategoryName}
                                    </span>
                                  )}
                                  {item.status && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${getStatusClass(
                                        item.status
                                      )}`}
                                    >
                                      {item.status}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
                                  <span>
                                    Meal: <strong className="text-slate-700">{item.mealTypeName || '—'}</strong>
                                  </span>
                                  {item.mealStructureName && (
                                    <span>
                                      Structure:{' '}
                                      <strong className="text-slate-700">{item.mealStructureName}</strong>
                                    </span>
                                  )}
                                  {item.mealSlotName && (
                                    <span>
                                      Slot:{' '}
                                      <strong className="text-slate-700">{item.mealSlotName}</strong>
                                    </span>
                                  )}
                                  <span>
                                    Allocations:{' '}
                                    <strong className="text-slate-700">{allocations.length}</strong>
                                  </span>
                                  <span>
                                    Raw Materials:{' '}
                                    <strong className="text-slate-700">{rawMaterials.length}</strong>
                                  </span>
                                </div>
                              </div>

                          <div className="flex items-center gap-6 shrink-0">
                            <div className="text-right">
                              <div className="text-[11px] font-semibold uppercase text-slate-400">
                                Planned / Menu PAX
                              </div>
                              <div className="text-sm font-bold text-slate-800 tabular-nums">
                                {formatNum(item.plannedPax, 0)} / {formatNum(item.menuPlanPax, 0)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] font-semibold uppercase text-slate-400">
                                Total Qty
                              </div>
                              <div className="text-sm font-bold text-[#084E92] tabular-nums">
                                {formatNum(item.totalQty ?? item.expectedQty, 3)}{' '}
                                {item.unitSymbol || item.unitName || ''}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] font-semibold uppercase text-slate-400">
                                RM Cost
                              </div>
                              <div className="text-sm font-bold text-emerald-700 tabular-nums">
                                {formatCurrency(recipeCost)}
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={isRowExpanded ? 'Collapse recipe details' : 'Expand recipe details'}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition cursor-pointer"
                            >
                              {isRowExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Recipe Expanded Details */}
                        {isRowExpanded && (
                          <div className="p-5 border-t border-slate-200 space-y-5 bg-white">
                            {/* Metric breakdown grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <InfoItem
                                label="Menu Plan Qty"
                                value={`${formatNum(item.menuPlanQty, 3)} ${item.unitSymbol || item.unitName || ''}`}
                              />
                              <InfoItem
                                label="Expected Qty"
                                value={`${formatNum(item.expectedQty, 3)} ${item.unitSymbol || item.unitName || ''}`}
                              />
                              <InfoItem
                                label="Allocated Qty"
                                value={
                                  item.allocatedQty !== null && item.allocatedQty !== undefined
                                    ? `${formatNum(item.allocatedQty, 3)} ${item.unitSymbol || item.unitName || ''}`
                                    : '—'
                                }
                              />
                              <InfoItem
                                label="Portion Size"
                                value={`${formatNum(item.portionSize, 3)} ${item.portionUnitName || item.unitSymbol || item.unitName || ''
                                  }`}
                              />
                              <InfoItem label="PAX Variance" value={formatNum(item.paxVariance, 0)} />
                              <InfoItem
                                label="Qty Variance"
                                value={formatNum(item.qtyVariance, 3)}
                              />
                              <InfoItem
                                label="Actual Yield"
                                value={
                                  item.actualYieldQty !== null && item.actualYieldQty !== undefined
                                    ? `${formatNum(item.actualYieldQty, 3)} ${item.unitSymbol || item.unitName || ''}`
                                    : '—'
                                }
                              />
                              <InfoItem
                                label="Wastage / Yield Var."
                                value={
                                  item.wastageQty !== null && item.wastageQty !== undefined
                                    ? `${formatNum(item.wastageQty, 3)} (${formatNum(item.yieldVariancePct, 2)}%)`
                                    : '—'
                                }
                              />
                            </div>

                            {item.remarks && (
                              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                                <span className="font-semibold text-slate-700">Recipe Remarks:</span>{' '}
                                {item.remarks}
                              </div>
                            )}

                            {/* Destination Outlet Allocations */}
                            <div>
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2.5">
                                Destination Outlet Allocations ({allocations.length})
                              </h4>
                              {allocations.length === 0 ? (
                                <EmptySectionState message="No destination allocations defined for this recipe." />
                              ) : (
                                <div className="border border-slate-200 rounded-xl overflow-hidden">
                                  <table className="w-full text-left border-collapse">
                                    <thead>
                                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                        <th className="py-2.5 px-2.5 whitespace-nowrap">Destination Outlet</th>
                                        <th className="py-2.5 px-2.5 whitespace-nowrap">Location</th>
                                        <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Pax</th>
                                        <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Allocated Qty</th>
                                        <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Portion</th>
                                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Self Prod.</th>
                                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">Transfer</th>
                                        <th className="py-2.5 px-2.5 whitespace-nowrap">Transfer Code</th>
                                        <th className="py-2.5 px-2.5 whitespace-nowrap">Remarks</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-xs">
                                      {allocations.map((alloc, aIdx) => (
                                        <tr key={alloc.id ?? aIdx} className="hover:bg-slate-50/60">
                                          <td className="py-2.5 px-2.5 font-semibold text-slate-800">
                                            {alloc.destinationOrganizationName || '—'}
                                          </td>
                                          <td className="py-2.5 px-2.5 text-slate-600">
                                            {[alloc.destinationSubOutletName, alloc.destinationLocationName]
                                              .filter(Boolean)
                                              .join(' • ') || '—'}
                                          </td>
                                          <td className="py-2.5 px-2.5 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                                            {formatNum(alloc.allocatedPax, 0)}
                                          </td>
                                          <td className="py-2.5 px-2.5 text-right font-semibold text-[#084E92] tabular-nums whitespace-nowrap">
                                            {formatNum(alloc.allocatedQty, 3)}{' '}
                                            {alloc.unitSymbol || alloc.unitName || ''}
                                          </td>
                                          <td className="py-2.5 px-2.5 text-right text-slate-600 tabular-nums whitespace-nowrap">
                                            {formatNum(alloc.portionSize, 3)}{' '}
                                            {alloc.portionUnitName || ''}
                                          </td>
                                          <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                                            <span
                                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${alloc.isSelfProduced
                                                  ? 'bg-emerald-50 text-emerald-700'
                                                  : 'bg-slate-100 text-slate-600'
                                                }`}
                                            >
                                              {alloc.isSelfProduced ? 'Yes' : 'No'}
                                            </span>
                                          </td>
                                          <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                                            <span
                                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${alloc.requiresTransfer
                                                  ? 'bg-indigo-50 text-indigo-700'
                                                  : 'bg-slate-100 text-slate-600'
                                                }`}
                                            >
                                              {alloc.requiresTransfer ? 'Yes' : 'No'}
                                            </span>
                                          </td>
                                          <td className="py-2.5 px-2.5 text-slate-700 font-medium whitespace-nowrap">
                                            {alloc.stockTransferCode || '—'}
                                          </td>
                                          <td className="py-2.5 px-2.5 text-slate-500">
                                            {alloc.remarks || '—'}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>

                            {/* Recipe Raw Materials (BOM Explosion) */}
                            <div>
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                                Recipe Raw Materials / BOM ({rawMaterials.length})
                              </h4>
                              {rawMaterials.length === 0 ? (
                                <EmptySectionState message="No raw materials listed for this recipe." />
                              ) : (
                                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                                  <table className="w-full text-left border-collapse">
                                    <thead>
                                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                        <th className="py-2 px-3 whitespace-nowrap">Raw Material</th>
                                        <th className="py-2 px-3 whitespace-nowrap">Category</th>
                                        <th className="py-2 px-3 whitespace-nowrap">Source</th>
                                        <th className="py-2 px-3 text-right whitespace-nowrap">Qty / Portion</th>
                                        <th className="py-2 px-3 text-right whitespace-nowrap">Required Qty</th>
                                        <th className="py-2 px-3 text-right whitespace-nowrap">Unit Rate</th>
                                        <th className="py-2 px-3 whitespace-nowrap">Rate Source</th>
                                        <th className="py-2 px-3 text-right whitespace-nowrap">Total Cost</th>
                                        <th className="py-2 px-3 whitespace-nowrap">Remarks</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-xs">
                                      {rawMaterials.map((rm, rIdx) => (
                                        <tr key={rm.id ?? rIdx} className="hover:bg-slate-50/60">
                                          <td className="py-2 px-3 font-semibold text-slate-800">
                                            {rm.rawMaterialName || '—'}
                                          </td>
                                          <td className="py-2 px-3 text-slate-600">
                                            {rm.rawMaterialCategoryName || '—'}
                                          </td>
                                          <td className="py-2 px-3">
                                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700">
                                              {rm.materialSource || '—'}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-right text-slate-600 tabular-nums">
                                            {formatNum(rm.quantityPerPortion, 4)}{' '}
                                            {rm.uomSymbol || rm.uomName || ''}
                                          </td>
                                          <td className="py-2 px-3 text-right font-semibold text-[#084E92] tabular-nums">
                                            {formatNum(rm.requiredQty, 3)}{' '}
                                            {rm.uomSymbol || rm.uomName || ''}
                                          </td>
                                          <td className="py-2 px-3 text-right text-slate-700 tabular-nums">
                                            {formatCurrency(rm.unitRate)}
                                          </td>
                                          <td className="py-2 px-3 text-slate-500">
                                            {rm.rateSource || '—'}
                                          </td>
                                          <td className="py-2 px-3 text-right font-bold text-slate-800 tabular-nums">
                                            {formatCurrency(rm.totalMaterialCost)}
                                          </td>
                                          <td className="py-2 px-3 text-slate-500">
                                            {rm.remarks || '—'}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>

                            {/* Optional Captain Recipes & Reused Finished Goods */}
                            {(captainRecipes.length > 0 || reusedGoods.length > 0) && (
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {captainRecipes.length > 0 && (
                                  <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                                      Captain Recipes ({captainRecipes.length})
                                    </h4>
                                    <GenericRecordsTable
                                      records={captainRecipes}
                                      emptyMessage="No captain recipes."
                                      columns={[
                                        {
                                          key: 'recipeName',
                                          label: 'Item / Recipe',
                                          render: (r) => r.recipeName || r.kitchenMenuItemName || r.name || '—',
                                        },
                                        {
                                          key: 'qty',
                                          label: 'Qty',
                                          align: 'right',
                                          render: (r) =>
                                            `${formatNum(r.requiredQty ?? r.qty, 3)} ${r.uomSymbol || r.unitName || ''
                                            }`,
                                        },
                                        { key: 'remarks', label: 'Remarks' },
                                      ]}
                                    />
                                  </div>
                                )}

                                {reusedGoods.length > 0 && (
                                  <div>
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                                      Reused Finished Goods ({reusedGoods.length})
                                    </h4>
                                    <GenericRecordsTable
                                      records={reusedGoods}
                                      emptyMessage="No reused finished goods."
                                      columns={[
                                        {
                                          key: 'name',
                                          label: 'Finished Good',
                                          render: (r) => r.recipeName || r.itemName || r.rawMaterialName || '—',
                                        },
                                        {
                                          key: 'qty',
                                          label: 'Qty',
                                          align: 'right',
                                          render: (r) =>
                                            `${formatNum(r.reusedQty ?? r.qty, 3)} ${r.uomSymbol || r.unitName || ''
                                            }`,
                                        },
                                        { key: 'remarks', label: 'Remarks' },
                                      ]}
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                        );
                      })}
                    </div>
                  )}

                  {removedItems.length > 0 && (
                    <div className="pt-2 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-2">
                          <Trash2 className="w-4 h-4 text-rose-600" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700">
                            Deleted from Production ({removedItems.length})
                          </h3>
                        </div>
                        <span className="text-[11px] text-rose-600/80 font-medium">
                          Originally from Menu Plan, removed during production planning
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {removedItems.map((rem, rIdx) => (
                          <div
                            key={rem.id ?? `removed-${rIdx}`}
                            className="border border-rose-200 border-l-4 border-l-rose-500 rounded-xl bg-rose-50/35 px-5 py-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-rose-400">
                                    #{String(rIdx + 1).padStart(2, '0')}
                                  </span>
                                  <span className="text-sm font-bold text-rose-900/80 line-through">
                                    {rem.recipeName || 'Unnamed Recipe'}
                                  </span>
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                                    <Trash2 className="w-3 h-3" />
                                    Deleted
                                  </span>
                                  {rem.recipeCategoryName && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white text-slate-700 border border-slate-200">
                                      {rem.recipeCategoryName}
                                    </span>
                                  )}
                                  {rem.mealSlotName && (
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white text-slate-600 border border-slate-200">
                                      Slot: {rem.mealSlotName}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                                  <span>
                                    Meal: <strong className="text-slate-800">{rem.mealTypeName || '—'}</strong>
                                  </span>
                                  {rem.mealStructureName && (
                                    <span>
                                      Structure:{' '}
                                      <strong className="text-slate-800">{rem.mealStructureName}</strong>
                                    </span>
                                  )}
                                  {(rem.removedByName || rem.removedBy != null) && (
                                    <span>
                                      Removed By:{' '}
                                      <strong className="text-slate-800">
                                        {rem.removedByName || `User #${rem.removedBy}`}
                                      </strong>
                                    </span>
                                  )}
                                  {rem.removedAt && (
                                    <span>
                                      Removed At:{' '}
                                      <strong className="text-slate-800">
                                        {formatDateTimeDot(rem.removedAt)}
                                      </strong>
                                    </span>
                                  )}
                                </div>

                                {rem.removalRemarks && (
                                  <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200/80 rounded-lg px-3 py-1.5 mt-1">
                                    <span className="font-semibold">Removal Remarks:</span>{' '}
                                    {rem.removalRemarks}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-5 shrink-0">
                                <div className="text-right">
                                  <div className="text-[11px] font-semibold uppercase text-slate-400">
                                    Menu Plan PAX
                                  </div>
                                  <div className="text-sm font-bold text-slate-700 tabular-nums">
                                    {formatNum(rem.menuPlanPax, 0)}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-[11px] font-semibold uppercase text-slate-400">
                                    Menu Plan Qty
                                  </div>
                                  <div className="text-sm font-bold text-slate-700 tabular-nums">
                                    {formatNum(rem.menuPlanQty, 3)}{' '}
                                    {rem.unitSymbol || rem.unitName || ''}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-[11px] font-semibold uppercase text-rose-500">
                                    Variance
                                  </div>
                                  <div className="text-sm font-bold text-rose-600 tabular-nums">
                                    {formatNum(rem.qtyVariance ?? rem.paxVariance, 3)}{' '}
                                    {rem.qtyVariance != null ? (rem.unitSymbol || rem.unitName || '') : 'PAX'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CollapsibleSection>

            {/* Section 3: Additional Materials & Consumables */}
            <CollapsibleSection
              id="additionalMaterials"
              title="Additional Materials & Consumables"
              icon={Package}
              badge={`${additionalMaterials.length} ${additionalMaterials.length === 1 ? 'Item' : 'Items'}`}
              isOpen={openSections.additionalMaterials}
              onToggle={toggleSection}
            >
              <GenericRecordsTable
                records={additionalMaterials}
                emptyMessage="No additional materials or consumables attached to this plan."
                columns={[
                  {
                    key: 'rawMaterialName',
                    label: 'Material Name',
                    render: (r) => (
                      <span className="font-semibold text-slate-800">
                        {r.rawMaterialName || r.itemName || r.name || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'category',
                    label: 'Category',
                    render: (r) => r.categoryName || r.rawMaterialCategoryName || '—',
                  },
                  {
                    key: 'materialSource',
                    label: 'Source / Type',
                    render: (r) => r.materialSource || r.sourceType || '—',
                  },
                  {
                    key: 'requiredQty',
                    label: 'Required Qty',
                    align: 'right',
                    render: (r) =>
                      `${formatNum(r.requiredQty ?? r.qty ?? r.quantity, 3)} ${r.uomSymbol || r.uomName || r.unitName || ''
                      }`,
                  },
                  {
                    key: 'unitRate',
                    label: 'Unit Rate',
                    align: 'right',
                    render: (r) => formatCurrency(r.unitRate ?? r.rate),
                  },
                  {
                    key: 'totalCost',
                    label: 'Total Cost',
                    align: 'right',
                    render: (r) => (
                      <span className="font-bold text-slate-800">
                        {formatCurrency(r.totalMaterialCost ?? r.totalCost)}
                      </span>
                    ),
                  },
                  {
                    key: 'remarks',
                    label: 'Remarks',
                    render: (r) => r.remarks || '—',
                  },
                ]}
              />
            </CollapsibleSection>

            {/* Section 4: Store Indents & Store Splits */}
            <CollapsibleSection
              id="storeIndents"
              title="Store Indents & Store Stock Splits"
              icon={Store}
              badge={`${storeIndents.length} ${storeIndents.length === 1 ? 'Material' : 'Materials'}`}
              headerExtra={
                storeIndents.length > 0 && (
                  <div className="hidden sm:flex items-center gap-2 text-xs">
                    {indentSummary.shortfallCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        {indentSummary.shortfallCount} Shortfalls
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        All Available
                      </span>
                    )}
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                      Est. Total: {formatCurrency(indentSummary.totalCost)}
                    </span>
                  </div>
                )
              }
              isOpen={openSections.storeIndents}
              onToggle={toggleSection}
            >
              {storeIndents.length === 0 ? (
                <EmptySectionState message="No store indents generated for this production plan yet." />
              ) : (
                <div className="space-y-4">
                  {/* Indent Summary KPI Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <InfoItem label="Total Indent Items" value={storeIndents.length} />
                    <InfoItem
                      label="Shortfall Items"
                      value={indentSummary.shortfallCount}
                      valueClassName={
                        indentSummary.shortfallCount > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }
                    />
                    <InfoItem
                      label="Estimated Indent Cost"
                      value={formatCurrency(indentSummary.totalCost)}
                      valueClassName="text-[#084E92]"
                    />
                    <InfoItem
                      label="Estimated Shortfall Cost"
                      value={formatCurrency(indentSummary.totalShortfallCost)}
                      valueClassName={
                        indentSummary.totalShortfallCost > 0 ? 'text-rose-600' : 'text-slate-700'
                      }
                    />
                  </div>

                  {/* Store Indents Table with expandable Store Splits */}
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 px-3 w-10 whitespace-nowrap"></th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Raw Material</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Category</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Meal</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Recipe Req</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Add / Disp</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Req</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Available</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Allocated</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Shortfall</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Unit Rate</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {storeIndents.map((indent, iIdx) => {
                          const indentKey = indent.id ?? iIdx;
                          const isIndentExpanded = !!expandedIndents[indentKey];
                          const splits = Array.isArray(indent.storeSplits) ? indent.storeSplits : [];
                          const uom = indent.canonicalUomSymbol || indent.canonicalUomName || '';
                          const hasShortfall =
                            indent.isShortfall || Number(indent.shortfallQty || 0) > 0;
                          const addDispQty =
                            Number(indent.additionalRequiredQty || 0) +
                            Number(indent.disposableRequiredQty || 0);

                          return (
                            <React.Fragment key={indentKey}>
                              <tr
                                onClick={() => toggleIndentRow(indentKey)}
                                className="hover:bg-slate-50/70 cursor-pointer"
                              >
                                <td className="py-2.5 px-3 text-slate-400">
                                  {splits.length > 0 &&
                                    (isIndentExpanded ? (
                                      <ChevronUp className="w-4 h-4 text-[#084E92]" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4" />
                                    ))}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-800">
                                    {indent.rawMaterialName || '—'}
                                  </div>
                                  {splits.length > 0 && (
                                    <div className="text-[11px] text-[#084E92]">
                                      {splits.length} store {splits.length === 1 ? 'split' : 'splits'}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {indent.categoryName || '—'}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {indent.mealTypeName || '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                  {formatNum(indent.recipeRequiredQty, 3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                                  {formatNum(addDispQty, 3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-800">
                                  {formatNum(indent.totalRequiredQty, 3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 font-semibold">
                                  {formatNum(indent.totalAvailableQty, 3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums text-[#084E92] font-semibold">
                                  {formatNum(indent.totalAllocatedIssueQty, 3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums">
                                  {hasShortfall ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                      {formatNum(indent.shortfallQty, 3)} {uom}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">0</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                  {formatCurrency(indent.estimatedUnitRate)}
                                </td>
                                <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-800">
                                  {formatCurrency(indent.estimatedTotalCost)}
                                </td>
                              </tr>

                              {isIndentExpanded && splits.length > 0 && (
                                <tr className="bg-slate-50/70">
                                  <td colSpan={12} className="px-6 py-3">
                                    <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
                                      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                        Store Splits for {indent.rawMaterialName}
                                      </div>
                                      <table className="w-full text-left border-collapse">
                                        <thead>
                                          <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase text-slate-400">
                                            <th className="py-2 px-3 whitespace-nowrap">Store Name</th>
                                            <th className="py-2 px-3 whitespace-nowrap">Store Type</th>
                                            <th className="py-2 px-3 text-right whitespace-nowrap">Available Snapshot</th>
                                            <th className="py-2 px-3 text-right whitespace-nowrap">Allocated Issue Qty</th>
                                            <th className="py-2 px-3 text-right whitespace-nowrap">Issued Qty</th>
                                            <th className="py-2 px-3 whitespace-nowrap">Issue Status</th>
                                            <th className="py-2 px-3 whitespace-nowrap">Transfer Code</th>
                                            <th className="py-2 px-3 whitespace-nowrap">Remarks</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 text-xs">
                                          {splits.map((sp, spIdx) => (
                                            <tr key={sp.id ?? spIdx}>
                                              <td className="py-2 px-3 font-semibold text-slate-800">
                                                {sp.storeName || '—'}
                                              </td>
                                              <td className="py-2 px-3 text-slate-600">
                                                {sp.storeType || '—'}
                                              </td>
                                              <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                                                {formatNum(sp.availableQtySnapshot, 3)} {uom}
                                              </td>
                                              <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#084E92]">
                                                {formatNum(sp.allocatedIssueQty, 3)} {uom}
                                              </td>
                                              <td className="py-2 px-3 text-right tabular-nums font-semibold text-emerald-700">
                                                {formatNum(sp.issuedQty, 3)} {uom}
                                              </td>
                                              <td className="py-2 px-3">
                                                <span
                                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${getStatusClass(
                                                    sp.issueStatus
                                                  )}`}
                                                >
                                                  {sp.issueStatus || '—'}
                                                </span>
                                              </td>
                                              <td className="py-2 px-3 text-slate-600">
                                                {sp.stockTransferCode || '—'}
                                              </td>
                                              <td className="py-2 px-3 text-slate-500">
                                                {sp.remarks || '—'}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </CollapsibleSection>

            {/* Section 5: Generated Transfers */}
            <CollapsibleSection
              id="transfers"
              title="Generated Food & Stock Transfers"
              icon={Truck}
              badge={`${generatedTransfers.length} ${generatedTransfers.length === 1 ? 'Transfer' : 'Transfers'
                }`}
              isOpen={openSections.transfers}
              onToggle={toggleSection}
            >
              <GenericRecordsTable
                records={generatedTransfers}
                emptyMessage="No transfers have been generated for this production plan."
                columns={[
                  {
                    key: 'code',
                    label: 'Transfer Code',
                    render: (r) => (
                      <span className="font-semibold text-[#084E92]">
                        {r.transferCode || r.stockTransferCode || r.code || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'from',
                    label: 'From Store / Kitchen',
                    render: (r) => r.fromStoreName || r.fromOutletName || r.sourceName || '—',
                  },
                  {
                    key: 'to',
                    label: 'Destination Outlet',
                    render: (r) =>
                      r.toOutletName || r.destinationOrganizationName || r.destinationName || '—',
                  },
                  {
                    key: 'transferDate',
                    label: 'Transfer Date',
                    render: (r) => formatDateDot(r.transferDate || r.createdAt),
                  },
                  {
                    key: 'qty',
                    label: 'Total Qty',
                    align: 'right',
                    render: (r) =>
                      r.totalQty !== undefined && r.totalQty !== null
                        ? formatNum(r.totalQty, 3)
                        : '—',
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (r) =>
                      r.status ? (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${getStatusClass(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      ) : (
                        '—'
                      ),
                  },
                  {
                    key: 'remarks',
                    label: 'Remarks',
                    render: (r) => r.remarks || '—',
                  },
                ]}
              />
            </CollapsibleSection>

            {/* Section 6: Prep Waste Drafts */}
            <CollapsibleSection
              id="prepWaste"
              title="Prep Waste Records"
              icon={Trash2}
              badge={`${prepWasteDrafts.length} ${prepWasteDrafts.length === 1 ? 'Record' : 'Records'
                }`}
              isOpen={openSections.prepWaste}
              onToggle={toggleSection}
            >
              <GenericRecordsTable
                records={prepWasteDrafts}
                emptyMessage="No prep waste records logged for this production plan."
                columns={[
                  {
                    key: 'item',
                    label: 'Material / Recipe',
                    render: (r) => (
                      <span className="font-semibold text-slate-800">
                        {r.rawMaterialName || r.recipeName || r.itemName || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'qty',
                    label: 'Waste Qty',
                    align: 'right',
                    render: (r) =>
                      `${formatNum(r.wasteQty ?? r.qty, 3)} ${r.uomSymbol || r.uomName || r.unitName || ''
                      }`,
                  },
                  {
                    key: 'reason',
                    label: 'Reason',
                    render: (r) => r.wasteReason || r.reason || '—',
                  },
                  {
                    key: 'cost',
                    label: 'Cost Impact',
                    align: 'right',
                    render: (r) => formatCurrency(r.costImpact ?? r.estimatedCost),
                  },
                  {
                    key: 'remarks',
                    label: 'Remarks',
                    render: (r) => r.remarks || '—',
                  },
                ]}
              />
            </CollapsibleSection>

            {/* Section 7: Shift Closing Drafts */}
            <CollapsibleSection
              id="shiftClosing"
              title="Shift Closing Records"
              icon={Archive}
              badge={`${shiftClosingDrafts.length} ${shiftClosingDrafts.length === 1 ? 'Record' : 'Records'
                }`}
              isOpen={openSections.shiftClosing}
              onToggle={toggleSection}
            >
              <GenericRecordsTable
                records={shiftClosingDrafts}
                emptyMessage="No shift closing records logged for this production plan."
                columns={[
                  {
                    key: 'item',
                    label: 'Recipe / Finished Good',
                    render: (r) => (
                      <span className="font-semibold text-slate-800">
                        {r.recipeName || r.itemName || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'qty',
                    label: 'Closing / Leftover Qty',
                    align: 'right',
                    render: (r) =>
                      `${formatNum(r.closingQty ?? r.leftoverQty ?? r.qty, 3)} ${r.uomSymbol || r.unitName || ''
                      }`,
                  },
                  {
                    key: 'disposition',
                    label: 'Disposition Type',
                    render: (r) => r.disposition || r.action || '—',
                  },
                  {
                    key: 'remarks',
                    label: 'Remarks',
                    render: (r) => r.remarks || '—',
                  },
                ]}
              />
            </CollapsibleSection>

            {/* Section 8: Plate Waste Drafts */}
            <CollapsibleSection
              id="plateWaste"
              title="Plate Waste Records"
              icon={ClipboardCheck}
              badge={`${plateWasteDrafts.length} ${plateWasteDrafts.length === 1 ? 'Record' : 'Records'
                }`}
              isOpen={openSections.plateWaste}
              onToggle={toggleSection}
            >
              <GenericRecordsTable
                records={plateWasteDrafts}
                emptyMessage="No plate waste records logged for this production plan."
                columns={[
                  {
                    key: 'item',
                    label: 'Recipe / Item',
                    render: (r) => (
                      <span className="font-semibold text-slate-800">
                        {r.recipeName || r.itemName || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'outlet',
                    label: 'Outlet / Location',
                    render: (r) => r.outletName || r.destinationOrganizationName || '—',
                  },
                  {
                    key: 'qty',
                    label: 'Waste Qty',
                    align: 'right',
                    render: (r) =>
                      `${formatNum(r.plateWasteQty ?? r.wasteQty ?? r.qty, 3)} ${r.uomSymbol || r.unitName || ''
                      }`,
                  },
                  {
                    key: 'reason',
                    label: 'Reason',
                    render: (r) => r.wasteReason || r.reason || '—',
                  },
                  {
                    key: 'remarks',
                    label: 'Remarks',
                    render: (r) => r.remarks || '—',
                  },
                ]}
              />
            </CollapsibleSection>
          </div>
        )}
      </div>
    </Container>
  );
};

export default ProductionPlanDetails;
