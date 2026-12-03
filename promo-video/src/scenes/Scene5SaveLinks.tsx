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

export const Scene5SaveLinks: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const browserReveal = spring({ frame: frame - 8, fps, config: { damping: 16, stiffness: 110 } });

  // Unhurried 360-frame (12s) scene matching actual chrome-extension/popup.html:
  // 0..56: Cursor glides calmly up to the Hold My Link Chrome toolbar stamp icon
  // 58: Clicks toolbar icon -> exact Hold My Link popup drops down
  // 92..168: Types Description note calmly
  // 184..216: Types Tag "Reading"
  // 238: Clicks top-right eye icon -> flips "Hidden from public feed" to "Visible on public feed"
  // 278: Clicks yellow "Save Link" button -> confirms "Saved to Hold My Mail"
  const popupOpen = spring({
    frame: frame - 60,
    fps,
    config: { damping: 16, stiffness: 145 },
  });

  const noteFull = "How to find your bearings among the autumn constellations.";
  const noteChars = Math.floor(
    interpolate(frame, [92, 166], [0, noteFull.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  const tagFull = "Reading";
  const tagChars = Math.floor(
    interpolate(frame, [184, 212], [0, tagFull.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  const isPublic = frame >= 240;
  const saved = frame >= 280;
  const savedPop = spring({
    frame: frame - 280,
    fps,
    config: { damping: 14, stiffness: 170 },
  });

  const cursorX = interpolate(
    frame,
    [0, 52, 64, 90, 170, 184, 216, 234, 244, 274, 286, 330],
    [1180, 1648, 1648, 1380, 1380, 1380, 1380, 1618, 1618, 1460, 1460, 1520],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const cursorY = interpolate(
    frame,
    [0, 52, 64, 90, 170, 184, 216, 234, 244, 274, 286, 330],
    [660, 194, 194, 480, 480, 680, 680, 268, 268, 732, 732, 790],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const isClicking =
    (frame >= 56 && frame <= 61) ||
    (frame >= 237 && frame <= 242) ||
    (frame >= 277 && frame <= 282);

  const clickProgress =
    frame >= 56 && frame < 76
      ? (frame - 56) / 20
      : frame >= 237 && frame < 257
      ? (frame - 237) / 20
      : frame >= 277 && frame < 297
      ? (frame - 277) / 20
      : 0;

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
            kicker: "04 · Hold My Link",
            headline: "Clip any article straight from Chrome.",
          },
          {
            from: 90,
            kicker: "04 · Hold My Link",
            headline: "Add notes, tags, or mark a passage.",
          },
          {
            from: 238,
            kicker: "04 · Hold My Link",
            headline: "Toggle public visibility and save to your digest.",
            pill: saved ? "✓ Saved to next digest" : undefined,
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
          url="skyandtelescope.org/observing/autumn-constellations"
          showExtensionIcon
          extensionActive={frame >= 58}
          style={{ width: "100%", height: 760 }}
        >
          {/* Editorial article being browsed */}
          <div
            style={{
              height: "100%",
              background: "#fcfbf7",
              padding: "48px 72px",
              position: "relative",
            }}
          >
            <div
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "#6b705c",
                marginBottom: 14,
              }}
            >
              SKY &amp; TELESCOPE · OBSERVING GUIDE
            </div>
            <h1
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: 56,
                fontWeight: 600,
                lineHeight: 1.12,
                color: COLORS.ink,
                maxWidth: 700,
                marginBottom: 16,
              }}
            >
              A field guide to the night sky
            </h1>
            <p
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: 25,
                fontStyle: "italic",
                color: COLORS.inkMuted,
                maxWidth: 660,
                marginBottom: 28,
              }}
            >
              How to find your bearings among the autumn constellations before winter settles in.
            </p>

            {/* Constellation banner */}
            <div
              style={{
                width: 680,
                height: 220,
                borderRadius: 12,
                background:
                  "linear-gradient(135deg, #162238 0%, #243b55 55%, #3b5360 100%)",
                position: "relative",
                overflow: "hidden",
                marginBottom: 26,
              }}
            >
              {[
                [80, 56, 4],
                [170, 92, 3],
                [265, 48, 5],
                [370, 102, 3.5],
                [490, 62, 4.5],
                [585, 118, 3],
                [310, 148, 3],
                [130, 150, 2.5],
              ].map(([cx, cy, r], i) => (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    left: cx,
                    top: cy,
                    width: r * 2,
                    height: r * 2,
                    borderRadius: 999,
                    background: "#fff8c2",
                    boxShadow: "0 0 10px rgba(255,248,194,0.8)",
                  }}
                />
              ))}
              <svg width="680" height="220" style={{ position: "absolute", inset: 0, opacity: 0.35 }}>
                <polyline
                  points="84,60 173,95 270,53 373,105 494,66 588,121"
                  fill="none"
                  stroke="#ffdf00"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
              </svg>
            </div>

            <p
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: 23,
                lineHeight: 1.6,
                color: COLORS.inkMuted,
                maxWidth: 680,
              }}
            >
              Step outside an hour after sunset in November and look high overhead. Four bright
              stars form the Great Square of Pegasus, an anchor point for tracing Andromeda,
              Cassiopeia, and the faint arc of the Milky Way...
            </p>

            {/* Faithful Hold My Link Chrome Extension Popup matching popup.html */}
            {frame >= 60 && (
              <div
                style={{
                  position: "absolute",
                  top: 14,
                  right: 26,
                  width: 420,
                  background: COLORS.surface,
                  borderRadius: 16,
                  border: `1.5px solid ${COLORS.borderStrong}`,
                  boxShadow:
                    "0 28px 64px rgba(20,20,20,0.24), 0 4px 16px rgba(20,20,20,0.1)",
                  overflow: "hidden",
                  opacity: popupOpen,
                  transform: `translateY(${interpolate(popupOpen, [0, 1], [-18, 0])}px) scale(${interpolate(
                    popupOpen,
                    [0, 1],
                    [0.94, 1]
                  )})`,
                  transformOrigin: "top right",
                }}
              >
                {/* Exact header from popup.html */}
                <div
                  style={{
                    padding: "14px 18px",
                    borderBottom: `1px solid ${COLORS.border}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <StampLogo size={24} style={{ filter: "none" }} />
                    <span
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: 18,
                        fontWeight: 700,
                        color: COLORS.ink,
                      }}
                    >
                      Hold My Link
                    </span>
                  </div>
                  {/* Real eye visibility toggle button */}
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: isPublic ? COLORS.accentSoft : "transparent",
                      border: `1px solid ${isPublic ? COLORS.ink : "transparent"}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke={COLORS.ink}
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    >
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                      {!isPublic && <path d="m3 3 18 18" />}
                    </svg>
                  </div>
                </div>

                {/* Exact form fields from popup.html */}
                <div
                  style={{
                    padding: "15px 18px 14px",
                    fontFamily: "var(--font-sans)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 11,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>URL</div>
                    <div
                      style={{
                        padding: "8px 11px",
                        borderRadius: 7,
                        border: `1px solid ${COLORS.borderStrong}`,
                        fontSize: 14,
                        color: COLORS.inkMuted,
                        background: "#fafaf8",
                      }}
                    >
                      https://skyandtelescope.org/
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Title</div>
                    <div
                      style={{
                        padding: "8px 11px",
                        borderRadius: 7,
                        border: `1px solid ${COLORS.borderStrong}`,
                        fontSize: 14,
                        color: COLORS.ink,
                      }}
                    >
                      A field guide to the night sky
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Description</div>
                    <div
                      style={{
                        padding: "8px 11px",
                        borderRadius: 7,
                        border: `1.5px solid ${
                          frame >= 90 && frame < 172 ? COLORS.ink : COLORS.borderStrong
                        }`,
                        fontSize: 14,
                        lineHeight: 1.38,
                        minHeight: 58,
                        color: noteChars > 0 ? COLORS.ink : COLORS.inkSubtle,
                      }}
                    >
                      {noteChars > 0 ? noteFull.slice(0, noteChars) : "Add a note..."}
                      {frame >= 92 && frame < 170 && Math.floor(frame / 8) % 2 === 0 && (
                        <span
                          style={{
                            display: "inline-block",
                            width: 2,
                            height: 15,
                            background: COLORS.ink,
                            marginLeft: 2,
                            verticalAlign: "middle",
                          }}
                        />
                      )}
                    </div>
                  </div>

                  {/* Real Add marking button + hint from popup.html */}
                  <div>
                    <div
                      style={{
                        display: "inline-block",
                        padding: "7px 14px",
                        borderRadius: 7,
                        border: `1px solid ${COLORS.borderStrong}`,
                        background: COLORS.surface,
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: COLORS.ink,
                      }}
                    >
                      Add marking
                    </div>
                    <div style={{ marginTop: 5, fontSize: 12, lineHeight: 1.35, color: COLORS.inkSubtle }}>
                      Marking captures the entire visible tab. Save Link uploads the screenshot to
                      your Hold My Mail account.
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                      Tags{" "}
                      <span style={{ fontWeight: 400, color: COLORS.inkSubtle }}>
                        comma-separated
                      </span>
                    </div>
                    <div
                      style={{
                        padding: "8px 11px",
                        borderRadius: 7,
                        border: `1.5px solid ${
                          frame >= 182 && frame < 220 ? COLORS.ink : COLORS.borderStrong
                        }`,
                        fontSize: 14,
                        color: tagChars > 0 ? COLORS.ink : COLORS.inkSubtle,
                      }}
                    >
                      {tagChars > 0 ? tagFull.slice(0, tagChars) : "article, dev, read-later"}
                    </div>
                  </div>

                  {/* Exact feed-state hint */}
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: isPublic ? 600 : 400,
                      color: isPublic ? COLORS.ink : COLORS.inkSubtle,
                    }}
                  >
                    {isPublic ? "Visible on public feed" : "Hidden from public feed"}
                  </div>

                  {/* Exact Save Link yellow button */}
                  <div
                    style={{
                      padding: "11px 16px",
                      borderRadius: 8,
                      background: saved ? "#1f7a3f" : COLORS.accent,
                      color: saved ? "#ffffff" : COLORS.ink,
                      border: `1.5px solid ${saved ? "#1f7a3f" : COLORS.ink}`,
                      fontSize: 15.5,
                      fontWeight: 700,
                      textAlign: "center",
                      transform: saved
                        ? `scale(${interpolate(savedPop, [0, 0.5, 1], [0.95, 1.03, 1])})`
                        : "scale(1)",
                    }}
                  >
                    {saved ? "✓ Saved to Hold My Mail" : "Save Link"}
                  </div>

                  {/* Exact footer from popup.html */}
                  <div
                    style={{
                      borderTop: `1px solid ${COLORS.border}`,
                      paddingTop: 10,
                      marginTop: 2,
                      display: "flex",
                      justifyContent: "center",
                      gap: 16,
                      fontSize: 12.5,
                      color: COLORS.inkSubtle,
                      textDecoration: "underline",
                    }}
                  >
                    <span>Privacy Policy</span>
                    <span>Sign out</span>
                  </div>
                </div>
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
        opacity={interpolate(frame, [0, 12, 340, 356], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />
    </AbsoluteFill>
  );
};
