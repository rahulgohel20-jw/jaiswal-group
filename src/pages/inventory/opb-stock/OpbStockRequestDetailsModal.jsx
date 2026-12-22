import React from 'react';
import { Archive, X } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { readBrandId, readBrandName } from '@/components/common/BrandDropdown';

const STATUS_META = {
    POSTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    DRAFT: 'bg-amber-50 text-amber-700 border-amber-200',
    CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
    REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
};

const formatItemTypeLabel = (itemType) => {
    const key = String(itemType || '').trim().toUpperCase();
    if (key === 'RAW_MATERIAL') return { label: 'Raw Material', cls: 'text-[#084E92]' };
    if (key === 'FINISHED_FOOD') return { label: 'Finished Food', cls: 'text-emerald-700' };
    if (!key) return { label: '—', cls: 'text-gray-400' };
    return {
        label: key.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
        cls: 'text-gray-600',
    };
};

const formatCurrency = (val) => {
    const num = Number(val ?? 0);
    if (!Number.isFinite(num)) return '₹0';
    return `₹${num.toLocaleString('en-IN')}`;
};

const InfoItem = ({ label, value, valueClassName = 'text-gray-900' }) => (
    <div className="min-w-0">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 block">
            {label}
        </span>
        <span className={`text-xs font-semibold mt-0.5 block truncate ${valueClassName}`} title={String(value || '')}>
            {value || '—'}
        </span>
    </div>
);

const OpbStockRequestDetailsModal = ({ open, onOpenChange, request }) => {
    if (!request) return null;

    const statusKey = String(request.status || '').toUpperCase();
    const statusCls =
        STATUS_META[statusKey] || 'bg-gray-100 text-gray-600 border-gray-200';
    const itemTypeMeta = formatItemTypeLabel(request.itemType);
    const isFinishedFood = String(request.itemType || '').toUpperCase() === 'FINISHED_FOOD';

    const subLocationValue =
        request.subLocationName ||
        request.subLocation?.subLocationName ||
        request.subLocation?.locationName ||
        request.subLocation?.name ||
        '—';

    const brandLabel = isFinishedFood
        ? 'N/A'
        : readBrandName(request) ||
          (readBrandId(request) ? `Brand #${readBrandId(request)}` : 'Without Brand');

    const unitText = request.unitName
        ? request.unitSymbol && request.unitSymbol !== request.unitName
            ? `${request.unitName} (${request.unitSymbol})`
            : request.unitName
        : request.unitSymbol || '—';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className="p-0 gap-0 max-w-2xl max-h-[90vh] flex flex-col rounded-2xl overflow-hidden bg-white"
            >
                {/* Compact Header */}
                <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3 bg-white shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#EFF4FF] flex items-center justify-center shrink-0">
                            <Archive size={17} className="text-[#084E92]" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-sm font-bold text-[#0F172A]">
                                    OPB Stock Request Details
                                </h2>
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${statusCls}`}
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                    {request.status || '—'}
                                </span>
                            </div>
                            <p className="text-[11px] text-gray-500 mt-0.5 font-mono truncate">
                                {request.opbCode || '—'}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => onOpenChange(false)}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-600 cursor-pointer shrink-0 transition"
                        aria-label="Close"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 space-y-4 overflow-y-auto">
                    {/* Request Location & Date Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-4 py-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                        <InfoItem label="Created Date" value={request.opbDate} />
                        <InfoItem label="Unit" value={request.organizationName} />
                        <InfoItem label="Sub-Unit" value={request.subOutletName} />
                        <InfoItem label="Sub-Location" value={subLocationValue} />
                    </div>

                    {/* Item & Batch Card */}
                    <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                        <div className="px-4 py-3 bg-[#F9FAFC] border-b border-[#E2E8F0] flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0F172A] truncate">
                                    {request.itemName || '—'}
                                </p>
                                <span className={`text-[11px] font-semibold ${itemTypeMeta.cls}`}>
                                    {itemTypeMeta.label}
                                </span>
                            </div>

                            <div className="text-right shrink-0">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 block">
                                    Total Amount
                                </span>
                                <span className="text-sm font-bold text-[#084E92] tabular-nums">
                                    {formatCurrency(request.totalAmount)}
                                </span>
                            </div>
                        </div>

                        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-3.5">
                            <InfoItem label="Quantity" value={request.quantity ?? '—'} />
                            <InfoItem label="Unit" value={unitText} />
                            <InfoItem label="Unit Rate" value={formatCurrency(request.unitRate)} />
                            <InfoItem label="Brand" value={brandLabel} />
                            <InfoItem label="Batch Number" value={request.batchNumber} />
                            <InfoItem label="Expiry Date" value={request.expiryDate} />
                        </div>
                    </div>

                    {(request.createdByName || request.remarks) && (
                        <div className="px-4 py-2.5 rounded-xl bg-gray-50/80 border border-[#E2E8F0] flex items-center justify-between gap-4 flex-wrap text-xs text-gray-600">
                            {request.createdByName && (
                                <span>
                                    <span className="text-gray-400 font-medium">Added By: </span>
                                    <span className="font-semibold text-gray-800">{request.createdByName}</span>
                                </span>
                            )}
                            {request.remarks && (
                                <span className="truncate" title={request.remarks}>
                                    <span className="text-gray-400 font-medium">Remarks: </span>
                                    <span>{request.remarks}</span>
                                </span>
                            )}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
};

export default OpbStockRequestDetailsModal;