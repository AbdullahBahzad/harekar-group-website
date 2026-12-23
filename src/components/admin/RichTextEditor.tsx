"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { escapeHtml, richToPlain, sanitizeRich } from "@/lib/rich-text";

/**
 * A small Word-style text box: bold, italic, underline, highlight, clear
 * formatting, undo/redo, with the usual Ctrl/Cmd+B / I / U shortcuts.
 *
 * `value` is canonical rich HTML (see `lib/rich-text.ts`). Every change hands
 * back both the HTML and its plain text, so the caller can keep the report's
 * real (plain) text in step with what the analyst sees.
 */

const HIGHLIGHT = "#fff2a8";

type Format = "bold" | "italic" | "underline" | "highlight";
type Command = Format | "removeFormat" | "undo" | "redo" | "insertUnorderedList" | "insertOrderedList";

/** Walks any DOM (typed, pasted from Word, from the browser's own commands) into canonical HTML. */
function serialize(root: Node): string {
  let out = "";
  const walk = (node: Node, inherited: Set<string>) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/ /g, " ");
      if (!text) return;
      const order = ["mark", "b", "i", "u"].filter((tag) => inherited.has(tag));
      out += order.map((t) => `<${t}>`).join("") + escapeHtml(text) + [...order].reverse().map((t) => `</${t}>`).join("");
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "br") {
      out += "<br>";
      return;
    }
    if (tag === "style" || tag === "script" || tag === "meta" || tag === "title") return;

    const styles = new Set(inherited);
    const style = node.style;
    const weight = style.fontWeight;
    if (tag === "b" || tag === "strong" || weight === "bold" || Number(weight) >= 600) styles.add("b");
    if (weight === "normal" || (Number(weight) > 0 && Number(weight) < 600)) styles.delete("b");
    if (tag === "i" || tag === "em" || style.fontStyle === "italic") styles.add("i");
    if (style.fontStyle === "normal") styles.delete("i");
    if (tag === "u" || style.textDecoration.includes("underline") || style.textDecorationLine.includes("underline")) styles.add("u");
    const bg = style.backgroundColor;
    if (tag === "mark" || (bg && bg !== "transparent" && bg !== "initial" && !/rgba\(.*,\s*0\)/.test(bg))) styles.add("mark");
    if (bg === "transparent") styles.delete("mark");

    // Bullet and numbered lists are kept as lists (they print in the PDF).
    if (tag === "ul" || tag === "ol") {
      if (out.endsWith("<br>")) out = out.slice(0, -4);
      out += `<${tag}>`;
      node.childNodes.forEach((child) => walk(child, styles));
      out += `</${tag}>`;
      return;
    }
    if (tag === "li") {
      out += "<li>";
      node.childNodes.forEach((child) => walk(child, styles));
      if (out.endsWith("<br>")) out = out.slice(0, -4);
      out += "</li>";
      return;
    }
    // Block elements (the browser wraps new lines in <div> or <p>) become line breaks.
    const block = /^(div|p|h[1-6]|tr|blockquote)$/.test(tag);
    if (block && out && !out.endsWith("<br>") && !out.endsWith("<li>") && !/<\/(ul|ol)>$/.test(out)) out += "<br>";
    node.childNodes.forEach((child) => walk(child, styles));
  };
  root.childNodes.forEach((child) => walk(child, new Set()));
  // Merge back-to-back identical tags ("<b>a</b><b>b</b>" → "<b>ab</b>") and tidy.
  let merged = sanitizeRich(out);
  for (let i = 0; i < 3; i++) merged = merged.replace(/<\/(b|i|u|mark)><\1>/g, "");
  return merged.replace(/(<br>)+$/, "");
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
  minRows = 4,
  ariaLabel,
  inline = false,
}: {
  value: string;
  onChange: (html: string, plain: string) => void;
  placeholder?: string;
  minRows?: number;
  ariaLabel?: string;
  /** On a report page: the page's own text look, and the toolbar only while typing in it. */
  inline?: boolean;
}) {
  const t = useTranslations("admin.reports.textEditor");
  const ref = useRef<HTMLDivElement>(null);
  /** The last HTML this editor sent out; a different `value` came from outside and is loaded in. */
  const lastEmitted = useRef<string | null>(null);
  const [active, setActive] = useState<Record<Format, boolean>>({ bold: false, italic: false, underline: false, highlight: false });
  const [empty, setEmpty] = useState(!value);

  useEffect(() => {
    const el = ref.current;
    if (!el || value === lastEmitted.current) return;
    el.innerHTML = sanitizeRich(value);
    lastEmitted.current = value;
    setEmpty(!value);
  }, [value]);

  function emit() {
    const el = ref.current;
    if (!el) return;
    const html = serialize(el);
    lastEmitted.current = html;
    setEmpty(!richToPlain(html).trim());
    onChange(html, richToPlain(html));
  }

  function selectionInside(): boolean {
    const sel = window.getSelection();
    return !!sel && sel.rangeCount > 0 && !!ref.current?.contains(sel.anchorNode);
  }

  function isHighlighted(): boolean {
    const sel = window.getSelection();
    let node: Node | null = sel?.anchorNode ?? null;
    while (node && node !== ref.current) {
      if (node instanceof HTMLElement) {
        if (node.tagName === "MARK") return true;
        const bg = node.style.backgroundColor;
        if (bg && bg !== "transparent") return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  function refreshActive() {
    if (!selectionInside()) return;
    setActive({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      highlight: isHighlighted(),
    });
  }

  useEffect(() => {
    const onSelection = () => refreshActive();
    document.addEventListener("selectionchange", onSelection);
    return () => document.removeEventListener("selectionchange", onSelection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function run(command: Command) {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (command === "highlight") {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("hiliteColor", false, isHighlighted() ? "transparent" : HIGHLIGHT);
      document.execCommand("styleWithCSS", false, "false");
    } else if (command === "removeFormat") {
      document.execCommand("removeFormat");
      // removeFormat leaves highlight behind in some browsers.
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("hiliteColor", false, "transparent");
      document.execCommand("styleWithCSS", false, "false");
    } else {
      document.execCommand(command);
    }
    emit();
    refreshActive();
  }

  function onPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    let insert: string;
    if (html) {
      // Keep bold/italic/underline/highlight from Word or a web page, drop everything else.
      const holder = document.createElement("div");
      holder.innerHTML = html;
      insert = serialize(holder);
    } else {
      insert = escapeHtml(text).replace(/\r?\n/g, "<br>");
    }
    document.execCommand("insertHTML", false, insert);
    emit();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === "b" || key === "i" || key === "u") {
      e.preventDefault();
      run(key === "b" ? "bold" : key === "i" ? "italic" : "underline");
    } else if (key === "h" && e.shiftKey) {
      e.preventDefault();
      run("highlight");
    }
  }

  const button = (on: boolean) =>
    `flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded px-2 text-sm transition-colors ${
      on ? "bg-gold/25 text-gold-deep" : "text-bone/70 hover:bg-bone/8 hover:text-bone"
    }`;

  return (
    <div
      className={
        inline
          ? "group focus-within:border-gold relative border border-transparent transition-colors hover:border-[#c9a24a]/50"
          : "border-bone/16 focus-within:border-gold border bg-white transition-colors"
      }
    >
      <div
        role="toolbar"
        aria-label={t("toolbar")}
        className={
          inline
            ? "border-bone/12 absolute start-0 bottom-full z-30 hidden flex-wrap items-center gap-0.5 rounded-t border bg-white px-1.5 py-0.5 font-sans shadow-sm group-focus-within:flex"
            : "border-bone/12 flex flex-wrap items-center gap-0.5 border-b px-1.5 py-1"
        }
      >
        {/* onMouseDown preventDefault keeps the text selection while clicking a button. */}
        <button type="button" title={t("bold")} aria-label={t("bold")} aria-pressed={active.bold} onMouseDown={(e) => e.preventDefault()} onClick={() => run("bold")} className={`${button(active.bold)} font-bold`}>
          B
        </button>
        <button type="button" title={t("italic")} aria-label={t("italic")} aria-pressed={active.italic} onMouseDown={(e) => e.preventDefault()} onClick={() => run("italic")} className={`${button(active.italic)} font-serif italic`}>
          I
        </button>
        <button type="button" title={t("underline")} aria-label={t("underline")} aria-pressed={active.underline} onMouseDown={(e) => e.preventDefault()} onClick={() => run("underline")} className={`${button(active.underline)} underline`}>
          U
        </button>
        <button type="button" title={t("highlight")} aria-label={t("highlight")} aria-pressed={active.highlight} onMouseDown={(e) => e.preventDefault()} onClick={() => run("highlight")} className={button(active.highlight)}>
          <span className="rounded-sm px-1 text-xs font-semibold" style={{ background: HIGHLIGHT }}>
            ab
          </span>
        </button>
        <span className="bg-bone/12 mx-1 h-5 w-px" aria-hidden />
        <button type="button" title={t("bullets")} aria-label={t("bullets")} onMouseDown={(e) => e.preventDefault()} onClick={() => run("insertUnorderedList")} className={`${button(false)} text-xs`}>
          • ≡
        </button>
        <button type="button" title={t("numbers")} aria-label={t("numbers")} onMouseDown={(e) => e.preventDefault()} onClick={() => run("insertOrderedList")} className={`${button(false)} text-xs`}>
          1.≡
        </button>
        <span className="bg-bone/12 mx-1 h-5 w-px" aria-hidden />
        <button type="button" title={t("clear")} aria-label={t("clear")} onMouseDown={(e) => e.preventDefault()} onClick={() => run("removeFormat")} className={`${button(false)} text-xs`}>
          {t("clearShort")}
        </button>
        <span className="bg-bone/12 mx-1 h-5 w-px" aria-hidden />
        <button type="button" title={t("undo")} aria-label={t("undo")} onMouseDown={(e) => e.preventDefault()} onClick={() => run("undo")} className={button(false)}>
          ↶
        </button>
        <button type="button" title={t("redo")} aria-label={t("redo")} onMouseDown={(e) => e.preventDefault()} onClick={() => run("redo")} className={button(false)}>
          ↷
        </button>
      </div>
      <div className="relative">
        {empty && placeholder && (
          <p className={`pointer-events-none absolute ${inline ? "inset-x-0.5 top-0 opacity-40" : "text-bone/35 inset-x-3 top-2 text-sm"}`}>{placeholder}</p>
        )}
        <div
          ref={ref}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel ?? placeholder}
          contentEditable
          suppressContentEditableWarning
          onInput={emit}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          onKeyUp={refreshActive}
          onMouseUp={refreshActive}
          style={inline ? { minHeight: "1.4em" } : { minHeight: `${minRows * 1.65 + 1}rem` }}
          className={`${
            inline ? "px-0.5 py-0 leading-snug" : "text-bone max-h-[28rem] resize-y overflow-y-auto px-3 py-2 text-sm leading-relaxed"
          } whitespace-pre-wrap outline-none [&_mark]:bg-[#fff2a8] [&_mark]:text-inherit [&_ol]:list-decimal [&_ol]:ps-6 [&_ul]:list-disc [&_ul]:ps-6`}
        />
      </div>
    </div>
  );
}
