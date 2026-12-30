import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ChevronDown, ChevronRight, ClipboardList, Wrench } from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePagePermissions } from '@/utils/permissions';
import { notify, getApiErrorMessage } from '@/utils/toast';
import { formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import { getAssetRepairHistoryReport } from '@/services/apiServices';

const AssetRepairHistory = () => {
  const navigate = useNavigate();
  const { canView } = usePagePermissions([
    'Asset Repair History',
    'Job Work Orders',
    'Asset Maintenance',
    'Assets',
  ]);

  const {
    showUnitDropdown,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    isOutletUser,
  } = useOrgScope();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expandedAssetId, setExpandedAssetId] = useState(null);

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId > 0) return Number(effectiveOutletId);
    if (selectedUnitId && Number(selectedUnitId) > 0) return Number(selectedUnitId);
    return null;
  }, [isOutletUser, effectiveOutletId, selectedUnitId]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAssetRepairHistoryReport({
        organizationId: resolvedOrgId || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: search.trim() || undefined,
      });
      const data = res?.data?.data ?? res?.data ?? [];
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to load Asset Repair History.'));
    } finally {
      setLoading(false);
    }
  }, [resolvedOrgId, fromDate, toDate, search]);

  useEffect(() => {
    const t = setTimeout(loadHistory, 250);
    return () => clearTimeout(t);
  }, [loadHistory]);

  if (!canView) return <AccessDenied />;

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-4">
        <PageHeader
          title="Asset Repair History & Repair vs Replace"
          description=''
          actions={
            <HeaderActionButton
              variant="outline"
              icon={ClipboardList}
              onClick={() => navigate('/assets/job-work-orders')}
              label="Job Work Orders"
            />
          }
        />

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px]">
            <SearchBar
              value={search}
              onChange={(e) => setSearch(typeof e === 'string' ? e : e?.target?.value ?? '')}
              placeholder="Search by Asset Code, Asset Name, Supplier, JWO..."
            />
          </div>
          {showUnitDropdown && (
            <div className="w-52 shrink-0">
              <SearchableSelect
                name="unitId"
                options={[
                  { value: '', label: 'All Companies / Units' },
                  ...units.map((u) => ({
                    value: String(u.id),
                    label: u.companyNameEnglish || u.name,
                  })),
                ]}
                value={selectedUnitId ? String(selectedUnitId) : ''}
                onChange={(e) => setSelectedUnitId(e?.target?.value ? Number(e.target.value) : null)}
                placeholder="Filter by Company"
              />
            </div>
          )}
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-10 px-3 rounded-xl border border-[#C3C6D1] text-xs bg-white outline-none focus:border-[#084E92]"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-10 px-3 rounded-xl border border-[#C3C6D1] text-xs bg-white outline-none focus:border-[#084E92]"
            />
          </div>
        </div>

        <div className="w-full bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <table className="w-full table-auto text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[10.5px] font-bold uppercase text-gray-500 whitespace-nowrap">
                  <th className="px-2 py-3 w-7"></th>
                  <th className="px-2.5 py-3">Asset Code</th>
                  <th className="px-2.5 py-3">Asset Name</th>
                  <th className="px-2 py-3 text-center">Total Repairs</th>
                  <th className="px-2 py-3">Last Repair Date</th>
                  <th className="px-2.5 py-3">Last Supplier</th>
                  <th className="px-2.5 py-3 text-right">Purchase Cost</th>
                  <th className="px-2.5 py-3 text-right">Total Repair Cost</th>
                  <th className="px-2.5 py-3">Repair vs Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-gray-400">
                      Loading asset repair history...
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-gray-400">
                      No asset repair records found.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const isOpen = expandedAssetId === r.assetId;
                    const ratio = Number(r.repairToCostRatioPct || 0);
                    return (
                      <Fragment key={r.assetId}>
                        <tr
                          onClick={() => setExpandedAssetId(isOpen ? null : r.assetId)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="px-2 py-3 text-gray-400">
                            {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </td>
                          <td className="px-2.5 py-3 font-semibold text-[#084E92] whitespace-nowrap">{r.assetCode}</td>
                          <td className="px-2.5 py-3 min-w-0 max-w-[180px]">
                            <div className="font-semibold text-gray-900 truncate" title={r.assetName}>{r.assetName}</div>
                            <div className="text-[11px] text-gray-500 truncate">{r.assetCategoryName || '—'}</div>
                          </td>
                          <td className="px-2 py-3 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-[#084E92] font-bold">
                              <Wrench size={11} /> {r.totalRepairs}
                            </span>
                          </td>
                          <td className="px-2 py-3 text-gray-700 whitespace-nowrap">{r.lastRepairDate || '—'}</td>
                          <td className="px-2.5 py-3 text-gray-700 max-w-[130px] truncate" title={r.lastVendorName}>
                            {r.lastVendorName || '—'}
                          </td>
                          <td className="px-2.5 py-3 text-right font-medium text-gray-700 whitespace-nowrap">
                            {Number(r.purchaseCost || 0) > 0 ? formatCurrency(r.purchaseCost) : '—'}
                          </td>
                          <td className="px-2.5 py-3 text-right font-bold text-gray-900 whitespace-nowrap">
                            {formatCurrency(r.totalRepairCost || 0)}
                          </td>
                          <td className="px-2.5 py-3 whitespace-nowrap">
                            {Number(r.purchaseCost || 0) > 0 ? (
                              <div className="flex items-center gap-1.5">
                                <div className="w-14 h-2 bg-gray-100 rounded-full overflow-hidden shrink-0">
                                  <div
                                    className={`h-full ${ratio >= 50 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                                    style={{ width: `${Math.min(ratio, 100)}%` }}
                                  />
                                </div>
                                <span className={`font-semibold ${ratio >= 50 ? 'text-rose-600' : 'text-gray-700'}`}>
                                  {ratio.toFixed(1)}%
                                </span>
                                {r.highRepairSpendAlert && (
                                  <AlertTriangle size={14} className="text-rose-500 shrink-0" title="High repair spend vs purchase cost" />
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400">N/A</span>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={9} className="p-3.5">
                              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                                <table className="w-full table-auto text-xs">
                                  <thead>
                                    <tr className="bg-slate-100 text-gray-600 font-semibold whitespace-nowrap">
                                      <th className="p-2.5 text-left">JWO No</th>
                                      <th className="p-2.5 text-left">JWO Date</th>
                                      <th className="p-2.5 text-left">Return Date</th>
                                      <th className="p-2.5 text-left">Supplier</th>
                                      <th className="p-2.5 text-left">Fault</th>
                                      <th className="p-2.5 text-left">Purchase Invoice</th>
                                      <th className="p-2.5 text-right">Repair Cost</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100">
                                    {(r.repairs || []).map((rep) => (
                                      <tr key={rep.jobWorkOrderId}>
                                        <td className="p-2.5 font-semibold whitespace-nowrap">
                                          <Link
                                            to={`/assets/job-work-orders/view/${rep.jobWorkOrderId}`}
                                            className="text-[#084E92] hover:underline"
                                          >
                                            {rep.jwoNumber}
                                          </Link>
                                        </td>
                                        <td className="p-2.5 whitespace-nowrap">{rep.jwoDate || '—'}</td>
                                        <td className="p-2.5 whitespace-nowrap">{rep.actualReturnDate || 'Pending'}</td>
                                        <td className="p-2.5 whitespace-nowrap">{rep.vendorName || '—'}</td>
                                        <td className="p-2.5 max-w-[260px] truncate" title={rep.faultDescription}>
                                          {rep.faultDescription}
                                        </td>
                                        <td className="p-2.5 whitespace-nowrap">
                                          {rep.manualPurchaseId ? (
                                            <Link
                                              to={`/purchase/manual-purchase/view/${rep.manualPurchaseId}`}
                                              className="text-emerald-700 font-semibold hover:underline"
                                            >
                                              {rep.purchaseCode}
                                            </Link>
                                          ) : (
                                            <span className="text-gray-400">Pending</span>
                                          )}
                                        </td>
                                        <td className="p-2.5 text-right font-semibold whitespace-nowrap">
                                          {formatCurrency(rep.repairCost || 0)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
        </div>
      </div>
    </Container>
  );
};

export default AssetRepairHistory;
