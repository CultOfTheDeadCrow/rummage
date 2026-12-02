// The platform-split seam for copying text (SYNC-02): clipboard.web.ts uses the browser clipboard,
// clipboard.native.ts rejects until native builds exist.

/** Copies text to the clipboard. Rejects when it could not (the caller shows how to copy by hand). */
export declare function copyText(text: string): Promise<void>;
