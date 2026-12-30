import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, Loader2, Package, Save, Send, UserCheck, Wrench } from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePagePermissions } from '@/utils/permissions';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { notify, getApiErrorMessage } from '@/utils/toast';
import { filterActiveApprovedVendors } from '@/pages/vendors/vendorHelper';
import {
  createJobWorkOrder,
  getAllActiveVendors,
  getEligibleJobWorkAssets,
  getJobWorkOrderById,
  updateJobWorkOrder,
} from '@/services/apiServices';

const todayISO = () => new Date().toISOString().split('T')[0];

const toISO = (val) => {
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const m = String(val).match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};

const CreateJobWorkOrder = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { canAdd, canEdit, canView } = usePagePermissions([
    'Job Work Orders',
    'Job Work Order',
    'Asset Maintenance',
    'Assets',
  ]);

  const {
    units,
    selectedUnitId,
    effectiveOutletId,
    userCompanyId,
    getSubOutlets,
  } = useOrgScope();

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);

  const [organizationId, setOrganizationId] = useState('');
  const [subOutletId, setSubOutletId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [jwoDate, setJwoDate] = useState(todayISO());
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [faultDescription, setFaultDescription] = useState('');
  const [remarks, setRemarks] = useState('');

  const [assets, setAssets] = useState([]);
  const [fallbackAsset, setFallbackAsset] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [fallbackVendor, setFallbackVendor] = useState(null);

  useEffect(() => {
    if (!isEdit) {
      const defOrg = effectiveOutletId || selectedUnitId || userCompanyId || getOrgIdFromToken() || '';
      if (defOrg) setOrganizationId(String(defOrg));
    }
  }, [isEdit, effectiveOutletId, selectedUnitId, userCompanyId]);

  useEffect(() => {
    let cancelled = false;
    const loadMasters = async () => {
      if (isEdit && loading && !organizationId) return;
      try {
        const [assetRes, vendorRes] = await Promise.all([
          getEligibleJobWorkAssets({ organizationId: organizationId || undefined }),
          getAllActiveVendors(),
        ]);
        if (cancelled) return;
        const aList = assetRes?.data?.data ?? assetRes?.data ?? [];
        setAssets(Array.isArray(aList) ? aList : []);
        const vRaw = vendorRes?.data?.data ?? vendorRes?.data ?? [];
        setVendors(filterActiveApprovedVendors(Array.isArray(vRaw) ? vRaw : []));
      } catch (err) {
        if (!cancelled) {
          notify.error(getApiErrorMessage(err, 'Failed to load assets or suppliers.'));
        }
      }
    };
    loadMasters();
    return () => {
      cancelled = true;
    };
  }, [organizationId, isEdit, loading]);

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;
    const loadExisting = async () => {
      setLoading(true);
      try {
        const res = await getJobWorkOrderById(id);
        if (cancelled) return;
        const d = res?.data?.data ?? res?.data;
        if (d) {
          setOrganizationId(d.organizationId ? String(d.organizationId) : '');
          setSubOutletId(d.subOutletId ? String(d.subOutletId) : '');
          setAssetId(d.assetId ? String(d.assetId) : '');
          setVendorId(d.vendorId ? String(d.vendorId) : '');
          setJwoDate(toISO(d.jwoDate) || todayISO());
          setExpectedReturnDate(toISO(d.expectedReturnDate));
          setFaultDescription(d.faultDescription || '');
          setRemarks(d.remarks || '');
          if (d.assetId) {
            setFallbackAsset({
              id: d.assetId,
              organizationId: d.organizationId,
              assetCode: d.assetCode || '',
              itemName: d.assetName || '',
              categoryName: d.assetCategoryName || '',
              assetLocationName: d.assetLocationName || '',
              statusName: d.assetStatusName || '',
              purchaseCost: d.assetPurchaseCost ?? null,
              modelNumber: d.modelNumber || '',
              serialNumber: d.serialNumber || '',
            });
          } else {
            setFallbackAsset(null);
          }
          if (d.vendorId) {
            setFallbackVendor({
              id: d.vendorId,
              companyName: d.vendorName || '',
              vendorCode: d.vendorCode || '',
              gstNumber: d.vendorGstNumber || '',
              mobileno: d.vendorPhone || '',
            });
          } else {
            setFallbackVendor(null);
          }
        }
      } catch (err) {
        if (!cancelled) {
          notify.error(getApiErrorMessage(err, 'Failed to load Job Work Order.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadExisting();
    return () => {
      cancelled = true;
    };
  }, [id, isEdit]);

  const assetOptions = useMemo(() => {
    const normalized = (assets || []).map((a) => ({
      ...a,
      id: a.id ?? a.assetId,
      itemName: a.itemName || a.assetName || a.name || '',
      categoryName: a.categoryName || a.assetCategoryName || '',
      statusName: a.statusName || a.assetStatusName || '',
    }));
    if (
      fallbackAsset?.id &&
      (!fallbackAsset.organizationId ||
        !organizationId ||
        String(fallbackAsset.organizationId) === String(organizationId)) &&
      !normalized.some((a) => String(a.id) === String(fallbackAsset.id))
    ) {
      return [fallbackAsset, ...normalized];
    }
    return normalized;
  }, [assets, fallbackAsset, organizationId]);

  const vendorOptions = useMemo(() => {
    const list = vendors || [];
    if (
      fallbackVendor?.id &&
      !list.some((v) => String(v.id ?? v.vendorId) === String(fallbackVendor.id))
    ) {
      return [fallbackVendor, ...list];
    }
    return list;
  }, [vendors, fallbackVendor]);

  const subOutlets = useMemo(() => {
    if (!organizationId || !getSubOutlets) return [];
    return getSubOutlets(Number(organizationId)) || [];
  }, [organizationId, getSubOutlets]);

  const selectedAsset = useMemo(
    () => assetOptions.find((a) => String(a.id) === String(assetId)) || null,
    [assetOptions, assetId]
  );

  const selectedVendor = useMemo(
    () => vendorOptions.find((v) => String(v.id ?? v.vendorId) === String(vendorId)) || null,
    [vendorOptions, vendorId]
  );

  const handleSubmit = async (issueImmediately) => {
    if (!organizationId) return notify.error('Please select Organization / Unit.');
    if (!assetId) return notify.error('Please select an Asset.');
    if (!vendorId) return notify.error('Please select a Supplier.');
    if (!faultDescription.trim()) return notify.error('Please enter Fault Description.');

    setSubmitting(true);
    try {
      const payload = {
        organizationId: Number(organizationId),
        subOutletId: subOutletId ? Number(subOutletId) : null,
        assetId: Number(assetId),
        vendorId: Number(vendorId),
        jwoDate,
        expectedReturnDate: expectedReturnDate || null,
        faultDescription: faultDescription.trim(),
        remarks: remarks.trim() || null,
        issueImmediately,
        userId: getUserIdFromToken(),
      };
      const res = isEdit
        ? await updateJobWorkOrder(id, payload)
        : await createJobWorkOrder(payload);
      const saved = res?.data?.data ?? res?.data;
      notify.success(
        issueImmediately
          ? `Job Work Order ${saved?.jwoNumber || ''} issued! Asset is now Out for Repair.`
          : `Job Work Order ${saved?.jwoNumber || ''} saved as Draft.`
      );
      navigate(saved?.id ? `/assets/job-work-orders/view/${saved.id}` : '/assets/job-work-orders');
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to save Job Work Order.'));
    } finally {
      setSubmitting(false);
    }
  };

  if ((isEdit && !canEdit) || (!isEdit && !canAdd && !canView)) return <AccessDenied />;

  if (loading) {
    return (
      <Container>
        <div className="py-20 flex items-center justify-center text-gray-500 gap-2">
          <Loader2 className="animate-spin" size={20} /> Loading Job Work Order...
        </div>
      </Container>
    );
  }

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-5">
        <PageHeader
          title={isEdit ? 'Edit Job Work Order' : 'Create Job Work Order'}
          description="Select an existing asset and supplier to issue a formal Job Work Order"
          actions={
            <button
              type="button"
              onClick={() => navigate('/assets/job-work-orders')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-gray-700 hover:bg-gray-50 whitespace-nowrap"
            >
              <ArrowLeft size={14} /> Back to List
            </button>
          }
        />

        <div className="space-y-5">
        {/* Location & Schedule */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
            <Building2 size={16} className="text-[#084E92]" />
            <h2 className="text-sm font-semibold text-[#1E293B]">Location & Order Schedule</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Organization / Unit *</label>
              <SearchableSelect
                name="organizationId"
                options={units.map((u) => ({
                  value: String(u.id),
                  label: u.companyNameEnglish || u.name,
                }))}
                value={organizationId}
                onChange={(e) => {
                  setOrganizationId(e?.target?.value || '');
                  setSubOutletId('');
                  setAssetId('');
                }}
                placeholder="Select Organization"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Site / Sub-Outlet</label>
              <SearchableSelect
                name="subOutletId"
                options={[
                  { value: '', label: 'Main / All Sites' },
                  ...subOutlets.map((s) => ({
                    value: String(s.id),
                    label: s.subOutletName || s.name,
                  })),
                ]}
                value={subOutletId}
                onChange={(e) => setSubOutletId(e?.target?.value || '')}
                placeholder="Select Site"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">JWO Date *</label>
              <input
                type="date"
                value={jwoDate}
                onChange={(e) => setJwoDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Expected Return Date</label>
              <input
                type="date"
                value={expectedReturnDate}
                min={jwoDate}
                onChange={(e) => setExpectedReturnDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#E2E8F0] text-sm"
              />
            </div>
          </div>
        </div>

        {/* Asset & Supplier Selection */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
              <Package size={16} className="text-[#084E92]" />
              <h2 className="text-sm font-semibold text-[#1E293B]">Asset Information</h2>
            </div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Select Asset from Master *</label>
            <SearchableSelect
              name="assetId"
              options={assetOptions.map((a) => ({
                value: String(a.id),
                label: `${a.assetCode ? `${a.assetCode} — ` : ''}${a.itemName || `Asset #${a.id}`}`,
              }))}
              value={assetId}
              onChange={(e) => setAssetId(e?.target?.value || '')}
              placeholder="Search Asset by code or name..."
            />
            {selectedAsset && (
              <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <span className="text-gray-500">Asset Code:</span>{' '}
                  <span className="font-semibold text-gray-900">{selectedAsset.assetCode}</span>
                </div>
                <div>
                  <span className="text-gray-500">Category:</span>{' '}
                  <span className="font-semibold text-gray-900">{selectedAsset.categoryName || '—'}</span>
                </div>
                <div>
                  <span className="text-gray-500">Current Status:</span>{' '}
                  <span className="font-semibold text-emerald-700">{selectedAsset.statusName || '—'}</span>
                </div>
                <div>
                  <span className="text-gray-500">Location:</span>{' '}
                  <span className="font-semibold text-gray-900">{selectedAsset.assetLocationName || '—'}</span>
                </div>
                <div>
                  <span className="text-gray-500">Model / Serial:</span>{' '}
                  <span className="font-semibold text-gray-900">
                    {selectedAsset.modelNumber || '—'} / {selectedAsset.serialNumber || '—'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
              <UserCheck size={16} className="text-[#084E92]" />
              <h2 className="text-sm font-semibold text-[#1E293B]">Supplier Information</h2>
            </div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Select Repair Supplier *</label>
            <SearchableSelect
              name="vendorId"
              options={vendorOptions.map((v) => ({
                value: String(v.id ?? v.vendorId),
                label: v.companyName || v.fullName || `Vendor #${v.id}`,
              }))}
              value={vendorId}
              onChange={(e) => setVendorId(e?.target?.value || '')}
              placeholder="Search Supplier..."
            />
            {selectedVendor && (
              <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-2.5 text-xs">
                <div className="col-span-2">
                  <span className="text-gray-500">Supplier Name:</span>{' '}
                  <span className="font-semibold text-gray-900">
                    {selectedVendor.companyName || selectedVendor.fullName}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">GSTIN:</span>{' '}
                  <span className="font-semibold text-gray-900">{selectedVendor.gstNumber || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-gray-500">Phone:</span>{' '}
                  <span className="font-semibold text-gray-900">{selectedVendor.mobileno || 'N/A'}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Fault Description */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#E2E8F0]">
            <Wrench size={16} className="text-[#084E92]" />
            <h2 className="text-sm font-semibold text-[#1E293B]">Fault & Job Work Details</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Fault Description *</label>
              <textarea
                rows={4}
                value={faultDescription}
                onChange={(e) => setFaultDescription(e.target.value)}
                placeholder="Describe the fault or repair required (e.g., Kitchen fridge compressor not cooling)..."
                className="w-full p-3 rounded-xl border border-[#E2E8F0] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Remarks / Instructions</label>
              <textarea
                rows={4}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Any special instructions for the supplier..."
                className="w-full p-3 rounded-xl border border-[#E2E8F0] text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#084E92] text-[#084E92] text-sm font-semibold hover:bg-blue-50 disabled:opacity-50"
          >
            <Save size={16} /> Save as Draft
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#084E92] text-white text-sm font-semibold hover:bg-[#063a6e] disabled:opacity-50"
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            Issue Job Work Order
          </button>
        </div>
      </div>
      </div>
    </Container>
  );
};

export default CreateJobWorkOrder;
