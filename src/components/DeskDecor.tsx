/**
 * Decoración del escritorio: lápiz, clip, goma, anillo de café y destellos
 * dibujados a mano con SVG/CSS (sin imágenes externas). No intercepta clics.
 */
export function DeskDecor() {
  return (
    <div className="desk-decor" aria-hidden="true">
      <svg className="decor-clip" viewBox="0 0 44 96">
        <path
          d="M14 78 V20 a10 10 0 0 1 20 0 v50 a7 7 0 0 1 -14 0 V28"
          fill="none"
          stroke="#8f8a80"
          strokeWidth="7.5"
          strokeLinecap="round"
        />
        <path
          d="M14 78 V20 a10 10 0 0 1 20 0 v50 a7 7 0 0 1 -14 0 V28"
          fill="none"
          stroke="#d3d6dc"
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <path
          d="M14.8 76 V20 a9.2 9.2 0 0 1 15.5 -6.4"
          fill="none"
          stroke="#f1f3f6"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity=".8"
        />
      </svg>

      <svg className="decor-pencil" viewBox="0 0 260 36">
        <rect x="10" y="8" width="18" height="20" rx="5" fill="#e98a97" />
        <rect x="10" y="8" width="18" height="8" rx="4" fill="#f5b3bd" opacity=".8" />
        <rect x="27" y="8" width="10" height="20" fill="#b9c0ca" />
        <line x1="32" y1="8" x2="32" y2="28" stroke="#8a93a0" strokeWidth="1.4" />
        <rect x="36" y="8" width="188" height="20" fill="#f0be2c" />
        <rect x="36" y="8" width="188" height="6" fill="#f9dc69" opacity=".85" />
        <rect x="36" y="22" width="188" height="6" fill="#d3951c" opacity=".8" />
        <polygon points="224,8 258,18 224,28" fill="#e6c69f" />
        <polygon points="246,14.6 258,18 246,21.4" fill="#3b2a20" />
      </svg>

      <svg className="decor-eraser" viewBox="0 0 120 60">
        <g>
          <rect x="6" y="10" width="98" height="36" rx="7" fill="#ef8f9b" />
          <rect x="6" y="10" width="98" height="12" rx="6" fill="#f8b7c0" opacity=".85" />
          <rect x="46" y="10" width="34" height="36" fill="#4f7fbe" />
          <rect x="46" y="10" width="34" height="8" fill="#86a9d8" opacity=".7" />
          <line x1="52" y1="14" x2="52" y2="42" stroke="#e9eef5" strokeWidth="2" strokeOpacity=".55" />
          <line x1="73" y1="14" x2="73" y2="42" stroke="#e9eef5" strokeWidth="2" strokeOpacity=".55" />
        </g>
        <circle cx="112" cy="49" r="2.6" fill="#ef8f9b" />
        <circle cx="104" cy="54" r="1.8" fill="#f3a6b0" />
        <circle cx="116" cy="54" r="1.2" fill="#ef8f9b" />
      </svg>

      <span className="decor-ring" />

      <svg className="decor-star decor-star-a" viewBox="0 0 32 32">
        <path
          d="M16 3 C18 10 20 12 28 14 C20 16 18 18 16 28 C14 18 12 16 4 14 C12 12 14 10 16 3 Z"
          fill="none"
          stroke="#ffe9bf"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <svg className="decor-star decor-star-b" viewBox="0 0 32 32">
        <path
          d="M16 4 C17.5 10 19 12 26 14 C19 15.5 17.5 17 16 26 C14.5 17 13 15.5 6 14 C13 12 14.5 10 16 4 Z"
          fill="none"
          stroke="#ffe9bf"
          strokeWidth="1.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
