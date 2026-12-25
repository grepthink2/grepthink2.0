/**
 * The brand's slug, on end with its head down: the body, the mantle and the two eyes on their stalks from
 * design/assets/slug.svg, drawn here so that tokens colour them. Its finest lines would not show at this size.
 */
export default function SlugMark() {
  return (
    <svg
      viewBox="0 0 48 96"
      width="24"
      height="48"
      fill="none"
      stroke="var(--gt-ucsc-blue-text)"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="translate(48 0) rotate(90)">
        <path
          d="M3 40C10 37 22 27 38 24C50 20.5 64 21 74 25C80 27 86 28 90 31C91 34 88 36.5 84 37C80 37.5 78 39 74 40Z"
          fill="var(--gt-gold)"
        />
        {/* The last two are dots: a line of no length with round ends. */}
        <path d="M74 25C68 30 54 31 40 26.5M80 26.5C81.5 22.5 83.5 18.5 86 15M84 27.5C86.5 24 89 21 91 20M86.3 14.6h0M91.3 19.6h0" />
      </g>
    </svg>
  );
}
