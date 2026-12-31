import { useState } from "react";
import { Field } from "./ui";

/** Other names for a library entry, typed as one line with commas. */
export function AliasField({ value, onChange, placeholder }: { value: string[]; onChange: (names: string[]) => void; placeholder: string }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <Field
      label="Also called (optional)"
      hint="Other names people might search for, with commas between them."
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        const names = e.target.value.split(",").map((n) => n.trim().slice(0, 80)).filter((n) => n.length > 1);
        onChange([...new Set(names)].slice(0, 12));
      }}
    />
  );
}
