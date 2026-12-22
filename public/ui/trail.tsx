import { memo } from 'react';

// The light and dark palettes share a silhouette. All colors come from the active theme.
export const Trail = memo(function Trail() {
  return (
    <svg
      className="trail"
      viewBox="0 0 720 600"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="haze" x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".58" stopColor="var(--horizon)" />
        </linearGradient>
        <linearGradient id="sunlight" x2=".2" y2="1">
          <stop stopColor="var(--sun)" />
          <stop offset="1" stopColor="var(--horizon)" />
        </linearGradient>
        <linearGradient id="meadow" x2=".65" y2="1">
          <stop stopColor="var(--grass)" />
          <stop offset="1" stopColor="var(--hill)" />
        </linearGradient>
        <path
          id="fir"
          d="M0 0l-3 15 1-1-5 13 3-1-6 14 4-2-7 14 5-2-8 16 6-2-9 16 7-2-9 13 19-4v13h4V87l18 3-8-13 6 2-9-17 6 3-8-16 5 2-7-15 4 2-6-14 3 2-5-13 1 1Z"
        />
        <g id="grove">
          <use href="#fir" transform="translate(0 26) scale(.72)" />
          <use href="#fir" x="22" />
          <use href="#fir" transform="translate(40 43) scale(.57)" />
          <use href="#fir" transform="translate(57 16) scale(.84)" />
          <use href="#fir" transform="translate(71 34) scale(.66)" />
        </g>
        <g id="wood">
          {Array.from({ length: 9 }, (_, i) => (
            <use
              key={i}
              href="#grove"
              transform={`translate(${i * 26} 0) scale(.37 ${0.42 + ((i * 7) % 5) * 0.045})`}
            />
          ))}
        </g>
        <pattern id="grain" width="160" height="160" patternUnits="userSpaceOnUse">
          <filter id="paper-grain" x="0" y="0" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency=".67"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="160" height="160" filter="url(#paper-grain)" />
        </pattern>
      </defs>
      <rect width="720" height="600" fill="url(#haze)" />
      <circle className="trail-sun" cx="483" cy="184" r="73" fill="url(#sunlight)" />
      <g fill="var(--paper)" opacity=".55">
        <path d="M16 130q17-9 52-7c35-21 56-9 72-4 36-8 39 5 57 4 20-1 35 1 52 7Z" />
        <path d="M361 161q25-7 51-6c47-13 52 0 75 1 26-2 48 2 58 5Z" />
        <path d="M571 82q21-7 53-6c37-18 58-10 73-3l29-1v10Z" />
      </g>
      <g className="birds" stroke="var(--text)" strokeWidth="2" fill="none">
        <path d="M247 108q9-2 14 4 2-7 11-10M283 87q6-1 9 3 3-5 8-6M314 111q6-2 10 2 2-5 8-6" />
      </g>
      <path
        fill="var(--distant)"
        d="M0 196l51-11 45 12 23-5 27 9 30-10 39 13 19-2 54 21 24-2 24 8 46-13 26 2 23-8 49 13 52-24 34 3 46-22 25 6 29-20 54-7v300H0Z"
      />
      <path
        fill="var(--ridge)"
        d="M0 217l39-13 21 9 32 4 60 30 55-11 28 8 30-5 73 32 39-2 48-18 25-2 32-19 31 5 23-8 73 30 111-8v223H0Z"
      />
      <path
        fill="var(--pine)"
        opacity=".72"
        d="M720 214q-56-6-115 30c-19 12-55 14-99 31-105 43-128 22-219 59L0 333v116h720Z"
      />
      <g fill="var(--pine)">
        <use href="#wood" transform="translate(-13 206) skewY(15)" />
        <use href="#wood" transform="translate(184 269) skewY(10) scale(.8 .55)" />
        <path d="M0 234c108 30 182 54 260 65 108 15 143 50 250 51l210 10v120H0Z" />
      </g>
      <g fill="var(--hill)">
        <use href="#wood" transform="translate(446 321) skewY(-12) scale(1.3 1)" />
        <path d="M720 285c-87-1-170 61-290 63S118 370 0 411v160h720Z" />
      </g>
      <path fill="url(#meadow)" d="M0 296c87 4 192 42 310 61 151 25 232 7 410 35v208H0Z" />
      <path fill="var(--hill)" d="M720 358c-167-22-250 74-447 67L0 446v154h720Z" />
      <path fill="var(--grass)" d="M0 392c153-18 209 58 407 63 152 4 227 24 313 65v80H0Z" />
      <path fill="var(--pine)" d="M720 437c-157-5-212 87-437 79L0 530v70h720Z" />
      <path
        fill="var(--path)"
        d="M354 362c-85 20 171 8 89 36-54 18-205 35-124 49 112 18 204 15 188 52-11 29-180 47-217 101H157c43-72 360-99 302-114-57-15-169-16-190-38-25-27 116-36 169-53 77-24-164-11-84-33Z"
      />
      <g fill="var(--forest)">
        <use href="#grove" transform="translate(-8 194) scale(2.2 2.45)" />
        <use href="#grove" transform="translate(142 316) scale(.98 1.24)" />
        <use href="#grove" transform="translate(563 297) scale(1.25 1.66)" />
        <use href="#fir" transform="translate(663 117) scale(3.6 3.04)" />
        <use href="#fir" transform="translate(720 78) scale(3.8 3.6)" />
        <path d="M0 394c63-12 103 17 159 26 42 7 67 17 101 35-129-29-182 9-260 1Zm720 4c-82 7-127 42-218 66 66 13 156-20 218-10Z" />
      </g>
      <g fill="var(--shade)">
        <path d="M0 464c131-3 184 35 261 54-112 13-145 60-173 82H0Zm720-9c-80 17-120 70-207 97l-103 48h310Z" />
        <use href="#fir" transform="translate(1 193) scale(4.5 3.8)" />
        <use href="#fir" transform="translate(91 310) scale(2.25 2.14)" />
        <use href="#fir" transform="translate(631 348) scale(1.9 1.84)" />
        <use href="#fir" transform="translate(684 252) scale(3.2 3.1)" />
        <use href="#grove" transform="translate(451 517) scale(.8 1.03)" />
      </g>
      <g stroke="var(--hill)" strokeWidth="2" fill="none">
        <path d="M92 477l-5-7m8 6 1-10m4 10 5-6m55 7-2-5m6 5 4-5m202 23-5-7m10 7v-8m3 8 4-5M245 412l-2-4m6 5 1-6m319 99v-8m-4 9-5-6m-196 80-3-7m8 5 4-6" />
      </g>
      <g fill="var(--path)">
        <circle cx="87" cy="470" r="3" />
        <circle cx="96" cy="466" r="2" />
        <circle cx="106" cy="470" r="2.5" />
        <circle cx="160" cy="472" r="2.5" />
        <circle cx="365" cy="488" r="2" />
        <circle cx="375" cy="487" r="3" />
        <circle cx="382" cy="490" r="2" />
        <circle cx="560" cy="501" r="2" />
        <circle cx="569" cy="498" r="3" />
      </g>
      <rect width="720" height="600" fill="url(#grain)" opacity=".16" />
    </svg>
  );
});
