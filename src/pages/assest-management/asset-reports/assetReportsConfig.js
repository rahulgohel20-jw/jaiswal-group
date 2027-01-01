export const AUDIT_STATUS_OPTIONS = [
  { value: '', label: 'All Audit Status' },
  { value: 'NOT_STARTED', label: 'Not Started' },
  { value: 'STARTED', label: 'Started' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'PENDING_APPROVAL', label: 'Pending Approval' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const MAINTENANCE_STATUS_OPTIONS = [
  { value: '', label: 'All Maintenance Status' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Completed' },
];

export const DISCREPANCY_STATUS_OPTIONS = [
  { value: '', label: 'All Discrepancy Types' },
  { value: 'MISSING', label: 'Missing' },
  { value: 'SENT_FOR_REPAIR', label: 'Sent for Repair' },
  { value: 'TRANSFERRED', label: 'Transferred' },
  { value: 'DAMAGED', label: 'Damaged' },
  { value: 'OTHER', label: 'Other' },
  { value: 'LOCATION_MISMATCH', label: 'Location Mismatch' },
  { value: 'CUSTODIAN_MISMATCH', label: 'Custodian Mismatch' },
  { value: 'LOC_&_CUST_MISMATCH', label: 'Location & Custodian Mismatch' },
];

export const TRANSFER_TYPE_OPTIONS = [
  { value: '', label: 'All Transfer Types' },
  { value: 'ORG_TRANSFER', label: 'Organization Transfer' },
  { value: 'LOCATION_TRANSFER', label: 'Location Transfer' },
  { value: 'CUSTODIAN_TRANSFER', label: 'Custodian Transfer' },
  { value: 'MIXED_TRANSFER', label: 'Mixed Transfer' },
  { value: 'UNASSIGN', label: 'Unassign' },
  { value: 'STOCK_TRANSFER', label: 'Stock Transfer' },
];

export const GROUP_BY_OPTIONS = [
  { value: 'ORGANIZATION', label: 'Company / Unit (Default)' },
  { value: 'CATEGORY', label: 'Asset Category' },
  { value: 'LOCATION', label: 'Asset Location' },
];

export const QR_PRINTED_OPTIONS = [
  { value: '', label: 'All QR Codes' },
  { value: 'true', label: 'Printed Only' },
  { value: 'false', label: 'Unprinted Only' },
];

export const ASSET_REPORT_CATEGORIES = [
  {
    key: 'INVENTORY',
    label: 'Inventory & Valuation',
    description: 'Asset master overview, fixed-asset register, KPI summary, and valuation reports',
    reports: [
      {
        type: 'ASSETS_REPORT',
        title: 'Assets Report',
        description: 'Operational overview with status, condition, and Total / Available / Reserved qty',
        dateLabel: 'Purchase Date',
        filters: [
          'dateRange',
          'organization',
          'location',
          'subOutlet',
          'department',
          'custodian',
          'category',
          'subCategory',
          'status',
          'condition',
          'brand',
          'asset',
        ],
      },
      {
        type: 'ASSET_REGISTER_REPORT',
        title: 'Asset Register Report',
        description: 'Complete fixed-asset register with serial no, vendor/invoice, cost & current value',
        dateLabel: 'Purchase Date',
        filters: [
          'dateRange',
          'organization',
          'location',
          'subOutlet',
          'department',
          'custodian',
          'category',
          'subCategory',
          'status',
          'condition',
          'brand',
          'asset',
        ],
      },
      {
        type: 'ASSET_SUMMARY_REPORT',
        title: 'Asset Summary Report',
        description: 'Management KPI roll-up grouped by Organization, Category, or Location',
        dateLabel: 'Purchase / Disposal Date',
        filters: [
          'groupBy',
          'dateRange',
          'organization',
          'location',
          'department',
          'category',
          'status',
          'brand',
        ],
      },
      {
        type: 'ASSET_PURCHASE_VALUATION_REPORT',
        title: 'Asset Purchase & Valuation',
        description: 'Purchase cost, depreciation %, accumulated depreciation & current valuation',
        dateLabel: 'Purchase Date',
        filters: [
          'dateRange',
          'organization',
          'location',
          'department',
          'custodian',
          'category',
          'subCategory',
          'status',
          'brand',
          'asset',
        ],
      },
    ],
  },
  {
    key: 'ASSIGNMENT',
    label: 'Assignment & Movement',
    description: 'Employee/department asset assignments, spare stock, and transfer audit trail',
    reports: [
      {
        type: 'ASSIGNED_ASSETS_REPORT',
        title: 'Assigned Assets Report',
        description: 'Active assignments with employee or department custodian, location & date',
        dateLabel: 'Assigned Date',
        filters: [
          'dateRange',
          'organization',
          'location',
          'subOutlet',
          'department',
          'custodian',
          'category',
          'subCategory',
          'status',
          'condition',
          'brand',
          'asset',
        ],
      },
      {
        type: 'UNASSIGNED_ASSETS_REPORT',
        title: 'Unassigned Assets Report',
        description: 'Active assets with zero active assignments or available spare quantity',
        dateLabel: 'Purchase Date',
        filters: [
          'dateRange',
          'category',
          'subCategory',
          'status',
          'condition',
          'brand',
          'asset',
        ],
      },
      {
        type: 'ASSET_TRANSFER_HISTORY_REPORT',
        title: 'Asset Transfer History',
        description: 'Chronological audit trail of movements across units, locations & custodians',
        dateLabel: 'Transfer Date',
        filters: [
          'dateRange',
          'organization',
          'location',
          'department',
          'custodian',
          'category',
          'status',
          'transferType',
          'asset',
        ],
      },
    ],
  },
  {
    key: 'MAINTENANCE',
    label: 'Maintenance & Disposal',
    description: 'Service logs, upcoming/overdue maintenance schedules, and asset disposals',
    reports: [
      {
        type: 'ASSET_MAINTENANCE_REPORT',
        title: 'Asset Maintenance Report',
        description: 'Service provider, complaint, action taken, cost, downtime & maintenance status',
        dateLabel: 'Service Date',
        filters: [
          'dateRange',
          'organization',
          'category',
          'subCategory',
          'status',
          'brand',
          'maintenanceStatus',
          'asset',
        ],
      },
      {
        type: 'ASSET_MAINTENANCE_DUE_REPORT',
        title: 'Asset Maintenance Due',
        description: 'Overdue & upcoming due maintenance assets sorted earliest due date first',
        dateLabel: 'Next Due Date',
        dateHint: 'Leave dates blank to export all overdue and open maintenance items.',
        filters: [
          'dateRange',
          'organization',
          'location',
          'department',
          'custodian',
          'category',
          'status',
          'brand',
          'maintenanceStatus',
          'asset',
        ],
      },
      {
        type: 'ASSET_DISPOSAL_REPORT',
        title: 'Asset Disposal Report',
        description: 'Disposed assets with disposal method, asset value, sale value & approver',
        dateLabel: 'Disposal Date',
        filters: [
          'dateRange',
          'organization',
          'subOutlet',
          'category',
          'subCategory',
          'status',
          'brand',
          'asset',
        ],
      },
    ],
  },
  {
    key: 'AUDIT_QR',
    label: 'Audit & QR Tracking',
    description: 'Physical audit verification, discrepancy tracking, and QR print status logs',
    reports: [
      {
        type: 'ASSET_AUDIT_EVENT_REPORT',
        title: 'Asset Audit Event Report',
        description: 'Single audit verification details (pick event) or multi-event summary',
        dateLabel: 'Audit Start Date',
        dateHint: 'Applies to Multi-Event Summary mode when no specific Audit Event is selected.',
        filters: [
          'auditEvent',
          'dateRange',
          'organization',
          'location',
          'auditStatus',
        ],
      },
      {
        type: 'ASSET_AUDIT_DISCREPANCY_REPORT',
        title: 'Asset Audit Discrepancy',
        description: 'Consolidated missing, damaged, repaired & location/custodian mismatches',
        dateLabel: 'Logged / Scan Date',
        filters: [
          'auditEvent',
          'dateRange',
          'organization',
          'location',
          'category',
          'status',
          'auditStatus',
          'discrepancyStatus',
          'asset',
        ],
      },
      {
        type: 'ASSET_QR_CODE_REPORT',
        title: 'Asset QR Code Report',
        description: 'QR UUID inventory, print status, print count & last printed details',
        dateLabel: 'Printed / Generated Date',
        filters: [
          'dateRange',
          'organization',
          'location',
          'category',
          'subCategory',
          'status',
          'brand',
          'isPrinted',
          'asset',
        ],
      },
    ],
  },
];

export const ALL_ASSET_REPORTS = ASSET_REPORT_CATEGORIES.flatMap((cat) =>
  cat.reports.map((report) => ({ ...report, categoryKey: cat.key, categoryLabel: cat.label }))
);

export const getAssetReportCategory = (categoryKey) =>
  ASSET_REPORT_CATEGORIES.find((c) => c.key === categoryKey) || ASSET_REPORT_CATEGORIES[0];

export const findAssetReportMeta = (reportType) => {
  for (const cat of ASSET_REPORT_CATEGORIES) {
    const found = cat.reports.find((r) => r.type === reportType);
    if (found) return { ...found, category: cat };
  }
  return null;
};
