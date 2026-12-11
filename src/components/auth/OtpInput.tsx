import { useState, type ChangeEvent, type ClipboardEvent, type MouseEvent } from "react";

const CODE_LENGTH = 6;
const codeSlots = Array.from({ length: CODE_LENGTH }, (_, index) => index);

type OtpInputProps = {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
};

const OtpInput = ({ id, value, onValueChange, disabled }: OtpInputProps) => {
  const [caret, setCaret] = useState<number | null>(null);
  const activeSlot = Math.min(caret ?? value.length, CODE_LENGTH - 1);

  const syncCaret = (input: HTMLInputElement) => {
    setCaret(input.selectionStart ?? input.value.length);
  };

  const handleChange = ({ currentTarget: input }: ChangeEvent<HTMLInputElement>) => {
    const digits = input.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (digits !== input.value) {
      const offset = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, "").length;
      input.value = digits;
      input.setSelectionRange(offset, offset);
    }
    syncCaret(input);
    onValueChange(digits);
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const input = event.currentTarget;
    const digits = event.clipboardData.getData("text/plain").replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (!digits) return;
    const fullCode = digits.length === CODE_LENGTH;
    const start = fullCode ? 0 : input.selectionStart ?? input.value.length;
    const end = fullCode ? input.value.length : input.selectionEnd ?? start;
    const available = CODE_LENGTH - (input.value.length - (end - start));
    input.setRangeText(digits.slice(0, available), start, end, "end");
    syncCaret(input);
    onValueChange(input.value);
  };

  const handleClick = (event: MouseEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (event.detail !== 1 || event.shiftKey || input.selectionStart !== input.selectionEnd) return;
    const { left, width } = input.getBoundingClientRect();
    const slot = Math.floor(((event.clientX - left) / width) * CODE_LENGTH);
    const index = Math.max(0, Math.min(value.length, slot));
    input.setSelectionRange(index, index < value.length ? index + 1 : index);
    syncCaret(input);
  };

  return (
    <div className="relative grid w-full min-w-0 max-w-xs grid-cols-6 gap-1.5 sm:gap-2">
      <input
        id={id}
        name="otp"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        value={value}
        disabled={disabled}
        onChange={handleChange}
        onPaste={handlePaste}
        onClick={handleClick}
        onFocus={(event) => syncCaret(event.currentTarget)}
        onSelect={(event) => syncCaret(event.currentTarget)}
        onBlur={() => setCaret(null)}
        className="peer absolute inset-0 z-10 h-full w-full cursor-text rounded-lg border-0 bg-transparent p-0 text-base text-transparent caret-transparent selection:bg-transparent disabled:cursor-not-allowed forced-color-adjust-none"
      />
      {codeSlots.map((index) => (
        <span
          key={index}
          aria-hidden="true"
          className={`grid h-11 min-w-0 place-items-center rounded-lg border border-app-line bg-app-bg font-mono text-lg font-semibold leading-none text-app-text peer-disabled:opacity-60 sm:h-12 sm:text-xl ${
            index === activeSlot ? "peer-focus:border-app-accent peer-focus:bg-app-accent-soft-hover forced-colors:peer-focus:outline-2 forced-colors:peer-focus:outline-[Highlight]" : ""
          }`}
        >
          {value[index]}
        </span>
      ))}
    </div>
  );
};

export default OtpInput;
