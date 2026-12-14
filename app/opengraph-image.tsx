import { ImageResponse } from "next/og";

export const alt = "My-Clean-Slate intake";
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
          justifyContent: "center",
          background: "#312e81",
          color: "#ffffff",
          padding: "80px",
        }}
      >
        <div style={{ fontSize: 72, fontWeight: 700 }}>My-Clean-Slate</div>
        <div style={{ marginTop: 24, fontSize: 32, color: "#e0e7ff", maxWidth: 860 }}>
          California expungement and record-relief document preparation. Not a law firm.
        </div>
      </div>
    ),
    { ...size }
  );
}
