import React from "react";

/**
 * Microsoft's mark (the four-colour square), used only to label the Microsoft
 * sign-in buttons, as Microsoft's brand guidelines allow. Four squares, one
 * per colour, laid out in a 2x2 grid.
 */
export default function MicrosoftIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="1" width="6.6" height="6.6" fill="#f25022" />
      <rect x="8.4" y="1" width="6.6" height="6.6" fill="#7fba00" />
      <rect x="1" y="8.4" width="6.6" height="6.6" fill="#00a4ef" />
      <rect x="8.4" y="8.4" width="6.6" height="6.6" fill="#ffb900" />
    </svg>
  );
}
