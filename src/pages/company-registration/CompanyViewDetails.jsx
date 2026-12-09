import React from "react";
import { useLocation, useNavigate } from "react-router";
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import {
    ArrowLeft,
    SquarePen,
    Building2,
    MapPin,
    Calendar,
    BadgeCheck,
    Landmark,
    CreditCard,
    Phone,
    Mail,
} from "lucide-react";
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';


const SectionCard = ({ title, icon: Icon, children }) => (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 py-3 border-b border-gray-100">

            <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
                <Icon className="w-4 h-4 text-[#084E92]" />
            </div>

            <h2 className="text-sm font-bold text-gray-800">
                {title}
            </h2>

        </div>

        <div className="px-5 py-4">
            {children}
        </div>

    </div>
);


const InfoCard = ({ label, value }) => (
    <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">

        <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">
            {label}
        </p>

        <p className="text-xs font-semibold text-gray-800 mt-0.5 break-words">
            {typeof value === "object"
                ? value?.msg
                : value || "—"}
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
            <span className="text-xs sm:text-sm font-bold text-[#1B1B1F] mt-0.5">{value || "—"}</span>
        </div>
    </div>
);



const CompanyViewDetails = () => {

    const navigate = useNavigate();
    const location = useLocation();

    const company = location.state?.company;


    if (!company) {
        navigate("/companies");
        return null;
    }


    return (
         <Container>
        <div className="mx-auto pt-2 pb-6 space-y-3.5">


            <PageHeader
                title={<span className="text-base sm:text-lg">{company.companyNameEnglish}</span>}
                actions={
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => navigate("/companies")}
                            className="flex items-center gap-1.5 text-[#084E92] hover:text-[#063b6f] font-semibold text-xs cursor-pointer bg-transparent border-0 p-0"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            Back to Companies
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                navigate("/companies/update-company", {
                                    state: {
                                        company
                                    }
                                })
                            }
                            className="bg-[#084E92] hover:bg-[#073e77] text-white px-3.5 py-2 cursor-pointer rounded-xl flex items-center gap-1.5 text-xs font-semibold transition"
                        >
                            <SquarePen className="w-3.5 h-3.5" />
                            Edit Company
                        </button>
                    </div>
                }
            />



            {/* Company Profile Card */}

            <div className="my-4 bg-white border border-gray-100 rounded-2xl shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row items-center sm:items-start gap-4">


                <div className="w-20 h-20 rounded-full bg-[#084E92]/10 flex items-center justify-center shrink-0">
                    <div className="w-20 h-20 rounded-full overflow-hidden border border-gray-200 bg-white flex items-center justify-center shrink-0">
                        {company.images?.length > 0 ? (
                            <img
                                src={company.images[company.images.length - 1]?.path}
                                alt={company.companyNameEnglish}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                }}
                            />
                        ) : (
                            <Building2 className="w-9 h-9 text-[#084E92]" />
                        )}
                    </div>
                </div>


                <div className="text-center sm:text-left">

                    <h2 className="text-base sm:text-lg font-bold text-gray-900">
                        {company.companyNameEnglish}
                    </h2>


                    <p className="text-xs text-gray-500 mt-0.5">
                        {company.companyCode}
                    </p>


                    <p className="text-[#084E92] text-xs mt-1">
                        {company.emailid}
                    </p>



                    <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-2.5">


                        <span className="bg-blue-50 text-[#084E92] text-[11px] font-medium px-2.5 py-0.5 rounded-full">
                            {company.shortCode}
                        </span>


                        <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full ${company.isActive
                            ? "bg-green-50 text-green-700"
                            : "bg-red-50 text-red-700"
                            }`}>
                            {company.isActive ? "Active" : "Inactive"}
                        </span>


                    </div>


                </div>


            </div>




            {/* Stats */}

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">


                <StatCard
                    label="Company Code"
                    value={company.companyCode}
                    icon={Building2}
                />


                <StatCard
                    label="Short Code"
                    value={company.shortCode}
                    icon={BadgeCheck}
                />


                <StatCard
                    label="Location"
                    value={company.cityName}
                    icon={MapPin}
                />


                <StatCard
                    label="Created On"
                    value={company.createdAt}
                    icon={Calendar}
                />


            </div>





            <SectionCard
                title="Company Information"
                icon={Building2}
            >

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">


                    <InfoCard
                        label="Company Name"
                        value={company.companyNameEnglish}
                    />


                    <InfoCard
                        label="Short Code"
                        value={company.shortCode}
                    />


                    <InfoCard
                        label="Company Code"
                        value={company.companyCode}
                    />


                    <InfoCard
                        label="Parent Company"
                        value={company.parentName}
                    />


                    <InfoCard
                        label="Email"
                        value={company.emailid}
                    />


                    <InfoCard
                        label="Mobile Number"
                        value={company.mobilenumber}
                    />


                </div>

            </SectionCard>






            <SectionCard
                title="Address Information"
                icon={MapPin}
            >

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">


                    <InfoCard
                        label="Address Line 1"
                        value={company.addressEnglish}
                    />


                    <InfoCard
                        label="Address Line 2"
                        value={company.addressline2}
                    />


                    <InfoCard
                        label="City"
                        value={company.cityName}
                    />


                    <InfoCard
                        label="State"
                        value={company.stateName}
                    />


                    <InfoCard
                        label="Country"
                        value={company.countryName}
                    />


                    <InfoCard
                        label="Pincode"
                        value={company.pincode}
                    />


                </div>


            </SectionCard>






            <SectionCard
                title="Tax & Bank Information"
                icon={Landmark}
            >

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">


                    <InfoCard
                        label="GST Number"
                        value={company.gstNumber}
                    />


                    <InfoCard
                        label="PAN Number"
                        value={company.panNumber}
                    />


                    <InfoCard
                        label="Account Holder"
                        value={company.accountholdername}
                    />


                    <InfoCard
                        label="Bank Name"
                        value={company.bankname}
                    />


                    <InfoCard
                        label="Account Number"
                        value={company.accountnumber}
                    />


                    <InfoCard
                        label="IFSC Code"
                        value={company.bankifsccode}
                    />


                    <InfoCard
                        label="Branch"
                        value={company.branchname}
                    />


                </div>


            </SectionCard>



        </div>
        </Container>

    );

};


export default CompanyViewDetails;