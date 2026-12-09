import React from "react";
import { useLocation, useNavigate } from "react-router";
import {
  ArrowLeft,
  SquarePen,
  Store,
  Building2,
  MapPin,
  Calendar,
  BadgeCheck,
  Mail,
  Phone,
} from "lucide-react";
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';

const InfoCard = ({ label, value }) => (
  <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
    <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">
      {label}
    </p>
    <p className="text-xs font-semibold text-gray-800 mt-0.5 break-words">
      {value || "—"}
    </p>
  </div>
);

const StatCard = ({ label, value, icon: Icon }) => (
  <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3 flex items-center justify-between shadow-2xs">
    <div className="w-8 h-8 rounded-xl bg-[#D5E3FF] flex items-center justify-center shrink-0">
      <Icon className="w-4 h-4 text-[#00376C]" />
    </div>
    <div className="flex flex-col items-end text-right">
      <span className="text-[11px] font-semibold text-[#00376C]">{label}</span>
      <span className="text-xs sm:text-sm font-bold text-[#1B1B1F] mt-0.5 break-words">{value || "—"}</span>
    </div>
  </div>
);

const SectionCard = ({ title, icon: Icon, children }) => (
  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
    <div className="flex items-center gap-2.5 px-5 py-3 border-b border-gray-100">
      <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
        <Icon className="w-4 h-4 text-[#084E92]" />
      </div>

      <h2 className="font-bold text-gray-800 text-sm">
        {title}
      </h2>
    </div>

    <div className="px-5 py-4">
      {children}
    </div>
  </div>
);

const UnitViewDetails = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const unit = location.state?.unit;
  if (!unit) {
    navigate("/units");
    return null;
  }

  const raw = unit.originalData || unit;

  const name = raw.companyNameEnglish || unit.name || "—";
  const code = raw.companyCode || unit.code || "—";
  const shortCode = raw.shortCode || unit.shortCode || "—";
  const parentName = raw.parentName || unit.parentName || "—";
  const email = raw.emailid || raw.email || unit.email || "—";
  const mobile = raw.mobilenumber || raw.mobile || "—";
  const altMobile = raw.alternatemobilenumber || unit.altMobile || "";
  const addressLine1 = raw.addressEnglish || raw.addressLine1 || "";
  const addressLine2 = raw.addressline2 || raw.addressLine2 || "";
  const city = raw.cityName || raw.city || unit.location || "";
  const state = raw.stateName || raw.state || "";
  const country = raw.countryName || raw.country || "";
  const pincode = raw.pincode || "";
  const latitude = raw.latitude || "";
  const longitude = raw.longitude || "";
  const gstNumber = raw.gstNumber || "";
  const panNumber = raw.panNumber || "";
  const createdAt = raw.createdAt || "";
  const isActive = raw.isActive !== undefined ? raw.isActive : (unit.status === 'active' || unit.status === 'Active');
  const statusLabel = isActive ? "Active" : "Inactive";

  const logoUrl =
    raw.images?.length > 0
      ? raw.images[raw.images.length - 1]?.path
      : null;

  return (
     <Container>
    <div className="mx-auto pt-2 pb-6 space-y-3.5">

      <PageHeader
        title={<span className="text-base sm:text-lg capitalize">{name}</span>}
        actions={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/units")}
              className="flex items-center gap-1.5 text-[#084E92] hover:text-[#063b6f] font-semibold text-xs cursor-pointer bg-transparent border-0 p-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Units
            </button>
            <button
              type="button"
              onClick={() =>
                navigate("/units/add-unit", {
                  state: {
                    unit: raw,
                  },
                })
              }
              className="bg-[#084E92] hover:bg-[#073e77] text-white px-3.5 py-2 rounded-xl flex items-center gap-1.5 text-xs font-semibold border-0 cursor-pointer transition"
            >
              <SquarePen className="w-3.5 h-3.5" />
              Edit Unit
            </button>
          </div>
        }
      />

      {/* Profile Banner */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm my-4 p-4 sm:p-5 flex flex-col sm:flex-row items-center sm:items-start gap-4">
        <div className="w-20 h-20 rounded-full bg-[#084E92]/10 flex items-center justify-center overflow-hidden border border-gray-200 shrink-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={name}
              className="w-full h-full object-cover"
            />
          ) : (
            <Store className="w-9 h-9 text-[#084E92]" />
          )}
        </div>

        <div className="text-center sm:text-left flex-1">
          <h2 className="text-base sm:text-lg font-bold text-gray-900 capitalize">
            {name}
          </h2>

          <p className="text-gray-500 mt-0.5 text-xs">
            {parentName}
          </p>

          <p className="text-[#084E92] text-xs mt-1 font-medium">
            {email}
          </p>

          <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-2.5">
            <span className="bg-blue-50 text-[#084E92] px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
              {code}
            </span>

            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-gray-100 text-gray-500"
              }`}
            >
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Company"
          value={parentName}
          icon={Building2}
        />

        <StatCard
          label="Short Code"
          value={shortCode}
          icon={BadgeCheck}
        />

        <StatCard
          label="Location"
          value={city}
          icon={MapPin}
        />

        <StatCard
          label="Status"
          value={statusLabel}
          icon={BadgeCheck}
        />
      </div>

      {/* Sections */}
      <div className="space-y-6">
        {/* Unit Information */}
        <SectionCard
          title="Unit Information"
          icon={Store}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <InfoCard label="Unit Name" value={name} />
            <InfoCard label="Unit Code" value={code} />
            <InfoCard label="Short Code" value={shortCode} />
            <InfoCard label="Parent Company" value={parentName} />
            <InfoCard label="Email" value={email} />
            <InfoCard label="Mobile Number" value={mobile} />
            {altMobile && <InfoCard label="Alternate Mobile" value={altMobile} />}
            {gstNumber && <InfoCard label="GST Number" value={gstNumber} />}
            {panNumber && <InfoCard label="PAN Number" value={panNumber} />}
            {createdAt && <InfoCard label="Created On" value={createdAt} />}
          </div>
        </SectionCard>

        {/* Address Information */}
        <SectionCard
          title="Address Information"
          icon={MapPin}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <InfoCard label="Address Line 1" value={addressLine1} />
            <InfoCard label="Address Line 2" value={addressLine2} />
            <InfoCard label="City" value={city} />
            <InfoCard label="State" value={state} />
            <InfoCard label="Country" value={country} />
            <InfoCard label="Pincode" value={pincode} />
            <InfoCard label="Latitude" value={latitude} />
            <InfoCard label="Longitude" value={longitude} />
          </div>
        </SectionCard>
      </div>

    </div>
    </Container>
  );
};

export default UnitViewDetails;