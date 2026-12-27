"use client";

import { useOpen } from "../../hooks/useOpen";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useSetupStep } from "../../utils/setup";
import { toParam } from "../../utils/open";
import DayPanel from "../calendar/DayPanel";
import FreePanel from "../calendar/FreePanel";
import DraftPanel from "../event/DraftPanel";
import EventView from "../event/EventView";
import OwnEvent from "../event/OwnEvent";
import ClubView from "../host/ClubView";
import CourseView from "../host/CourseView";
import ManagePanel from "../manage/ManagePanel";
import Setup from "../Setup";
import Panel from "./Panel";

/** What is beside the page: what is open, or else the day. A phone shows only what is open, over the page. */
export default function OpenPanel() {
  const { open } = useOpen();
  const isMobile = useIsMobile();
  const step = useSetupStep();

  if (!open) {
    if (isMobile) return null;
    return step ? <Setup step={step} /> : <DayPanel />;
  }
  switch (open.kind) {
    case "course":
      return (
        <Panel key={open.number} label={open.number}>
          <CourseView number={open.number} event={open.event} day={open.day} size="panel" />
        </Panel>
      );
    case "club":
      return (
        <Panel key={open.id} label="Club">
          <ClubView id={open.id} size="panel" />
        </Panel>
      );
    case "manage":
      return (
        <Panel key={toParam(open)} label="Manage">
          <ManagePanel id={open.id} />
        </Panel>
      );
    case "event":
      return (
        <Panel key={open.id} label="Event">
          <EventView id={open.id} day={open.day} linkKey={open.key ?? undefined} size="panel" />
        </Panel>
      );
    case "own":
      return (
        <Panel key={open.id} label="Event">
          <OwnEvent />
        </Panel>
      );
    case "free":
      return (
        <Panel key={toParam(open)} label="Free time">
          <FreePanel day={open.day} start={open.start} end={open.end} />
        </Panel>
      );
    case "draft":
      return (
        <Panel label="Host an event">
          <DraftPanel />
        </Panel>
      );
  }
}
