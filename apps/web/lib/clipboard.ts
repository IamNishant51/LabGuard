/** Copy text. `navigator.clipboard` exists only on https or localhost, but lab
 *  staff open the console at http://<server-ip>:3000, so fall back to a
 *  temporary textarea there. Throws when neither way works. */
export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  const previous = document.activeElement as HTMLElement | null;
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  previous?.focus();
  if (!copied) throw new Error("copy failed");
}
