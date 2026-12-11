import AddStateModel from "./state-master/AddStateModel";
import AddCityModel from "./city-master/AddCityModel";

export { QuickAddIcon, findCreatedMasterItem } from "@/components/common/QuickAddIcon";

/**
 * Shared State + City master creation modals for address forms.
 */
export const LocationMasterModals = ({
  showStateModal,
  onCloseStateModal,
  onStateSuccess,
  defaultCountryId = "",
  showCityModal,
  onCloseCityModal,
  onCitySuccess,
  defaultStateId = "",
}) => (
  <>
    <AddStateModel
      open={showStateModal}
      onClose={onCloseStateModal}
      onSuccess={onStateSuccess}
      defaultCountryId={defaultCountryId}
    />
    <AddCityModel
      open={showCityModal}
      onClose={onCloseCityModal}
      onSuccess={onCitySuccess}
      defaultStateId={defaultStateId}
    />
  </>
);
