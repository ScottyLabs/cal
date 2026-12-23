// components/Modal.tsx
import { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";

type ModalProps = {
  show: boolean;
  onClose: () => void;
  children: ReactNode;
};

export default function Modal({ show, onClose, children }: ModalProps) {
  return (
    <Dialog open={show} onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/40" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="bg-white dark:bg-gray-900 p-6 rounded-xl shadow-xl max-w-xl w-full max-h-[92vh] overflow-auto relative border border-gray-300 dark:border-gray-700">
          {children}
          <button
            aria-label="Close"
            className="absolute top-1 right-1 px-3 py-1 text-xl text-gray-500 hover:text-gray-800 dark:hover:text-white"
            onClick={onClose}
          >
            &times;
          </button>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
