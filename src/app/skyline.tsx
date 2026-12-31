export default function Skyline() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 430 125"
      fill="none"
      stroke="#534d43"
      strokeWidth="1.65"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle cx="285" cy="60" r="48" fill="#ffcc98" stroke="none" />
      <path
        d="M10 110h410M57 44h48m-40 0q8-21 24-9 9-4 12 9m240-17h54m-48 0q4-12 13-9 12-17 25 9"
        stroke="#c6bfb2"
      />
      <path
        d="M107 110V40h54v70M115 40v-8h35v8M260 110V46h36v64M300 110V60h38v50"
        fill="#d6e1dc"
      />
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M116 ${51 + i * 13}h8m7 0h8m7 0h6M268 ${56 + i * 12}h5m8 0h5`}
        />
      ))}
      <path
        d="M170 110V23h72v87M165 23v-6h82v6zM184 17V9h32v8"
        fill="#fffaf0"
      />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 25})`}>
          <path d="M181 46V31h13v15m6 0V31h12v15m6 0V31h12v15" fill="#b5cfcc" />
          <path d="M166 40h80v7h-80z" fill="#ffa16f" />
        </g>
      ))}
      {[61, 317].map((x, i) => (
        <g transform={`translate(${x} ${i * 4})`} key={x}>
          <path d="M0 106V76l26-23 26 23v30z" fill="#fffaf0" />
          <path d="M-7 77l33-30 33 30h-9L26 56 2 77z" fill="#fb8856" />
          <path d="M11 106V84h12v22m9-21h11v11H32z" fill="#bed4d1" />
        </g>
      ))}
      {[45, 145, 251, 302, 390].map((x, i) => (
        <g key={x} transform={`translate(${x} 110) scale(${i % 2 ? 0.72 : 1})`}>
          <path d="M0-10C-25-10-7-55 0-55S25-10 0-10" fill="#99b7a2" />
          <path d="M0 0v-34m0 13 6-7" />
        </g>
      ))}
      <path d="M22 110h385M258 24q6 0 8 6 3-6 8-6M128 13q5 0 7 5 2-5 7-5" />
    </svg>
  );
}
