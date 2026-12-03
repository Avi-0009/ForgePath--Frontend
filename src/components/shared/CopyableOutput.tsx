import { useRef, useState, type ReactNode } from "react";
import { Check, Copy, LoaderCircle } from "lucide-react";
import { copyOutputText } from "./copyOutputText";

type CopyTextButtonProps = {
  text: string | null | undefined;
  label: string;
  showLabel?: boolean;
};

type CopyFeedback = {
  text: string;
  status: "copying" | "copied" | "error";
};

export const CopyTextButton = ({ text, label }: CopyTextButtonProps) => {
  const [feedback, setFeedback] = useState<CopyFeedback | null>(null);
  const sequence = useRef(0);
  const status = feedback && feedback.text === text ? feedback.status : null;
  const copy = async () => {
    if (!text || status === "copying") return;
    const request = ++sequence.current;
    setFeedback({ text, status: "copying" });
    try {
      // Keep the clipboard call in the user gesture; never copy automatically.
      await copyOutputText(text);
      if (sequence.current === request) setFeedback({ text, status: "copied" });
    } catch {
      if (sequence.current === request) setFeedback({ text, status: "error" });
    }
  };
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center justify-end gap-2">
      <button type="button" className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-app-muted transition-colors hover:bg-app-panel3 hover:text-app-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-accent disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={`Copy ${label}`}
        title={status === "copied" ? `${label} copied` : status === "copying" ? `Copying ${label}…` : `Copy ${label}`}
        disabled={!text || status === "copying"} onClick={() => void copy()}>
        {status === "copied" ? <Check size={16} aria-hidden="true" className="text-status-green" />
          : status === "copying" ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          : <Copy size={16} aria-hidden="true" />}
      </button>
      <span role="status" className={status === "error" ? "text-micro text-status-amber" : "sr-only"}>
        {status === "error" ? "Copy failed. Select the text manually." : status === "copied" ? `${label} copied.` : ""}
      </span>
    </span>
  );
};

type CopyableOutputProps = CopyTextButtonProps & { children: ReactNode };

export const CopyableOutput = ({ text, label, children }: CopyableOutputProps) => (
  <div className="min-w-0">
    <div className="flex justify-end gap-2 py-1">
      <CopyTextButton text={text} label={label} />
    </div>
    {children}
  </div>
);
