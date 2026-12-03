import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AnimatedCursor,
  BrowserFrame,
  COLORS,
  EnvelopePattern,
  SyncedCaptionBar,
} from "../components/Brand";

export const Scene4Digests: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const browserReveal = spring({ frame: frame - 8, fps, config: { damping: 16, stiffness: 110 } });

  // Unhurried 375-frame (12.5s) scene:
  // 0..172: Real Digest Archive (digest-archive.webp) with airmail cards
  //   - frame 78..148: Cursor glides calmly onto Nov 23 airmail card, yellow ring hugs it
  //   - frame 152: Clicks Nov 23 card
  // 172..375: Opens real Focused Digest Reader (digest-reader.webp)
  //   - frame 215..330: Gentle slow pan down (-28px)
  //   - frame 282: Cursor calmly clicks checkbox -> "✓ Read" badge appears
  const readerOpen = spring({
    frame: frame - 170,
    fps,
    config: { damping: 18, stiffness: 100 },
  });

  const archiveHighlight = interpolate(frame, [96, 114], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const readerScrollY = interpolate(frame, [205, 340], [0, -28], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const cursorX = interpolate(
    frame,
    [0, 88, 146, 158, 210, 274, 290, 345],
    [1260, 560, 560, 560, 1280, 1380, 1380, 1430],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const cursorY = interpolate(
    frame,
    [0, 88, 146, 158, 210, 274, 290, 345],
    [760, 680, 680, 680, 720, 882, 882, 910],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const isClicking = (frame >= 150 && frame <= 156) || (frame >= 280 && frame <= 286);
  const clickProgress =
    frame >= 150 && frame < 170
      ? (frame - 150) / 20
      : frame >= 280 && frame < 300
      ? (frame - 280) / 20
      : 0;

  const checkedFirst = frame >= 284;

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
      <EnvelopePattern opacity={0.04} speed={0.22} />

      <SyncedCaptionBar
        steps={[
          {
            from: 0,
            kicker: "03 · Scheduled Digests",
            headline: "Every issue arrives neatly on schedule.",
            pill: "Digest Archive",
          },
          {
            from: 170,
            kicker: "03 · Calm Reading",
            headline: "Read newsletters and saved links together.",
            pill: "Monday, Nov 23 · 2 emails · 2 links",
          },
        ]}
      />

      <div
        style={{
          width: "100%",
          maxWidth: 1440,
          flex: 1,
          position: "relative",
          zIndex: 2,
          opacity: browserReveal,
          transform: `translateY(${interpolate(browserReveal, [0, 1], [30, 0])}px)`,
        }}
      >
        <BrowserFrame
          url={frame < 170 ? "holdmymail.app/digests" : "holdmymail.app/digests/nov-23-2026"}
          style={{ width: "100%", height: 760 }}
        >
          {/* Phase A: Real Digest Archive screenshot */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: 1 - readerOpen,
              transform: `scale(${interpolate(readerOpen, [0, 1], [1, 1.04])})`,
            }}
          >
            <Img
              src={staticFile("assets/digest-archive.webp")}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center" }}
            />
            <div
              style={{
                position: "absolute",
                left: "3.4%",
                top: "47.2%",
                width: "30.7%",
                height: "45.8%",
                borderRadius: 10,
                border: `3.5px solid ${COLORS.accent}`,
                boxShadow: "0 0 0 6px rgba(255,223,0,0.22)",
                opacity: archiveHighlight * (1 - readerOpen),
                pointerEvents: "none",
              }}
            />
          </div>

          {/* Phase B: Real Focused Digest Reader screenshot */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: readerOpen,
              transform: `scale(${interpolate(readerOpen, [0, 1], [0.96, 1])})`,
              background: COLORS.surface,
            }}
          >
            <div style={{ transform: `translateY(${readerScrollY}px)` }}>
              <Img
                src={staticFile("assets/digest-reader.webp")}
                style={{ width: "100%", display: "block" }}
              />
            </div>

            {checkedFirst && (
              <div
                style={{
                  position: "absolute",
                  right: "18.8%",
                  top: 668 + readerScrollY,
                  padding: "6px 14px",
                  borderRadius: 8,
                  background: COLORS.accent,
                  border: `1.5px solid ${COLORS.ink}`,
                  fontFamily: "var(--font-sans)",
                  fontSize: 15,
                  fontWeight: 700,
                  color: COLORS.ink,
                  boxShadow: "0 8px 20px rgba(20,20,20,0.14)",
                }}
              >
                ✓ Read
              </div>
            )}
          </div>
        </BrowserFrame>
      </div>

      <AnimatedCursor
        x={cursorX}
        y={cursorY}
        clicking={isClicking}
        clickProgress={clickProgress}
        opacity={interpolate(frame, [0, 12, 355, 370], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />
    </AbsoluteFill>
  );
};
