/**
 * The brand's slug, on end with its head down: the paths of design/assets/slug.svg, drawn here so that tokens
 * colour them.
 */
export default function SlugMark() {
  return (
    <svg
      viewBox="0 0 48 96"
      width="24"
      height="48"
      fill="none"
      stroke="var(--gt-ucsc-blue-text)"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform="translate(48 0) rotate(90)">
        <path
          d="M3 40C10 37 22 27 38 24C50 20.5 64 21 74 25C80 27 86 28 90 31C91 34 88 36.5 84 37C80 37.5 78 39 74 40Z"
          fill="var(--gt-gold)"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M74 25C68 30 54 31 40 26.5M80 26.5C81.5 22.5 83.5 18.5 86 15M84 27.5C86.5 24 89 21 91 20M90.5 32.5l3-.5M89.5 34.5l2.5 1M86.5 34.5c1 1.2 2.3 1.2 3.3.3"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx="67" cy="27.5" r="1.4" vectorEffect="non-scaling-stroke" />
        <g fill="var(--gt-ucsc-blue-text)" stroke="none">
          <circle cx="86.3" cy="14.6" r="1.5" />
          <circle cx="91.3" cy="19.6" r="1.5" />
          <circle cx="26" cy="33.5" r=".9" />
          <circle cx="48" cy="34" r=".9" />
          <circle cx="58" cy="36" r=".9" />
        </g>
      </g>
    </svg>
  );
}
