import { useId } from 'react';

interface VersaLogoProps {
  size?: number;
  className?: string;
}

export function VersaLogo({ size = 34, className = '' }: VersaLogoProps) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-label="Versa Logo"
    >
      <defs>
        <clipPath id={`rw-${uid}`}>
          <path d="M 246 244 L 304 148 C 318 121.8 344 92 380 92 L 444 92 L 342 283 C 314 316 274 304 246 244 Z" />
        </clipPath>
        <clipPath id={`fr-${uid}`}>
          <path d="M 68 92 L 132 92 C 168 92 194 121.8 208 148 L 272 268 C 287 296 322 304 349 270 L 294 373 C 280 399.2 273 416 256 416 C 239 416 232 399.2 218 373 L 68 92 Z" />
        </clipPath>
        <linearGradient id={`rwb-${uid}`} x1="396" y1="92" x2="274" y2="286" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#48DA96" />
          <stop offset="38%" stopColor="#38B5A8" />
          <stop offset="74%" stopColor="#5954CC" />
          <stop offset="100%" stopColor="#692ED6" />
        </linearGradient>
        <linearGradient id={`rwe-${uid}`} x1="436" y1="96" x2="320" y2="278" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22C983" />
          <stop offset="55%" stopColor="#1DB989" />
          <stop offset="100%" stopColor="#4A5FD0" />
        </linearGradient>
        <linearGradient id={`frc-${uid}`} x1="76" y1="92" x2="210" y2="195" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#11B3DC" />
          <stop offset="100%" stopColor="#28C8EB" />
        </linearGradient>
        <linearGradient id={`fra-${uid}`} x1="92" y1="142" x2="235" y2="232" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2BC7EC" />
          <stop offset="60%" stopColor="#43D7F0" />
          <stop offset="100%" stopColor="#5CE3F4" />
        </linearGradient>
        <linearGradient id={`frm-${uid}`} x1="124" y1="184" x2="288" y2="408" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6F2FD8" />
          <stop offset="28%" stopColor="#5B48CE" />
          <stop offset="58%" stopColor="#3E82BE" />
          <stop offset="84%" stopColor="#28B996" />
          <stop offset="100%" stopColor="#20C982" />
        </linearGradient>
        <linearGradient id={`fri-${uid}`} x1="196" y1="204" x2="328" y2="378" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5368D6" stopOpacity="0.85" />
          <stop offset="35%" stopColor="#40C9BE" />
          <stop offset="72%" stopColor="#3AD59F" />
          <stop offset="100%" stopColor="#22C883" />
        </linearGradient>
      </defs>

      <g clipPath={`url(#rw-${uid})`}>
        <rect x="230" y="84" width="230" height="240" fill={`url(#rwb-${uid})`} />
        <path d="M 402 84 L 460 84 L 352 296 L 296 286 C 326 244 366 174 402 84 Z" fill={`url(#rwe-${uid})`} />
        <path d="M 244 232 C 276 226 308 242 346 274 L 336 310 L 238 296 Z" fill="#6D30DA" fillOpacity="0.45" />
      </g>

      <g clipPath={`url(#fr-${uid})`}>
        <rect x="60" y="84" width="310" height="344" fill={`url(#frc-${uid})`} />
        <path d="M 64 136 C 122 132 178 150 232 206 L 246 258 L 64 230 Z" fill={`url(#fra-${uid})`} />
        <path d="M 88 176 C 148 172 198 202 246 266 C 278 308 316 314 356 264 L 360 426 L 84 426 Z" fill={`url(#frm-${uid})`} />
        <path
          d="M 198 188 C 228 228 258 286 296 312 C 320 328 340 314 356 266 L 328 386 C 292 384 264 358 238 304 C 216 258 206 220 198 188 Z"
          fill={`url(#fri-${uid})`}
        />
      </g>
    </svg>
  );
}
