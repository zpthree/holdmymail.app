import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AnimatedCursor,
  BrowserFrame,
  COLORS,
  EnvelopePattern,
  StampLogo,
  SyncedCaptionBar,
} from "../components/Brand";

export const Scene2Claim: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const browserReveal = spring({ frame: frame - 8, fps, config: { damping: 16, stiffness: 110 } });

  // Unhurried pacing (240 frames = 8.0s):
  // 0..42: Cursor glides calmly to the username input
  // 48..108: Types "claire" slowly and legibly
  // 116..152: Cursor glides to "Claim" button and clicks at frame 154
  // 154..240: Claimed state holds cleanly for ~2.8s
  const typedText = "claire";
  const charsTyped = Math.floor(
    interpolate(frame, [48, 108], [0, typedText.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  const claimed = frame >= 156;
  const confirmPop = spring({ frame: frame - 158, fps, config: { damping: 16, stiffness: 130 } });

  const cursorX = interpolate(
    frame,
    [0, 42, 114, 150, 162, 210],
    [1380, 620, 620, 1370, 1370, 1440],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const cursorY = interpolate(
    frame,
    [0, 42, 114, 150, 162, 210],
    [760, 616, 616, 616, 616, 680],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const isClicking = frame >= 152 && frame <= 158;
  const clickProgress = frame >= 152 && frame < 172 ? (frame - 152) / 20 : 0;

  return (
    <AbsoluteFill
      style={{
        background: COLORS.paper,
        padding: "56px 96px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <EnvelopePattern opacity={0.045} speed={0.22} />

      <SyncedCaptionBar
        steps={[
          {
            from: 0,
            kicker: "01 · Your Address",
            headline: "Start with a dedicated Hold My Mail address.",
          },
          {
            from: 156,
            kicker: "01 · Your Address",
            headline: "Send newsletters here instead of your inbox.",
            pill: "✓ claire@inbox.holdmymail.app",
          },
        ]}
      />

      <div
        style={{
          width: "100%",
          maxWidth: 1360,
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 2,
          opacity: browserReveal,
          transform: `translateY(${interpolate(browserReveal, [0, 1], [30, 0])}px)`,
        }}
      >
        <BrowserFrame url="holdmymail.app" style={{ width: "100%", height: 740 }}>
          {/* Faithful Hold My Mail homepage masthead + hero signup bar */}
          <div style={{ height: "100%", background: COLORS.surface, display: "flex", flexDirection: "column" }}>
            {/* Masthead matching real app */}
            <div
              style={{
                height: 76,
                borderBottom: `1px solid ${COLORS.border}`,
                padding: "0 56px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <StampLogo size={34} style={{ filter: "none" }} />
                <span style={{ fontFamily: "var(--font-serif)", fontSize: 25, fontWeight: 700 }}>
                  Hold My Mail
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 30, fontFamily: "var(--font-serif)", fontSize: 19, color: COLORS.inkMuted }}>
                <span>How it works</span>
                <span>Screenshots</span>
                <span>Pricing</span>
                <span>Sign in</span>
                <span
                  style={{
                    padding: "8px 18px",
                    borderRadius: 7,
                    background: COLORS.ink,
                    color: COLORS.surface,
                    fontWeight: 600,
                  }}
                >
                  Get started
                </span>
              </div>
            </div>

            {/* Hero body */}
            <div
              style={{
                flex: 1,
                padding: "56px 72px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                position: "relative",
              }}
            >
              <h1
                style={{
                  fontFamily: "var(--font-serif)",
                  fontSize: 72,
                  fontWeight: 600,
                  lineHeight: 1.05,
                  letterSpacing: "-0.025em",
                  color: COLORS.ink,
                  marginBottom: 42,
                }}
              >
                Your mail, on your schedule.
              </h1>

              <div
                style={{
                  fontFamily: "var(--font-serif)",
                  fontSize: 26,
                  fontWeight: 600,
                  color: COLORS.ink,
                  marginBottom: 14,
                }}
              >
                Create your Hold My Mail email address
              </div>

              {/* Exact signup-bar from +page.svelte */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  border: `2px solid ${COLORS.ink}`,
                  borderRadius: 12,
                  overflow: "hidden",
                  background: COLORS.surface,
                  height: 82,
                  maxWidth: 960,
                  boxShadow: "0 12px 30px rgba(20,20,20,0.08)",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    padding: "0 26px",
                    fontFamily: "var(--font-serif)",
                    fontSize: 30,
                    fontWeight: 600,
                    color: charsTyped > 0 ? COLORS.ink : COLORS.inkSubtle,
                    display: "flex",
                    alignItems: "center",
                  }}
                >
                  {charsTyped > 0 ? typedText.slice(0, charsTyped) : "yourname"}
                  {frame >= 42 && frame < 146 && Math.floor(frame / 10) % 2 === 0 && (
                    <span
                      style={{
                        display: "inline-block",
                        width: 2.5,
                        height: 32,
                        background: COLORS.ink,
                        marginLeft: 2,
                      }}
                    />
                  )}
                </div>
                <div
                  style={{
                    padding: "0 24px",
                    fontFamily: "var(--font-serif)",
                    fontSize: 26,
                    color: COLORS.inkSubtle,
                    borderLeft: `1px solid ${COLORS.border}`,
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    background: "#fafaf7",
                  }}
                >
                  @inbox.holdmymail.app
                </div>
                <div
                  style={{
                    height: "100%",
                    padding: "0 40px",
                    background: claimed ? COLORS.accent : COLORS.ink,
                    color: claimed ? COLORS.ink : COLORS.surface,
                    fontFamily: "var(--font-serif)",
                    fontSize: 26,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                  }}
                >
                  {claimed ? "Claimed ✓" : "Claim"}
                </div>
              </div>

              <div
                style={{
                  marginTop: 26,
                  minHeight: 36,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  fontFamily: "var(--font-sans)",
                  fontSize: 20,
                  color: "#1f7a3f",
                  fontWeight: 600,
                  opacity: claimed ? confirmPop : 0,
                  transform: `translateY(${interpolate(confirmPop, [0, 1], [10, 0])}px)`,
                }}
              >
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    background: "#dff5e6",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  ✓
                </span>
                claire@inbox.holdmymail.app is ready — use it anywhere you subscribe.
              </div>
            </div>
          </div>
        </BrowserFrame>
      </div>

      <AnimatedCursor
        x={cursorX}
        y={cursorY}
        clicking={isClicking}
        clickProgress={clickProgress}
        opacity={interpolate(frame, [0, 12, 222, 238], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />
    </AbsoluteFill>
  );
};
