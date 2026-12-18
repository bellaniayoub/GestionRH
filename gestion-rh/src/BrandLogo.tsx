import { useId } from "react";

type BrandLogoProps = {
  size?: number;
  className?: string;
};

export default function BrandLogo({ size = 40, className }: BrandLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `rh-bg-${uid}`;
  const lettersId = `rh-letters-${uid}`;
  const checkId = `rh-check-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={bgId}
          x1="4"
          y1="4"
          x2="60"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#134e4a" />
          <stop offset="100%" stopColor="#0b3b38" />
        </linearGradient>
        <linearGradient
          id={lettersId}
          x1="12"
          y1="24"
          x2="52"
          y2="50"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
        <linearGradient
          id={checkId}
          x1="36"
          y1="42"
          x2="55"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#99f6e4" />
        </linearGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${bgId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke="#5eead4"
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />

      <circle cx="14.5" cy="17.5" r="3.6" fill="#5eead4" />
      <circle cx="38" cy="17.5" r="3.6" fill="#5eead4" />

      <path
        d="M11.5 25H23.2C28 25 31 27.9 31 32.3C31 35.6 29.1 38.1 26.1 39L31.4 49H24.6L20 39.8H17.5V49H11.5V25ZM17.5 29.8V35.2H22.4C24.2 35.2 25.3 34.1 25.3 32.5C25.3 30.9 24.2 29.8 22.4 29.8H17.5Z"
        fill={`url(#${lettersId})`}
      />

      <path
        d="M35 25H41V34.2H46V25H52V49H46V39.4H41V49H35V25Z"
        fill={`url(#${lettersId})`}
      />

      <path
        d="M36 37L42.2 43.2L54.8 21.5"
        stroke="#0b3b38"
        strokeWidth="6.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M36 37L42.2 43.2L54.8 21.5"
        stroke={`url(#${checkId})`}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
