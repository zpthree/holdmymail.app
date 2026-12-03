import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLORS, EnvelopePattern, StampLogo, WavyUnderline } from "../components/Brand";

// 20 overlapping inbox notifications cascading across the screen
const NOISY_EMAILS = [
  { sender: "Daily Deals", subject: "FLASH SALE: 40% off ends in 2 hours!", time: "Now", x: 90, y: 110, rot: -3.2, delay: 2, dot: "#d94f3d" },
  { sender: "Tech Weekly #418", subject: "17 AI tools you haven't tried yet", time: "Now", x: 1220, y: 120, rot: 2.6, delay: 6, dot: "#2e6fd9" },
  { sender: "Morning Brew", subject: "Markets, tariffs, and your Tuesday brief", time: "1m", x: 150, y: 740, rot: 2.1, delay: 10, dot: "#e08b20" },
  { sender: "Design Dispatch", subject: "Issue #92 — Why grids are back", time: "2m", x: 1180, y: 730, rot: -2.5, delay: 14, dot: "#7c4dff" },
  { sender: "Substack Digest", subject: "4 new posts from writers you follow", time: "3m", x: 590, y: 145, rot: 1.4, delay: 18, dot: "#d94f3d" },
  { sender: "Store Rewards", subject: "Don't forget your 20% welcome coupon!", time: "4m", x: 740, y: 760, rot: -1.9, delay: 22, dot: "#2e6fd9" },
  { sender: "Product Hunt Daily", subject: "Top 10 launches you missed yesterday", time: "5m", x: 110, y: 420, rot: -2.0, delay: 26, dot: "#e05a2b" },
  { sender: "Weekend Reads", subject: "12 essays to save for Sunday", time: "6m", x: 1280, y: 430, rot: 3.1, delay: 30, dot: "#228b5b" },
  { sender: "Cloud Billing", subject: "Your monthly digest is ready to view", time: "8m", x: 370, y: 270, rot: -1.4, delay: 33, dot: "#2e6fd9" },
  { sender: "Coffee Roasters", subject: "Fresh harvest drop — limited bags left", time: "9m", x: 960, y: 265, rot: 1.9, delay: 36, dot: "#d94f3d" },
  { sender: "Indie Makers", subject: "How 3 founders grew to 10k subscribers", time: "11m", x: 360, y: 580, rot: 2.4, delay: 39, dot: "#7c4dff" },
  { sender: "Travel Alerts", subject: "Price drop: Flights to Lisbon from $412", time: "12m", x: 980, y: 575, rot: -2.1, delay: 42, dot: "#e08b20" },
  { sender: "Book Club Weekly", subject: "November pick + discussion questions", time: "14m", x: 660, y: 310, rot: -1.2, delay: 45, dot: "#228b5b" },
  { sender: "SaaS Insider", subject: "Why everyone is rethinking email", time: "16m", x: 680, y: 595, rot: 1.5, delay: 48, dot: "#2e6fd9" },
  { sender: "Cinema Society", subject: "Members-only screening this Friday", time: "18m", x: 210, y: 250, rot: 3.0, delay: 51, dot: "#d94f3d" },
  { sender: "Outdoor Gear Co.", subject: "Final hours: Winter clearance up to 50%", time: "21m", x: 1140, y: 290, rot: -2.8, delay: 54, dot: "#e05a2b" },
  { sender: "Frontend Focus", subject: "Issue #648: CSS anchor positioning", time: "24m", x: 460, y: 435, rot: -1.6, delay: 57, dot: "#2e6fd9" },
  { sender: "Field Notes", subject: "The quiet return of the night sky", time: "28m", x: 860, y: 440, rot: 1.8, delay: 60, dot: "#228b5b" },
  { sender: "Studio Letter", subject: "Inside a letterpress workshop", time: "31m", x: 650, y: 465, rot: -0.9, delay: 63, dot: "#7c4dff" },
  { sender: "City Culture", subject: "15 exhibitions opening this weekend", time: "34m", x: 240, y: 630, rot: -2.4, delay: 66, dot: "#e08b20" },
];

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Beat 1A (0..98): Notifications pile up rapidly (99+ unread)
  // Beat 1B (98..208): Notifications clear -> "Ready to take control of your inbox?" slide
  // Beat 1C (208..345): Hold My Mail stamp + "Your mail, on your schedule."
  const CLEAR_FRAME = 96;
  const BRAND_FRAME = 208;

  const noiseFadeOut = interpolate(frame, [CLEAR_FRAME, CLEAR_FRAME + 22], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Beat 1B: "Ready to take control of your inbox?"
  const questionIn = spring({
    frame: frame - (CLEAR_FRAME + 14),
    fps,
    config: { damping: 18, stiffness: 115 },
  });
  const questionOut = interpolate(frame, [BRAND_FRAME - 14, BRAND_FRAME + 4], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Beat 1C: Hold My Mail stamp & tagline
  const stampPop = spring({
    frame: frame - BRAND_FRAME,
    fps,
    config: { damping: 14, stiffness: 170, mass: 0.9 },
  });

  const settleProgress = spring({
    frame: frame - (BRAND_FRAME + 28),
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const shockwaveScale = interpolate(frame, [BRAND_FRAME, BRAND_FRAME + 28], [0.5, 3.8], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const shockwaveOpacity = interpolate(
    frame,
    [BRAND_FRAME, BRAND_FRAME + 6, BRAND_FRAME + 28],
    [0, 0.35, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const titleReveal = spring({
    frame: frame - (BRAND_FRAME + 36),
    fps,
    config: { damping: 18, stiffness: 115 },
  });

  const subReveal = spring({
    frame: frame - (BRAND_FRAME + 54),
    fps,
    config: { damping: 18, stiffness: 115 },
  });

  const stampY = interpolate(settleProgress, [0, 1], [0, -148]);
  const stampScale =
    interpolate(stampPop, [0, 1], [2.2, 1]) * interpolate(settleProgress, [0, 1], [1.3, 0.92]);

  const unreadCount = Math.floor(
    interpolate(frame, [0, CLEAR_FRAME - 10], [14, 108], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  return (
    <AbsoluteFill
      style={{
        background: COLORS.paper,
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <EnvelopePattern opacity={0.055} speed={0.3} />

      {/* Beat 1A: 20 cascading inbox notification cards */}
      {noiseFadeOut > 0.01 &&
        NOISY_EMAILS.map((email, idx) => {
          const appear = spring({
            frame: frame - email.delay,
            fps,
            config: { damping: 15, stiffness: 240 },
          });
          const scale =
            interpolate(appear, [0, 1], [0.76, 1]) * interpolate(noiseFadeOut, [0, 1], [0.85, 1]);

          return (
            <div
              key={idx}
              style={{
                position: "absolute",
                left: email.x,
                top: email.y,
                width: 470,
                background: COLORS.surface,
                borderRadius: 14,
                border: `1.5px solid ${COLORS.borderStrong}`,
                padding: "15px 19px",
                boxShadow: "0 14px 36px rgba(20,20,20,0.1)",
                display: "flex",
                alignItems: "center",
                gap: 15,
                opacity: appear * noiseFadeOut,
                transform: `rotate(${email.rot}deg) scale(${scale})`,
              }}
            >
              <div
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 999,
                  background: email.dot,
                  flexShrink: 0,
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontFamily: "var(--font-sans)",
                    fontSize: 15,
                    fontWeight: 600,
                    color: COLORS.ink,
                    marginBottom: 3,
                  }}
                >
                  <span>{email.sender}</span>
                  <span style={{ color: COLORS.inkSubtle, fontWeight: 400 }}>{email.time}</span>
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-sans)",
                    fontSize: 14.5,
                    color: COLORS.inkMuted,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {email.subject}
                </div>
              </div>
            </div>
          );
        })}

      {/* Climbing unread counter badge */}
      {noiseFadeOut > 0.01 && (
        <div
          style={{
            position: "absolute",
            top: 56,
            right: 76,
            background: "#d94f3d",
            color: "#ffffff",
            fontFamily: "var(--font-sans)",
            fontWeight: 700,
            fontSize: 22,
            padding: "12px 26px",
            borderRadius: 999,
            boxShadow: "0 12px 28px rgba(217,79,61,0.32)",
            opacity:
              interpolate(frame, [6, 16], [0, 1], { extrapolateRight: "clamp" }) * noiseFadeOut,
            zIndex: 10,
          }}
        >
          {unreadCount >= 99 ? "99+ unread" : `${unreadCount} unread`}
        </div>
      )}

      {/* Beat 1B: "Ready to take control of your inbox?" slide */}
      {frame >= CLEAR_FRAME + 8 && questionOut > 0.01 && (
        <div
          style={{
            position: "absolute",
            textAlign: "center",
            maxWidth: 1180,
            padding: "0 64px",
            opacity: questionIn * questionOut,
            transform: `translateY(${interpolate(questionIn, [0, 1], [28, 0])}px) scale(${interpolate(
              questionOut,
              [0, 1],
              [0.96, 1]
            )})`,
          }}
        >
          <div
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: 96,
              fontWeight: 600,
              lineHeight: 1.08,
              letterSpacing: "-0.025em",
              color: COLORS.ink,
            }}
          >
            Ready to take control
            <br />
            of{" "}
            <span style={{ position: "relative", display: "inline-block" }}>
              your inbox?
              <div style={{ position: "absolute", left: 0, bottom: -4, width: "100%", overflow: "hidden" }}>
                <WavyUnderline width={460} />
              </div>
            </span>
          </div>
        </div>
      )}

      {/* Beat 1C: Hold My Mail stamp + tagline */}
      {frame >= BRAND_FRAME && (
        <>
          <div
            style={{
              position: "absolute",
              width: 160,
              height: 160,
              borderRadius: 999,
              border: `4px solid ${COLORS.accent}`,
              transform: `scale(${shockwaveScale})`,
              opacity: shockwaveOpacity,
            }}
          />

          <div
            style={{
              position: "absolute",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              transform: `translateY(${stampY}px)`,
              opacity: stampPop,
            }}
          >
            <div style={{ transform: `scale(${stampScale})` }}>
              <StampLogo size={116} />
            </div>
            <div
              style={{
                marginTop: 18,
                fontFamily: "var(--font-serif)",
                fontSize: 40,
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: COLORS.ink,
                opacity: settleProgress,
                transform: `translateY(${interpolate(settleProgress, [0, 1], [12, 0])}px)`,
              }}
            >
              Hold My Mail
            </div>
          </div>

          <div
            style={{
              position: "absolute",
              top: 560,
              textAlign: "center",
              maxWidth: 1180,
              padding: "0 48px",
            }}
          >
            <div
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: 94,
                fontWeight: 600,
                lineHeight: 1.05,
                letterSpacing: "-0.025em",
                color: COLORS.ink,
                opacity: titleReveal,
                transform: `translateY(${interpolate(titleReveal, [0, 1], [28, 0])}px)`,
              }}
            >
              Your mail, on{" "}
              <span style={{ position: "relative", display: "inline-block" }}>
                your schedule.
                <div style={{ position: "absolute", left: 0, bottom: -4, width: "100%", overflow: "hidden" }}>
                  <WavyUnderline width={520} />
                </div>
              </span>
            </div>

            <div
              style={{
                marginTop: 28,
                fontFamily: "var(--font-serif)",
                fontSize: 34,
                lineHeight: 1.38,
                color: COLORS.inkMuted,
                opacity: subReveal,
                transform: `translateY(${interpolate(subReveal, [0, 1], [18, 0])}px)`,
              }}
            >
              One clean digest for newsletters, promotions, and saved links.
            </div>
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};
