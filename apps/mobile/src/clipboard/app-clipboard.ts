import Pass1Clipboard from "../../modules/pass1-clipboard/src/Pass1ClipboardModule";
import { createClipboard } from "./clipboard";

/** The app's one clipboard, on the native module. */
export const clipboard = createClipboard(Pass1Clipboard);
