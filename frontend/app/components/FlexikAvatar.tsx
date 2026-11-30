"use client";

import { ReactNode, useId } from "react";

// Flexik, the assistant's character: a small friendly robot in the brand
// green with gold accents. idle blinks, thinking looks up with dots, happy smiles with closed eyes.
export type FlexikMood = "idle" | "thinking" | "happy";

export default function FlexikAvatar({ size = 48, mood = "idle", className = "" }: { size?: number; mood?: FlexikMood; className?: string }) {
  const id = useId().replace(/:/g, "");
  const eyeY = mood === "thinking" ? 28 : 30;
  const eyeShift = mood === "thinking" ? 2 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="Flexik">
      <defs>
        <linearGradient id={`${id}-head`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0b8a57" />
          <stop offset="1" stopColor="#00613C" />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor="#fff7c2" />
          <stop offset="1" stopColor="#CFB40B" />
        </radialGradient>
      </defs>

      {/* Antenna with a light that pulses (faster while thinking). */}
      <line x1="32" y1="11" x2="32" y2="5.5" stroke="#CFB40B" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="32" cy="4.6" r="3.4" fill={`url(#${id}-glow)`}>
        <animate attributeName="opacity" values="1;0.45;1" dur={mood === "thinking" ? "0.8s" : "2.4s"} repeatCount="indefinite" />
      </circle>

      {/* Ears. */}
      <rect x="3.5" y="24" width="6" height="13" rx="3" fill="#CFB40B" />
      <rect x="54.5" y="24" width="6" height="13" rx="3" fill="#CFB40B" />

      {/* Head and face screen. */}
      <rect x="8" y="10" width="48" height="41" rx="15" fill={`url(#${id}-head)`} />
      <rect x="13.5" y="17" width="37" height="27" rx="11" fill="#eefaf3" />

      {mood === "happy" ? (
        <>
          <path d="M21.5 30.5 Q25 26 28.5 30.5" stroke="#023a23" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M35.5 30.5 Q39 26 42.5 30.5" stroke="#023a23" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          {[25, 39].map((cx) => (
            <g key={cx}>
              <ellipse cx={cx + eyeShift} cy={eyeY} rx="3.7" ry="4.6" fill="#023a23">
                {mood === "idle" && <animate attributeName="ry" values="4.6;4.6;0.5;4.6" keyTimes="0;0.92;0.96;1" dur="4.2s" repeatCount="indefinite" />}
              </ellipse>
              <circle cx={cx + eyeShift + 1.3} cy={eyeY - 1.6} r="1.2" fill="#fff" />
            </g>
          ))}
        </>
      )}

      {/* Mouth: a smile, a bigger one when happy, a small "o" while thinking. */}
      {mood === "thinking" ? (
        <circle cx="32" cy="37.5" r="1.8" fill="#023a23" />
      ) : (
        <path d={mood === "happy" ? "M25.5 35.5 Q32 42 38.5 35.5" : "M27 36 Q32 40 37 36"} stroke="#023a23" strokeWidth="2.3" fill="none" strokeLinecap="round" />
      )}

      {/* Cheeks. */}
      <circle cx="19.5" cy="36" r="2.3" fill="#CFB40B" opacity="0.45" />
      <circle cx="44.5" cy="36" r="2.3" fill="#CFB40B" opacity="0.45" />

      {/* Collar with a gold button. */}
      <rect x="21" y="50" width="22" height="9" rx="4.5" fill="#00613C" />
      <circle cx="32" cy="54.5" r="2.2" fill="#CFB40B" />

      {mood === "thinking" &&
        [0, 1, 2].map((i) => (
          <circle key={i} cx={50 + i * 4.5} cy={14 - i * 3} r={1.4 + i * 0.4} fill="#CFB40B">
            <animate attributeName="opacity" values="0.2;1;0.2" dur="1.2s" begin={`${i * 0.2}s`} repeatCount="indefinite" />
          </circle>
        ))}
    </svg>
  );
}

// Flexik saying something: the avatar next to a speech bubble.
export function FlexikSays({ children, mood = "idle", className = "" }: { children: ReactNode; mood?: FlexikMood; className?: string }) {
  return (
    <div className={`flex items-end gap-2.5 ${className}`}>
      <FlexikAvatar size={40} mood={mood} className="shrink-0" />
      <div className="relative rounded-2xl rounded-bl-md border bg-card px-3.5 py-2.5 text-sm text-foreground shadow-sm">{children}</div>
    </div>
  );
}
