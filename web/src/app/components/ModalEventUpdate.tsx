import { useState, useEffect } from "react";
import Modal from "./Modal";
import { useEventState } from "../../context/EventStateContext";
import { EventType } from "../types/EventType";
import { toEventTimes } from "../utils/dateService";

import {
  TextField,
  Autocomplete,
  Chip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Box,
  Typography,
  FormControlLabel,
  Checkbox,
} from "@mui/material";
import dayjs, { Dayjs } from "dayjs";
import utc from "dayjs/plugin/utc";
import timezonePlugin from "dayjs/plugin/timezone";
import { DatePicker, TimePicker, LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";

import { fetchAllTags, updateEvent } from "../utils/api/events";

dayjs.extend(utc);
dayjs.extend(timezonePlugin);

type Tag = { id?: number; name: string };

type ModalEventProps = {
  show: boolean;
  onClose: () => void;
  oldEventInfo: EventType;
  savedEventTags: Tag[];
};

export default function ModalEventUpdate({
  show,
  onClose,
  oldEventInfo,
  savedEventTags,
}: ModalEventProps) {
  const { openDetails } = useEventState();
  const [title, setTitle] = useState(oldEventInfo?.title || "");
  const [titleError, setTitleError] = useState(false);
  const [location, setLocation] = useState(oldEventInfo?.location || "");
  const [locationError, setLocationError] = useState(false);
  const [selectedTags, setSelectedTags] = useState<Tag[]>(savedEventTags || []);
  const [predefinedTags, setPredefinedTags] = useState<Tag[]>([]);
  const [sourceURL, setSourceURL] = useState(oldEventInfo?.source_url ?? "");
  const [sourceURLError, setSourceURLError] = useState(false);
  const [description, setDescription] = useState(oldEventInfo?.description ?? "");

  const oldTimezone =
    oldEventInfo.event_timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [timezone, setTimezone] = useState(oldTimezone);
  const timezones = Intl.supportedValuesOf?.("timeZone") || [
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "UTC",
    "Europe/London",
    "Asia/Tokyo",
    "Asia/Qatar",
  ];

  // The pickers show the event's own wall-clock times, whatever timezone the browser is in.
  const wallClock = (iso: string) => dayjs(dayjs(iso).tz(oldTimezone).format("YYYY-MM-DDTHH:mm"));
  const oldStart = wallClock(oldEventInfo.start_datetime);
  const oldEnd = wallClock(oldEventInfo.end_datetime);
  const wasAllDay = oldEventInfo.is_all_day;
  // The form has one date, so an event that spans days keeps its length.
  const extraDays = Math.max(
    0,
    oldEnd.startOf("day").diff(oldStart.startOf("day"), "day") - (wasAllDay ? 1 : 0),
  );

  const [date, setDate] = useState<Dayjs | null>(oldStart);
  const [startTime, setStartTime] = useState<Dayjs | null>(wasAllDay ? null : oldStart);
  const [endTime, setEndTime] = useState<Dayjs | null>(wasAllDay ? null : oldEnd);
  const [allDay, setAllDay] = useState(wasAllDay);

  const [dateError, setDateError] = useState(false);
  const [startError, setStartError] = useState(false);
  const [endError, setEndError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const fetchTags = async () => {
      try {
        const tags = await fetchAllTags(); // e.g. [{ id: "1", name: "computer science" }, ...]
        setPredefinedTags(
          tags.map((tag) => ({
            id: tag.id,
            name: tag.name.toLowerCase(),
          })),
        );
      } catch (err) {
        console.error("Failed to fetch predefined tags", err);
      }
    };
    void fetchTags();
  }, []);

  const reset = () => {
    setTitle(oldEventInfo.title || "");
    setLocation(oldEventInfo.location || "");
    setSelectedTags(savedEventTags || []);
    setSourceURL(oldEventInfo?.source_url ?? "");
    setDescription(oldEventInfo.description ?? "");

    setTimezone(oldTimezone);
    setDate(oldStart);
    setStartTime(wasAllDay ? null : oldStart);
    setEndTime(wasAllDay ? null : oldEnd);
    setAllDay(wasAllDay);
  };

  const handleSubmit = async () => {
    setTitleError(!title.trim());
    setDateError(!date);
    setStartError(!allDay && !startTime);
    setEndError(!allDay && !endTime ? "End time is required" : "");
    if (!title.trim() || !date || (!allDay && (!startTime || !endTime))) return;

    const { start, end } = toEventTimes(date, startTime, endTime, allDay, timezone, extraDays);
    if (end.isBefore(start)) {
      setEndError("End time is before the start");
      return;
    }

    const updatedEvent = {
      title,
      start_datetime: start.toISOString(),
      end_datetime: end.toISOString(),
      is_all_day: allDay,
      event_timezone: timezone,
      location,
      source_url: sourceURL,
      description,
    };
    setSaving(true);
    setSaveFailed(false);
    try {
      await updateEvent(oldEventInfo.id, {
        updated_event: updatedEvent,
        updated_tags: selectedTags,
      });
    } catch (err) {
      console.error("Error updating event: ", oldEventInfo.id, err);
      setSaveFailed(true);
      setSaving(false);
      return;
    }
    openDetails(oldEventInfo.id, { ...oldEventInfo, ...updatedEvent });
  };

  return (
    // <ModalEventForm show={show} onClose={onClose}></ModalEventForm>
    <>
      <Modal show={show} onClose={onClose}>
        {!oldEventInfo ? (
          // {!eventInfo || !currentCategory ? (
          <div className="animate-pulse p-4 text-center text-gray-700">Loading...</div>
        ) : (
          <div className="space-y-3">
            <h2 className="text-xl font-semibold mb-4">
              Updating event{/*  in {currentCategory.org} - {currentCategory.name} */}
            </h2>

            {/* Title */}
            <TextField
              label="Event Title"
              variant="standard"
              required
              fullWidth
              size="medium"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError) setTitleError(false); // clear error on change
              }}
              error={titleError}
              helperText={titleError ? "Title is required" : ""}
            />

            {/* time zone */}
            <FormControl variant="standard" fullWidth>
              <InputLabel
                shrink={false}
                sx={{
                  color: "text.secondary",
                  fontWeight: 500,
                  fontSize: "0.875rem", // Small text (14px)
                  "&.Mui-focused": { color: "grey" },
                }}
              >
                {timezone}
              </InputLabel>

              <Select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                disableUnderline
                displayEmpty
                sx={{
                  color: "text.secondary",
                  fontWeight: 500,
                  fontSize: "0.875rem", // Small text (14px)
                  "& .MuiSelect-icon": {
                    color: "grey",
                  },
                  "& fieldset": {
                    border: "none",
                  },
                  "& .MuiOutlinedInput-notchedOutline": {
                    border: "none",
                  },
                }}
                renderValue={(selected) => selected || "Timezone"}
              >
                {timezones.map((tz) => (
                  <MenuItem key={tz} value={tz}>
                    {tz}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {/* Date & Time */}
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <Box
                display="flex"
                flexWrap={{ xs: "wrap", sm: "nowrap" }}
                alignItems="flex-start"
                columnGap={{ xs: 1, sm: 2 }}
                rowGap={2}
                mt={2}
              >
                <DatePicker
                  label="Date"
                  sx={{ flex: { xs: "1 1 100%", sm: 1 } }}
                  value={date}
                  onChange={(newDate: Dayjs | null) => {
                    setDate(newDate);
                    setDateError(false);
                  }}
                  slotProps={{
                    textField: {
                      required: true,
                      error: dateError,
                      helperText: dateError ? "Date is required" : "",
                    },
                  }}
                />

                <TimePicker
                  sx={{ flex: 1 }}
                  label="Start Time"
                  value={startTime}
                  onChange={(newTime: Dayjs | null) => {
                    setStartTime(newTime);
                    setStartError(false);
                  }}
                  disabled={allDay}
                  slotProps={{
                    textField: {
                      required: !allDay,
                      error: startError,
                      helperText: startError ? "Start time is required" : "",
                    },
                  }}
                />

                <Typography mt={2}>-</Typography>

                <TimePicker
                  sx={{ flex: 1 }}
                  label="End Time"
                  value={endTime}
                  onChange={(newTime: Dayjs | null) => {
                    setEndTime(newTime);
                    setEndError("");
                  }}
                  disabled={allDay}
                  slotProps={{
                    textField: {
                      required: !allDay,
                      error: !!endError,
                      helperText: endError,
                    },
                  }}
                />
              </Box>

              <Box display="flex" alignItems="center" gap={2} mb={2}>
                <FormControlLabel
                  control={
                    <Checkbox checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
                  }
                  label="All day"
                />

                {/* {selectedEventType == "Career" &&
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={requireRegistration}
                      onChange={(e) => setRequireRegistration(e.target.checked)}
                    />
                  }
                  label="Require registration"
                />
              } */}
              </Box>
            </LocalizationProvider>

            {/* Location */}
            <TextField
              label="Location"
              variant="outlined"
              required
              fullWidth
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (locationError) setLocationError(false); // clear error on change
              }}
              error={locationError}
              helperText={locationError ? "Location is required" : ""}
              size="small"
            />

            {/* Tags */}
            <Autocomplete
              multiple
              freeSolo
              options={predefinedTags}
              getOptionLabel={(option) => (typeof option === "string" ? option : option.name)}
              filterSelectedOptions
              isOptionEqualToValue={(option, value) => {
                // Normalize to strings for comparison if no id
                const optionName = typeof option === "string" ? option : option.name;
                const valueName = typeof value === "string" ? value : value.name;
                if (option.id && value.id) {
                  return option.id === value.id;
                }
                return optionName.toLowerCase() === valueName.toLowerCase();
              }}
              size="small"
              value={selectedTags}
              onChange={(event, newValue) => {
                const normalized = newValue.map((tag) =>
                  typeof tag === "string"
                    ? { name: tag.toLowerCase() }
                    : { ...tag, name: tag.name.toLowerCase() },
                );
                setSelectedTags(normalized);
              }}
              renderTags={(value, getTagProps) =>
                value.map((option: Tag, index: number) => {
                  const tagProps = getTagProps({ index });
                  const { key, ...rest } = tagProps;

                  return (
                    <Chip
                      key={key} // explicitly pass the key
                      label={option.name}
                      variant="outlined"
                      {...rest} // spread the remaining props
                    />
                  );
                })
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  variant="outlined"
                  label="Tags"
                  placeholder="Add or select a tag"
                />
              )}
              sx={{ mb: 2 }}
            />

            {/* Source URL */}
            <TextField
              label="Edit Source/Registration URL"
              variant="outlined"
              sx={{ mb: 2, mt: 2 }}
              // required={requireRegistration} // Only required for Career
              fullWidth
              size="small"
              value={sourceURL}
              onChange={(e) => {
                setSourceURL(e.target.value);
                if (sourceURLError) setSourceURLError(false);
              }}
              // error={requireRegistration && sourceURLError}
              helperText={
                // requireRegistration &&
                sourceURLError ? "Source URL is required if registration is required" : ""
              }
            />

            {/* Description */}
            <TextField
              label="Description"
              variant="outlined"
              fullWidth
              size="small"
              value={description}
              // sx={{ mb: 2 }}
              multiline
              maxRows={3}
              onChange={(e) => {
                setDescription(e.target.value);
              }}
            />

            {saveFailed && (
              <p className="text-sm text-red-500">Your changes could not be saved. Try again.</p>
            )}

            {/* Buttons */}
            <div className="flex justify-end gap-4">
              <button
                className="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
                onClick={() => openDetails(oldEventInfo.id, oldEventInfo)}
              >
                Return to details
              </button>

              <button
                className="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
                onClick={reset}
              >
                Reset to original
              </button>

              <button
                className="px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 disabled:opacity-50 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
                type="button"
                disabled={saving}
                onClick={() => {
                  void handleSubmit();
                }}
              >
                Save Changes
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
