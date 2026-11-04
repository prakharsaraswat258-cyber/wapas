"use client";

import { useRef } from "react";

export const CODE_LENGTH = 6;

// Six boxes for the emailed code. Typing moves forward, Backspace moves back,
// and a pasted or autofilled code (Android puts it all in one box) fills every box.
export function CodeBoxes({
  value,
  onChange,
  disabled,
  invalid,
}: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  function fillFrom(index: number, typed: string) {
    const digits = typed.replace(/\D/g, "");
    if (!digits) return;
    const next = (value.slice(0, index) + digits).slice(0, CODE_LENGTH);
    onChange(next);
    boxes.current[Math.min(next.length, CODE_LENGTH - 1)]?.focus();
  }

  return (
    <div role="group" aria-label="6-digit code" className="flex justify-between gap-2">
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={invalid || undefined}
          autoComplete={i === 0 ? "one-time-code" : "off"}
          inputMode="numeric"
          pattern="[0-9]*"
          disabled={disabled}
          value={value[i] ?? ""}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const typed = e.currentTarget.value;
            if (typed === "") return onChange(value.slice(0, i));
            // Typing into a filled box without a selection leaves both digits: keep the new one.
            const fresh = value[i] && typed.length === 2 ? typed.replace(value[i], "") : typed;
            fillFrom(i, fresh || typed);
          }}
          onPaste={(e) => {
            e.preventDefault();
            fillFrom(i, e.clipboardData.getData("text"));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !value[i] && i > 0) {
              e.preventDefault();
              onChange(value.slice(0, i - 1));
              boxes.current[i - 1]?.focus();
            } else if (e.key === "ArrowLeft" && i > 0) {
              boxes.current[i - 1]?.focus();
            } else if (e.key === "ArrowRight" && i < CODE_LENGTH - 1) {
              boxes.current[i + 1]?.focus();
            }
          }}
          className={`h-14 w-full min-w-0 rounded-card border-[1.5px] bg-white text-center font-display text-h1 font-bold text-ink outline-none focus:border-teal disabled:opacity-60 ${
            invalid ? "border-alert" : "border-line"
          }`}
        />
      ))}
    </div>
  );
}
