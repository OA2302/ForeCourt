import { useId } from 'react';

/**
 * The platform's mark: a slanted F whose middle bar carries a car.
 *
 * Drawn inline rather than loaded as an image, so it is sharp at any size
 * and costs no request. These are the same shapes as
 * public/brand/forecourt-mark.svg, so change the two together. Every edge
 * shares one 28-degree slant. The pieces are
 * drawn upright and slanted as a group, while the car is drawn level, the
 * way a car sits on a road. Its side window is cut out, so whatever is
 * behind the mark shows through it.
 *
 * `white` swaps the dark bar for white, for a dark background.
 */
const SLANT = 'matrix(1 0 -0.53171 1 159.51 0)';
const BLADE = 'M40 0 L213 0 Q225 0 225 12 L225 54 Q225 66 213 66 L84 66 C42 66 2 80 -38 120 C-40 70 -16 18 18 4 Q28 0 40 0 Z';
const BAR = 'M0 105 Q0 100 5 100 L242 100 Q250 100 250 108 L250 127 Q250 135 242 135 L5 135 Q0 135 0 130 Z';
const LOWER = 'M0 149 Q0 143 6 143 L227 143 Q236 143 236 152 L236 178 Q236 187 227 187 L176.5 187 Q120 187 120 243.5 L120 291 Q120 300 111 300 L6 300 Q0 300 0 294 Z';
const CAR = 'M168.34 101 C175.06 96 184.01 94 195.2 92 C208.63 83 224.29 78 246.68 77 C269.06 76 284.72 78 295.91 83 C304.87 88 311.58 91 322.77 93 C336.2 95 347.39 97 356.34 101 Z';
const GLASS = 'M206.39 92 C217.58 85 229.89 82 247.79 81.5 C266.82 81 280.25 83 291.44 89 L294.79 92 Z';

export default function BrandMark({ white = false, className = '', title, size, style, ...rest }) {
  const id = `bm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      viewBox="0 0 385 300"
      className={`brand-mark ${className}`.trim()}
      style={size ? { height: size, ...style } : style}
      {...(title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true, focusable: 'false' })}
      {...rest}
    >
      <defs>
        <linearGradient id={`${id}t`} gradientUnits="userSpaceOnUse" x1="70" y1="0" x2="365" y2="0">
          <stop offset="0" stopColor="#062a63" />
          <stop offset=".55" stopColor="#0a67c8" />
          <stop offset="1" stopColor="#16c2ff" />
        </linearGradient>
        <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1="317" y1="142" x2="0" y2="300">
          <stop offset="0" stopColor="#0a9bff" />
          <stop offset=".5" stopColor="#1a63ff" />
          <stop offset="1" stopColor="#3127f2" />
        </linearGradient>
        <mask id={`${id}g`} maskUnits="userSpaceOnUse" x="0" y="0" width="395" height="300">
          <rect width="395" height="300" fill="#fff" />
          <path d={GLASS} fill="#000" />
        </mask>
      </defs>
      <path d={BLADE} transform={SLANT} fill={`url(#${id}t)`} />
      <g mask={`url(#${id}g)`} fill={white ? '#ffffff' : '#04152e'}>
        <path d={BAR} transform={SLANT} />
        <path d={CAR} />
      </g>
      <path d={LOWER} transform={SLANT} fill={`url(#${id}l)`} />
    </svg>
  );
}
