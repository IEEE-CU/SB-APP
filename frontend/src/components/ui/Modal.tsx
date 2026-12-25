import { ReactNode, useEffect, useRef } from "react";
import Portal from "./Portal";
import { X } from "lucide-react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  size?: "md" | "lg";
  children: ReactNode;
}

export default function Modal({
  isOpen,
  onClose,
  title,
  size = "md",
  children,
}: ModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const widthClass = size === "lg" ? "max-w-[760px]" : "max-w-md";

  return (
    <Portal>
      <div
        ref={overlayRef}
        role="presentation"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-4"
        onClick={(e: React.MouseEvent) => {
          if (e.target === overlayRef.current) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title || undefined}
          className={`bg-surface border border-hairline rounded-md shadow-modal w-full ${widthClass} max-h-[90vh] overflow-y-auto p-4 sm:p-5`}
        >
          <div className="flex items-center justify-between gap-3 mb-4">
            {title ? (
              <h3 className="text-section text-ink">{title}</h3>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="text-ink-muted hover:text-ink p-1 rounded-md hover:bg-surface-hover"
            >
              <X size={16} />
            </button>
          </div>
          {children}
        </div>
      </div>
    </Portal>
  );
}
