import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FilePlus2,
  Loader2,
  Package,
  Printer,
  Send,
  SquarePen,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { usePagePermissions } from '@/utils/permissions';
import { getUserIdFromToken } from '@/utils/auth';
import { notify, getApiErrorMessage } from '@/utils/toast';
import { formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import {
  cancelJobWorkOrder,
  downloadJobWorkOrderPdf,
  getJobWorkOrderById,
  issueJobWorkOrder,
  markJobWorkOrderNotRepairable,
  markJobWorkOrderReturned,
} from '@/services/apiServices';
import { getJwoStatusMeta, JWO_STATUS, openBlobPdf } from './jobWorkUtils';

const JobWorkOrderView = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { canEdit, canView } = usePagePermissions([
    'Job Work Orders',
    'Job Work Order',
    'Asset Maintenance',
    'Assets',
  ]);

  const [jwo, setJwo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getJobWorkOrderById(id);
      setJwo(res?.data?.data ?? res?.data ?? null);
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to load Job Work Order.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const runAction = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      notify.success(msg);
      loadOrder();
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Action failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    setBusy(true);
    try {
      const res = await downloadJobWorkOrderPdf(id);
      openBlobPdf(res.data, `${jwo?.jwoNumber || `JWO-${id}`}.pdf`);
    } catch (err) {
      notify.error(getApiErrorMessage(err, 'Failed to download PDF.'));
    } finally {
      setBusy(false);
    }
  };

  if (!canView) return <AccessDenied />;

  if (loading) {
    return (
      <Container>
        <div className="py-20 flex items-center justify-center text-gray-500 gap-2">
          <Loader2 className="animate-spin" size={20} /> Loading Job Work Order...
        </div>
      </Container>
    );
  }

  if (!jwo) {
    return (
      <Container>
        <div className="py-12 text-center text-gray-500">Job Work Order not found.</div>
      </Container>
    );
  }

  const meta = getJwoStatusMeta(jwo.status);
  const isDraft = jwo.status === JWO_STATUS.DRAFT;
  const isIssued = jwo.status === JWO_STATUS.ISSUED || jwo.status === JWO_STATUS.IN_REPAIR;
  const canBill =
    !jwo.manualPurchaseId &&
    (jwo.status === JWO_STATUS.ISSUED ||
      jwo.status === JWO_STATUS.IN_REPAIR ||
      jwo.status === JWO_STATUS.RETURNED_PENDING_INVOICE);

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-5">
        <PageHeader
          title={`Job Work Order: ${jwo.jwoNumber}`}
          description={`${jwo.organizationName || ''}${jwo.subOutletName ? ` • ${jwo.subOutletName}` : ''}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/assets/job-work-orders')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <ArrowLeft size={14} /> Back
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#084E92] text-[#084E92] text-xs font-semibold hover:bg-blue-50"
            >
              <Printer size={14} /> Print / PDF
            </button>
            {isDraft && canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => navigate(`/assets/job-work-orders/edit/${jwo.id}`)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500 text-amber-700 text-xs font-semibold hover:bg-amber-50"
                >
                  <SquarePen size={14} /> Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => issueJobWorkOrder(jwo.id, getUserIdFromToken()),
                      'JWO issued! Asset is now Under Repair / Out for Job Work.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] text-white text-xs font-semibold hover:bg-[#063a6e]"
                >
                  <Send size={14} /> Issue JWO
                </button>
              </>
            )}
            {canBill && (
              <button
                type="button"
                onClick={() => navigate(`/purchase/manual-purchase/create?jwoId=${jwo.id}`)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <FilePlus2 size={14} /> Create Purchase Invoice
              </button>
            )}
            {isIssued && canEdit && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => markJobWorkOrderReturned(jwo.id, { userId: getUserIdFromToken() }),
                      'Asset marked as returned.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-500 text-indigo-700 text-xs font-semibold hover:bg-indigo-50"
                >
                  <CheckCircle2 size={14} /> Mark Returned
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => markJobWorkOrderNotRepairable(jwo.id, { userId: getUserIdFromToken() }),
                      'Marked as Not Repairable.'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500 text-rose-700 text-xs font-semibold hover:bg-rose-50"
                >
                  <AlertTriangle size={14} /> Not Repairable
                </button>
              </>
            )}
            {(isDraft || isIssued) && !jwo.manualPurchaseId && canEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    () => cancelJobWorkOrder(jwo.id, { userId: getUserIdFromToken() }),
                    'Job Work Order cancelled.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-300 text-gray-600 text-xs font-semibold hover:bg-gray-100"
              >
                <XCircle size={14} /> Cancel
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          {/* Summary */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-800">Order Overview</h3>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${meta.badge}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                {meta.label}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-gray-50">
                <p className="text-gray-400 font-semibold">JWO Date</p>
                <p className="font-bold text-gray-900 mt-1">{jwo.jwoDate || '—'}</p>
              </div>
              <div className="p-3 rounded-xl bg-gray-50">
                <p className="text-gray-400 font-semibold">Expected Return</p>
                <p className="font-bold text-gray-900 mt-1">{jwo.expectedReturnDate || '—'}</p>
              </div>
              <div className="p-3 rounded-xl bg-gray-50">
                <p className="text-gray-400 font-semibold">Actual Return</p>
                <p className="font-bold text-gray-900 mt-1">{jwo.actualReturnDate || 'Pending'}</p>
              </div>
              <div className="p-3 rounded-xl bg-gray-50">
                <p className="text-gray-400 font-semibold">Total Repair Cost</p>
                <p className="font-bold text-[#084E92] mt-1">
                  {Number(jwo.repairCost || 0) > 0 ? formatCurrency(jwo.repairCost) : '—'}
                </p>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase mb-1">Fault Description</p>
              <p className="text-sm text-gray-800 whitespace-pre-line">{jwo.faultDescription}</p>
              {jwo.remarks && (
                <p className="text-xs text-gray-500 mt-2">
                  <span className="font-semibold">Remarks:</span> {jwo.remarks}
                </p>
              )}
            </div>
          </div>

          {/* Asset & Supplier */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <Package size={15} className="text-[#084E92]" />
                <h3 className="text-sm font-bold text-gray-800">Asset Details</h3>
              </div>
              <div className="space-y-2 text-xs">
                <div><span className="text-gray-500">Asset Code:</span> <span className="font-semibold">{jwo.assetCode}</span></div>
                <div><span className="text-gray-500">Asset Name:</span> <span className="font-semibold">{jwo.assetName}</span></div>
                <div><span className="text-gray-500">Category:</span> <span className="font-semibold">{jwo.assetCategoryName || '—'}</span></div>
                <div><span className="text-gray-500">Asset Status:</span> <span className="font-semibold text-[#084E92]">{jwo.assetStatusName || '—'}</span></div>
                <div><span className="text-gray-500">Model / Serial:</span> <span className="font-semibold">{jwo.modelNumber || '—'} / {jwo.serialNumber || '—'}</span></div>
              </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <UserCheck size={15} className="text-[#084E92]" />
                <h3 className="text-sm font-bold text-gray-800">Supplier Details</h3>
              </div>
              <div className="space-y-2 text-xs">
                <div><span className="text-gray-500">Supplier:</span> <span className="font-semibold">{jwo.vendorName}</span></div>
                <div><span className="text-gray-500">GSTIN:</span> <span className="font-semibold">{jwo.vendorGstNumber || 'N/A'}</span></div>
                <div><span className="text-gray-500">Phone:</span> <span className="font-semibold">{jwo.vendorPhone || 'N/A'}</span></div>
                <div><span className="text-gray-500">Address:</span> <span className="font-semibold">{jwo.vendorAddress || 'N/A'}</span></div>
              </div>
            </div>
          </div>

          {/* Linked Invoice */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-gray-800 mb-3">Linked Purchase Invoice</h3>
            {jwo.manualPurchaseId ? (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                <div>
                  <p className="font-bold text-emerald-900">
                    Invoice: <Link className="underline" to={`/purchase/manual-purchase/view/${jwo.manualPurchaseId}`}>{jwo.purchaseCode}</Link>
                  </p>
                  <p className="text-emerald-700 mt-0.5">
                    Supplier Bill No: {jwo.vendorBillNumber || '—'} • Taxable: {formatCurrency(jwo.taxableAmount || 0)} • GST: {formatCurrency(jwo.gstAmount || 0)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-emerald-700">Total Billed</p>
                  <p className="text-base font-bold text-emerald-900">{formatCurrency(jwo.repairCost || 0)}</p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500">No Purchase Invoice linked yet.</p>
            )}
          </div>
        </div>

        {/* Status Timeline */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-gray-800 mb-4">Status Timeline</h3>
          <div className="space-y-4">
            {(jwo.statusHistory || []).map((h) => (
              <div key={h.id} className="relative pl-5 border-l-2 border-blue-200">
                <span className="absolute -left-[5px] top-1 w-2 h-2 rounded-full bg-[#084E92]" />
                <p className="text-xs font-bold text-gray-900">{h.toStatus}</p>
                {h.assetStatusName && (
                  <p className="text-[11px] text-[#084E92] font-medium">Asset Status: {h.assetStatusName}</p>
                )}
                {h.remarks && <p className="text-xs text-gray-600 mt-0.5">{h.remarks}</p>}
                <p className="text-[10px] text-gray-400 mt-1">
                  {h.changedAt} {h.changedByName ? `• ${h.changedByName}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
      </div>
    </Container>
  );
};

export default JobWorkOrderView;
