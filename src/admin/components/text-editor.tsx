import { Badge, clx, Hint, IconButton, Label, Text, Textarea } from "@medusajs/ui";
import { Trash } from "@medusajs/icons";
import { useId, useRef } from "react";
import { formatCost } from "../lib/cost";
import { usePreview } from "../lib/settings";

interface TextEditorProps {
  label: string;
  message: string;
  language: string;
  text: string;
  placeholders: string[];
  onChange: (text: string) => void;
  onRemove?: () => void;
}

/** One text of a message, with what the customer will read and what it costs. */
export function TextEditor({
  label,
  message,
  language,
  text,
  placeholders,
  onChange,
  onRemove,
}: TextEditorProps) {
  const id = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const { preview, isOld } = usePreview({ message, language, text });
  const losesGreek = preview?.cost?.encoding === "gsm" && /\p{Script=Greek}/u.test(text);

  /** Puts a placeholder where the cursor is. */
  function insert(placeholder: string) {
    const { selectionStart: start, selectionEnd: end } = textarea.current!;
    const inserted = `{{${placeholder}}}`;
    onChange(text.slice(0, start) + inserted + text.slice(end));
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(start + inserted.length, start + inserted.length);
    });
  }

  return (
    <div className="flex flex-col gap-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id} size="small" weight="plus">
          {label}
        </Label>
        {onRemove && (
          <IconButton size="small" variant="transparent" onClick={onRemove} type="button">
            <Trash />
            <span className="sr-only">{`Remove ${label}`}</span>
          </IconButton>
        )}
      </div>
      <Textarea
        id={id}
        ref={textarea}
        rows={3}
        maxLength={1000}
        value={text}
        onChange={({ target }) => onChange(target.value)}
      />
      <div className="flex flex-wrap gap-1">
        {placeholders.map((placeholder) => (
          <button key={placeholder} type="button" onClick={() => insert(placeholder)}>
            <Badge size="2xsmall" className="hover:bg-ui-bg-subtle-hover cursor-pointer">
              {placeholder}
            </Badge>
          </button>
        ))}
      </div>
      {text.trim() === "" && <Hint variant="error">Write a text.</Hint>}
      {preview?.problem && !isOld && <Hint variant="error">{preview.problem}</Hint>}
      {preview?.text && (
        <div
          className={clx("bg-ui-bg-subtle flex flex-col gap-y-1 rounded-lg px-3 py-2", {
            "opacity-50": isOld,
          })}
        >
          <Text size="small" className="whitespace-pre-wrap break-words">
            {preview.text}
          </Text>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {preview.cost ? formatCost(preview.cost) : preview.cost_problem}
          </Text>
          {losesGreek && (
            <Text size="xsmall" className="text-ui-fg-subtle">
              Greek arrives in capitals without accents. Up to 70 characters, it stays as you write
              it.
            </Text>
          )}
        </div>
      )}
    </div>
  );
}
