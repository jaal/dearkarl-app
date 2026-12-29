import React from "react";

/**
 * The Dropbox mark (the four-lobed box, Dropbox's public logo asset), used
 * only to label the Dropbox sign-in buttons, as Dropbox's logo guidelines
 * allow. This is the official open-shape path.
 */
export default function DropboxIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M4.02 1.09 8 3.62 4.02 6.15 0 3.62l4.02-2.53Zm7.96 0L16 3.62l-4.02 2.53L8 3.62l3.98-2.53ZM4.02 7.02 8 9.55l-3.98 2.53L0 9.55l4.02-2.53Zm7.96 0L16 9.55l-4.02 2.53L8 9.55l3.98-2.53ZM8 11.18l3.98 2.53L8 16.24l-3.98-2.53L8 11.18Z" />
    </svg>
  );
}
