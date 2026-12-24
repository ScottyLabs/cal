"use client";

import { useEventState } from "../../context/EventStateContext";
import ModalEventForm from "./ModalEventForm";
import ModalUploadOne from "./ModalUploadOne";

export default function ModalRender() {
  const { dialog, closeModal } = useEventState();

  if (!dialog) return null;
  if (dialog.view === "update") {
    return <ModalEventForm event={dialog.event} tags={dialog.tags} onClose={closeModal} />;
  }
  return (
    <ModalUploadOne
      fromLink={dialog.view === "uploadLink"}
      selectedCategory={"category" in dialog ? dialog.category : undefined}
      onClose={closeModal}
    />
  );
}
