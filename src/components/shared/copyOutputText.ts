/** Copy only the explicitly selected output, without modifying it. */
export const copyOutputText = async (
  text: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined = typeof navigator === "undefined"
    ? undefined : navigator.clipboard,
): Promise<void> => {
  if (text.length === 0) throw new Error("No output to copy.");
  if (!clipboard || typeof clipboard.writeText !== "function") {
    throw new Error("Clipboard unavailable.");
  }
  await clipboard.writeText(text);
};
