// The platform-split seam for the box symbols switch: boxStorage.web.ts keeps it in the browser,
// boxStorage.native.ts for the app session until native builds get a settings store.

/** The stored switch; false when nothing is stored or storage cannot be read. */
export declare function readBoxSymbols(): boolean;
/** Stores the switch. Never throws. */
export declare function writeBoxSymbols(on: boolean): void;
