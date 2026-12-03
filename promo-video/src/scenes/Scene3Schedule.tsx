import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AnimatedCursor,
  BrowserFrame,
  COLORS,
  EnvelopePattern,
  StampLogo,
  SyncedCaptionBar,
} from "../components/Brand";

const REAL_SOURCE_CARDS = [
  { initial: "F", name: "Field Notes", email: "letters@fieldnotes.example", tag: "Field notes", bg: "#9ab9a0", ink: "#141414" },
  { initial: "S", name: "Studio Letter", email: "hello@studioletter.example", tag: "Design", bg: "#3b5b8a", ink: "#ffffff" },
  { initial: "M", name: "Morning Dispatch", email: "news@dispatch.example", tag: "News", bg: "#d99b26", ink: "#141414" },
];

export const Scene3Schedule: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const browserReveal = spring({ frame: frame - 8, fps, config: { damping: 16, stiffness: 110 } });

  // Unhurried 360-frame (12s) scene split cleanly into two clear phases:
  // Phase A (0..185): Actual /user/claire -> Mail Delivery settings card
  //   - frame 55: Cursor opens Digest Frequency dropdown -> selects "Weekly" at frame 82
  //   - Day of Week ("Monday") & Delivery Time ("09:00 AM") appear cleanly
  //   - frame 132: Cursor clicks "Save Delivery Settings" -> green "Delivery settings saved" notice
  // Phase B (185..360): Smooth crossfade to actual /sources colored cards + real sender-history.webp
  const freqDropdownOpen = frame >= 52 && frame < 84;
  const freqWeekly = frame >= 84;
  const savedSettings = frame >= 134;
  const phaseB = spring({ frame: frame - 188, fps, config: { damping: 18, stiffness: 105 } });
  const historyReveal = spring({ frame: frame - 246, fps, config: { damping: 16, stiffness: 115 } });

  const cursorX = interpolate(
    frame,
    [0, 48, 56, 78, 86, 128, 138, 185, 224, 240, 300],
    [1280, 960, 960, 960, 960, 825, 825, 980, 560, 560, 1180],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const cursorY = interpolate(
    frame,
    [0, 48, 56, 78, 86, 128, 138, 185, 224, 240, 300],
    [760, 562, 562, 650, 650, 782, 782, 650, 580, 580, 640],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const isClicking =
    (frame >= 50 && frame <= 55) ||
    (frame >= 81 && frame <= 86) ||
    (frame >= 131 && frame <= 136) ||
    (frame >= 238 && frame <= 243);

  const clickProgress =
    frame >= 50 && frame < 68
      ? (frame - 50) / 18
      : frame >= 81 && frame < 99
      ? (frame - 81) / 18
      : frame >= 131 && frame < 149
      ? (frame - 131) / 18
      : frame >= 238 && frame < 256
      ? (frame - 238) / 18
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
            kicker: "02 · Email Scheduling",
            headline: "Pick the day and time your digest arrives.",
          },
          {
            from: 134,
            kicker: "02 · Email Scheduling",
            headline: "Quiet until Monday at 9:00 AM.",
            pill: "✓ Delivery settings saved",
          },
          {
            from: 188,
            kicker: "02 · Per-Sender Controls",
            headline: "Color-code sources and set custom schedules.",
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
        {/* Phase A: Faithful /user/claire Mail Delivery Settings */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: 1 - phaseB,
            transform: `scale(${interpolate(phaseB, [0, 1], [1, 0.96])})`,
          }}
        >
          <BrowserFrame url="holdmymail.app/user/claire#mail-delivery" style={{ width: "100%", height: 760 }}>
            <div style={{ height: "100%", background: COLORS.surface, display: "flex", flexDirection: "column" }}>
              {/* App Header */}
              <div
                style={{
                  height: 68,
                  borderBottom: `1px solid ${COLORS.border}`,
                  padding: "0 44px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <StampLogo size={28} style={{ filter: "none" }} />
                  <span style={{ fontFamily: "var(--font-serif)", fontSize: 22, fontWeight: 700 }}>
                    Hold My Mail
                  </span>
                </div>
                <div style={{ display: "flex", gap: 32, fontFamily: "var(--font-serif)", fontSize: 19, color: COLORS.inkMuted }}>
                  <span>Digests</span>
                  <span>Sources</span>
                  <span>Links</span>
                </div>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 999,
                    border: `1px solid ${COLORS.borderStrong}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "var(--font-sans)",
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  C
                </div>
              </div>

              {/* Real 2-column Settings layout from user/[uid]/+page.svelte */}
              <div style={{ flex: 1, display: "flex", padding: "36px 84px", gap: 56 }}>
                {/* Left settings sidebar */}
                <div style={{ width: 240, flexShrink: 0, fontFamily: "var(--font-serif)" }}>
                  <div style={{ fontSize: 13, fontFamily: "var(--font-sans)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: COLORS.inkSubtle, marginBottom: 10 }}>
                    Profile settings
                  </div>
                  <div style={{ padding: "8px 12px", fontSize: 19, color: COLORS.inkMuted }}>Profile</div>
                  <div style={{ padding: "8px 12px", fontSize: 19, color: COLORS.inkMuted, marginBottom: 18 }}>Appearance</div>

                  <div style={{ fontSize: 13, fontFamily: "var(--font-sans)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: COLORS.inkSubtle, marginBottom: 10 }}>
                    Mail and links
                  </div>
                  <div
                    style={{
                      padding: "9px 14px",
                      borderRadius: 8,
                      background: COLORS.paper,
                      fontSize: 19,
                      fontWeight: 700,
                      color: COLORS.ink,
                      borderLeft: `3px solid ${COLORS.accent}`,
                    }}
                  >
                    Mail delivery
                  </div>
                  <div style={{ padding: "8px 12px", fontSize: 19, color: COLORS.inkMuted, marginBottom: 18 }}>Shareable links</div>

                  <div style={{ fontSize: 13, fontFamily: "var(--font-sans)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: COLORS.inkSubtle, marginBottom: 10 }}>
                    Account settings
                  </div>
                  <div style={{ padding: "8px 12px", fontSize: 19, color: COLORS.inkMuted }}>Email address</div>
                  <div style={{ padding: "8px 12px", fontSize: 19, color: COLORS.inkMuted }}>Password</div>
                  <div style={{ padding: "8px 12px", fontSize: 19, color: COLORS.inkMuted }}>Subscription</div>
                </div>

                {/* Right Mail Delivery Card */}
                <div
                  style={{
                    flex: 1,
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: 12,
                    padding: "28px 36px",
                    background: COLORS.surface,
                    position: "relative",
                  }}
                >
                  <h3 style={{ fontFamily: "var(--font-serif)", fontSize: 32, fontWeight: 700, marginBottom: 8 }}>
                    Mail Delivery
                  </h3>
                  <p style={{ fontFamily: "var(--font-serif)", fontSize: 19, color: COLORS.inkMuted, marginBottom: 24 }}>
                    Configure how and when your held emails are delivered to you.
                  </p>

                  <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 640 }}>
                    {/* Delivery Email */}
                    <div>
                      <div style={{ fontFamily: "var(--font-serif)", fontSize: 18, fontWeight: 600, marginBottom: 6 }}>
                        Delivery Email
                      </div>
                      <div
                        style={{
                          padding: "11px 16px",
                          borderRadius: 8,
                          border: `1px solid ${COLORS.borderStrong}`,
                          fontFamily: "var(--font-sans)",
                          fontSize: 17,
                          color: COLORS.ink,
                        }}
                      >
                        claire@example.com
                      </div>
                    </div>

                    {/* Digest Frequency dropdown */}
                    <div style={{ position: "relative" }}>
                      <div style={{ fontFamily: "var(--font-serif)", fontSize: 18, fontWeight: 600, marginBottom: 6 }}>
                        Digest Frequency
                      </div>
                      <div
                        style={{
                          padding: "11px 16px",
                          borderRadius: 8,
                          border: `1.5px solid ${freqDropdownOpen || freqWeekly ? COLORS.ink : COLORS.borderStrong}`,
                          background: freqWeekly ? "#fffdf0" : COLORS.surface,
                          fontFamily: "var(--font-sans)",
                          fontSize: 17,
                          fontWeight: 600,
                          color: COLORS.ink,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <span>{freqWeekly ? "Weekly" : "Daily"}</span>
                        <span style={{ fontSize: 12, color: COLORS.inkSubtle }}>▾</span>
                      </div>

                      {/* Simulated dropdown menu when open */}
                      {freqDropdownOpen && (
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            right: 0,
                            top: 78,
                            background: COLORS.surface,
                            border: `1.5px solid ${COLORS.ink}`,
                            borderRadius: 8,
                            boxShadow: "0 14px 32px rgba(20,20,20,0.16)",
                            zIndex: 20,
                            overflow: "hidden",
                            fontFamily: "var(--font-sans)",
                            fontSize: 16,
                          }}
                        >
                          <div style={{ padding: "10px 16px", color: COLORS.inkMuted }}>None (manual only)</div>
                          <div style={{ padding: "10px 16px", color: COLORS.inkMuted }}>Daily</div>
                          <div style={{ padding: "10px 16px", background: COLORS.accent, fontWeight: 700, color: COLORS.ink }}>
                            Weekly
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Day of Week & Delivery Time side-by-side */}
                    <div style={{ display: "flex", gap: 18 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontFamily: "var(--font-serif)", fontSize: 18, fontWeight: 600, marginBottom: 6 }}>
                          Day of Week
                        </div>
                        <div
                          style={{
                            padding: "11px 16px",
                            borderRadius: 8,
                            border: `1px solid ${COLORS.borderStrong}`,
                            fontFamily: "var(--font-sans)",
                            fontSize: 17,
                            color: COLORS.ink,
                            display: "flex",
                            justifyContent: "space-between",
                            opacity: freqWeekly ? 1 : 0.45,
                          }}
                        >
                          <span>Monday</span>
                          <span style={{ fontSize: 12, color: COLORS.inkSubtle }}>▾</span>
                        </div>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontFamily: "var(--font-serif)", fontSize: 18, fontWeight: 600, marginBottom: 6 }}>
                          Delivery Time
                        </div>
                        <div
                          style={{
                            padding: "11px 16px",
                            borderRadius: 8,
                            border: `1px solid ${COLORS.borderStrong}`,
                            fontFamily: "var(--font-sans)",
                            fontSize: 17,
                            color: COLORS.ink,
                          }}
                        >
                          09:00 AM
                        </div>
                      </div>
                    </div>

                    {/* Save button */}
                    <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 6 }}>
                      <div
                        style={{
                          padding: "12px 24px",
                          borderRadius: 8,
                          background: savedSettings ? COLORS.accent : COLORS.ink,
                          color: savedSettings ? COLORS.ink : COLORS.surface,
                          border: `1.5px solid ${COLORS.ink}`,
                          fontFamily: "var(--font-serif)",
                          fontSize: 20,
                          fontWeight: 700,
                        }}
                      >
                        {savedSettings ? "Saved ✓" : "Save Delivery Settings"}
                      </div>
                      {savedSettings && (
                        <span style={{ fontFamily: "var(--font-sans)", fontSize: 16, fontWeight: 600, color: "#1f7a3f" }}>
                          Delivery settings saved
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </BrowserFrame>
        </div>

        {/* Phase B: Real /sources colored card grid -> opens real sender-history.webp */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: phaseB,
            transform: `scale(${interpolate(phaseB, [0, 1], [0.97, 1])})`,
          }}
        >
          <BrowserFrame
            url={frame >= 246 ? "holdmymail.app/sources/field-notes" : "holdmymail.app/sources"}
            style={{ width: "100%", height: 760 }}
          >
            {/* /sources colored 3-column card grid matching real sources/+page.svelte */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: COLORS.surface,
                opacity: 1 - historyReveal,
              }}
            >
              <div
                style={{
                  height: 68,
                  borderBottom: `1px solid ${COLORS.border}`,
                  padding: "0 44px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <StampLogo size={28} style={{ filter: "none" }} />
                  <span style={{ fontFamily: "var(--font-serif)", fontSize: 22, fontWeight: 700 }}>
                    Hold My Mail
                  </span>
                </div>
                <div style={{ display: "flex", gap: 32, fontFamily: "var(--font-serif)", fontSize: 19, color: COLORS.inkMuted }}>
                  <span>Digests</span>
                  <span style={{ color: COLORS.ink, fontWeight: 700, textDecoration: "underline", textDecorationStyle: "wavy", textDecorationColor: COLORS.accent }}>
                    Sources
                  </span>
                  <span>Links</span>
                </div>
                <div style={{ width: 34 }} />
              </div>

              <div style={{ padding: "40px 84px" }}>
                <h1
                  style={{
                    fontFamily: "var(--font-serif)",
                    fontSize: 44,
                    fontWeight: 700,
                    paddingBottom: 20,
                    borderBottom: `1px solid ${COLORS.border}`,
                    marginBottom: 32,
                  }}
                >
                  Sources
                </h1>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 28 }}>
                  {REAL_SOURCE_CARDS.map((card, idx) => (
                    <div
                      key={card.name}
                      style={{
                        background: card.bg,
                        color: card.ink,
                        borderRadius: 12,
                        aspectRatio: "4 / 3",
                        padding: 26,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        border: idx === 0 && frame >= 218 ? `3.5px solid ${COLORS.accent}` : `1px solid rgba(0,0,0,0.08)`,
                        boxShadow: idx === 0 && frame >= 218 ? "0 14px 32px rgba(20,20,20,0.18)" : "none",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div
                          style={{
                            width: 52,
                            height: 52,
                            borderRadius: 999,
                            background: "rgba(255,255,255,0.28)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: "var(--font-serif)",
                            fontSize: 26,
                            fontWeight: 700,
                          }}
                        >
                          {card.initial}
                        </div>
                        <span
                          style={{
                            padding: "5px 12px",
                            borderRadius: 999,
                            background: "rgba(255,255,255,0.24)",
                            fontFamily: "var(--font-sans)",
                            fontSize: 14,
                            fontWeight: 600,
                          }}
                        >
                          # {card.tag}
                        </span>
                      </div>
                      <div>
                        <div style={{ fontFamily: "var(--font-serif)", fontSize: 30, fontWeight: 700 }}>
                          {card.name}
                        </div>
                        <div style={{ fontFamily: "var(--font-sans)", fontSize: 15, opacity: 0.82, marginTop: 4 }}>
                          {card.email}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Real sender-history.webp opens after clicking Field Notes */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                opacity: historyReveal,
                transform: `scale(${interpolate(historyReveal, [0, 1], [0.97, 1])})`,
              }}
            >
              <Img
                src={staticFile("assets/sender-history.webp")}
                style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center" }}
              />
            </div>
          </BrowserFrame>
        </div>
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
