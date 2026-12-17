/** Bottom bar icons, drawn here (no icon package). Filled = current tab, outline = the others. */

const PAPER = "var(--paper)";

function Svg({ filled, children }: { filled: boolean; children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={26}
      height={26}
      aria-hidden="true"
      focusable="false"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {children}
    </svg>
  );
}

type IconProps = { filled: boolean };

function House({ filled }: IconProps) {
  return (
    <Svg filled={filled}>
      <path d="M3 11 12 3l9 8v10h-6v-6H9v6H3z" />
    </Svg>
  );
}

function Pot({ filled }: IconProps) {
  return (
    <Svg filled={filled}>
      <path d="M4 10h16v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" />
      <path d="M2 12h2M20 12h2M8 6h8" fill="none" />
    </Svg>
  );
}

function Wallet({ filled }: IconProps) {
  return (
    <Svg filled={filled}>
      <path d="M3 6h15a3 3 0 0 1 3 3v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <circle cx={16.5} cy={14} r={1.3} fill={filled ? PAPER : "currentColor"} stroke="none" />
    </Svg>
  );
}

function Hammer({ filled }: IconProps) {
  return (
    <Svg filled={filled}>
      <path d="M3 4h14v6H3z" />
      <path d="M8 10h4v11H8z" />
    </Svg>
  );
}

function WashingMachine({ filled }: IconProps) {
  return (
    <Svg filled={filled}>
      <path d="M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" />
      <circle cx={12} cy={14} r={4.5} fill={filled ? PAPER : "none"} stroke={filled ? "none" : "currentColor"} />
      <circle cx={7.5} cy={5.5} r={1} fill={filled ? PAPER : "currentColor"} stroke="none" />
    </Svg>
  );
}

function Bulb({ filled }: IconProps) {
  return (
    <Svg filled={filled}>
      <path d="M9 17v-2.2A6 6 0 1 1 15 14.8V17z" />
      <path d="M10 21h4" fill="none" />
    </Svg>
  );
}

const ICONS: Record<string, (p: IconProps) => React.JSX.Element> = {
  "/": House,
  "/inventory": Pot,
  "/expenses": Wallet,
  "/projects": Hammer,
  "/chores": WashingMachine,
  "/smart-home": Bulb,
};

export function TabIcon({ href, filled }: { href: string; filled: boolean }) {
  const Icon = ICONS[href];
  return Icon ? <Icon filled={filled} /> : null;
}
