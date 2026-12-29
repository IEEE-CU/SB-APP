import { ReactNode, useEffect, useRef } from "react";
import Portal from "./Portal";
import { X } from "lucide-react";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  size?: "md" | "lg";
  /** "top" keeps the dialog still while what is in it grows and shrinks. */
  align?: "center" | "top";
  children: ReactNode;
}

// open dialogs, the one on top last: Escape belongs to that one only
const stack: symbol[] = [];

export default function Modal({
  isOpen,
  onClose,
  title,
  size = "md",
  align = "center",
  children,
}: ModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);

  const id = useRef(Symbol("modal"));

  // its own effect: a new onClose must not move this dialog to the top
  useEffect(() => {
    if (!isOpen) return;
    const own = id.current;
    stack.push(own);
    return () => {
      stack.splice(stack.indexOf(own), 1);
    };
  }, [isOpen]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === id.current)
        onClose();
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
        className={`fixed inset-0 z-50 flex justify-center bg-black/40 p-3 sm:p-4 ${
          align === "top" ? "items-start pt-[5vh] sm:pt-[5vh]" : "items-center"
        }`}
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
