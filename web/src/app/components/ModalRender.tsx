"use client";

import { useEventState } from "../../context/EventStateContext";
import { useIsMobile } from "../hooks/useIsMobile";
import EventDetails from "./EventDetails";
import Modal from "./Modal";
import ModalEventForm from "./ModalEventForm";
import EventPopover from "./EventPopover";
import ModalUploadOne from "./ModalUploadOne";

export default function ModalRender() {
  const { modalView, closeModal, modalData, popoverPosition } = useEventState();

  const isMobile = useIsMobile();

  if (!modalView) return null;

  return (
    <>
      {modalView === "details" &&
        (popoverPosition && !isMobile ? (
          <EventPopover anchor={popoverPosition.anchorRect} onClose={closeModal}>
            <EventDetails onClose={closeModal} />
          </EventPopover>
        ) : (
          <Modal show={true} onClose={closeModal}>
            <EventDetails onClose={closeModal} />
          </Modal>
        ))}
      {modalView === "update" && modalData.eventInfo && modalData.selectedTags && (
        <ModalEventForm
          event={modalData.eventInfo}
          tags={modalData.selectedTags}
          onClose={closeModal}
        />
      )}
      {(modalView === "pre_upload" || modalView === "upload" || modalView === "uploadLink") && (
        <ModalUploadOne
          fromLink={modalView === "uploadLink"}
          selectedCategory={modalData.selectedCategory}
          onClose={closeModal}
        />
      )}
    </>
  );
}
