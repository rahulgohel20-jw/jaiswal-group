import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '@/utils/SearchableSelect';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { usePagePermissions } from '@/utils/permissions';
import { notify, getApiErrorMessage } from '@/utils/toast';
import { formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import {
  getJobWorkPurchaseReport,
  getSiteJobWorkSummary,
  getSupplierJobWorkSummary,
} from '@/services/apiServices';

const CATEGORY_BADGES = {
  REGULAR: 'bg-blue-50 text-blue-700 border-blue-200',
  MANUAL: 'bg-slate-100 text-slate-700 border-slate-200',
  JOB_WORK: 'bg-amber-50 text-amber-700 border-amber-200',
};

const JobWorkReports = () => {
  const { canView } = usePagePermissions([
    'Job Work Reports',
    'Purchase Invoice Report',
    'Purchase Invoice List',
    'Manual Purchase',
  ]);

  const {
    showUnitDropdown,
    isMultiCompanyMode,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    effectiveOutletIds,
    isOutletUser,
    getSubOutlets,
  } = useOrgScope();

  const [activeTab, setActiveTab] = useState('PURCHASES');
  const [purchaseCategory, setPurchaseCategory] = useState('ALL');
  const [subOutletId, setSubOutletId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(false);
  const [purchaseData, setPurchaseData] = useState({ content: [], totalElements: 0, totalPages: 0 });
  const [supplierRows, setSupplierRows] = useState([]);
  const [siteRows, setSiteRows] = useState([]);

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    if (isMultiCompanyMode && Array.isArray(effectiveOutletIds) && effectiveOutletIds.length > 0) {
      return effectiveOutletIds;
    }
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId, isMultiCompanyMode, effectiveOutletIds]);

  const subOutlets = useMemo(() => {
    if (!resolvedOrgId || Array.isArray(resolvedOrgId) || !getSubOutlets) return [];
    return getSubOutlets(resolvedOrgId) || [];
  }, [resolvedOrgId, getSubOutlets]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const singleOrgId = Array.isArray(resolvedOrgId) ? undefined : (resolvedOrgId || undefined);
      const common = {
        outletId: singleOrgId,
        subOutletId: subOutletId ? Number(subOutletId) : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      };
      if (activeTab === 'PURCHASES') {
        const res = await getJobWorkPurchaseReport({
          ...common,
          outletId: resolvedOrgId || undefined,
          purchaseCategory,
          search: search.trim() || undefined,
          page,
          size: 20,
        });
        setPurchaseData(res?.data?.data ?? res?.data ?? { content: [] });
      } else if (activeTab === 'SUPPLIER') {
        const res = await getSupplierJobWorkSummary(common);
        const list = res?.data?.data ?? res?.data ?? [];
        setSupplierRows(Array.isArray(list) ? list : []);
      } else {
        const res = await getSiteJobWorkSummary(common);
        const list = res?.data?.data ?? res?.data ?? [];
        setSiteRows(Array.isArray(list) ? list : []);
      }
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to load Job Work report.'));
    } finally {
      setLoading(false);
    }
  }, [activeTab, purchaseCategory, resolvedOrgId, subOutletId, fromDate, toDate, search, page]);

  useEffect(() => {
    const t = setTimeout(loadReport, 250);
    return () => clearTimeout(t);
  }, [loadReport]);

  if (!canView) return <AccessDenied />;

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-4">
        <PageHeader
          title="Regular vs Job Work Purchase Reports"
          description="Compare Regular Purchases, Manual Purchases, and Job Work Repairs by company, site, and supplier"
        />

        <div className="flex flex-wrap gap-2">
        {[
          { id: 'PURCHASES', label: 'Regular vs Job Work Purchases' },
          { id: 'SUPPLIER', label: 'Supplier-wise Job Work' },
          { id: 'SITE', label: 'Site / Unit-wise Job Work' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === t.id
                ? 'bg-[#084E92] text-white'
                : 'bg-white border border-[#E2E8F0] text-gray-700 hover:bg-gray-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm overflow-visible">
        <div className="p-4 border-b border-[#E2E8F0] flex flex-wrap items-center gap-3">
          {activeTab === 'PURCHASES' && (
            <>
              <div className="flex-1 min-w-[200px]">
                <SearchBar
                  value={search}
                  onChange={(v) => {
                    setSearch(v);
                    setPage(0);
                  }}
                  placeholder="Search invoice, bill no, supplier, JWO, asset..."
                />
              </div>
              <div className="w-48">
                <Select
                  value={purchaseCategory}
                  onValueChange={(v) => {
                    setPurchaseCategory(v);
                    setPage(0);
                  }}
                >
                  <SelectTrigger className="h-9 rounded-xl">
                    <SelectValue placeholder="Purchase Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Purchases</SelectItem>
                    <SelectItem value="REGULAR">Regular Purchase</SelectItem>
                    <SelectItem value="MANUAL">Manual Purchase</SelectItem>
                    <SelectItem value="JOB_WORK">Job Work Purchase</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          <CompanyScopeFilter />

          {showUnitDropdown && (
            <div className="w-48">
              <SearchableSelect
                name="unitId"
                options={[
                  { value: '', label: 'All Companies' },
                  ...units.map((u) => ({
                    value: String(u.id),
                    label: u.companyNameEnglish || u.name,
                  })),
                ]}
                value={selectedUnitId ? String(selectedUnitId) : ''}
                onChange={(e) => {
                  const val = e?.target?.value;
                  setSelectedUnitId(val ? Number(val) : null);
                  setSubOutletId('');
                  setPage(0);
                }}
                placeholder="Company"
              />
            </div>
          )}
          {subOutlets.length > 0 && activeTab !== 'SITE' && (
            <div className="w-44">
              <SearchableSelect
                name="subOutletId"
                options={[
                  { value: '', label: 'All Sites' },
                  ...subOutlets.map((s) => ({
                    value: String(s.id),
                    label: s.subOutletName || s.name,
                  })),
                ]}
                value={subOutletId}
                onChange={(e) => {
                  setSubOutletId(e?.target?.value || '');
                  setPage(0);
                }}
                placeholder="Site / Sub-Outlet"
              />
            </div>
          )}
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#E2E8F0] text-xs bg-white"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#E2E8F0] text-xs bg-white"
            />
          </div>
        </div>

        {activeTab === 'PURCHASES' && (
          <>
            <div className="px-4 py-2.5 bg-slate-50 border-b border-[#E2E8F0] flex flex-wrap gap-6 text-xs">
              <span>
                Records: <strong>{purchaseData.totalElements || 0}</strong>
              </span>
              <span>
                Taxable: <strong>{formatCurrency(purchaseData.summaryTaxableAmount || 0)}</strong>
              </span>
              <span>
                GST: <strong>{formatCurrency(purchaseData.summaryGstAmount || 0)}</strong>
              </span>
              <span>
                Total Spend: <strong className="text-[#084E92]">{formatCurrency(purchaseData.summaryTotalAmount || 0)}</strong>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[11px] font-bold uppercase text-gray-500 whitespace-nowrap">
                    <th className="p-3">Type</th>
                    <th className="p-3">Invoice No</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">JWO No</th>
                    <th className="p-3">Asset</th>
                    <th className="p-3">Supplier</th>
                    <th className="p-3">Site / Company</th>
                    <th className="p-3 text-right">Taxable</th>
                    <th className="p-3 text-right">GST</th>
                    <th className="p-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-gray-400">Loading...</td>
                    </tr>
                  ) : (purchaseData.content || []).length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-gray-400">No purchase records found.</td>
                    </tr>
                  ) : (
                    (purchaseData.content || []).map((r) => (
                      <tr key={`${r.purchaseCategory}-${r.purchaseId}`} className="hover:bg-slate-50">
                        <td className="p-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${CATEGORY_BADGES[r.purchaseCategory] || ''}`}>
                            {r.purchaseCategory.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="p-3 font-semibold text-[#084E92] whitespace-nowrap">
                          {r.purchaseCategory === 'REGULAR' ? (
                            r.purchaseInvoiceNumber
                          ) : (
                            <Link to={`/purchase/manual-purchase/view/${r.purchaseId}`} className="hover:underline">
                              {r.purchaseInvoiceNumber}
                            </Link>
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap">{r.purchaseDate || '—'}</td>
                        <td className="p-3 whitespace-nowrap">
                          {r.jobWorkOrderId ? (
                            <Link to={`/assets/job-work-orders/view/${r.jobWorkOrderId}`} className="text-[#084E92] font-semibold hover:underline">
                              {r.jwoNumber}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="p-3 max-w-[200px] truncate" title={r.assetName ? `${r.assetCode} - ${r.assetName}` : ''}>
                          {r.assetName ? `${r.assetCode} - ${r.assetName}` : '—'}
                        </td>
                        <td className="p-3 max-w-[180px] truncate" title={r.vendorName || ''}>{r.vendorName || '—'}</td>
                        <td className="p-3 max-w-[180px] truncate" title={r.subOutletName || r.organizationName || ''}>
                          {r.subOutletName || r.organizationName || '—'}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">{formatCurrency(r.taxableAmount || 0)}</td>
                        <td className="p-3 text-right whitespace-nowrap">{formatCurrency(r.gstAmount || 0)}</td>
                        <td className="p-3 text-right font-bold whitespace-nowrap">{formatCurrency(r.totalAmount || 0)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {Number(purchaseData.totalPages || 0) > 1 && (
              <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-gray-600">
                <span>
                  Page {(purchaseData.number || 0) + 1} of {purchaseData.totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] disabled:opacity-40 hover:bg-gray-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page + 1 >= Number(purchaseData.totalPages || 0)}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] disabled:opacity-40 hover:bg-gray-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'SUPPLIER' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[11px] font-bold uppercase text-gray-500">
                  <th className="p-3.5">Supplier</th>
                  <th className="p-3.5 text-center">Total JWOs</th>
                  <th className="p-3.5 text-center">Completed</th>
                  <th className="p-3.5 text-right">Total Repair Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {supplierRows.map((s) => (
                  <tr key={s.vendorId}>
                    <td className="p-3.5 font-semibold text-gray-900">{s.vendorName}</td>
                    <td className="p-3.5 text-center">{s.totalOrders}</td>
                    <td className="p-3.5 text-center">{s.completedOrders}</td>
                    <td className="p-3.5 text-right font-bold text-[#084E92]">{formatCurrency(s.totalRepairCost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'SITE' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[11px] font-bold uppercase text-gray-500">
                  <th className="p-3.5">Company</th>
                  <th className="p-3.5">Site / Sub-Outlet</th>
                  <th className="p-3.5 text-center">Total JWOs</th>
                  <th className="p-3.5 text-right">Total Repair Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {siteRows.map((s, idx) => (
                  <tr key={idx}>
                    <td className="p-3.5 font-semibold text-gray-900">{s.organizationName}</td>
                    <td className="p-3.5">{s.subOutletName}</td>
                    <td className="p-3.5 text-center">{s.totalOrders}</td>
                    <td className="p-3.5 text-right font-bold text-[#084E92]">{formatCurrency(s.totalRepairCost || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </Container>
  );
};

export default JobWorkReports;
