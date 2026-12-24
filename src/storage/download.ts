/**
 * Hands a text file to the browser as a download.
 *
 * The file is built in memory and offered through a temporary link, so
 * nothing is sent to a server.
 */
export function downloadTextFile(
  fileName: string,
  text: string,
  mimeType: string,
): void {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before the data is freed.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
