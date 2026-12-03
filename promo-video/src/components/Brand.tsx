import React from "react";
import { interpolate, useCurrentFrame } from "remotion";

export const COLORS = {
  ink: "#141414",
  inkMuted: "#525252",
  inkSubtle: "#737373",
  surface: "#ffffff",
  paper: "#f6f5f0",
  paperWarm: "#efeede",
  border: "#e5e4df",
  borderStrong: "#cfcec8",
  accent: "#ffdf00",
  accentSoft: "#fff8c2",
  redStripe: "#c24b4b",
  blueStripe: "#3d6289",
};

const STAMP_EDGE = `M2 2 h5 l3 3 3 -3 h3 l3 3 3 -3 h2 l3 3 3 -3 h3 l3 3 3 -3 h5
 v5 l-3 3 3 3 v3 l-3 3 3 3 v2 l-3 3 3 3 v3 l-3 3 3 3 v5
 h-5 l-3 -3 -3 3 h-3 l-3 -3 -3 3 h-2 l-3 -3 -3 3 h-3 l-3 -3 -3 3 H2
 v-5 l3 -3 -3 -3 v-3 l3 -3 -3 -3 v-2 l3 -3 -3 -3 v-3 l3 -3 -3 -3 Z`;

export const StampLogo: React.FC<{ size?: number; style?: React.CSSProperties }> = ({
  size = 56,
  style,
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="-4 -4 54 54"
      style={{ display: "block", filter: "drop-shadow(0 6px 14px rgba(20,20,20,0.14))", ...style }}
    >
      <path
        fill="#ffffff"
        stroke="#ffffff"
        strokeWidth="5"
        strokeLinejoin="miter"
        d={STAMP_EDGE}
      />
      <rect x="6" y="6" width="34" height="34" fill={COLORS.accent} />
      <g fill={COLORS.ink}>
        <rect x="16" y="15" width="5" height="16" rx="1.25" />
        <rect x="25" y="15" width="5" height="16" rx="1.25" />
      </g>
    </svg>
  );
};

export const EnvelopePattern: React.FC<{ opacity?: number; speed?: number }> = ({
  opacity = 0.055,
  speed = 0.35,
}) => {
  const frame = useCurrentFrame();
  const driftX = (frame * speed) % 162;
  const driftY = (frame * speed * 0.5) % 130;

  return (
    <svg
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        color: COLORS.ink,
        opacity,
        pointerEvents: "none",
      }}
    >
      <defs>
        <g
          id="promo-envelope"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        >
          <rect x="-18" y="-12" width="36" height="24" rx="3" />
          <path d="m-17 -10 15 11q2 1.5 4 0l15 -11" />
        </g>
        <pattern
          id="promo-envelope-tile"
          patternUnits="userSpaceOnUse"
          width="162"
          height="130"
          patternTransform={`translate(${driftX} ${driftY})`}
        >
          <use href="#promo-envelope" transform="translate(36 32) rotate(-10)" />
          <use href="#promo-envelope" transform="translate(117 97) rotate(7)" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#promo-envelope-tile)" />
    </svg>
  );
};

export const WavyUnderline: React.FC<{ width?: number; color?: string }> = ({
  width = 160,
  color = COLORS.accent,
}) => (
  <svg
    width={width}
    height={10}
    viewBox={`0 0 ${width} 10`}
    fill="none"
    style={{ display: "block" }}
  >
    <path
      d={Array.from({ length: Math.ceil(width / 16) + 1 }, (_, i) => {
        const x = i * 16;
        return i === 0 ? `M 0 5` : `Q ${x - 12} 1, ${x - 8} 5 T ${x} 5`;
      }).join(" ")}
      stroke={color}
      strokeWidth="3.5"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
);

export const KickerBadge: React.FC<{ label: string }> = ({ label }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: "7px 16px",
      borderRadius: 999,
      background: COLORS.surface,
      border: `1.5px solid ${COLORS.border}`,
      boxShadow: "0 2px 8px rgba(20,20,20,0.04)",
      fontFamily: "var(--font-sans)",
      fontSize: 15,
      fontWeight: 600,
      letterSpacing: "0.08em",
      textTransform: "uppercase",
      color: COLORS.inkMuted,
      whiteSpace: "nowrap",
      flexShrink: 0,
    }}
  >
    <span
      style={{
        width: 9,
        height: 9,
        borderRadius: 999,
        background: COLORS.accent,
        border: `1.5px solid ${COLORS.ink}`,
      }}
    />
    {label}
  </div>
);

export interface CaptionStep {
  from: number;
  kicker: string;
  headline: string;
  pill?: string;
}

export const SyncedCaptionBar: React.FC<{
  steps: CaptionStep[];
  maxWidth?: number;
}> = ({ steps, maxWidth = 1480 }) => {
  const frame = useCurrentFrame();
  let activeIdx = 0;
  for (let i = 0; i < steps.length; i++) {
    if (frame >= steps[i].from) activeIdx = i;
  }
  const active = steps[activeIdx];
  const localFrame = frame - active.from;
  const opacity = interpolate(localFrame, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const translateY = interpolate(localFrame, [0, 14], [12, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        width: "100%",
        maxWidth,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 28,
        minHeight: 86,
        zIndex: 3,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 24,
          opacity,
          transform: `translateY(${translateY}px)`,
        }}
      >
        <KickerBadge label={active.kicker} />
        <h2
          style={{
            fontFamily: "var(--font-serif)",
            fontSize: 46,
            fontWeight: 600,
            lineHeight: 1.1,
            letterSpacing: "-0.025em",
            color: COLORS.ink,
            whiteSpace: "nowrap",
          }}
        >
          {active.headline}
        </h2>
      </div>
      {active.pill && (
        <div
          style={{
            padding: "11px 22px",
            borderRadius: 12,
            background: COLORS.surface,
            border: `1.5px solid ${COLORS.borderStrong}`,
            fontFamily: "var(--font-sans)",
            fontSize: 16.5,
            fontWeight: 600,
            color: COLORS.ink,
            boxShadow: "0 6px 18px rgba(20,20,20,0.06)",
            opacity,
            transform: `translateY(${translateY}px)`,
            whiteSpace: "nowrap",
          }}
        >
          {active.pill}
        </div>
      )}
    </div>
  );
};

export const BrowserFrame: React.FC<{
  url: string;
  children: React.ReactNode;
  showExtensionIcon?: boolean;
  extensionActive?: boolean;
  style?: React.CSSProperties;
}> = ({ url, children, showExtensionIcon = false, extensionActive = false, style }) => {
  return (
    <div
      style={{
        background: COLORS.surface,
        borderRadius: 16,
        border: `1.5px solid ${COLORS.borderStrong}`,
        boxShadow:
          "0 28px 70px rgba(20, 20, 20, 0.12), 0 6px 20px rgba(20, 20, 20, 0.06)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    >
      {/* Browser chrome */}
      <div
        style={{
          height: 46,
          background: "#f3f2ee",
          borderBottom: `1px solid ${COLORS.border}`,
          display: "flex",
          alignItems: "center",
          padding: "0 16px",
          gap: 14,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ width: 12, height: 12, borderRadius: 999, background: "#e57368" }} />
          <div style={{ width: 12, height: 12, borderRadius: 999, background: "#f2c14e" }} />
          <div style={{ width: 12, height: 12, borderRadius: 999, background: "#68c179" }} />
        </div>
        <div
          style={{
            flex: 1,
            height: 28,
            background: COLORS.surface,
            borderRadius: 7,
            border: `1px solid ${COLORS.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-sans)",
            fontSize: 13.5,
            color: COLORS.inkSubtle,
            padding: "0 12px",
          }}
        >
          {url}
        </div>
        {showExtensionIcon && (
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: extensionActive ? COLORS.accentSoft : "transparent",
              border: extensionActive ? `1.5px solid ${COLORS.ink}` : "1.5px solid transparent",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <StampLogo size={22} style={{ filter: "none" }} />
          </div>
        )}
      </div>
      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>{children}</div>
    </div>
  );
};

export const AnimatedCursor: React.FC<{
  x: number;
  y: number;
  clicking?: boolean;
  clickProgress?: number; // 0..1 for ripple
  opacity?: number;
}> = ({ x, y, clicking = false, clickProgress = 0, opacity = 1 }) => {
  const scale = clicking ? 0.88 : 1;
  const rippleScale = interpolate(clickProgress, [0, 1], [0.2, 2.2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rippleOpacity = interpolate(clickProgress, [0, 0.2, 1], [0, 0.65, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        pointerEvents: "none",
        zIndex: 100,
        opacity,
      }}
    >
      {clickProgress > 0 && clickProgress < 1 && (
        <div
          style={{
            position: "absolute",
            left: -18,
            top: -18,
            width: 36,
            height: 36,
            borderRadius: 999,
            border: `2.5px solid ${COLORS.ink}`,
            background: "rgba(255, 223, 0, 0.32)",
            transform: `scale(${rippleScale})`,
            opacity: rippleOpacity,
          }}
        />
      )}
      <svg
        width="30"
        height="34"
        viewBox="0 0 28 32"
        style={{
          transform: `scale(${scale})`,
          transformOrigin: "2px 2px",
          filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.28))",
        }}
      >
        <path
          d="M2 2 L2 25 L8.5 19.5 L13.5 29 L17.5 27 L12.5 17.5 L21 17.5 Z"
          fill="#141414"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
