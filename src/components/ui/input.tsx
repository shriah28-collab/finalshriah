import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, onWheel, inputMode, ...props }, ref) => {
    // Number fields: show the numeric keypad on phones and stop the mouse
    // wheel from silently changing a typed amount.
    const numeric = type === "number";
    const intStep = props.step === "1" || props.step === 1;
    return (
      <input
        type={type}
        inputMode={inputMode ?? (numeric ? (intStep ? "numeric" : "decimal") : undefined)}
        onWheel={
          numeric
            ? (e) => {
                if (document.activeElement === e.currentTarget) e.currentTarget.blur();
                onWheel?.(e);
              }
            : onWheel
        }
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
