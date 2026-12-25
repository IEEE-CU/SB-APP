import { useCallback, useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Unlink,
} from "lucide-react";

export interface RichTextEditorProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  error?: string;
  minHeight?: number;
}

const SANITIZE_CONFIG = {
  ALLOWED_TAGS: [
    "p",
    "br",
    // what Chrome makes on Enter; without it the lines run together
    "div",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "h1",
    "h2",
    "h3",
    "h4",
    "ul",
    "ol",
    "li",
    "a",
    "blockquote",
    "code",
    "pre",
  ],
  ALLOWED_ATTR: ["href", "target", "rel"],
};

/** The one allowlist for rich text, both when editing and when showing it. */
export function sanitizeHtml(raw: string): string {
  return DOMPurify.sanitize(raw, SANITIZE_CONFIG);
}

function isHtmlEmpty(html: string): boolean {
  // A real parser, in a detached document that runs nothing. trim() covers &nbsp; too.
  const { body } = new DOMParser().parseFromString(html, "text/html");
  return body.textContent.trim().length === 0;
}

function normalizeSafeLink(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) return `https://${trimmed}`;
  return null;
}

export function RichTextEditor({
  id,
  label,
  value,
  onChange,
  placeholder = "Write here...",
  error,
  minHeight = 220,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  // Starts empty, not at `value`, so content present at mount is written into the editor too.
  const lastEmittedRef = useRef<string>("");
  const savedRangeRef = useRef<Range | null>(null);
  const [isEmpty, setIsEmpty] = useState(() => isHtmlEmpty(value || ""));
  const [linkBarOpen, setLinkBarOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);

  // Sync external value changes (e.g. async load on edit) without disturbing cursor while typing
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastEmittedRef.current) {
      const clean = sanitizeHtml(value || "");
      el.innerHTML = clean;
      lastEmittedRef.current = value;
      setIsEmpty(isHtmlEmpty(clean));
    }
  }, [value]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const raw = el.innerHTML;
    const clean = sanitizeHtml(raw);
    const empty = isHtmlEmpty(clean);
    setIsEmpty(empty);
    const nextValue = empty ? "" : clean;
    lastEmittedRef.current = nextValue;
    onChange(nextValue);
  }, [onChange]);

  const exec = (command: string, commandValue?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  };

  const openLinkBar = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    } else {
      savedRangeRef.current = null;
    }
    setLinkUrl("");
    setLinkError(null);
    setLinkBarOpen((prev) => !prev);
  };

  const applyLink = () => {
    const safe = normalizeSafeLink(linkUrl);
    if (!safe) {
      setLinkError("Enter a valid http(s) or mailto link");
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    if (savedRangeRef.current) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(savedRangeRef.current);
    }
    document.execCommand("createLink", false, safe);
    emitChange();
    setLinkBarOpen(false);
    setLinkUrl("");
    setLinkError(null);
  };

  const toolbarBtnClass =
    "h-7 px-2 rounded flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-hover outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={id}
          className="text-caption font-medium text-ink-secondary"
        >
          {label}
        </label>
      )}

      <div
        className={`rounded-md border bg-surface overflow-hidden ${
          error
            ? "border-red-500"
            : "border-hairline focus-within:border-primary"
        }`}
      >
        <div
          role="toolbar"
          aria-label="Text formatting"
          className="sticky top-0 z-[1] flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-hairline bg-canvas-soft"
        >
          <button
            type="button"
            title="Bold"
            aria-label="Bold"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("bold")}
            className={toolbarBtnClass}
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            title="Italic"
            aria-label="Italic"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("italic")}
            className={toolbarBtnClass}
          >
            <Italic size={14} />
          </button>

          <span className="w-px h-4 bg-hairline mx-1" aria-hidden="true" />

          <button
            type="button"
            title="Heading 2"
            aria-label="Heading 2"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("formatBlock", "h2")}
            className={toolbarBtnClass}
          >
            <Heading2 size={14} />
          </button>
          <button
            type="button"
            title="Heading 3"
            aria-label="Heading 3"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("formatBlock", "h3")}
            className={toolbarBtnClass}
          >
            <Heading3 size={14} />
          </button>

          <span className="w-px h-4 bg-hairline mx-1" aria-hidden="true" />

          <button
            type="button"
            title="Bullet list"
            aria-label="Bullet list"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("insertUnorderedList")}
            className={toolbarBtnClass}
          >
            <List size={14} />
          </button>
          <button
            type="button"
            title="Numbered list"
            aria-label="Numbered list"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("insertOrderedList")}
            className={toolbarBtnClass}
          >
            <ListOrdered size={14} />
          </button>

          <span className="w-px h-4 bg-hairline mx-1" aria-hidden="true" />

          <button
            type="button"
            title="Insert link"
            aria-label="Insert link"
            aria-expanded={linkBarOpen}
            onMouseDown={(e) => e.preventDefault()}
            onClick={openLinkBar}
            className={`${toolbarBtnClass} ${linkBarOpen ? "bg-surface-hover text-primary" : ""}`}
          >
            <Link2 size={14} />
          </button>
          <button
            type="button"
            title="Remove link"
            aria-label="Remove link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec("unlink")}
            className={toolbarBtnClass}
          >
            <Unlink size={14} />
          </button>
        </div>

        {linkBarOpen && (
          <div className="flex flex-wrap items-center gap-2 px-2.5 py-2 border-b border-hairline bg-canvas-soft">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                if (linkError) setLinkError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyLink();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setLinkBarOpen(false);
                }
              }}
              placeholder="https://example.com"
              aria-label="Link URL"
              className="flex-1 min-w-[160px] h-7 px-2 rounded border border-hairline bg-surface text-caption text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none"
            />
            <button
              type="button"
              onClick={applyLink}
              className="h-7 px-2.5 rounded bg-primary text-white text-caption font-medium hover:bg-primary-active"
            >
              Apply
            </button>
            <button
              type="button"
              onClick={() => setLinkBarOpen(false)}
              className="h-7 px-2 rounded border border-hairline bg-surface text-caption text-ink-secondary hover:bg-surface-hover"
            >
              Cancel
            </button>
            {linkError && (
              <span className="w-full text-caption text-red-600">
                {linkError}
              </span>
            )}
          </div>
        )}

        <div className="relative">
          {isEmpty && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-3 left-4 right-4 text-body-sm text-ink-faint select-none"
            >
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            id={id}
            role="textbox"
            aria-multiline="true"
            aria-label={label || "Document body"}
            contentEditable
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={emitChange}
            style={{ minHeight }}
            className="px-4 py-3 leading-relaxed text-body-sm text-ink outline-none prose prose-sm max-w-none dark:prose-invert [&_h2]:text-[16px] [&_h2]:font-semibold [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h3]:text-[14px] [&_h3]:font-semibold [&_h3]:mt-2.5 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-primary [&_a]:underline"
          />
        </div>
      </div>

      {error && <span className="text-caption text-red-600">{error}</span>}
    </div>
  );
}

export default RichTextEditor;
