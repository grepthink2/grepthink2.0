/** "Press **Start** now" as text, with the control's name in <strong>. */
export function StepText({ text }: { text: string }) {
  // Split at the marks, every second part is a name.
  return text.split('**').map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part));
}
