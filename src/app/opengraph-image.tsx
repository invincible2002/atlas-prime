import { ImageResponse } from "next/og";

export const alt = "ATLAS PRIME — Global Intelligence & Analytics Network";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
          background:
            "radial-gradient(circle at 80% 35%, rgba(34,211,238,0.22), transparent 45%), radial-gradient(circle at 20% 80%, rgba(45,126,255,0.2), transparent 50%), #03060d",
          color: "#f0f6ff",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            fontSize: "20px",
            letterSpacing: "0.28em",
            color: "#22d3ee",
            textTransform: "uppercase",
          }}
        >
          <div
            style={{
              width: "14px",
              height: "14px",
              borderRadius: "9999px",
              background: "#22d3ee",
              boxShadow: "0 0 24px #22d3ee",
            }}
          />
          Global Intelligence Network
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ display: "flex", gap: "18px", fontSize: "92px", fontWeight: 800, letterSpacing: "0.06em", lineHeight: 1 }}>
            <span>ATLAS</span>
            <span style={{ color: "#22d3ee" }}>PRIME</span>
          </div>
          <div style={{ fontSize: "34px", color: "#cbd5e1", letterSpacing: "0.04em" }}>
            Discover. Analyze. Understand.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(148,197,255,0.2)",
            paddingTop: "24px",
            fontSize: "18px",
            color: "#94a9c9",
          }}
        >
          <span>3D Earth · Precision Global &amp; PIN Search · Live Telemetry</span>
          <span style={{ color: "#67e8f9" }}>atlas-prime-three.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
