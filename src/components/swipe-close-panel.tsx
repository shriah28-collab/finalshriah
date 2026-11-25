import * as React from "react";
import { useSwipeDismiss, type SwipeDismissOptions } from "@/hooks/use-swipe-dismiss";

type Props = React.HTMLAttributes<HTMLDivElement> & SwipeDismissOptions & { onClose: () => void };

/** A <div> that closes itself with a pull-down gesture on phones (custom overlays / viewers). */
export const SwipeClosePanel = React.forwardRef<HTMLDivElement, Props>(function SwipeClosePanel(
  { onClose, disabled, confirmDirty, ...rest },
  _ref,
) {
  const ref = useSwipeDismiss({ onClose, disabled, confirmDirty: confirmDirty ?? false });
  return <div ref={ref} {...rest} />;
});
