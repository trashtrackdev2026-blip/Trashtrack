import type { ComponentProps } from "react";

type RecordCellProps = ComponentProps<"td"> & {
  label?: string;
  mobile?: "title" | "actions" | "full";
};

/** Keep the native table on desktop and give each field a visible label in phone cards. */
export function RecordCell({ label, mobile, children, ...props }: RecordCellProps) {
  return <td {...props} role="cell" data-mobile-cell={mobile}>
    {label && <span className="tt-record-label" aria-hidden="true">{label}</span>}
    {children}
  </td>;
}
