import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, EnvelopePattern, StampLogo, WavyUnderline } from "../components/Brand";

export const Scene6Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoPop = spring({ frame: frame - 6, fps, config: { damping: 14, stiffness: 160 } });
  const titlePop = spring({ frame: frame - 20, fps, config: { damping: 18, stiffness: 120 } });
  const pillsPop = spring({ frame: frame - 36, fps, config: { damping: 18, stiffness: 120 } });
  const ctaPop = spring({ frame: frame - 50, fps, config: { damping: 16, stiffness: 130 } });

  return (
    <AbsoluteFill
      style={{
        background: COLORS.paper,
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <EnvelopePattern opacity={0.06} speed={0.28} />

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          zIndex: 2,
          padding: "0 64px",
        }}
      >
        {/* Brand stamp + name */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            marginBottom: 36,
            opacity: logoPop,
            transform: `scale(${interpolate(logoPop, [0, 1], [0.82, 1])})`,
          }}
        >
          <StampLogo size={84} />
          <span
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: 54,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              color: COLORS.ink,
            }}
          >
            Hold My Mail
          </span>
        </div>

        {/* Main closing headline */}
        <h1
          style={{
            fontFamily: "var(--font-serif)",
            fontSize: 96,
            fontWeight: 600,
            lineHeight: 1.05,
            letterSpacing: "-0.025em",
            color: COLORS.ink,
            opacity: titlePop,
            transform: `translateY(${interpolate(titlePop, [0, 1], [26, 0])}px)`,
          }}
        >
          Ready for a{" "}
          <span style={{ position: "relative", display: "inline-block" }}>
            calmer inbox?
            <div style={{ position: "absolute", left: 0, bottom: -4, width: "100%", overflow: "hidden" }}>
              <WavyUnderline width={510} />
            </div>
          </span>
        </h1>

        {/* Feature summary pills */}
        <div
          style={{
            marginTop: 42,
            display: "flex",
            gap: 18,
            opacity: pillsPop,
            transform: `translateY(${interpolate(pillsPop, [0, 1], [18, 0])}px)`,
          }}
        >
          {["Scheduled Digests", "Hold My Link Extension", "Shareable Link Feeds"].map((item) => (
            <div
              key={item}
              style={{
                padding: "11px 24px",
                borderRadius: 999,
                background: COLORS.surface,
                border: `1.5px solid ${COLORS.borderStrong}`,
                fontFamily: "var(--font-sans)",
                fontSize: 19,
                fontWeight: 600,
                color: COLORS.inkMuted,
                boxShadow: "0 4px 12px rgba(20,20,20,0.04)",
              }}
            >
              {item}
            </div>
          ))}
        </div>

        {/* CTA URL pill */}
        <div
          style={{
            marginTop: 52,
            padding: "20px 52px",
            borderRadius: 16,
            background: COLORS.ink,
            color: COLORS.surface,
            fontFamily: "var(--font-sans)",
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: "-0.01em",
            display: "inline-flex",
            alignItems: "center",
            gap: 16,
            boxShadow: "0 20px 44px rgba(20,20,20,0.22)",
            opacity: ctaPop,
            transform: `scale(${interpolate(ctaPop, [0, 1], [0.9, 1])})`,
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: 999,
              background: COLORS.accent,
            }}
          />
          holdmymail.app
        </div>
      </div>
    </AbsoluteFill>
  );
};
