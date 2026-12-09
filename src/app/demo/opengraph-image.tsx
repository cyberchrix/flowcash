import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Availo, démo interactive pour suivre son budget et anticiper son solde";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function DemoOpenGraphImage() {
  const icon = await readFile(join(process.cwd(), "public", "icon-192.png"));

  return new ImageResponse(
    <div style={{
      display: "flex",
      width: "100%",
      height: "100%",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "78px 84px",
      background: "linear-gradient(125deg, #10111a 18%, #1d1736 65%, #38205a 100%)",
      color: "#fff",
    }}>
      <div style={{ display: "flex", flexDirection: "column", width: 590 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 46, fontWeight: 700 }}>
          <img alt="" src={`data:image/png;base64,${icon.toString("base64")}`} width={64} height={64} />
          Availo
        </div>
        <div style={{ display: "flex", marginTop: 31, fontSize: 72, fontWeight: 700, letterSpacing: -3 }}>
          Démo interactive
        </div>
        <div style={{ display: "flex", maxWidth: 560, marginTop: 20, fontSize: 30, lineHeight: 1.4, color: "#e5dff2" }}>
          Suis ton budget et anticipe ton solde.
        </div>
      </div>
      <div style={{
        display: "flex",
        width: 365,
        height: 325,
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 34,
        border: "1px solid #665281",
        borderRadius: 38,
        background: "#20182e",
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ width: 105, height: 12, borderRadius: 6, background: "#af9bc6" }} />
          <div style={{ width: 34, height: 34, borderRadius: 17, background: "#67498b" }} />
        </div>
        <div style={{ display: "flex", height: 180, alignItems: "flex-end", justifyContent: "space-between", borderBottom: "1px solid #665281", paddingBottom: 14 }}>
          {[56, 83, 68, 116, 102, 151].map((height, index) => (
            <div key={index} style={{
              width: 36,
              height,
              borderRadius: 10,
              background: "linear-gradient(180deg, #f64ed9, #833fff)",
            }} />
          ))}
        </div>
      </div>
    </div>,
    size,
  );
}
