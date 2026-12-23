import React from "react";
function Light({ x, y, size }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-8 180L-3 0H4L9 180" fill="#0e1943" stroke="#789cde" />
      <g transform="rotate(12)">
        <rect x="-38" y="-18" height="36" width="76" rx="3" fill="#93cbff" />
        {Array.from({ length: 40 }, (_, i) => (
          <circle
            key={i}
            cx={(i % 10) * 7.4 - 33}
            cy={Math.floor(i / 10) * 8 - 12}
            r="3"
            fill="white"
          />
        ))}
      </g>
      <circle r="110" fill="url(#glow)" />
    </g>
  );
}
export default React.memo(function Stadium() {
  return (
    <svg
      aria-hidden="true"
      className="stadium"
      viewBox="0 0 720 310"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#11215f" />
          <stop offset=".44" stopColor="#405acd" />
          <stop offset=".68" stopColor="#9b91ed" />
          <stop offset="1" stopColor="#151d52" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="white" stopOpacity=".85" />
          <stop offset=".32" stopColor="#b3ecff" stopOpacity=".48" />
          <stop offset="1" stopColor="#4eafff" stopOpacity="0" />
        </radialGradient>
        <pattern id="fans" patternUnits="userSpaceOnUse" width="89" height="17">
          {Array.from({ length: 148 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 17) % 89}
              cy={((i * i * 73) % 37) * 0.45}
              r={i % 8 === 0 ? 1.35 : 0.8}
              fill={
                ["#87b9ff", "#868ce4", "#293e86", "#ffeccb", "#4062be"][i % 5]
              }
            />
          ))}
        </pattern>
        <linearGradient id="grass" x2="0" y2="1">
          <stop stopColor="#46ad9c" />
          <stop offset="1" stopColor="#16556d" />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0H720V310H0Z" />
      {Array.from({ length: 72 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 137) % 720}
          cy={(i * i * 31) % 144}
          r={(i % 4) * 0.32}
          fill="white"
          opacity=".65"
        />
      ))}
      <path
        fill="#97b2fa"
        opacity=".17"
        d="M720 39L336 131 720 65M720 70L510 125 720 91M201 63L518 131 0 85"
      />
      <Light x={308} y={100} size={0.74} />
      <Light x={603} y={52} size={1.1} />
      <path fill="#101d50" d="M0 106Q425 247 720 96V310H0Z" />
      <path fill="url(#fans)" d="M0 112Q425 253 720 102V310H0Z" />
      {[0, 41, 88].map((y, i) => (
        <g key={i} transform={`translate(0 ${y})`}>
          <path
            d="M0 106Q425 247 720 96"
            stroke="#0e1f59"
            strokeWidth="14"
            fill="none"
          />
          <path
            d="M0 106Q425 247 720 96"
            stroke={i === 1 ? "#8474ff" : "#8aa9ff"}
            strokeWidth="4"
            fill="none"
          />
          <path
            d="M0 102Q425 243 720 92"
            stroke="white"
            strokeDasharray="4 4"
            strokeWidth="2"
            fill="none"
          />
        </g>
      ))}
      <path
        d="M720 78L574 130 615 134 720 99M550 139L404 160 440 166 578 145"
        fill="#142565"
        stroke="#809ae8"
      />
      {Array.from({ length: 14 }, (_, i) => (
        <circle
          key={i}
          cx={716 - i * 8}
          cy={102 + i * 2.58}
          r={2}
          fill="white"
        />
      ))}
      <ellipse
        cx="370"
        cy="306"
        rx="405"
        ry="62"
        fill="url(#grass)"
        stroke="#88dcda"
        strokeWidth="3"
      />
      <ellipse
        cx="383"
        cy="310"
        rx="342"
        ry="57"
        stroke="#7fd0b0"
        strokeWidth="10"
        fill="none"
        opacity=".22"
      />
      <path d="M424 275h34l42 35h-68Z" fill="#d1be95" opacity=".7" />
    </svg>
  );
});
