import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AnimatedCursor,
  BrowserFrame,
  COLORS,
  EnvelopePattern,
  SyncedCaptionBar,
} from "../components/Brand";

export const Scene6ShareLinks: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const leftCard = spring({ frame: frame - 8, fps, config: { damping: 16, stiffness: 110 } });

  // Unhurried 285-frame (9.5s) scene:
  // 0..118: Real Saved Links library (saved-links.webp) centered cleanly
  //   - frame 96: Cursor clicks "Share feed" button
  // 118..285: Saved Links shifts left, "Link copied" pill appears, real Public Feed (public-feed.png) slides in
  const shared = frame >= 100;
  const publicFeedReveal = spring({
    frame: frame - 118,
    fps,
    config: { damping: 16, stiffness: 110 },
  });

  const leftShiftX = interpolate(publicFeedReveal, [0, 1], [280, 0]);
  const leftScale = interpolate(publicFeedReveal, [0, 1], [1, 0.94]);

  const cursorX = interpolate(
    frame,
    [0, 84, 94, 108, 175],
    [1020, 1272, 1272, 1272, 1480],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const cursorY = interpolate(
    frame,
    [0, 84, 94, 108, 175],
    [680, 442, 442, 442, 580],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const isClicking = frame >= 94 && frame <= 100;
  const clickProgress = frame >= 94 && frame < 114 ? (frame - 94) / 20 : 0;

  return (
    <AbsoluteFill
      style={{
        background: COLORS.paper,
        padding: "56px 84px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <EnvelopePattern opacity={0.045} speed={0.22} />

      <SyncedCaptionBar
        maxWidth={1620}
        steps={[
          {
            from: 0,
            kicker: "05 · Saved Links",
            headline: "Keep a clean library of everything you save.",
          },
          {
            from: 100,
            kicker: "05 · Curate & Share",
            headline: "Share your public feed so anyone can follow.",
            pill: "✓ Copied holdmymail.app/feed/fieldnotes",
          },
        ]}
      />

      <div
        style={{
          width: "100%",
          maxWidth: 1620,
          flex: 1,
          position: "relative",
          zIndex: 2,
        }}
      >
        {/* Left: Real Saved Links Library */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 8,
            width: 1040,
            height: 700,
            opacity: leftCard,
            transform: `translateX(${leftShiftX}px) scale(${leftScale})`,
            transformOrigin: "left center",
          }}
        >
          <BrowserFrame url="holdmymail.app/links" style={{ width: "100%", height: "100%" }}>
            <Img
              src={staticFile("assets/saved-links.webp")}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center" }}
            />
          </BrowserFrame>
        </div>

        {/* Right: Real Public Link Feed sliding in */}
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 48,
            width: 820,
            height: 670,
            opacity: publicFeedReveal,
            transform: `translateX(${interpolate(publicFeedReveal, [0, 1], [120, 0])}px)`,
          }}
        >
          <BrowserFrame
            url="holdmymail.app/feed/fieldnotes"
            style={{
              width: "100%",
              height: "100%",
              border: `2px solid ${COLORS.ink}`,
              boxShadow: "0 34px 80px rgba(20,20,20,0.22)",
            }}
          >
            <Img
              src={staticFile("assets/public-feed.png")}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center" }}
            />
            {shared && (
              <div
                style={{
                  position: "absolute",
                  bottom: 22,
                  right: 22,
                  padding: "10px 18px",
                  borderRadius: 999,
                  background: COLORS.accent,
                  border: `1.5px solid ${COLORS.ink}`,
                  fontFamily: "var(--font-sans)",
                  fontSize: 15,
                  fontWeight: 700,
                  color: COLORS.ink,
                  boxShadow: "0 8px 20px rgba(20,20,20,0.16)",
                }}
              >
                Public Feed · Anyone can follow ↗
              </div>
            )}
          </BrowserFrame>
        </div>
      </div>

      <AnimatedCursor
        x={cursorX}
        y={cursorY}
        clicking={isClicking}
        clickProgress={clickProgress}
        opacity={interpolate(frame, [0, 12, 210, 232], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />
    </AbsoluteFill>
  );
};
