"use client";

import { useEventState } from "../../context/EventStateContext";
import { useIsMobile } from "../hooks/useIsMobile";
import EventDetails from "./EventDetails";
import Modal from "./Modal";
import ModalEventForm from "./ModalEventForm";
import ModalEventUpdate from "./ModalEventUpdate";
import EventPopover from "./EventPopover";

import dynamic from "next/dynamic";
import ModalEventLink from "./ModalEventLink";
const ModalUploadOne = dynamic(() => import("./ModalUploadOne"), {
  ssr: false,
});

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
        <ModalEventUpdate
          show={true}
          onClose={closeModal}
          oldEventInfo={modalData.eventInfo}
          savedEventTags={modalData.selectedTags}
        />
      )}
      {modalView === "pre_upload" && <ModalUploadOne show={true} onClose={closeModal} />}
      {modalView === "uploadLink" && modalData.selectedCategory && (
        <ModalEventLink
          show={true}
          onClose={closeModal}
          selectedCategory={modalData.selectedCategory}
        />
      )}
      {modalView === "upload" && modalData.selectedCategory && (
        <ModalEventForm
          show={true}
          onClose={closeModal}
          selectedCategory={modalData.selectedCategory}
        />
      )}
    </>
  );
}
