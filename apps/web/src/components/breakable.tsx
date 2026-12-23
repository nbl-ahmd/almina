import { Fragment } from 'react';

/** Lets a label such as "Antiseptics/Disinfectant" wrap after the slash instead of in the middle of a word. */
export function breakable(label: string) {
  const parts = label.split(/(?<=[/&])(?=\S)/);
  return parts.length < 2 ? label : parts.map((part, index) => <Fragment key={index}>{index ? <wbr /> : null}{part}</Fragment>);
}
