/** Hands the visitor a file made on this device. */
export function downloadText(name: string, text: string, type = "text/csv") {
  // The mark at the start makes Excel read ₹ and accented letters correctly.
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: `${type};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser needs the address for a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
