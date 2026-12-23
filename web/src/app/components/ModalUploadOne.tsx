"use client";
// components/Modal.tsx

import Modal from "./Modal";
import { useEventState } from "../../context/EventStateContext";
import { useState, useEffect, useCallback } from "react";

import { useAuth } from "~/context/AuthContext";
import { getAdminCategories } from "../utils/api/users";
import { CategoryOrg } from "../utils/types";

type ModalProps = {
  show: boolean;
  onClose: () => void;
};

export default function ModalUploadOne({ show, onClose }: ModalProps) {
  const [selectedOption, setSelectedOption] = useState<CategoryOrg | null>(null);
  const { isSignedIn } = useAuth();
  const [loading, setLoading] = useState<boolean>(true);
  const [failed, setFailed] = useState(false);
  const [adminCategories, setAdminCategories] = useState<CategoryOrg[]>([]);
  const { openUploadLink } = useEventState();

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setAdminCategories(await getAdminCategories());
    } catch (error) {
      console.error("Failed to load calendars:", error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSignedIn) void loadCategories();
  }, [isSignedIn, loadCategories]);

  if (!isSignedIn) return null;

  if (loading) {
    return (
      <Modal show={show} onClose={onClose}>
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading calendars...</p>
      </Modal>
    );
  }

  if (failed) {
    return (
      <Modal show={show} onClose={onClose}>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Your calendars could not be loaded.
        </p>
        <button
          className="mt-3 rounded-lg bg-gray-100 px-4 py-2 text-sm hover:bg-gray-200 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
          onClick={() => void loadCategories()}
        >
          Retry
        </button>
      </Modal>
    );
  }

  return (
    <Modal show={show} onClose={onClose}>
      <h2 className="text-lg font-semibold mb-4">Choose a calendar</h2>
      <select
        className="w-full border rounded-md p-2 mb-4"
        value={selectedOption?.id ?? ""}
        onChange={(e) => {
          const selected = adminCategories.find((cat) => String(cat.id) === e.target.value);
          setSelectedOption(selected ?? null);
        }}
      >
        <option value="" disabled>
          Select a calendar
        </option>
        {adminCategories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.organization_name} - {category.name}
          </option>
        ))}
      </select>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        No available calendars? Please fill out this{" "}
        <a
          href="https://forms.gle/DaaShMuQpbYiSNLn6"
          target="_blank"
          className="text-blue-600 hover:underline"
        >
          google form
        </a>{" "}
        to request edit access to an organization&apos;s calendar.
      </p>
      <button
        className="px-4 py-2 bg-blue-500 text-white rounded-md w-full disabled:opacity-50 disabled:cursor-not-allowed"
        disabled={!selectedOption}
        onClick={() => {
          if (selectedOption) {
            // setSelectedCategory(selectedOption);
            // setShowUploadModalOne(false);
            // setShowUploadModalTwo(true);
            openUploadLink(selectedOption);
          }
        }}
      >
        Next
      </button>
    </Modal>
  );
}
