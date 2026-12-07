import type { SVGProps } from 'react';

export function AppLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      aria-hidden="true"
      {...props}
    >
      <rect width="512" height="512" rx="96" fill="#2B4C35" />
      <path
        d="M256 76L406 130V244C406 346 342 414 256 444C170 414 106 346 106 244V130L256 76Z"
        fill="#1F3827"
        stroke="#F7F8F7"
        strokeWidth="20"
        strokeLinejoin="round"
      />
      <path
        d="M168 208L188 228L228 184"
        fill="none"
        stroke="#F7F8F7"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="258"
        y1="210"
        x2="344"
        y2="210"
        stroke="#F7F8F7"
        strokeWidth="24"
        strokeLinecap="round"
      />
      <circle cx="192" cy="284" r="14" fill="#B7D1BE" />
      <line
        x1="234"
        y1="284"
        x2="344"
        y2="284"
        stroke="#B7D1BE"
        strokeWidth="22"
        strokeLinecap="round"
      />
      <circle cx="192" cy="346" r="12" fill="#B7D1BE" opacity="0.8" />
      <line
        x1="234"
        y1="346"
        x2="314"
        y2="346"
        stroke="#B7D1BE"
        strokeWidth="20"
        strokeLinecap="round"
        opacity="0.8"
      />
    </svg>
  );
}
