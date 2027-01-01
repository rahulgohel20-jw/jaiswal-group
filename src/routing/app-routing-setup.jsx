import { RequireAuth } from '@/auth/require-auth';
import { ErrorRouting } from '@/errors/error-routing';
import { Demo1Layout } from '@/layouts/demo1/layout';
import {
  AccountActivityPage,
  AccountAllowedIPAddressesPage,
  AccountApiKeysPage,
  AccountAppearancePage,
  AccountBackupAndRecoveryPage,
  AccountBasicPage,
  AccountCompanyProfilePage,
  AccountCurrentSessionsPage,
  AccountDeviceManagementPage,
  AccountEnterprisePage,
  AccountGetStartedPage,
  AccountHistoryPage,
  AccountImportMembersPage,
  AccountIntegrationsPage,
  AccountInviteAFriendPage,
  AccountMembersStarterPage,
  AccountNotificationsPage,
  AccountOverviewPage,
  AccountPermissionsCheckPage,
  AccountPermissionsTogglePage,
  AccountPlansPage,
  AccountPrivacySettingsPage,
  AccountRolesPage,
  AccountSecurityGetStartedPage,
  AccountSecurityLogPage,
  AccountSettingsEnterprisePage,
  AccountSettingsModalPage,
  AccountSettingsPlainPage,
  AccountSettingsSidebarPage,
  AccountTeamInfoPage,
  AccountTeamMembersPage,
  AccountTeamsPage,
  AccountTeamsStarterPage,
  AccountUserProfilePage,
} from '@/pages/account';
import {
  AuthAccountDeactivatedPage,
  AuthWelcomeMessagePage,
} from '@/pages/auth';
import { Demo1DarkSidebarPage } from '@/pages/dashboards';
import {
  NetworkAppRosterPage,
  NetworkAuthorPage,
  NetworkGetStartedPage,
  NetworkMarketAuthorsPage,
  NetworkMiniCardsPage,
  NetworkNFTPage,
  NetworkSaasUsersPage,
  NetworkSocialPage,
  NetworkStoreClientsPage,
  NetworkUserCardsTeamCrewPage,
  NetworkUserTableTeamCrewPage,
  NetworkVisitorsPage,
} from '@/pages/network';
import {
  CampaignsCardPage,
  CampaignsListPage,
  ProfileActivityPage,
  ProfileBloggerPage,
  ProfileCompanyPage,
  ProfileCreatorPage,
  ProfileCRMPage,
  ProfileDefaultPage,
  ProfileEmptyPage,
  ProfileFeedsPage,
  ProfileGamerPage,
  ProfileModalPage,
  ProfileNetworkPage,
  ProfileNFTPage,
  ProfilePlainPage,
  ProfileTeamsPage,
  ProfileWorksPage,
  ProjectColumn2Page,
  ProjectColumn3Page,
} from '@/pages/public-profile';
import { AllProductsPage, DashboardPage } from '@/pages/store-admin';
import {
  MyOrdersPage,
  OrderPlacedPage,
  OrderReceiptPage,
  OrderSummaryPage,
  PaymentMethodPage,
  ProductDetailsPage,
  SearchResultsGridPage,
  SearchResultsListPage,
  ShippingInfoPage,
  StoreClientPage,
  WishlistPage,
} from '@/pages/store-client';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import AddAssetsMaintenanceLog from '../pages/assest-management/assest-maintenance/AddAssetsMaintenanceLog';
import AssetsMaintenance from '../pages/assest-management/assest-maintenance/AssetsMaintenance';
import ExportAssetsQR from '../pages/assest-management/assest-qr/ExportAssetsQR';
import AddAsset from '../pages/assest-management/assest-registry/AddAsset';
import AssetsManagement from '../pages/assest-management/assest-registry/AssetsManagement';
import CreateAuditEvent from '../pages/assest-management/asset-audit-event/CreateAuditEvent';
import ListAssetAuditEvent from '../pages/assest-management/asset-audit-event/ListAssetAuditEvent';
import ViewAssetAuditEvent from '../pages/assest-management/asset-audit-event/ViewAssetAuditEvent';
import AssetAuditApproval from '../pages/assest-management/asset-audit-event/AssetAuditApproval';
import AssetAuditApprovalView from '../pages/assest-management/asset-audit-event/AssetAuditApprovalView';
import AssetBrandListing from '../pages/assest-management/asset-brand/AssetBrandListing';
import AssetLocation from '../pages/assest-management/asset-location/AssetLocation';
import AddAssetsDisposal from '../pages/assest-management/assets-disposal-log/AddAssetsDisposal';
import AssetsDisposalLog from '../pages/assest-management/assets-disposal-log/AssetsDisposalLog';
import AssetItemsList from '../pages/assest-management/assets-items/AssetsItemList';
import AddAssetsTransfer from '../pages/assest-management/assets-transfer/AddAssetsTranfer';
import AssetsTransferLog from '../pages/assest-management/assets-transfer/AssetsTransferLog';
import AssetsType from '../pages/assest-management/assets-type/AssetsType';
import AssetUnitList from '../pages/assest-management/assets-unit/AssetUnitList';
import AddAssignAsset from '../pages/assest-management/assign-assets/AddAssignAsset';
import AssignAssets from '../pages/assest-management/assign-assets/AssignAsset';
import AssetCategory from '../pages/assest-management/categories/AssetCategory';
import {
  JobWorkOrderList,
  CreateJobWorkOrder,
  JobWorkOrderView,
  AssetRepairHistory,
  JobWorkReports,
} from '../pages/assest-management/job-work';
import ConditionMasterModule from '../pages/assest-management/conditions/ConditionMasterModule';
import StatusMasterModule from '../pages/assest-management/status/StatusMasterModule';
import AssetSubCategory from '../pages/assest-management/sub-categories/AssetSubCategory';
import UnAssignedAssets from '../pages/assest-management/unassign-asset/UnAssignedAssets';
import ChangePasswordPage from '../pages/auth/login/ChangePasswordPage';
import ForgotPasswordPage from '../pages/auth/login/ForgotPassword';
import { GuestOnly } from '../pages/auth/login/GuestOnly';
import LoginPage from '../pages/auth/login/Login';
import ResetPasswordPage from '../pages/auth/login/ResetPassword';
import CompaniesListing from '../pages/company-registration/CompanyListing';
import CompanyRegistration from '../pages/company-registration/CompanyRegistration';
import CompanyViewDetails from '../pages/company-registration/CompanyViewDetails';
import Dashboard from '../pages/dashboards/Dashboard';
import Departmentlist from '../pages/department/Departmentlist';
import UserRights from '../pages/department/UserRights';
import EventSsoRedirect from '../pages/event/EventSsoRedirect';
import RawMaterialBatchDetails from '../pages/inventory/batch-details/RawMaterialBatchDetails';
import GeneralStockLedger from '../pages/inventory/general-stock-ledger/GeneralStockLedger';
import GeneralStockLedgerViewDetails from '../pages/inventory/general-stock-ledger/GeneralStockLedgerViewDetails';
import GenerateGRN from '../pages/inventory/generate-grn/GenerateGRN';
import GenerateGRNDetail from '../pages/inventory/generate-grn/GenerateGRNDetail';
import GRNListing from '../pages/inventory/grn-listing/GRNListing';
import CreateManualAdjustment from '../pages/inventory/manual-adjustment/CreateManualAdjustment';
import ManualAdjustmentScreenListing from '../pages/inventory/manual-adjustment/ManualAdjustmentScreenListing';
import ViewManualAdjustment from '../pages/inventory/manual-adjustment/ViewManualAdjustment';
import OpbStockCreateRequest from '../pages/inventory/opb-stock/OpbStockCreateRequest';
import OpbStockCreateRequestListing from '../pages/inventory/opb-stock/OpbStockCreateRequestListing';
import RawMaterialBarcode from '../pages/inventory/raw-material-barcode/RawMaterialBarcode';
import ReturnReplacementList from '../pages/inventory/return-replacement-listing/ReturnReplacementList';
import StockTransferApproval from '../pages/inventory/stock-transfer-approval/StockTransferApproval';
import StockTransferDiscrepancyApproval from '../pages/inventory/stock-transfer-discrepancy-approval/StockTransferDiscrepancyApproval';
import StockTransferReqReceiveList from '../pages/inventory/stock-transfer-request-listing/StockTransferReqReceiveList';
import StockTransfer from '../pages/inventory/stock-transfer/StockTransfer';
import StockTransferDetail from '../pages/inventory/stock-transfer/StockTransferDetail';
import StockTransferRequest from '../pages/inventory/stock-transfer/StockTransferRequest';
import StoreKitchenStock from '../pages/inventory/current-stock/StoreKitchenStock';
import { IssuesDashboard } from '../pages/Issues/IssuesDashboard';
import KycInformation from '../pages/kyc-info/user-kycInformation/KycInformation';
import VendorKycInfo from '../pages/kyc-info/vendor-kycInformation/VendorKycInfo';
import CityMaster from '../pages/location/city-master/CityMaster';
import StateMaster from '../pages/location/state-master/StateMaster';
import AddStock from '../pages/manage-stocks/AddStock';
import AvailableStocks from '../pages/manage-stocks/AvailableStocks';
import ClosingStock from '../pages/manage-stocks/ClosingStock';
import CaptainRecipeList from '../pages/menu-item/captain-recipe/CaptainRecipeList';
import CreateItemRecipe from '../pages/menu-item/item-recipe/CreateItemRecipe';
import ItemRecipeList from '../pages/menu-item/item-recipe/ItemRecipeList';
import ViewItemRecipe from '../pages/menu-item/item-recipe/ViewItemRecipe';
import KitchenCaptainRecipeList from '../pages/menu-item/kitchen-captain-recipe/KitchenCaptainRecipeList';
import CreateKitchenMenuItem from '../pages/menu-item/kitchen-create-menuitem/CreateKitchenMenuItem';
import KitchenMenuItemListing from '../pages/menu-item/kitchen-create-menuitem/KitchenMenuItemListing';
import KitchenMenuCategory from '../pages/menu-item/kitchen-menu-category/KitchenMenuCategory';
import MenuSubCategory from '../pages/menu-item/menu-subcategory/MenuSubCategory';
import CreateMenuItemConsumption from '../pages/menu-item/menuitem-consumption/CreateMenuItemConsumption';
import MenuItemConsumption from '../pages/menu-item/menuitem-consumption/MenuItemConsumption';
import UserProfile from '../pages/my-profile/UserProfile';
import MenuPlanApproval from '../pages/production/approve-menuplan/MenuPlanApproval';
import MenuPlanApprovalReview from '../pages/production/approve-menuplan/MenuPlanApprovalReview';
import CreateMenuPlanning from '../pages/production/menu-planning/CreateMenuPlanning';
import MenuPlanDetails from '../pages/production/menu-planning/MealPlanDetails';
import MenuPlanListing from '../pages/production/menu-planning/MenuPlanningListing';
import MenuRecipeCosting from '../pages/production/menu-planning/MenuRecipeCosting';
import StoreIndent from '../pages/production/store-indent/StoreIndent';
import StoreIndentList from '../pages/production/store-indent/StoreIndentList';
import DayWiseProductionPlan from '../pages/production/day-wise-plan/DayWiseProductionPlan';
import ProductionPlanListing from '../pages/production/plans/ProductionPlanListing';
import CreateProductionPlan from '../pages/production/plans/CreateProductionPlan';
import ProductionPlanDetails from '../pages/production/plans/ProductionPlanDetails';
import RecipeAllocation from '../pages/production/plans/RecipeAllocation';
import MaterialSourcing from '../pages/production/plans/MaterialSourcing';
import StoreIssueRegister from '../pages/production/store-issue/StoreIssueRegister';
import StoreIssueConfirmation from '../pages/production/store-issue/StoreIssueConfirmation';
import ProductionExecution from '../pages/production/execution/ProductionExecution';
import ProductionExecutionListing from '../pages/production/execution/ProductionExecutionListing';
import PreparationWasteEntry from '../pages/production/prep-waste/PreparationWasteEntry';
import PreparationWasteListing from '../pages/production/prep-waste/PreparationWasteListing';
import PreparationWasteView from '../pages/production/prep-waste/PreparationWasteView';
import FoodTransferListing from '../pages/production/transfers/FoodTransferListing';
import FoodTransferTracker from '../pages/production/transfers/FoodTransferTracker';
import ShiftClosingList from '../pages/production/shift-closing/ShiftClosingList';
import ShiftClosingForm from '../pages/production/shift-closing/ShiftClosingForm';
import ShiftClosingView from '../pages/production/shift-closing/ShiftClosingView';
import LeftoverFoodTransfer from '../pages/production/leftover-transfer/LeftoverFoodTransfer';
import ProductionCosting from '../pages/production/costing/ProductionCosting';
import RmcCosting from '../pages/production/rmc-costing/RmcCosting';
import PlateWasteRegister from '../pages/production/plate-waste/PlateWasteRegister';
import PlateWasteRecording from '../pages/production/plate-waste/PlateWasteRecording';
import PlateWasteView from '../pages/production/plate-waste/PlateWasteView';
import TaskViewDashboard from '../pages/Projectscreen/TaskViewDashboard/TaskViewDashboard';
import PurchaseOrderApproved from '../pages/purchase-approved-order/PurchaseOrderApproved';
import DebitCreditEligibleInvoices from '../pages/purchase-credit-debite-note/DebitCreditEligibleInvoices';
import DebitCreditNoteCreate from '../pages/purchase-credit-debite-note/DebitCreditNoteCreate';
import DebitCreditNoteDetails from '../pages/purchase-credit-debite-note/DebitCreditNoteDetails';
import DebitCreditNoteListing from '../pages/purchase-credit-debite-note/DebitCreditNoteListing';
import {
  CreateManualPurchase,
  ManualPurchaseView,
} from '../pages/manual-purchase';
import ApproveInvoice from '../pages/purchase-invoice/ApproveInvoice';
import GenerateGrnInvoice from '../pages/purchase-invoice/GenerateGrnInvoice';
import PurchaseInvoice from '../pages/purchase-invoice/PurchaseInvoice';
import PurchaseInvoiceDetailsModal from '../pages/purchase-invoice/PurchaseInvoiceDetailsModal';
import PurchaseInvoiceListing from '../pages/purchase-invoice/PurchaseInvoiceListing';
import CreatePurchaseOrder from '../pages/purchase-order-requests/CreatePurchaseOrder';
import PurchaseOrderDetail from '../pages/purchase-order-requests/PurchaseOrderDetail';
import PurchaseOrderRequest from '../pages/purchase-order-requests/PurchaseOrderRequest';
import PurchaseReports from '../pages/purchase-reports/PurchaseReports';
import AssetReports from '../pages/assest-management/asset-reports/AssetReports';
import AddPurchaseOrder from '../pages/purchase-order/AddPurchaseOrder';
import AddPurchaseRequisition from '../pages/purchase-requisition/AddPurchaseRequisition';
import PurchaseRequisitionApproval from '../pages/purchase-requisition/PurchaseRequisitionApproval';
import PurchaseRequisitionApprovalDetail from '../pages/purchase-requisition/PurchaseRequisitionApprovalDetail';
import PurchaseRequisitionList from '../pages/purchase-requisition/PurchaseRequisitionList';
import PurchaseRequisitionView from '../pages/purchase-requisition/PurchaseRequisitionView';
import AddPurchaseReturn from '../pages/purchase-return-list/AddPurchaseReturn';
import BrandUnitMapping from '../pages/raw-material/brand-unit-mapping/BrandUnitMapping';
import BrandRestriction from '../pages/brand-restriction/BrandRestriction';
import RowCategoryBrandMapping from '../pages/raw-material/category-brand-mapping/RowCategoryBrandMapping';
import RowMaterialBrandMaster from '../pages/raw-material/raw-material-brand-master/RowMaterialBrandMaster';
import AddRawMaterialItemModal from '../pages/raw-material/raw-material-item-master/AddRawMaterialItemModal';
import RowMaterialItemMaster from '../pages/raw-material/raw-material-item-master/RowMaterialItemMaster';
import ViewRawMaterialItem from '../pages/raw-material/raw-material-item-master/ViewRawMaterialItem';
import VendorPriceApproval from '../pages/raw-material/raw-material-item-vendor-price/VendorPriceApproval';
import VendorPriceAssociation from '../pages/raw-material/raw-material-item-vendor-price/VendorPriceAssociation';
import RawMaterialSubCategory from '../pages/raw-material/raw-material-subcategory/RawMaterialSubCategory';
import RawMaterialTypeListing from '../pages/raw-material/raw-material-type/RawMaterialTypeListing';
import RawMaterialUnit from '../pages/raw-material/raw-material-unit-master/RawMaterialUnit';
import RowMaterialCategories from '../pages/raw-material/row-material-categories/RowMaterialCategories';
import AssignBrandsToRawMaterials from '../pages/raw-material/raw-material-brand-mapping/AssignBrandsToRawMaterials';
import Setting from '../pages/settings/Settings';
import PurchaseListing from '../pages/stock-purchase/PurchaseListing';
import AddSubLocation from '../pages/sub-location/AddSubLocation';
import SubLocationDetails from '../pages/sub-location/SubLocationDetails';
import SubLocationListing from '../pages/sub-location/SubLocationListing';
import AddSubUnit from '../pages/sub-unit/AddSubunit';
import SubUnitDetails from '../pages/sub-unit/Subunitdetails';
import SubUnitListing from '../pages/sub-unit/SubUnitListing';
import AddUnit from '../pages/units/AddUnit';
import UnitListing from '../pages/units/UnitListing';
import UnitViewDetails from '../pages/units/UnitViewDetails';
import ModuleMaster from '../pages/user-rights/module/ModuleMaster';
import PageMaster from '../pages/user-rights/pages/PageMaster';
import RoleMaster from '../pages/user-rights/roles/RoleMaster';
import UserManagementList from '../pages/user/UserManagementList';
import UserRegistration from '../pages/user/UserRegistration';
import UserViewDetails from '../pages/user/UserViewDetails';
import { AddUser } from '../pages/UserManagement/AddUser';
import { UserManagement } from '../pages/UserManagement/UserManagement';
import UserVendorSelectionPage from '../pages/userVendorSelection/UserVendorSelectionPage';
import VendorUnitMapping from '../pages/vendor-unit-mapping/VendorUnitMapping';
import AddVendor from '../pages/vendors/AddVendor';
import DeducteeTypeMaster from '../pages/vendors/DeducteeTypeMaster';
import VendorApproval from '../pages/vendors/VendorApproval';
import VendorListing from '../pages/vendors/VendorListing';
import VendorViewDetails from '../pages/vendors/VendorViewDetails';
import ProposalListing from '../pages/proposal/ProposalListing';
import ProposalApproval from '../pages/proposal/ProposalApproval';
import ProposalView from '../pages/proposal/ProposalView';
import CreateProposal from '../pages/proposal/create-proposal/CreateProposal';
import MealTypeListing from '../pages/production/meal-type-master/MealTypeListing';
// import MealSlotListing from '../pages/proposal/meal-slot-master/MealSlotListing';
import MealStructureListing from '../pages/production/meal-structure-master/MealStructureListing';
import AddMealStructure from '../pages/production/meal-structure-master/AddMealStructure';
import ManPowerListing from '../pages/proposal/manpower-master/ManPowerListing';
import CostTypeListing from '../pages/proposal/costtype-master/CostTypeListing';
import ProposalTypeListing from '../pages/proposal/proposal-type-master/ProposalTypeListing';
import TermsConditionsListing from '../pages/terms-conditions-master/TermsConditionsListing';

function LegacyMealStructureEditRedirect() {
  const { id } = useParams();
  return <Navigate to={`/production/meal-structure/edit-meal-structure/${id}`} replace />;
}

export function AppRoutingSetup() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="/" element={<LoginPage />} />
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
      </Route>

      <Route path="error/*" element={<ErrorRouting />} />
      {/* <Route path="auth/*" element={<AuthRouting />} />  — remove or keep only for /auth/callback etc, no longer needed for signin */}

      <Route element={<RequireAuth />}>
        <Route element={<Demo1Layout />}>
          <Route path="/change-password" element={<ChangePasswordPage />} />
          {/* <Route path="/dashboard" element={<Dashboard />} /> */}
          <Route path="/dark-sidebar" element={<Demo1DarkSidebarPage />} />
          <Route path="/my-profile" element={<UserProfile />} />

          {/* Event Module SSO Routes */}
          <Route
            path="/events"
            element={<EventSsoRedirect defaultPath="/events/calendar" />}
          />
          <Route
            path="/events/add"
            element={<EventSsoRedirect defaultPath="/events/add" />}
          />
          <Route
            path="/events/calendar"
            element={<EventSsoRedirect defaultPath="/events/calendar" />}
          />
          <Route
            path="/events/types"
            element={<EventSsoRedirect defaultPath="/events/types" />}
          />
          <Route
            path="/events/inquiries"
            element={<EventSsoRedirect defaultPath="/events/inquiries" />}
          />
          <Route path="/events/*" element={<EventSsoRedirect />} />

          <Route path="/companies" element={<CompaniesListing />} />

          <Route
            path="/companies/registration"
            element={<CompanyRegistration />}
          />
          <Route
            path="/companies/update-company"
            element={<CompanyRegistration />}
          />
          <Route
            path="/companies/company-details"
            element={<CompanyViewDetails />}
          />

          <Route path="/units" element={<UnitListing />} />
          <Route path="/units/add-unit" element={<AddUnit />} />
          <Route path="/units/update-unit" element={<AddUnit />} />
          <Route path="/units/view-unit" element={<UnitViewDetails />} />

          <Route path="/sub-units" element={<SubUnitListing />} />
          <Route path="/sub-units/add" element={<AddSubUnit />} />
          <Route path="/sub-units/update-sub-unit" element={<AddSubUnit />} />
          <Route
            path="/sub-units/sub-unit-details"
            element={<SubUnitDetails />}
          />

          <Route path="/sub-locations" element={<SubLocationListing />} />
          <Route path="/sub-locations/add" element={<AddSubLocation />} />
          <Route
            path="/sub-locations/update-sub-location"
            element={<AddSubLocation />}
          />
          <Route path="/sub-locations/edit/:id" element={<AddSubLocation />} />
          <Route
            path="/sub-locations/sub-location-details"
            element={<SubLocationDetails />}
          />
          <Route
            path="/sub-locations/view/:id"
            element={<SubLocationDetails />}
          />

          <Route path="/assets/assets-items" element={<AssetItemsList />} />

          <Route path="/assets/asset-unit" element={<AssetUnitList />} />

          <Route path="/vendors" element={<VendorListing />} />
          <Route path="/vendors/vendor-approval" element={<VendorApproval />} />
          <Route path="/vendors/add-vendor" element={<AddVendor />} />
          <Route path="/vendors/view-vendor" element={<VendorViewDetails />} />

          <Route path="/vendors/update-vendor" element={<AddVendor />} />
          <Route
            path="/vendors/deductee-type"
            element={<DeducteeTypeMaster />}
          />
          <Route
            path="/user-vendor-selection"
            element={<UserVendorSelectionPage />}
          />

          <Route path="/users" element={<UserManagementList />} />
          <Route path="/users/add-user" element={<UserRegistration />} />
          <Route path="/users/update-user" element={<UserRegistration />} />
          <Route path="/users/view-user" element={<UserViewDetails />} />

          <Route path="/vendor-unit-mapping" element={<VendorUnitMapping />} />

          <Route path="/department" element={<Departmentlist />} />
          <Route
            path="/departments"
            element={<Navigate to="/department" replace />}
          />
          <Route path="/user-rights" element={<UserRights />} />

          <Route path="/assets/all-assets" element={<AssetsManagement />} />
          <Route path="/assets/add-asset" element={<AddAsset />} />
          <Route path="/assets/edit-asset/:id" element={<AddAsset />} />
          <Route path="/assets/job-work-orders" element={<JobWorkOrderList />} />
          <Route path="/assets/job-work-orders/create" element={<CreateJobWorkOrder />} />
          <Route path="/assets/job-work-orders/edit/:id" element={<CreateJobWorkOrder />} />
          <Route path="/assets/job-work-orders/view/:id" element={<JobWorkOrderView />} />
          <Route path="/assets/repair-history" element={<AssetRepairHistory />} />
          <Route path="/purchase/job-work-reports" element={<JobWorkReports />} />
          <Route path="/purchase/reports" element={<PurchaseReports />} />

          <Route path="/assigned-assets" element={<AssignAssets />} />
          <Route path="/assets/assign-asset" element={<AddAssignAsset />} />

          <Route
            path="/assets/assign-asset/edit/:id"
            element={<AddAssignAsset />}
          />

          <Route path="/assets/categories" element={<AssetCategory />} />
          <Route path="/assets/sub-categories" element={<AssetSubCategory />} />

          <Route path="/assigned-assests" element={<AssignAssets />} />
          <Route path="/assets/asset-type" element={<AssetsType />} />

          <Route path="/assets/asset-brand" element={<AssetBrandListing />} />

          <Route
            path="/assets/conditions"
            element={<ConditionMasterModule />}
          />
          <Route path="/assets/status" element={<StatusMasterModule />} />

          <Route
            path="/assets/asset-maintenance"
            element={<AssetsMaintenance />}
          />
          <Route
            path="/assets/add-maintenance-log"
            element={<AddAssetsMaintenanceLog />}
          />
          <Route
            path="/assets/edit-maintenance-log/:id"
            element={<AddAssetsMaintenanceLog />}
          />
          <Route path="/material/types" element={<RawMaterialTypeListing />} />
          <Route
            path="/material/categories"
            element={<RowMaterialCategories />}
          />
          <Route
            path="/material/sub-categories"
            element={<RawMaterialSubCategory />}
          />
          <Route path="/material/items" element={<RowMaterialItemMaster />} />
          <Route
            path="/material/vendor-price-approval"
            element={<VendorPriceApproval />}
          />
          <Route
            path="/material/vendor-price-association"
            element={<VendorPriceAssociation />}
          />
          <Route
            path="/material/vendor-price-association/approve/:id"
            element={<VendorPriceAssociation />}
          />
          <Route
            path="/material/vendor-price-association/view/:id"
            element={<VendorPriceAssociation />}
          />
          <Route
            path="/material/items/add"
            element={<AddRawMaterialItemModal />}
          />
          <Route
            path="/material/items/approve/:id"
            element={<AddRawMaterialItemModal />}
          />
          <Route
            path="/material/items/edit/:id"
            element={<AddRawMaterialItemModal />}
          />
          <Route
            path="/material/items/view/:id"
            element={<ViewRawMaterialItem />}
          />
          <Route path="/material/unit-master" element={<RawMaterialUnit />} />
          <Route
            path="/material/brand-master"
            element={<RowMaterialBrandMaster />}
          />
          <Route
            path="/material/category-brand-mapping"
            element={<RowCategoryBrandMapping />}
          />
          <Route
            path="/material/raw-material-brand-mapping"
            element={<AssignBrandsToRawMaterials />}
          />
          <Route
            path="/material/brand-unit-mapping"
            element={<BrandUnitMapping />}
          />
          <Route
            path="/brand-restriction"
            element={<BrandRestriction />}
          />
          <Route
            path="/assets/asset-transfer-log"
            element={<AssetsTransferLog />}
          />
          <Route
            path="/assets/asset-transfer"
            element={<AddAssetsTransfer />}
          />

          <Route
            path="/assets/asset-disposal"
            element={<AssetsDisposalLog />}
          />
          <Route path="/assets/add-disposal" element={<AddAssetsDisposal />} />
          <Route
            path="/assets/edit-disposal/:id"
            element={<AddAssetsDisposal />}
          />

          <Route path="/assets/export-assets-qr" element={<ExportAssetsQR />} />
          <Route path="/assets/asset-location" element={<AssetLocation />} />
          <Route path="/unassigned-assets" element={<UnAssignedAssets />} />
          <Route path="/assets/asset-audit-event" element={<ListAssetAuditEvent />} />
          <Route path="/assets/asset-audit-event/create" element={<CreateAuditEvent />} />
          <Route path="/assets/asset-audit-event/create/:id" element={<CreateAuditEvent />} />
          <Route path="/assets/asset-audit-event/view/:id" element={<ViewAssetAuditEvent />} />
          <Route path="/assets/asset-audit-approval" element={<AssetAuditApproval />} />
          <Route path="/assets/asset-audit-approval/view/:id" element={<AssetAuditApprovalView />} />
          <Route path="/assets/reports" element={<AssetReports />} />

          <Route path="/location/state" element={<StateMaster />} />
          <Route path="/location/city" element={<CityMaster />} />

          <Route path="/roles" element={<RoleMaster />} />
          <Route path="/pages" element={<PageMaster />} />
          <Route path="/module-rights" element={<ModuleMaster />} />
          <Route path="/terms-conditions-master" element={<TermsConditionsListing />} />

          <Route path="/material/types" element={<RawMaterialTypeListing />} />
          <Route
            path="/material/categories"
            element={<RowMaterialCategories />}
          />
          <Route path="/material/items" element={<RowMaterialItemMaster />} />
          <Route path="/material/unit-master" element={<RawMaterialUnit />} />

          <Route
            path="/menu-item/categories"
            element={<KitchenMenuCategory />}
          />
          {/* <Route path="/menu-item/categories" element={<MenuCategory />} /> */}
          <Route path="/menu-item/sub-category" element={<MenuSubCategory />} />
          {/* <Route path="/menu-item/menu-items" element={<MenuItemsListing />} />
          <Route
            path="/menu-item/add-menu-items"
            element={<CreateMenuItem />}
          />
          <Route
            path="/menu-item/edit-menu-item/:id"
            element={<CreateMenuItem />}
          /> */}
          <Route
            path="/menu-item/menu-items"
            element={<KitchenMenuItemListing />}
          />
          <Route
            path="/menu-item/add-menu-items"
            element={<CreateKitchenMenuItem />}
          />
          <Route
            path="/menu-item/edit-menu-item/:id"
            element={<CreateKitchenMenuItem />}
          />
          <Route path="/menu-item/consumption" element={<MenuItemConsumption />} />
          <Route path="/menu-item/consumption/create" element={<CreateMenuItemConsumption />} />
          <Route path="/menu-item/consumption/edit/:id" element={<CreateMenuItemConsumption />} />
          <Route path="/menu-item/recipe" element={<ItemRecipeList />} />
          <Route path="/menu-item/create-recipe" element={<CreateItemRecipe />} />
          <Route path="/menu-item/view-recipe/:id" element={<ViewItemRecipe />} />
          <Route path="/menu-item/update-recipe/:id" element={<CreateItemRecipe />} />

          <Route path="/production/meal-type-master" element={<MealTypeListing />} />
          <Route path="/production/meal-structure-master" element={<MealStructureListing />} />
          <Route path="/production/meal-structure/add-meal-structure" element={<AddMealStructure />} />
          <Route path="/production/meal-structure/edit-meal-structure/:id" element={<AddMealStructure />} />

          <Route
            path="/production/menu-planning"
            element={<MenuPlanListing />}
          />
          <Route
            path="/production/menu-planning/create"
            element={<CreateMenuPlanning />}
          />
          <Route
            path="/production/menu-planning/costing"
            element={<MenuRecipeCosting />}
          />

          <Route
            path="/production/approve-menu-plan"
            element={<MenuPlanApproval />}
          />
          <Route
            path="/production/approve-menu-plan/review"
            element={<MenuPlanApprovalReview />}
          />
          <Route
            path="/production/approve-menu-plan/:id"
            element={<MenuPlanApprovalReview />}
          />
          <Route
            path="/production/store-indent"
            element={<StoreIndentList />}
          />
          <Route
            path="/production/store-indent/generate"
            element={<StoreIndent />}
          />
          <Route
            path="/production/store-indent/generate/:planId"
            element={<StoreIndent />}
          />
          <Route
            path="/production/day-wise-production-plan"
            element={<DayWiseProductionPlan />}
          />
          <Route
            path="/production/menu-planning/details/:id"
            element={<MenuPlanDetails />}
          />

          {/* Production Module Screens (UI Only) */}
          <Route path="/production/plans" element={<ProductionPlanListing />} />
          <Route path="/production/plans/create" element={<CreateProductionPlan />} />
          <Route path="/production/plans/edit/:planId" element={<CreateProductionPlan />} />
          <Route path="/production/plans/view/:planId" element={<ProductionPlanDetails />} />
          <Route path="/production/plans/:planId/allocation" element={<RecipeAllocation />} />
          <Route path="/production/plans/:planId/sourcing" element={<MaterialSourcing />} />
          <Route path="/production/store-issues" element={<StoreIssueRegister />} />
          <Route path="/production/plans/:planId/store-issue" element={<StoreIssueConfirmation />} />
          <Route path="/production/execution" element={<ProductionExecutionListing />} />
          <Route path="/production/execution/:productionPlanId" element={<ProductionExecution />} />
          <Route path="/production/plans/:planId/execution" element={<ProductionExecution />} />
          <Route path="/production/prep-waste" element={<PreparationWasteListing />} />
          <Route path="/production/prep-waste/create" element={<PreparationWasteEntry />} />
          <Route path="/production/prep-waste/view" element={<PreparationWasteView />} />
          <Route path="/production/plans/:planId/prep-waste" element={<PreparationWasteEntry />} />
          <Route path="/production/plans/:planId/prep-waste/view" element={<PreparationWasteView />} />
          <Route path="/production/transfers" element={<FoodTransferListing />} />
          <Route path="/production/transfers/:stockTransferId" element={<FoodTransferTracker />} />
          <Route path="/production/shift-closing" element={<ShiftClosingList />} />
          <Route path="/production/shift-closing/entry" element={<ShiftClosingForm />} />
          <Route path="/production/shift-closing/view" element={<ShiftClosingView />} />
          <Route path="/production/leftover-transfer" element={<LeftoverFoodTransfer />} />
          <Route path="/production/costing" element={<ProductionCosting />} />
          <Route path="/production/plans/:planId/costing" element={<ProductionCosting />} />
          <Route path="/production/rmc-costing" element={<RmcCosting />} />
          <Route path="/production/plans/:planId/rmc-costing" element={<RmcCosting />} />
          <Route path="/production/plate-waste" element={<PlateWasteRegister />} />
          <Route path="/production/plate-waste/create" element={<PlateWasteRecording />} />
          <Route path="/production/plate-waste/view" element={<PlateWasteView />} />

          <Route
            path="/menu-item/captain-recipe"
            element={<KitchenCaptainRecipeList />}
          />
          {/* <Route path="/menu-item/captain-recipe" element={<CaptainRecipeList />} /> */}
          <Route
            path="/purchase-requisition/list"
            element={<PurchaseRequisitionList />}
          />
          <Route
            path="/purchase-requisition/add"
            element={<AddPurchaseRequisition />}
          />
          <Route
            path="/purchase-requisition/edit/:id"
            element={<AddPurchaseRequisition />}
          />
          <Route
            path="/approve-purchase-requisition/approve/:id"
            element={<PurchaseRequisitionApprovalDetail mode="approve" />}
          />
          <Route
            path="/approve-purchase-requisition/reject/:id"
            element={<PurchaseRequisitionApprovalDetail mode="reject" />}
          />

          <Route
            path="/purchase-requisition/view/:id"
            element={<PurchaseRequisitionView />}
          />
          <Route
            path="/approve-purchase-requisition/list"
            element={<PurchaseRequisitionApproval />}
          />
          <Route
            path="/purchase/stock-purchase"
            element={<PurchaseListing />}
          />
          <Route
            path="/purchase/purchase-order"
            element={<AddPurchaseOrder />}
          />
          <Route
            path="/purchase/edit-purchase-order/:id"
            element={<CreatePurchaseOrder />}
          />

          <Route
            path="/purchase/purchase-order-detail/:id"
            element={<PurchaseOrderDetail />}
          />

          <Route
            path="/purchase-order-request/purchase"
            element={<PurchaseOrderRequest />}
          />
          <Route
            path="/purchase/create-purchase-order-requests"
            element={<CreatePurchaseOrder />}
          />
          <Route
            path="/purchase/approved-order"
            element={<PurchaseOrderApproved />}
          />
          {/* 
          <Route
            path="/purchase/purchase-return"
            element={<PurchaseReturnList />}
          /> */}
          <Route
            path="/purchase/add-purchase-return"
            element={<AddPurchaseReturn />}
          />
          <Route path="/proposal" element={<ProposalListing />} />
          <Route path="/proposals" element={<ProposalListing />} />
          <Route path="/proposal/view/:id" element={<ProposalView />} />
          <Route path="/proposals/:id" element={<ProposalView />} />
          <Route path="/proposals/view/:id" element={<ProposalView />} />
          <Route path="/proposals-approval" element={<ProposalApproval />} />
          <Route path="/proposal/approval" element={<ProposalApproval />} />
          <Route path="/proposals/approval" element={<ProposalApproval />} />
          <Route path="/proposal/proposal" element={<Navigate to="/proposal" replace />} />
          <Route path="/proposal/create" element={<CreateProposal />} />
          <Route path="/proposals/create" element={<CreateProposal />} />
          <Route path="/proposal/edit/:id" element={<CreateProposal />} />
          <Route path="/proposals/:id/edit" element={<CreateProposal />} />
          <Route path="/proposal/meal-type-master" element={<Navigate to="/production/meal-type-master" replace />} />
          {/* <Route path="/proposal/meal-slot-master" element={<MealSlotListing />} /> */}
          <Route path="/proposal/meal-structure-master" element={<Navigate to="/production/meal-structure-master" replace />} />
          <Route path="/proposal/meal-structure/add-meal-structure" element={<Navigate to="/production/meal-structure/add-meal-structure" replace />} />
          <Route path="/proposal/meal-structure/edit-meal-structure/:id" element={<LegacyMealStructureEditRedirect />} />
          <Route path="/proposal/man-power-master" element={<ManPowerListing />} />
          <Route path="/proposal/cost-type-master" element={<CostTypeListing />} />
          <Route path="/proposal/segment-master" element={<ProposalTypeListing />} />
          <Route path="/proposal/proposal-type-master" element={<ProposalTypeListing />} />
          <Route path="/proposal/proposal-type" element={<ProposalTypeListing />} />

          <Route path='/purchase/purchase-invoice' element={<PurchaseInvoice />} />
          <Route path='/purchase/purchase-invoice/generate-grn-invoice' element={<GenerateGrnInvoice />} />
          <Route path='/purchase/purchase-invoice/generate-grn/:id' element={<GenerateGrnInvoice />} />
          <Route path='/purchase/invoice-listing' element={<PurchaseInvoiceListing />} />
          {/* <Route path='/purchase-invoice/grn-approval/:id' element={<ApproveInvoice/>}/> */}
          <Route
            path="/purchase/purchase-invoice-details/:id"
            element={<PurchaseInvoiceDetailsModal />}
          />

          {/* <Route path="/purchase/debit-credit-notes" element={<DebitCreditNoteListing />} />
          <Route path="/purchase/create-selection" element={<DebitCreditEligibleInvoices />} />
          <Route path="/purchase/debit-credit-notes/create" element={<DebitCreditNoteCreate />} />
          <Route path="/purchase/debit-credit-notes/details/:id" element={<DebitCreditNoteDetails />} />
          <Route path="/purchase/debit-credit-notes/edit/:id" element={<DebitCreditNoteCreate />} /> */}
          <Route
            path="/purchase/debit-credit-notes"
            element={<DebitCreditNoteListing />}
          />
          <Route
            path="/purchase/create-selection"
            element={<DebitCreditEligibleInvoices />}
          />
          <Route
            path="/purchase/debit-credit-notes/create"
            element={<DebitCreditNoteCreate />}
          />
          <Route
            path="/purchase/debit-credit-notes/details/:id"
            element={<DebitCreditNoteDetails />}
          />
          <Route
            path="/purchase/debit-credit-notes/edit/:id"
            element={<DebitCreditNoteCreate />}
          />

          <Route
            path="/purchase/manual-purchase"
            element={<Navigate to="/purchase-order-request/purchase" replace />}
          />
          <Route
            path="/purchase/manual-purchase/create"
            element={<CreateManualPurchase />}
          />
          <Route
            path="/purchase/manual-purchase/edit/:id"
            element={<CreateManualPurchase />}
          />
          <Route
            path="/purchase/manual-purchase/view/:id"
            element={<ManualPurchaseView />}
          />

          <Route path="/inventory/generate-grn" element={<GenerateGRN />} />
          <Route
            path="/inventory/generate-grn/generate"
            element={<GenerateGRNDetail />}
          />
          <Route
            path="/inventory/generate-grn/generate/:id"
            element={<GenerateGRNDetail />}
          />
          <Route path="/inventory/grn-listing" element={<GRNListing />} />
          <Route
            path="/inventory/return-replacement"
            element={<ReturnReplacementList />}
          />

          <Route path='/inventory/stock-transfer' element={<StockTransfer />} />
          <Route path='/inventory/stock-transfer-detail/:id' element={<StockTransferDetail />} />
          <Route path='/inventory/stock-transfer-request' element={<StockTransferRequest />} />
          <Route path='/inventory/str-approval' element={<StockTransferApproval />} />
          <Route path='/inventory/str-approval/dispatch' element={<StockTransferRequest />} />
          <Route path='/inventory/stock-transfer-approval' element={<StockTransferApproval />} />
          <Route path='/inventory/stock-transfer-approval/dispatch' element={<StockTransferRequest />} />
          <Route path='/inventory/str-discrepancy-approval' element={<StockTransferDiscrepancyApproval />} />
          <Route path='/inventory/stock-transfer-discrepancy-approval' element={<StockTransferDiscrepancyApproval />} />
          <Route path='/inventory/transfer-receive-requests' element={<StockTransferReqReceiveList />} />
          <Route path='/inventory/stock-transfer-request-receive' element={<StockTransferReqReceiveList />} />

          <Route
            path="/inventory/opb-stock-create-request-list"
            element={<OpbStockCreateRequestListing />}
          />
          <Route
            path="/inventory/opb-stock-create-request"
            element={<OpbStockCreateRequest />}
          />

          <Route path='/inventory/manual-adjustment-listing' element={<ManualAdjustmentScreenListing />} />
          <Route path='/inventory/manual-adjustment/create' element={<CreateManualAdjustment />} />
          <Route path='/inventory/manual-adjustment/view/:id' element={<ViewManualAdjustment />} />
          <Route path='/inventory/manual-adjustment-detail/:id' element={<ViewManualAdjustment />} />
          <Route path='/inventory/general-stock-ledger' element={<GeneralStockLedger />} />
          <Route path='/inventory/general-stock-ledger/view/:id' element={<GeneralStockLedgerViewDetails />} />
          <Route path='/inventory/general-stock-ledger/view' element={<GeneralStockLedgerViewDetails />} />
          <Route path='/inventory/current-stock' element={<StoreKitchenStock />} />

          <Route
            path="/inventory/raw-material-barcode"
            element={<RawMaterialBarcode />}
          />
          <Route
            path="/inventory/raw-material-batch-details"
            element={<RawMaterialBatchDetails />}
          />

          <Route
            path="/stocks/available-stocks"
            element={<AvailableStocks />}
          />
          <Route path="/stocks/closing-stock" element={<ClosingStock />} />
          <Route path="/stocks/add-stock" element={<AddStock />} />
          <Route
            path="/projectdashboard/taskview"
            element={<TaskViewDashboard />}
          />
          <Route path="/user-management" element={<UserManagement />} />
          <Route path="/user-management/adduser" element={<AddUser />} />

          <Route path="/issues-dashbiard" element={<IssuesDashboard />} />

          <Route path="/user/kyc-information" element={<KycInformation />} />
          <Route path="/vendor/kyc-information" element={<VendorKycInfo />} />

          <Route path="/settings" element={<Setting />} />

          <Route
            path="/public-profile/profiles/default/"
            element={<ProfileDefaultPage />}
          />

          <Route
            path="/public-profile/profiles/creator"
            element={<ProfileCreatorPage />}
          />

          <Route
            path="/public-profile/profiles/company"
            element={<ProfileCompanyPage />}
          />

          <Route
            path="/public-profile/profiles/nft"
            element={<ProfileNFTPage />}
          />

          <Route
            path="/public-profile/profiles/blogger"
            element={<ProfileBloggerPage />}
          />

          <Route
            path="/public-profile/profiles/crm"
            element={<ProfileCRMPage />}
          />

          <Route
            path="/public-profile/profiles/gamer"
            element={<ProfileGamerPage />}
          />

          <Route
            path="/public-profile/profiles/feeds"
            element={<ProfileFeedsPage />}
          />

          <Route
            path="/public-profile/profiles/plain"
            element={<ProfilePlainPage />}
          />

          <Route
            path="/public-profile/profiles/modal"
            element={<ProfileModalPage />}
          />

          <Route
            path="/public-profile/projects/3-columns"
            element={<ProjectColumn3Page />}
          />

          <Route
            path="/public-profile/projects/2-columns"
            element={<ProjectColumn2Page />}
          />

          <Route path="/public-profile/works" element={<ProfileWorksPage />} />
          <Route path="/public-profile/teams" element={<ProfileTeamsPage />} />
          <Route
            path="/public-profile/networkP"
            element={<ProfileNetworkPage />}
          />

          <Route
            path="/public-profile/activity"
            element={<ProfileActivityPage />}
          />

          <Route
            path="/public-profile/campaigns/card"
            element={<CampaignsCardPage />}
          />

          <Route
            path="/public-profile/campaigns/list"
            element={<CampaignsListPage />}
          />

          <Route path="/public-profile/empty" element={<ProfileEmptyPage />} />
          <Route
            path="/account/home/get-started"
            element={<AccountGetStartedPage />}
          />

          <Route
            path="/account/home/user-profile"
            element={<AccountUserProfilePage />}
          />

          <Route
            path="/account/home/company-profile"
            element={<AccountCompanyProfilePage />}
          />

          <Route
            path="/account/home/settings-sidebar"
            element={<AccountSettingsSidebarPage />}
          />

          <Route
            path="/account/home/settings-enterprise"
            element={<AccountSettingsEnterprisePage />}
          />

          <Route
            path="/account/home/settings-plain"
            element={<AccountSettingsPlainPage />}
          />

          <Route
            path="/account/home/settings-modal"
            element={<AccountSettingsModalPage />}
          />

          <Route path="/account/billing/basic" element={<AccountBasicPage />} />
          <Route
            path="/account/billing/enterprise"
            element={<AccountEnterprisePage />}
          />

          <Route path="/account/billing/plans" element={<AccountPlansPage />} />
          <Route
            path="/account/billing/history"
            element={<AccountHistoryPage />}
          />

          <Route
            path="/account/security/get-started"
            element={<AccountSecurityGetStartedPage />}
          />

          <Route
            path="/account/security/overview"
            element={<AccountOverviewPage />}
          />

          <Route
            path="/account/security/allowed-ip-addresses"
            element={<AccountAllowedIPAddressesPage />}
          />

          <Route
            path="/account/security/privacy-settings"
            element={<AccountPrivacySettingsPage />}
          />

          <Route
            path="/account/security/device-management"
            element={<AccountDeviceManagementPage />}
          />

          <Route
            path="/account/security/backup-and-recovery"
            element={<AccountBackupAndRecoveryPage />}
          />

          <Route
            path="/account/security/current-sessions"
            element={<AccountCurrentSessionsPage />}
          />

          <Route
            path="/account/security/security-log"
            element={<AccountSecurityLogPage />}
          />

          <Route
            path="/account/members/team-starter"
            element={<AccountTeamsStarterPage />}
          />

          <Route path="/account/members/teams" element={<AccountTeamsPage />} />
          <Route
            path="/account/members/team-info"
            element={<AccountTeamInfoPage />}
          />

          <Route
            path="/account/members/members-starter"
            element={<AccountMembersStarterPage />}
          />

          <Route
            path="/account/members/team-members"
            element={<AccountTeamMembersPage />}
          />

          <Route
            path="/account/members/import-members"
            element={<AccountImportMembersPage />}
          />

          <Route path="/account/members/roles" element={<AccountRolesPage />} />
          <Route
            path="/account/members/permissions-toggle"
            element={<AccountPermissionsTogglePage />}
          />

          <Route
            path="/account/members/permissions-check"
            element={<AccountPermissionsCheckPage />}
          />

          <Route
            path="/account/integrations"
            element={<AccountIntegrationsPage />}
          />

          <Route
            path="/account/notifications"
            element={<AccountNotificationsPage />}
          />

          <Route path="/account/api-keys" element={<AccountApiKeysPage />} />
          <Route
            path="/account/appearance"
            element={<AccountAppearancePage />}
          />

          <Route
            path="/account/invite-a-friend"
            element={<AccountInviteAFriendPage />}
          />

          <Route path="/account/activity" element={<AccountActivityPage />} />
          <Route
            path="/network/get-started"
            element={<NetworkGetStartedPage />}
          />

          <Route
            path="/network/user-cards/mini-cards"
            element={<NetworkMiniCardsPage />}
          />

          <Route
            path="/network/user-cards/team-crew"
            element={<NetworkUserCardsTeamCrewPage />}
          />

          <Route
            path="/network/user-cards/author"
            element={<NetworkAuthorPage />}
          />

          <Route path="/network/user-cards/nft" element={<NetworkNFTPage />} />
          <Route
            path="/network/user-cards/social"
            element={<NetworkSocialPage />}
          />

          <Route
            path="/network/user-table/team-crew"
            element={<NetworkUserTableTeamCrewPage />}
          />

          <Route
            path="/network/user-table/app-roster"
            element={<NetworkAppRosterPage />}
          />

          <Route
            path="/network/user-table/market-authors"
            element={<NetworkMarketAuthorsPage />}
          />

          <Route
            path="/network/user-table/saas-users"
            element={<NetworkSaasUsersPage />}
          />

          <Route
            path="/network/user-table/store-clients"
            element={<NetworkStoreClientsPage />}
          />

          <Route
            path="/network/user-table/visitors"
            element={<NetworkVisitorsPage />}
          />

          <Route
            path="/auth/welcome-message"
            element={<AuthWelcomeMessagePage />}
          />

          <Route
            path="/auth/account-deactivated"
            element={<AuthAccountDeactivatedPage />}
          />

          <Route path="/store-client/home" element={<StoreClientPage />} />
          <Route
            path="/store-client/search-results-grid"
            element={<SearchResultsGridPage />}
          />

          <Route
            path="/store-client/search-results-list"
            element={<SearchResultsListPage />}
          />

          <Route
            path="/store-client/product-details"
            element={<ProductDetailsPage />}
          />

          <Route path="/store-client/wishlist" element={<WishlistPage />} />
          <Route
            path="/store-client/checkout/order-summary"
            element={<OrderSummaryPage />}
          />

          <Route
            path="/store-client/checkout/shipping-info"
            element={<ShippingInfoPage />}
          />

          <Route
            path="/store-client/checkout/payment-method"
            element={<PaymentMethodPage />}
          />

          <Route
            path="/store-client/checkout/order-placed"
            element={<OrderPlacedPage />}
          />

          <Route path="/store-client/my-orders" element={<MyOrdersPage />} />
          <Route
            path="/store-client/order-receipt"
            element={<OrderReceiptPage />}
          />

          <Route path="/store-admin/dashboard" element={<DashboardPage />} />
          <Route
            path="/store-admin/inventory/all-products"
            element={<AllProductsPage />}
          />

          <Route path="/auth/get-started" element={<AccountGetStartedPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/error/404" replace />} />
    </Routes>
  );
}
