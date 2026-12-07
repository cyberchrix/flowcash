"use client";

import { useRef } from "react";
import { useLocale } from "@/contexts/LocaleContext";

const PIN_LENGTH = 6;

export function DevicePinInput({ label, value, onChange, disabled, autoFocus = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useLocale();
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = value.padEnd(PIN_LENGTH, " ").split("");

  const focusDigit = (index: number) => inputs.current[index]?.focus();
  const setDigit = (index: number, digit: string) => {
    const next = [...digits];
    next[index] = digit || " ";
    onChange(next.join("").trimEnd());
  };

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="mb-1.5 text-sm text-gray-700 dark:text-gray-300">{label}</legend>
      <div className="grid w-full max-w-[19rem] grid-cols-6 gap-1.5 sm:gap-2">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(element) => { inputs.current[index] = element; }}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus={autoFocus && index === 0}
            maxLength={1}
            aria-label={t("devicePinDigit", { label, position: index + 1 })}
            value={digit.trim()}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const next = event.target.value.replace(/\D/g, "");
              if (!next && event.target.value) return;
              setDigit(index, next);
              if (next && index < PIN_LENGTH - 1) focusDigit(index + 1);
            }}
            onPaste={(event) => {
              event.preventDefault();
              const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, PIN_LENGTH);
              if (!pasted) return;
              const start = pasted.length === PIN_LENGTH ? 0 : index;
              const next = [...digits];
              const fill = pasted.slice(0, PIN_LENGTH - start);
              next.splice(start, fill.length, ...fill);
              onChange(next.join("").trimEnd());
              focusDigit(Math.min(start + fill.length, PIN_LENGTH - 1));
            }}
            onKeyDown={(event) => {
              if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
              if (event.key === "Backspace" && digit === " " && index > 0) {
                event.preventDefault();
                setDigit(index - 1, "");
                focusDigit(index - 1);
              }
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                const next = index + (event.key === "ArrowLeft" ? -1 : 1);
                if (next >= 0 && next < PIN_LENGTH) {
                  event.preventDefault();
                  focusDigit(next);
                }
              }
            }}
            className="min-h-11 w-full min-w-0 rounded-xl border border-gray-200 bg-white text-center text-base text-gray-900 outline-none focus:border-flow-primary focus:ring-2 focus:ring-flow-primary/20 disabled:opacity-60 dark:border-white/10 dark:bg-[#12141A] dark:text-white"
          />
        ))}
      </div>
    </fieldset>
  );
}
