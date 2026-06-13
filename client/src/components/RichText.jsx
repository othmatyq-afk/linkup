/* Render plain text with URLs turned into safe links. React escapes by
   default, so this is XSS-safe without manual escaping. */

const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

export function RichText({ text }) {
  const str = String(text ?? '');
  // split() with a capturing group keeps the delimiters: odd indices are URLs.
  const parts = str.split(URL_RE);
  return (
    <>
      {parts.map((part, i) => (
        i % 2 === 1
          ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>
          : <span key={i}>{part}</span>
      ))}
    </>
  );
}
