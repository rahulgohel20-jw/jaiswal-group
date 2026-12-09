import {
  AlertCircle,
  Archive,
  Award,
  Badge,
  Bell,
  Bitcoin,
  Book,
  Briefcase,
  Building,
  Building2,
  CalendarCheck,
  Captions,
  CheckCircle,
  Code,
  Coffee,
  File as DocumentIcon,
  Euro,
  Eye,
  Fence,
  File,
  FileQuestion,
  FileText,
  Flag,
  FolderClosed,
  Ghost,
  Gift,
  Grid,
  Group,
  Heart,
  HelpCircle,
  Kanban,
  Key,
  Layout,
  LayoutGrid,
  LifeBuoy,
  MapPinned,
  MessageSquare,
  Monitor,
  Network,
  NetworkIcon,
  PackageSearch,
  Users as PeopleIcon,
  Plug,
  Settings,
  Share2,
  Shield,
  ShieldOff,
  ShoppingCart,
  SlidersHorizontal,
  SquareMousePointer,
  Star,
  Store,
  ThumbsUp,
  TrendingUp,
  UserCheck,
  UserCircle,
  UserCog,
  Users,
  Briefcase as WorkIcon,
  Zap,
} from 'lucide-react';

// export const MENU_SIDEBAR = [
//   {
//     title: 'Dashboards',
//     icon: LayoutGrid,
//     children: [
//       { title: 'Light Sidebar', path: '/' },
//       { title: 'Dark Sidebar', path: '/dark-sidebar' },
//     ],
//   },
//   { heading: 'User' },
//   {
//     title: 'Public Profile',
//     icon: UserCircle,
//     children: [
//       {
//         title: 'Profiles',
//         children: [
//           { title: 'Default', path: '/public-profile/profiles/default' },
//           { title: 'Creator', path: '/public-profile/profiles/creator' },
//           { title: 'Company', path: '/public-profile/profiles/company' },
//           { title: 'NFT', path: '/public-profile/profiles/nft' },
//           { title: 'Blogger', path: '/public-profile/profiles/blogger' },
//           { title: 'CRM', path: '/public-profile/profiles/crm' },
//           {
//             title: 'More',
//             collapse: true,
//             collapseTitle: 'Show less',
//             expandTitle: 'Show 4 more',
//             children: [
//               { title: 'Gamer', path: '/public-profile/profiles/gamer' },
//               { title: 'Feeds', path: '/public-profile/profiles/feeds' },
//               { title: 'Plain', path: '/public-profile/profiles/plain' },
//               { title: 'Modal', path: '/public-profile/profiles/modal' },
//             ],
//           },
//         ],
//       },
//       {
//         title: 'Projects',
//         children: [
//           { title: '3 Columns', path: '/public-profile/projects/3-columns' },
//           { title: '2 Columns', path: '/public-profile/projects/2-columns' },
//         ],
//       },
//       { title: 'Works', path: '/public-profile/works' },
//       { title: 'Teams', path: '/public-profile/teams' },
//       { title: 'Network', path: '/public-profile/network' },
//       { title: 'Activity', path: '/public-profile/activity' },
//       {
//         title: 'More',
//         collapse: true,
//         collapseTitle: 'Show less',
//         expandTitle: 'Show 3 more',
//         children: [
//           { title: 'Campaigns - Card', path: '/public-profile/campaigns/card' },
//           { title: 'Campaigns - List', path: '/public-profile/campaigns/list' },
//           { title: 'Empty', path: '/public-profile/empty' },
//         ],
//       },
//     ],
//   },
//   {
//     title: 'My Account',
//     icon: Settings,
//     children: [
//       {
//         title: 'Account',
//         children: [
//           { title: 'Get Started', path: '/account/home/get-started' },
//           { title: 'User Profile', path: '/account/home/user-profile' },
//           { title: 'Company Profile', path: '/account/home/company-profile' },
//           {
//             title: 'Settings - With Sidebar',
//             path: '/account/home/settings-sidebar',
//           },
//           {
//             title: 'Settings - Enterprise',
//             path: '/account/home/settings-enterprise',
//           },
//           { title: 'Settings - Plain', path: '/account/home/settings-plain' },
//           { title: 'Settings - Modal', path: '/account/home/settings-modal' },
//         ],
//       },
//       {
//         title: 'Billing',
//         children: [
//           { title: 'Billing - Basic', path: '/account/billing/basic' },
//           {
//             title: 'Billing - Enterprise',
//             path: '/account/billing/enterprise',
//           },
//           { title: 'Plans', path: '/account/billing/plans' },
//           { title: 'Billing History', path: '/account/billing/history' },
//         ],
//       },
//       {
//         title: 'Security',
//         children: [
//           { title: 'Get Started', path: '/account/security/get-started' },
//           { title: 'Security Overview', path: '/account/security/overview' },
//           {
//             title: 'Allowed IP Addresses',
//             path: '/account/security/allowed-ip-addresses',
//           },
//           {
//             title: 'Privacy Settings',
//             path: '/account/security/privacy-settings',
//           },
//           {
//             title: 'Device Management',
//             path: '/account/security/device-management',
//           },
//           {
//             title: 'Backup & Recovery',
//             path: '/account/security/backup-and-recovery',
//           },
//           {
//             title: 'Current Sessions',
//             path: '/account/security/current-sessions',
//           },
//           { title: 'Security Log', path: '/account/security/security-log' },
//         ],
//       },
//       {
//         title: 'Members & Roles',
//         children: [
//           { title: 'Teams Starter', path: '/account/members/team-starter' },
//           { title: 'Teams', path: '/account/members/teams' },
//           { title: 'Team Info', path: '/account/members/team-info' },
//           {
//             title: 'Members Starter',
//             path: '/account/members/members-starter',
//           },
//           { title: 'Team Members', path: '/account/members/team-members' },
//           { title: 'Import Members', path: '/account/members/import-members' },
//           { title: 'Roles', path: '/account/members/roles' },
//           {
//             title: 'Permissions - Toggler',
//             path: '/account/members/permissions-toggle',
//           },
//           {
//             title: 'Permissions - Check',
//             path: '/account/members/permissions-check',
//           },
//         ],
//       },
//       { title: 'Integrations', path: '/account/integrations' },
//       { title: 'Notifications', path: '/account/notifications' },
//       { title: 'API Keys', path: '/account/api-keys' },
//       {
//         title: 'More',
//         collapse: true,
//         collapseTitle: 'Show less',
//         expandTitle: 'Show 3 more',
//         children: [
//           { title: 'Appearance', path: '/account/appearance' },
//           { title: 'Invite a Friend', path: '/account/invite-a-friend' },
//           { title: 'Activity', path: '/account/activity' },
//         ],
//       },
//     ],
//   },
//   {
//     title: 'Network',
//     icon: Users,
//     children: [
//       { title: 'Get Started', path: '/network/get-started' },
//       {
//         title: 'User Cards',
//         children: [
//           { title: 'Mini Cards', path: '/network/user-cards/mini-cards' },
//           { title: 'Team Crew', path: '/network/user-cards/team-crew' },
//           { title: 'Author', path: '/network/user-cards/author' },
//           { title: 'NFT', path: '/network/user-cards/nft' },
//           { title: 'Social', path: '/network/user-cards/social' },
//         ],
//       },
//       {
//         title: 'User Table',
//         children: [
//           { title: 'Team Crew', path: '/network/user-table/team-crew' },
//           { title: 'App Roster', path: '/network/user-table/app-roster' },
//           {
//             title: 'Market Authors',
//             path: '/network/user-table/market-authors',
//           },
//           { title: 'SaaS Users', path: '/network/user-table/saas-users' },
//           { title: 'Store Clients', path: '/network/user-table/store-clients' },
//           { title: 'Visitors', path: '/network/user-table/visitors' },
//         ],
//       },
//       { title: 'Cooperations', path: '/network/cooperations', disabled: true },
//       { title: 'Leads', path: '/network/leads', disabled: true },
//       { title: 'Donators', path: '/network/donators', disabled: true },
//     ],
//   },
//   {
//     title: 'Authentication',
//     icon: ShieldUser,
//     children: [
//       {
//         title: 'Classic',
//         children: [
//           { title: 'Sign In', path: '/auth/classic/signin' },
//           { title: 'Sign Up', path: '/auth/classic/signup' },
//           { title: '2FA', path: '/auth/classic/2fa' },
//           { title: 'Check Email', path: '/auth/classic/check-email' },
//           {
//             title: 'Reset Password',
//             children: [
//               {
//                 title: 'Enter Email',
//                 path: '/auth/classic/request-reset',
//               },
//               {
//                 title: 'Check Email',
//                 path: '/auth/classic/reset-password/check-email',
//               },
//               {
//                 title: 'Password Changed',
//                 path: '/auth/classic/reset-password/changed',
//               },
//             ],
//           },
//         ],
//       },
//       {
//         title: 'Branded',
//         children: [
//           { title: 'Sign In', path: '/auth/signin' },
//           { title: 'Sign Up', path: '/auth/signup' },
//           { title: '2FA', path: '/auth/2fa' },
//           { title: 'Check Email', path: '/auth/check-email' },
//           {
//             title: 'Reset Password',
//             children: [
//               {
//                 title: 'Enter Email',
//                 path: '/auth/request-reset',
//               },
//               {
//                 title: 'Check Email',
//                 path: '/auth/reset-password/check-email',
//               },
//               {
//                 title: 'Password Changed',
//                 path: '/auth/reset-password/changed',
//               },
//             ],
//           },
//         ],
//       },
//       { title: 'Welcome Message', path: '/auth/welcome-message' },
//       { title: 'Account Deactivated', path: '/auth/account-deactivated' },
//       { title: 'Error 404', path: '/error/404' },
//       { title: 'Error 500', path: '/error/500' },
//     ],
//   },
//   { heading: 'Apps' },
//   {
//     title: 'Store - Client',
//     icon: Users,
//     children: [
//       { title: 'Home', path: '/store-client/home' },
//       {
//         title: 'Search Results - Grid',
//         path: '/store-client/search-results-grid',
//       },
//       {
//         title: 'Search Results - List',
//         path: '/store-client/search-results-list',
//       },
//       { title: 'Product Details', path: '/store-client/product-details' },
//       { title: 'Wishlist', path: '/store-client/wishlist' },
//       {
//         title: 'Checkout',
//         children: [
//           {
//             title: 'Order Summary',
//             path: '/store-client/checkout/order-summary',
//           },
//           {
//             title: 'Shipping Info',
//             path: '/store-client/checkout/shipping-info',
//           },
//           {
//             title: 'Payment Method',
//             path: '/store-client/checkout/payment-method',
//           },
//           {
//             title: 'Order Placed',
//             path: '/store-client/checkout/order-placed',
//           },
//         ],
//       },
//       { title: 'My Orders', path: '/store-client/my-orders' },
//       { title: 'Order Receipt', path: '/store-client/order-receipt' },
//     ],
//   },
//   {
//     title: 'Store - Admin',
//     icon: Bolt,
//     disabled: true,
//     children: [
//       { title: 'Dashboard', path: '/store-admin/dashboard' },
//       {
//         title: 'Inventory',
//         children: [
//           {
//             title: 'All Products',
//             path: '/store-admin/inventory/all-products',
//           },
//           {
//             title: 'Current Stock',
//             path: '/store-admin/inventory/current-stock',
//           },
//           {
//             title: 'Inbound Stock',
//             path: '/store-admin/inventory/inbound-stock',
//           },
//           {
//             title: 'Outbound Stock',
//             path: '/store-admin/inventory/outbound-stock',
//           },
//           {
//             title: 'Stock Planner',
//             path: '/store-admin/inventory/stock-planner',
//           },
//           { title: 'Track Shipping', path: '/' },
//           { title: 'Create Shipping Label', path: '/' },
//         ],
//       },
//     ],
//   },
//   { title: 'Store - Services', icon: Codepen, disabled: true },
//   { title: 'AI Promt', icon: Theater, disabled: true },
//   { title: 'Invoice Generator', icon: ScrollText, disabled: true },
// ];

export const MENU_SIDEBAR = [
  {
    title: 'Dashboard',
    icon: LayoutGrid,
    path: '/',
  },
  {
    title: 'Companies',
    icon: Building2,
    path: '/companies',
  },
  {
    title: 'Units',
    icon: Store,
    path: '/units',
  },
  {
    title: 'Sub Units',
    icon: NetworkIcon,
    path: '/sub-units',
  },
  {
    title: 'Sub Locations',
    icon: MapPinned,
    path: '/sub-locations',
  },
  {
    title: 'Department',
    icon: Group,
    children: [{ title: 'Departments', path: '/department' }],
  },
  // {
  //   title: 'User/Vendor Selection',
  //   icon: UserPlus,
  //   path: '/user-vendor-selection',
  // },
  {
    title: 'Users',
    icon: Users,
    path: '/users',
  },
  // {
  //   title: 'Events',
  //   icon: CalendarCheck,
  //   path: '/events',
  //   target: '_blank',
  // },
  {
    title: 'Vendors',
    icon: UserCog,

    children: [
      { title: 'Deductee Type Master', path: '/vendors/deductee-type' },
      { title: 'Vendors', path: '/vendors' },
      { title: 'Vendor Unit Mapping', path: '/vendor-unit-mapping' },
    ],
  },
  {
    title: 'Purchase',
    icon: Fence,
    children: [
      { title: 'Purchase Requisition', path: '/purchase-requisition/list' },
      {
        title: 'Approve Purchase Requisition',
        path: '/approve-purchase-requisition/list',
      },
      {
        title: 'Generate Purchase Order',
        path: '/purchase-order-request/purchase',
      },
      { title: 'Approve Purchase Order', path: '/purchase/approved-order' },
      { title: 'Generate Purchase Invoice', path: '/purchase/purchase-invoice' },
      { title: 'Purchase Invoice Listing', path: '/purchase/invoice-listing' },
      { title: 'Generate Debit Note', path: '/purchase/create-selection' },
      { title: 'Debit Note Report', path: '/purchase/debit-credit-notes' },
    ],
  },
  {
    title: 'Proposal',
    icon: LayoutGrid,
    children: [
      {
        title: 'Masters',
        icon: Settings,
        children: [
          { title: 'Meal Type Master', path: '/proposal/meal-type-master' },
          { title: 'Meal Slot Master', path: '/proposal/meal-slot-master' },
          { title: 'Meal Structure Master', path: '/proposal/meal-structure-master' },
          { title: 'Man Power Master', path: '/proposal/man-power-master' },
          { title: 'Cost Type Master', path: '/proposal/cost-type-master' },
          { title: 'Proposal Type Master', path: '/proposal/proposal-type-master' },
        ],
      },
      { title: 'Proposal', path: '/proposal' },
      { title: 'Proposal Approval', path: '/proposals-approval' },
    ],
  },
  {
    title: 'Production',
    icon: PackageSearch,
    children: [
      { title: 'Menu Planning', path: '/production/menu-planning' },
      { title: 'Approve Menu Plan', path: '/production/approve-menu-plan' },
      { title: 'Store Indent', path: '/production/store-indent' },
      { title: 'Generate Production Plan', path: '/production/day-wise-production-plan' },
      { title: 'Production Plan Listing', path: '/production/plans' },
      { title: 'Record Production Execution', path: '/production/execution' },
      { title: 'Food Transfers', path: '/production/transfers' },
      { title: 'Store Issues', path: '/production/store-issues' },
      { title: 'Shift Closing', path: '/production/shift-closing' },
      { title: 'Plate Waste', path: '/production/plate-waste' },
      { title: 'Preparation Waste', path: '/production/prep-waste' },
      { title: 'Production Costing', path: '/production/costing' },
    ]
  },
  {
    title: 'Inventory',
    icon: Archive,
    children: [
      { title: 'Generate GRN', path: '/inventory/generate-grn' },
      { title: 'GRN List', path: '/inventory/grn-listing' },
      { title: 'Return and Replacement', path: '/inventory/return-replacement' },
      { title: 'Stock Transfer Request', path: '/inventory/stock-transfer' },
      { title: 'STR Approval', path: '/inventory/str-approval' },
      { title: 'STR Discrepancy Approval', path: '/inventory/str-discrepancy-approval' },
      { title: 'STR Received', path: '/inventory/transfer-receive-requests' },
      { title: 'OPB Stock', path: '/inventory/opb-stock-create-request-list' },
      { title: 'Manual Adjustment', path: '/inventory/manual-adjustment-listing' },
      { title: 'General Stock Ledger', path: '/inventory/general-stock-ledger' },
      { title: 'Raw Material Barcode', path: '/inventory/raw-material-barcode' },
      { title: 'Raw Material Batch Details', path: '/inventory/raw-material-batch-details' },
    ],
  },
  {
    title: 'Raw Material',
    icon: ShoppingCart,
    children: [
      { title: 'Types', path: '/material/types' },
      { title: 'Categories', path: '/material/categories' },
      { title: 'Sub Categories', path: '/material/sub-categories' },
      { title: 'Raw Material Items', path: '/material/items' },
      { title: 'Vendor Price Association', path: '/material/vendor-price-association' },
      { title: 'Vendor Price Approval', path: '/material/vendor-price-approval' },
      { title: 'Raw Material Unit Master', path: '/material/unit-master' },
      { title: 'Raw Material Brand Master', path: '/material/brand-master' },
      { title: 'Brand Unit Mapping', path: '/material/brand-unit-mapping' },
      {
        title: 'Category Brand Mapping',
        path: '/material/category-brand-mapping',
      },
      {
        title: 'Assign Brands to Raw Materials',
        path: '/material/raw-material-brand-mapping',
      },
      {
        title: 'Brand Restriction',
        path: '/brand-restriction',
      },
    ],
  },
  {
    title: 'Menu Item',
    icon: ShoppingCart,
    children: [
      { title: 'Menu Categories', path: '/menu-item/categories' },
      // { title: 'Sub Category', path: '/menu-item/sub-category' },
      { title: 'Menu Items', path: '/menu-item/menu-items' },
      { title: 'Menu Item Consumption', path: '/menu-item/consumption' },
      { title: 'Item Recipe', path: '/menu-item/recipe' },
      { title: 'Captain Recipe', path: '/menu-item/captain-recipe' },
    ],
  },
  // {
  //   title: 'Manage Stock',
  //   icon: FolderClosed,
  //   children: [
  //     { title: 'Available Stock', path: '/stocks/available-stocks' },
  //     { title: 'Closing Stock', path: '/stocks/closing-stock' },
  //   ],
  // },
  {
    title: 'Asset Management',
    icon: LayoutGrid,
    children: [
      {
        title: 'Masters',
        icon: Settings,
        children: [
          { title: 'Category Master', path: '/assets/categories' },
          { title: 'Sub Category Master', path: '/assets/sub-categories' },
          { title: 'Assets Type Master', path: '/assets/asset-type' },
          { title: 'Conditions Master', path: '/assets/conditions' },
          { title: 'Status Master', path: '/assets/status' },
          { title: 'Asset Brand Master', path: '/assets/asset-brand' },
          { title: 'Unit of Measure Master', path: '/assets/asset-unit' },
          { title: 'Asset Location Master', path: '/assets/asset-location' },
        ],
      },
      { title: 'Assets', path: '/assets/all-assets' },
      { title: 'Assigned Asset', path: '/assigned-assets' },
      { title: 'Unassigned Assets', path: '/unassigned-assets' },
      { title: 'Asset Maintenance', path: '/assets/asset-maintenance' },
      // { title: 'Asset Transfer', path: '/assets/asset-transfer-log' },
      { title: 'Asset Disposal', path: '/assets/asset-disposal' },
      { title: 'Export Assets QR', path: '/assets/export-assets-qr' },
      { title: 'Asset Audit Event', path: '/assets/asset-audit-event' },
    ],
  },
  {
    title: 'Users Rights Master',
    icon: SlidersHorizontal,
    children: [
      { title: 'Roles', path: '/roles' },
      { title: 'Pages', path: '/pages' },
      { title: 'Module Rights', path: '/module-rights' },
      { title: 'User Rights', path: '/user-rights' },
    ],
  },
  {
    title: 'Location Master',
    icon: MapPinned,
    children: [
      { title: 'State', path: '/location/state' },
      { title: 'City', path: '/location/city' },
    ],
  },
];

export const MENU_SIDEBAR_ADMIN = [
  {
    title: 'Dashboard',
    icon: LayoutGrid,
    path: '/',
  },
  // {
  //   title: 'Events',
  //   icon: CalendarCheck,
  //   path: '/events',
  //   target: '_blank',
  // },
  { heading: 'Supply Chain' },

  {
    title: 'Purchase',
    icon: Fence,
    children: [
      { title: 'Purchase Requisition', path: '/purchase-requisition/list' },
      {
        title: 'Approve Purchase Requisition',
        path: '/approve-purchase-requisition/list',
      },
      {
        title: 'Generate Purchase Order',
        path: '/purchase-order-request/purchase',
      },
      { title: 'Approve Purchase Order', path: '/purchase/approved-order' },
      { title: 'Generate Purchase Invoice', path: '/purchase/purchase-invoice' },
      { title: 'Purchase Invoice Report', path: '/purchase/invoice-listing' },
      { title: 'Generate Debit Note', path: '/purchase/create-selection' },
      { title: 'Debit Note Report', path: '/purchase/debit-credit-notes' },
    ],
  },
  {
    title: 'Proposal',
    icon: LayoutGrid,
    children: [
      {
        title: 'Masters',
        icon: Settings,
        children: [
          { title: 'Meal Type Master', path: '/proposal/meal-type-master' },
          { title: 'Meal Slot Master', path: '/proposal/meal-slot-master' },
          { title: 'Meal Structure Master', path: '/proposal/meal-structure-master' },
          { title: 'Man Power Master', path: '/proposal/man-power-master' },
          { title: 'Cost Type Master', path: '/proposal/cost-type-master' },
          { title: 'Proposal Type Master', path: '/proposal/proposal-type-master' },
        ],
      },
      { title: 'Proposal', path: '/proposal' },
      { title: 'Proposal Approval', path: '/proposals-approval' },
    ],
  },
  {
    title: 'Production',
    icon: PackageSearch,
    children: [
      { title: 'Menu Planning', path: '/production/menu-planning' },
      { title: 'Approve Menu Plan', path: '/production/approve-menu-plan' },
      { title: 'Store Indent', path: '/production/store-indent' },
      { title: 'Generate Production Plan', path: '/production/day-wise-production-plan' },
      { title: 'Production Plan Listing', path: '/production/plans' },
      { title: 'Record Production Execution', path: '/production/execution' },
      { title: 'Food Transfers', path: '/production/transfers' },
      { title: 'Store Issues', path: '/production/store-issues' },
      { title: 'Shift Closing', path: '/production/shift-closing' },
      { title: 'Plate Waste', path: '/production/plate-waste' },
      { title: 'Preparation Waste', path: '/production/prep-waste' },
      { title: 'Production Costing', path: '/production/costing' },
    ]
  },
  {
    title: 'Inventory',
    icon: Archive,
    children: [
      { title: 'Generate GRN', path: '/inventory/generate-grn' },
      { title: 'GRN List', path: '/inventory/grn-listing' },
      { title: 'Return and Replacement', path: '/inventory/return-replacement' },
      { title: 'Stock Transfer Request', path: '/inventory/stock-transfer' },
      { title: 'STR Approval', path: '/inventory/str-approval' },
      { title: 'STR Discrepancy Approval', path: '/inventory/str-discrepancy-approval' },
      { title: 'STR Received', path: '/inventory/stock-transfer-receive-requests' },
      { title: 'OPB Stock', path: '/inventory/opb-stock-create-request-list' },
      { title: 'Manual Adjustment', path: '/inventory/manual-adjustment-listing' },
      { title: 'Raw Material Barcode', path: '/inventory/raw-material-barcode' },
      { title: 'Raw Material Batch Details', path: '/inventory/raw-material-batch-details' },
    ],
  },
  {
    title: 'Raw Material',
    icon: ShoppingCart,
    children: [
      { title: 'Types', path: '/material/types' },
      { title: 'Categories', path: '/material/categories' },
      { title: 'Raw Material Items', path: '/material/items' },
      { title: 'Vendor Price Association', path: '/material/vendor-price-association' },
      { title: 'Vendor Price Approval', path: '/material/vendor-price-approval' },
      { title: 'Raw Material Unit Master', path: '/material/unit-master' },
      { title: 'Raw Material Brand Master', path: '/material/brand-master' },
      { title: 'Brand Unit Mapping', path: '/material/brand-unit-mapping' },
      {
        title: 'Category Brand Mapping',
        path: '/material/category-brand-mapping',
      },
      {
        title: 'Assign Brands to Raw Materials',
        path: '/material/raw-material-brand-mapping',
      },
      {
        title: 'Brand Restriction',
        path: '/brand-restriction',
      },

    ],
  },
  {
    title: 'Menu Item',
    icon: ShoppingCart,
    children: [
      { title: 'Menu Categories', path: '/menu-item/categories' },
      // { title: 'Sub Category', path: '/menu-item/sub-category' },
      { title: 'Menu Items', path: '/menu-item/menu-items' },
      { title: 'Menu Item Consumption', path: '/menu-item/consumption' },
      { title: 'Item Recipe', path: '/menu-item/recipe' },
      { title: 'Captain Recipe', path: '/menu-item/captain-recipe' },
    ],
  },
  {
    title: 'Manage Stock',
    icon: FolderClosed,
    children: [
      { title: 'Available Stock', path: '/stocks/available-stocks' },
      { title: 'Closing Stock', path: '/stocks/closing-stock' },
    ],
  },
];

export const MENU_SIDEBAR_CUSTOM = [
  {
    title: 'Store - Client',
    icon: Users,
    children: [
      { title: 'Home', path: '/store-client/home' },
      {
        title: 'Search Results',
        children: [
          {
            title: 'Search Results - Grid',
            path: '/store-client/search-results-grid',
          },
          {
            title: 'Search Results - List',
            path: '/store-client/search-results-list',
          },
        ],
      },
      {
        title: 'Overlays',
        children: [
          { title: 'Product Details', path: '/store-client/product-details' },
          { title: 'Wishlist', path: '/store-client/wishlist' },
        ],
      },
      {
        title: 'Checkout',
        children: [
          {
            title: 'Order Summary',
            path: '/store-client/checkout/order-summary',
          },
          {
            title: 'Shipping Info',
            path: '/store-client/checkout/shipping-info',
          },
          {
            title: 'Payment Method',
            path: '/store-client/checkout/payment-method',
          },
          {
            title: 'Order Placed',
            path: '/store-client/checkout/order-placed',
          },
        ],
      },
      { title: 'My Orders', path: '/store-client/my-orders' },
      { title: 'Order Receipt', path: '/store-client/order-receipt' },
    ],
  },
];

export const MENU_SIDEBAR_COMPACT = [
  {
    title: 'Dashboards',
    icon: LayoutGrid,
    path: '/',
  },
  {
    title: 'Public Profile',
    icon: UserCircle,
    children: [
      {
        title: 'Profiles',
        children: [
          { title: 'Default', path: '/public-profile/profiles/default' },
          { title: 'Creator', path: '/public-profile/profiles/creator' },
          { title: 'Company', path: '/public-profile/profiles/company' },
          { title: 'NFT', path: '/public-profile/profiles/nft' },
          { title: 'Blogger', path: '/public-profile/profiles/blogger' },
          { title: 'CRM', path: '/public-profile/profiles/crm' },
          {
            title: 'More',
            collapse: true,
            collapseTitle: 'Show less',
            expandTitle: 'Show 4 more',
            children: [
              { title: 'Gamer', path: '/public-profile/profiles/gamer' },
              { title: 'Feeds', path: '/public-profile/profiles/feeds' },
              { title: 'Plain', path: '/public-profile/profiles/plain' },
              { title: 'Modal', path: '/public-profile/profiles/modal' },
            ],
          },
        ],
      },
      {
        title: 'Projects',
        children: [
          { title: '3 Columns', path: '/public-profile/projects/3-columns' },
          { title: '2 Columns', path: '/public-profile/projects/2-columns' },
        ],
      },
      { title: 'Works', path: '/public-profile/works' },
      { title: 'Teams', path: '/public-profile/teams' },
      { title: 'Network', path: '/public-profile/network' },
      { title: 'Activity', path: '/public-profile/activity' },
      {
        title: 'More',
        collapse: true,
        collapseTitle: 'Show less',
        expandTitle: 'Show 3 more',
        children: [
          { title: 'Campaigns - Card', path: '/public-profile/campaigns/card' },
          { title: 'Campaigns - List', path: '/public-profile/campaigns/list' },
          { title: 'Empty', path: '/public-profile/empty' },
        ],
      },
    ],
  },
  {
    title: 'My Account',
    icon: Settings,
    children: [
      {
        title: 'Account',
        children: [
          { title: 'Get Started', path: '/account/home/get-started' },
          { title: 'User Profile', path: '/account/home/user-profile' },
          { title: 'Company Profile', path: '/account/home/company-profile' },
          {
            title: 'Settings - With Sidebar',
            path: '/account/home/settings-sidebar',
          },
          {
            title: 'Settings - Enterprise',
            path: '/account/home/settings-enterprise',
          },
          { title: 'Settings - Plain', path: '/account/home/settings-plain' },
          { title: 'Settings - Modal', path: '/account/home/settings-modal' },
        ],
      },
      {
        title: 'Billing',
        children: [
          { title: 'Billing - Basic', path: '/account/billing/basic' },
          {
            title: 'Billing - Enterprise',
            path: '/account/billing/enterprise',
          },
          { title: 'Plans', path: '/account/billing/plans' },
          { title: 'Billing History', path: '/account/billing/history' },
        ],
      },
      {
        title: 'Security',
        children: [
          { title: 'Get Started', path: '/account/security/get-started' },
          { title: 'Security Overview', path: '/account/security/overview' },
          {
            title: 'Allowed IP Addresses',
            path: '/account/security/allowed-ip-addresses',
          },
          {
            title: 'Privacy Settings',
            path: '/account/security/privacy-settings',
          },
          {
            title: 'Device Management',
            path: '/account/security/device-management',
          },
          {
            title: 'Backup & Recovery',
            path: '/account/security/backup-and-recovery',
          },
          {
            title: 'Current Sessions',
            path: '/account/security/current-sessions',
          },
          { title: 'Security Log', path: '/account/security/security-log' },
        ],
      },
      {
        title: 'Members & Roles',
        children: [
          { title: 'Teams Starter', path: '/account/members/team-starter' },
          { title: 'Teams', path: '/account/members/teams' },
          { title: 'Team Info', path: '/account/members/team-info' },
          {
            title: 'Members Starter',
            path: '/account/members/members-starter',
          },
          { title: 'Team Members', path: '/account/members/team-members' },
          { title: 'Import Members', path: '/account/members/import-members' },
          { title: 'Roles', path: '/account/members/roles' },
          {
            title: 'Permissions - Toggler',
            path: '/account/members/permissions-toggle',
          },
          {
            title: 'Permissions - Check',
            path: '/account/members/permissions-check',
          },
        ],
      },
      { title: 'Integrations', path: '/account/integrations' },
      { title: 'Notifications', path: '/account/notifications' },
      { title: 'API Keys', path: '/account/api-keys' },
      {
        title: 'More',
        collapse: true,
        collapseTitle: 'Show less',
        expandTitle: 'Show 3 more',
        children: [
          { title: 'Appearance', path: '/account/appearance' },
          { title: 'Invite a Friend', path: '/account/invite-a-friend' },
          { title: 'Activity', path: '/account/activity' },
        ],
      },
    ],
  },
  {
    title: 'Network',
    icon: Users,
    children: [
      { title: 'Get Started', path: '/network/get-started' },
      {
        title: 'User Cards',
        children: [
          { title: 'Mini Cards', path: '/network/user-cards/mini-cards' },
          { title: 'Team Crew', path: '/network/user-cards/team-crew' },
          { title: 'Author', path: '/network/user-cards/author' },
          { title: 'NFT', path: '/network/user-cards/nft' },
          { title: 'Social', path: '/network/user-cards/social' },
        ],
      },
      {
        title: 'User Table',
        children: [
          { title: 'Team Crew', path: '/network/user-table/team-crew' },
          { title: 'App Roster', path: '/network/user-table/app-roster' },
          {
            title: 'Market Authors',
            path: '/network/user-table/market-authors',
          },
          { title: 'SaaS Users', path: '/network/user-table/saas-users' },
          { title: 'Store Clients', path: '/network/user-table/store-clients' },
          { title: 'Visitors', path: '/network/user-table/visitors' },
        ],
      },
      { title: 'Cooperations', path: '/network/cooperations', disabled: true },
      { title: 'Leads', path: '/network/leads', disabled: true },
      { title: 'Donators', path: '/network/donators', disabled: true },
    ],
  },
  {
    title: 'Store - Client',
    icon: ShoppingCart,
    children: [
      { title: 'Home', path: '/store-client/home' },
      {
        title: 'Search Results - Grid',
        path: '/store-client/search-results-grid',
      },
      {
        title: 'Search Results - List',
        path: '/store-client/search-results-list',
      },
      { title: 'Product Details', path: '/store-client/product-details' },
      { title: 'Wishlist', path: '/store-client/wishlist' },
      {
        title: 'Checkout',
        children: [
          {
            title: 'Order Summary',
            path: '/store-client/checkout/order-summary',
          },
          {
            title: 'Shipping Info',
            path: '/store-client/checkout/shipping-info',
          },
          {
            title: 'Payment Method',
            path: '/store-client/checkout/payment-method',
          },
          {
            title: 'Order Placed',
            path: '/store-client/checkout/order-placed',
          },
        ],
      },
      { title: 'My Orders', path: '/store-client/my-orders' },
      { title: 'Order Receipt', path: '/store-client/order-receipt' },
    ],
  },
  {
    title: 'Authentication',
    icon: Shield,
    children: [
      {
        title: 'Classic',
        children: [
          { title: 'Sign In', path: '/auth/classic/signin' },
          { title: 'Sign Up', path: '/auth/classic/signup' },
          { title: '2FA', path: '/auth/classic/2fa' },
          { title: 'Check Email', path: '/auth/classic/check-email' },
          {
            title: 'Reset Password',
            children: [
              {
                title: 'Enter Email',
                path: '/auth/classic/request-reset',
              },
              {
                title: 'Check Email',
                path: '/auth/classic/reset-password/check-email',
              },
              {
                title: 'Password Changed',
                path: '/auth/classic/reset-password/changed',
              },
            ],
          },
        ],
      },
      {
        title: 'Branded',
        children: [
          { title: 'Sign In', path: '/auth/signin' },
          { title: 'Sign Up', path: '/auth/signup' },
          { title: '2FA', path: '/auth/2fa' },
          { title: 'Check Email', path: '/auth/check-email' },
          {
            title: 'Reset Password',
            children: [
              {
                title: 'Enter Email',
                path: '/auth/request-reset',
              },
              {
                title: 'Check Email',
                path: '/auth/reset-password/check-email',
              },
              {
                title: 'Password Changed',
                path: '/auth/reset-password/changed',
              },
            ],
          },
        ],
      },
      { title: 'Welcome Message', path: '/auth/welcome-message' },
      { title: 'Account Deactivated', path: '/auth/account-deactivated' },
      { title: 'Error 404', path: '/error/404' },
      { title: 'Error 500', path: '/error/500' },
    ],
  },
];

export const MENU_MEGA = [
  { title: 'Home', path: '/' },
  {
    title: 'Profiles',
    children: [
      {
        title: 'Profiles',
        children: [
          {
            children: [
              {
                title: 'Default',
                icon: Badge,
                path: '/public-profile/profiles/default',
              },
              {
                title: 'Creator',
                icon: Coffee,
                path: '/public-profile/profiles/creator',
              },
              {
                title: 'Company',
                icon: Building,
                path: '/public-profile/profiles/company',
              },
              {
                title: 'NFT',
                icon: Bitcoin,
                path: '/public-profile/profiles/nft',
              },
              {
                title: 'Blogger',
                icon: MessageSquare,
                path: '/public-profile/profiles/blogger',
              },
              {
                title: 'CRM',
                icon: Monitor,
                path: '/public-profile/profiles/crm',
              },
              {
                title: 'Gamer',
                icon: Ghost,
                path: '/public-profile/profiles/gamer',
              },
            ],
          },
          {
            children: [
              {
                title: 'Feeds',
                icon: Book,
                path: '/public-profile/profiles/feeds',
              },
              {
                title: 'Plain',
                icon: File,
                path: '/public-profile/profiles/plain',
              },
              {
                title: 'Modal',
                icon: SquareMousePointer,
                path: '/public-profile/profiles/modal',
              },
              {
                title: 'Freelancer',
                icon: Briefcase,
                path: '#',
                disabled: true,
              },
              { title: 'Developer', icon: Code, path: '#', disabled: true },
              { title: 'Team', icon: Users, path: '#', disabled: true },
              {
                title: 'Events',
                icon: CalendarCheck,
                path: '#',
                disabled: true,
              },
            ],
          },
        ],
      },
      {
        title: 'Other Pages',
        children: [
          {
            children: [
              {
                title: 'Projects - 3 Cols',
                icon: Layout,
                path: '/public-profile/projects/3-columns',
              },
              {
                title: 'Projects - 2 Cols',
                icon: Grid,
                path: '/public-profile/projects/2-columns',
              },
              { title: 'Works', icon: WorkIcon, path: '/public-profile/works' },
              {
                title: 'Teams',
                icon: PeopleIcon,
                path: '/public-profile/teams',
              },
              {
                title: 'Network',
                icon: Network,
                path: '/public-profile/network',
              },
              {
                title: 'Activity',
                icon: TrendingUp,
                path: '/public-profile/activity',
              },
              {
                title: 'Campaigns - Card',
                icon: LayoutGrid,
                path: '/public-profile/campaigns/card',
              },
            ],
          },
          {
            children: [
              {
                title: 'Campaigns - List',
                icon: Kanban,
                path: '/public-profile/campaigns/list',
              },
              { title: 'Empty', icon: FileText, path: '/public-profile/empty' },
              {
                title: 'Documents',
                icon: DocumentIcon,
                path: '#',
                disabled: true,
              },
              { title: 'Badges', icon: Award, path: '#', disabled: true },
              { title: 'Awards', icon: Gift, path: '#', disabled: true },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'My Account',
    children: [
      {
        title: 'General Pages',
        children: [
          { title: 'Integrations', icon: Plug, path: '/account/integrations' },
          {
            title: 'Notifications',
            icon: Bell,
            path: '/account/notifications',
          },
          { title: 'API Keys', icon: Key, path: '/account/api-keys' },
          { title: 'Appearance', icon: Eye, path: '/account/appearance' },
          {
            title: 'Invite a Friend',
            icon: UserCheck,
            path: '/account/invite-a-friend',
          },
          { title: 'Activity', icon: LifeBuoy, path: '/account/activity' },
          { title: 'Brand', icon: CheckCircle, disabled: true },
          { title: 'Get Paid', icon: Euro, disabled: true },
        ],
      },
      {
        title: 'Other pages',
        children: [
          {
            title: 'Account Home',
            children: [
              { title: 'Get Started', path: '/account/home/get-started' },
              { title: 'User Profile', path: '/account/home/user-profile' },
              {
                title: 'Company Profile',
                path: '/account/home/company-profile',
              },
              { title: 'With Sidebar', path: '/account/home/settings-sidebar' },
              {
                title: 'Enterprise',
                path: '/account/home/settings-enterprise',
              },
              { title: 'Plain', path: '/account/home/settings-plain' },
              { title: 'Modal', path: '/account/home/settings-modal' },
            ],
          },
          {
            title: 'Billing',
            children: [
              { title: 'Basic Billing', path: '/account/billing/basic' },
              { title: 'Enterprise', path: '/account/billing/enterprise' },
              { title: 'Plans', path: '/account/billing/plans' },
              { title: 'Billing History', path: '/account/billing/history' },
              { title: 'Tax Info', disabled: true },
              { title: 'Invoices', disabled: true },
              { title: 'Gateaways', disabled: true },
            ],
          },
          {
            title: 'Security',
            children: [
              { title: 'Get Started', path: '/account/security/get-started' },
              {
                title: 'Security Overview',
                path: '/account/security/overview',
              },
              {
                title: 'IP Addresses',
                path: '/account/security/allowed-ip-addresses',
              },
              {
                title: 'Privacy Settings',
                path: '/account/security/privacy-settings',
              },
              {
                title: 'Device Management',
                path: '/account/security/device-management',
              },
              {
                title: 'Backup & Recovery',
                path: '/account/security/backup-and-recovery',
              },
              {
                title: 'Current Sessions',
                path: '/account/security/current-sessions',
              },
              { title: 'Security Log', path: '/account/security/security-log' },
            ],
          },
          {
            title: 'Members & Roles',
            children: [
              { title: 'Teams Starter', path: '/account/members/team-starter' },
              { title: 'Teams', path: '/account/members/teams' },
              { title: 'Team Info', path: '/account/members/team-info' },
              {
                title: 'Members Starter',
                path: '/account/members/members-starter',
              },
              { title: 'Team Members', path: '/account/members/team-members' },
              {
                title: 'Import Members',
                path: '/account/members/import-members',
              },
              { title: 'Roles', path: '/account/members/roles' },
              {
                title: 'Permissions - Toggler',
                path: '/account/members/permissions-toggle',
              },
              {
                title: 'Permissions - Check',
                path: '/account/members/permissions-check',
              },
            ],
          },
          {
            title: 'Other Pages',
            children: [
              { title: 'Integrations', path: '/account/integrations' },
              { title: 'Notifications', path: '/account/notifications' },
              { title: 'API Keys', path: '/account/api-keys' },
              { title: 'Appearance', path: '/account/appearance' },
              { title: 'Invite a Friend', path: '/account/invite-a-friend' },
              { title: 'Activity', path: '/account/activity' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Network',
    children: [
      {
        title: 'General Pages',
        children: [
          { title: 'Get Started', icon: Flag, path: '/network/get-started' },
          { title: 'Colleagues', icon: Users, path: '#', disabled: true },
          { title: 'Donators', icon: Heart, path: '#', disabled: true },
          { title: 'Leads', icon: Zap, path: '#', disabled: true },
        ],
      },
      {
        title: 'Other pages',
        children: [
          {
            title: 'User Cards',
            children: [
              { title: 'Mini Cards', path: '/network/user-cards/mini-cards' },
              { title: 'Team Members', path: '/network/user-cards/team-crew' },
              { title: 'Authors', path: '/network/user-cards/author' },
              { title: 'NFT Users', path: '/network/user-cards/nft' },
              { title: 'Social Users', path: '/network/user-cards/social' },
              { title: 'Gamers', path: '#', disabled: true },
            ],
          },
          {
            title: 'User Base',
            badge: 'Datatables',
            children: [
              { title: 'Team Crew', path: '/network/user-table/team-crew' },
              { title: 'App Roster', path: '/network/user-table/app-roster' },
              {
                title: 'Market Authors',
                path: '/network/user-table/market-authors',
              },
              { title: 'SaaS Users', path: '/network/user-table/saas-users' },
              {
                title: 'Store Clients',
                path: '/network/user-table/store-clients',
              },
              { title: 'Visitors', path: '/network/user-table/visitors' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Authentication',
    children: [
      {
        title: 'General pages',
        children: [
          {
            title: 'Classic Layout',
            children: [
              { title: 'Sign In', path: '/auth/classic/signin' },
              { title: 'Sign Up', path: '/auth/classic/signup' },
              { title: '2FA', path: '/auth/classic/2fa' },
              { title: 'Check Email', path: '/auth/classic/check-email' },
              {
                title: 'Reset Password',
                children: [
                  {
                    title: 'Enter Email',
                    path: '/auth/classic/reset-password',
                  },
                  {
                    title: 'Check Email',
                    path: '/auth/classic/reset-password/check-email',
                  },
                  {
                    title: 'Password is Changed',
                    path: '/auth/classic/reset-password/changed',
                  },
                ],
              },
            ],
          },
          {
            title: 'Branded Layout',
            children: [
              { title: 'Sign In', path: '/auth/signin' },
              { title: 'Sign Up', path: '/auth/signup' },
              { title: '2FA', path: '/auth/2fa' },
              { title: 'Check Email', path: '/auth/check-email' },
              {
                title: 'Reset Password',
                children: [
                  {
                    title: 'Enter Email',
                    path: '/auth/reset-password',
                  },
                  {
                    title: 'Check Email',
                    path: '/auth/reset-password/check-email',
                  },
                  {
                    title: 'Password is Changed',
                    path: '/auth/reset-password/changed',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        title: 'Other Pages',
        children: [
          {
            title: 'Welcome Message',
            icon: ThumbsUp,
            path: '/auth/welcome-message',
          },
          {
            title: 'Account Deactivated',
            icon: ShieldOff,
            path: '/auth/account-deactivated',
          },
          { title: 'Error 404', icon: HelpCircle, path: '/error/404' },
          { title: 'Error 500', icon: AlertCircle, path: '/error/500' },
        ],
      },
    ],
  },
  {
    title: 'Store ',
    children: [
      {
        title: 'Store - Client',
        children: [
          {
            children: [
              { title: 'Home', path: '/store-client/home' },
              {
                title: 'Search Results - Grid',
                path: '/store-client/search-results-grid',
              },
              {
                title: 'Search Results - List',
                path: '/store-client/search-results-list',
              },
              {
                title: 'Product Details',
                path: '/store-client/product-details',
              },
              { title: 'Wishlist', path: '/store-client/wishlist' },
              { title: 'My Orders', path: '/store-client/my-orders' },
            ],
          },
          {
            children: [
              {
                title: 'Checkout - Order Summary',
                path: '/store-client/checkout/order-summary',
              },
              {
                title: 'Checkout - Shipping Info',
                path: '/store-client/checkout/shipping-info',
              },
              {
                title: 'Checkout - Payment Method',
                path: '/store-client/checkout/payment-method',
              },
              {
                title: 'Checkout - Order Placed',
                path: '/store-client/checkout/order-placed',
              },
              { title: 'Order Receipt', path: '/store-client/order-receipt' },
            ],
          },
        ],
      },
    ],
  },
];

export const MENU_MEGA_MOBILE = [
  { title: 'Home', path: '/' },
  {
    title: 'Profiles',
    children: [
      {
        title: 'Profiles',
        children: [
          {
            title: 'Default',
            icon: Badge,
            path: '/public-profile/profiles/default',
          },
          {
            title: 'Creator',
            icon: Coffee,
            path: '/public-profile/profiles/creator',
          },
          {
            title: 'Company',
            icon: Building,
            path: '/public-profile/profiles/company',
          },
          { title: 'NFT', icon: Bitcoin, path: '/public-profile/profiles/nft' },
          {
            title: 'Blogger',
            icon: MessageSquare,
            path: '/public-profile/profiles/blogger',
          },
          { title: 'CRM', icon: Monitor, path: '/public-profile/profiles/crm' },
          {
            title: 'Gamer',
            icon: Ghost,
            path: '/public-profile/profiles/gamer',
          },
          {
            title: 'Feeds',
            icon: Book,
            path: '/public-profile/profiles/feeds',
          },
          {
            title: 'Plain',
            icon: File,
            path: '/public-profile/profiles/plain',
          },
          {
            title: 'Modal',
            icon: SquareMousePointer,
            path: '/public-profile/profiles/modal',
          },
          { title: 'Freelancer', icon: Briefcase, path: '#', disabled: true },
          { title: 'Developer', icon: Code, path: '#', disabled: true },
          { title: 'Team', icon: Users, path: '#', disabled: true },
          { title: 'Events', icon: CalendarCheck, path: '#', disabled: true },
        ],
      },
      {
        title: 'Other Pages',
        children: [
          {
            title: 'Projects - 3 Cols',
            icon: Layout,
            path: '/public-profile/projects/3-columns',
          },
          {
            title: 'Projects - 2 Cols',
            icon: Grid,
            path: '/public-profile/projects/2-columns',
          },
          { title: 'Works', icon: WorkIcon, path: '/public-profile/works' },
          { title: 'Teams', icon: PeopleIcon, path: '/public-profile/teams' },
          { title: 'Network', icon: Network, path: '/public-profile/network' },
          {
            title: 'Activity',
            icon: TrendingUp,
            path: '/public-profile/activity',
          },
          {
            title: 'Campaigns - Card',
            icon: LayoutGrid,
            path: '/public-profile/campaigns/card',
          },
          {
            title: 'Campaigns - List',
            icon: Kanban,
            path: '/public-profile/campaigns/list',
          },
          { title: 'Empty', icon: FileText, path: '/public-profile/empty' },
          { title: 'Documents', icon: DocumentIcon, path: '#', disabled: true },
          { title: 'Badges', icon: Award, path: '#', disabled: true },
          { title: 'Awards', icon: Gift, path: '#', disabled: true },
        ],
      },
    ],
  },
  {
    title: 'My Account',
    children: [
      {
        title: 'General Pages',
        children: [
          { title: 'Integrations', icon: Plug, path: '/account/integrations' },
          {
            title: 'Notifications',
            icon: Bell,
            path: '/account/notifications',
          },
          { title: 'API Keys', icon: Key, path: '/account/api-keys' },
          { title: 'Appearance', icon: Eye, path: '/account/appearance' },
          {
            title: 'Invite a Friend',
            icon: UserCheck,
            path: '/account/invite-a-friend',
          },
          { title: 'Activity', icon: LifeBuoy, path: '/account/activity' },
          { title: 'Brand', icon: CheckCircle, disabled: true },
          { title: 'Get Paid', icon: Euro, disabled: true },
        ],
      },
      {
        title: 'Other pages',
        children: [
          {
            title: 'Account Home',
            children: [
              { title: 'Get Started', path: '/account/home/get-started' },
              { title: 'User Profile', path: '/account/home/user-profile' },
              {
                title: 'Company Profile',
                path: '/account/home/company-profile',
              },
              { title: 'With Sidebar', path: '/account/home/settings-sidebar' },
              {
                title: 'Enterprise',
                path: '/account/home/settings-enterprise',
              },
              { title: 'Plain', path: '/account/home/settings-plain' },
              { title: 'Modal', path: '/account/home/settings-modal' },
            ],
          },
          {
            title: 'Billing',
            children: [
              { title: 'Basic Billing', path: '/account/billing/basic' },
              { title: 'Enterprise', path: '/account/billing/enterprise' },
              { title: 'Plans', path: '/account/billing/plans' },
              { title: 'Billing History', path: '/account/billing/history' },
              { title: 'Tax Info', disabled: true },
              { title: 'Invoices', disabled: true },
              { title: 'Gateaways', disabled: true },
            ],
          },
          {
            title: 'Security',
            children: [
              { title: 'Get Started', path: '/account/security/get-started' },
              {
                title: 'Security Overview',
                path: '/account/security/overview',
              },
              {
                title: 'IP Addresses',
                path: '/account/security/allowed-ip-addresses',
              },
              {
                title: 'Privacy Settings',
                path: '/account/security/privacy-settings',
              },
              {
                title: 'Device Management',
                path: '/account/security/device-management',
              },
              {
                title: 'Backup & Recovery',
                path: '/account/security/backup-and-recovery',
              },
              {
                title: 'Current Sessions',
                path: '/account/security/current-sessions',
              },
              { title: 'Security Log', path: '/account/security/security-log' },
            ],
          },
          {
            title: 'Members & Roles',
            children: [
              { title: 'Teams Starter', path: '/account/members/team-starter' },
              { title: 'Teams', path: '/account/members/teams' },
              { title: 'Team Info', path: '/account/members/team-info' },
              {
                title: 'Members Starter',
                path: '/account/members/members-starter',
              },
              { title: 'Team Members', path: '/account/members/team-members' },
              {
                title: 'Import Members',
                path: '/account/members/import-members',
              },
              { title: 'Roles', path: '/account/members/roles' },
              {
                title: 'Permissions - Toggler',
                path: '/account/members/permissions-toggle',
              },
              {
                title: 'Permissions - Check',
                path: '/account/members/permissions-check',
              },
            ],
          },
          {
            title: 'Other Pages',
            children: [
              { title: 'Integrations', path: '/account/integrations' },
              { title: 'Notifications', path: '/account/notifications' },
              { title: 'API Keys', path: '/account/api-keys' },
              { title: 'Appearance', path: '/account/appearance' },
              { title: 'Invite a Friend', path: '/account/invite-a-friend' },
              { title: 'Activity', path: '/account/activity' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Network',
    children: [
      {
        title: 'General Pages',
        children: [
          { title: 'Get Started', icon: Flag, path: '/network/get-started' },
          { title: 'Colleagues', icon: Users, path: '#', disabled: true },
          { title: 'Donators', icon: Heart, path: '#', disabled: true },
          { title: 'Leads', icon: Zap, path: '#', disabled: true },
        ],
      },
      {
        title: 'Other pages',
        children: [
          {
            title: 'User Cards',
            children: [
              { title: 'Mini Cards', path: '/network/user-cards/mini-cards' },
              { title: 'Team Members', path: '/network/user-cards/team-crew' },
              { title: 'Authors', path: '/network/user-cards/author' },
              { title: 'NFT Users', path: '/network/user-cards/nft' },
              { title: 'Social Users', path: '/network/user-cards/social' },
              { title: 'Gamers', path: '#', disabled: true },
            ],
          },
          {
            title: 'User Base',
            badge: 'Datatables',
            children: [
              { title: 'Team Crew', path: '/network/user-table/team-crew' },
              { title: 'App Roster', path: '/network/user-table/app-roster' },
              {
                title: 'Market Authors',
                path: '/network/user-table/market-authors',
              },
              { title: 'SaaS Users', path: '/network/user-table/saas-users' },
              {
                title: 'Store Clients',
                path: '/network/user-table/store-clients',
              },
              { title: 'Visitors', path: '/network/user-table/visitors' },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Store - Client',
    children: [
      { title: 'Home', path: '/store-client/home' },
      {
        title: 'Search Results - Grid',
        path: '/store-client/search-results-grid',
      },
      {
        title: 'Search Results - List',
        path: '/store-client/search-results-list',
      },
      { title: 'Product Details', path: '/store-client/product-details' },
      { title: 'Wishlist', path: '/store-client/wishlist' },
      {
        title: 'Checkout',
        children: [
          {
            title: 'Order Summary',
            path: '/store-client/checkout/order-summary',
          },
          {
            title: 'Shipping Info',
            path: '/store-client/checkout/shipping-info',
          },
          {
            title: 'Payment Method',
            path: '/store-client/checkout/payment-method',
          },
          {
            title: 'Order Placed',
            path: '/store-client/checkout/order-placed',
          },
        ],
      },
      { title: 'My Orders', path: '/store-client/my-orders' },
      { title: 'Order Receipt', path: '/store-client/order-receipt' },
    ],
  },
  {
    title: 'Authentication',
    children: [
      {
        title: 'General pages',
        children: [
          {
            title: 'Classic Layout',
            children: [
              { title: 'Sign In', path: '/auth/classic/signin' },
              { title: 'Sign Up', path: '/auth/classic/signup' },
              { title: '2FA', path: '/auth/classic/2fa' },
              { title: 'Check Email', path: '/auth/classic/check-email' },
              {
                title: 'Reset Password',
                children: [
                  {
                    title: 'Enter Email',
                    path: '/auth/classic/request-reset',
                  },
                  {
                    title: 'Check Email',
                    path: '/auth/classic/reset-password/check-email',
                  },
                  {
                    title: 'Password is Changed',
                    path: '/auth/classic/reset-password/changed',
                  },
                ],
              },
            ],
          },
          {
            title: 'Branded Layout',
            children: [
              { title: 'Sign In', path: '/auth/signin' },
              { title: 'Sign Up', path: '/auth/signup' },
              { title: '2FA', path: '/auth/2fa' },
              { title: 'Check Email', path: '/auth/check-email' },
              {
                title: 'Reset Password',
                children: [
                  {
                    title: 'Enter Email',
                    path: '/auth/request-reset',
                  },
                  {
                    title: 'Check Email',
                    path: '/auth/reset-password/check-email',
                  },
                  {
                    title: 'Password is Changed',
                    path: '/auth/reset-password/changed',
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        title: 'Other Pages',
        children: [
          {
            title: 'Welcome Message',
            icon: ThumbsUp,
            path: '/auth/welcome-message',
          },
          {
            title: 'Account Deactivated',
            icon: ShieldOff,
            path: '/auth/account-deactivated',
          },
          { title: 'Error 404', icon: HelpCircle, path: '/error/404' },
          { title: 'Error 500', icon: AlertCircle, path: '/error/500' },
        ],
      },
    ],
  },
  {
    title: 'Help',
    children: [
      {
        title: 'Getting Started',
        icon: Coffee,
        path: 'https://keenthemes.com/metronic/tailwind/docs/getting-started/installation',
      },
      {
        title: 'Support Forum',
        icon: AlertCircle,
        children: [
          {
            title: 'All Questions',
            icon: FileQuestion,
            path: 'https://devs.keenthemes.com',
          },
          {
            title: 'Popular Questions',
            icon: Star,
            path: 'https://devs.keenthemes.com/popular',
          },
          {
            title: 'Ask Question',
            icon: HelpCircle,
            path: 'https://devs.keenthemes.com/question/create',
          },
        ],
      },
      {
        title: 'Licenses & FAQ',
        icon: Captions,
        path: 'https://keenthemes.com/metronic/tailwind/docs/getting-started/license',
      },
      {
        title: 'Documentation',
        icon: FileQuestion,
        path: 'https://keenthemes.com/metronic/tailwind/docs',
      },
      { separator: true },
      {
        title: 'Contact Us',
        icon: Share2,
        path: 'https://keenthemes.com/contact',
      },
    ],
  },
];

export const MENU_HELP = [
  {
    title: 'Getting Started',
    icon: Coffee,
    path: 'https://keenthemes.com/metronic/tailwind/docs/getting-started/installation',
  },
  {
    title: 'Support Forum',
    icon: AlertCircle,
    children: [
      {
        title: 'All Questions',
        icon: FileQuestion,
        path: 'https://devs.keenthemes.com',
      },
      {
        title: 'Popular Questions',
        icon: Star,
        path: 'https://devs.keenthemes.com/popular',
      },
      {
        title: 'Ask Question',
        icon: HelpCircle,
        path: 'https://devs.keenthemes.com/question/create',
      },
    ],
  },
  {
    title: 'Licenses & FAQ',
    icon: Captions,
    path: 'https://keenthemes.com/metronic/tailwind/docs/getting-started/license',
  },
  {
    title: 'Documentation',
    icon: FileQuestion,
    path: 'https://keenthemes.com/metronic/tailwind/docs',
  },
  { separator: true },
  { title: 'Contact Us', icon: Share2, path: 'https://keenthemes.com/contact' },
];

export const MENU_ROOT = [
  {
    title: 'Public Profile',
    icon: UserCircle,
    rootPath: '/public-profile/',
    path: 'public-profile/profiles/default',
    childrenIndex: 2,
  },
  {
    title: 'Account',
    icon: Settings,
    rootPath: '/account/',
    path: '/',
    childrenIndex: 3,
  },
  {
    title: 'Network',
    icon: Users,
    iconSize: 24,
    rootPath: '/network/',
    path: 'network/get-started',
    childrenIndex: 4,
  },
  {
    title: 'Store - Client',
    icon: ShoppingCart,
    rootPath: '/store-client/',
    path: 'store-client/home',
    childrenIndex: 4,
  },
  {
    title: 'Authentication',
    icon: Shield,
    rootPath: '/authentication/',
    path: 'authentication/get-started',
    childrenIndex: 5,
  },
];
