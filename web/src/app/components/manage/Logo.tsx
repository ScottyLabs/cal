import { useSchedule } from "~/context/ScheduleContext";
import { useUpload } from "../../hooks/useUpload";
import { saveLogo } from "../../utils/api/organizations";
import { toLogo } from "../../utils/toJpeg";
import { quietLink } from "../ui/links";
import { ClubLogo } from "../host/HostMark";
import Part from "../ui/Part";
import type { ManageProps } from "./ManagePanel";

export default function Logo({ host: { org_id, name, logo }, onChange }: ManageProps) {
  const { reloadSchedule } = useSchedule();
  const { field, choose, isBusy, status } = useUpload({
    label: "Logo",
    otherwise: "Couldn't upload the logo. Try again.",
    scan: async (jpeg) => {
      await saveLogo(org_id, await toLogo(jpeg));
      onChange();
      // It is in the sidebar too.
      void reloadSchedule();
      return "";
    },
  });
  return (
    <Part
      title="Logo"
      note={
        <button
          type="button"
          aria-label="Upload logo"
          className={quietLink}
          disabled={isBusy}
          onClick={choose}
        >
          {isBusy ? "Uploading..." : "Upload"}
        </button>
      }
    >
      {field}
      <ClubLogo key={logo} id={org_id} name={name} logo={logo} size={48} />
      <div className="mt-2 empty:hidden">{status}</div>
    </Part>
  );
}
