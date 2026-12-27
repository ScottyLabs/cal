import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { codeSpot, viewAround } from "@components/place/drawing";
import { MAP } from "../../../utils/campusMap";

/** Twice as large as an email shows it. */
const [WIDTH, HEIGHT] = [864, 360];
const CODE = 28;
// Of the app in light mode, where an email client may or may not turn them dark.
const [GROUND, WALLS, NAMES, LIT] = ["#f3f3f3", "#dcdcdc", "#5b5d66", "#c41230"];

type Context = { params: Promise<{ code: string }> };

/** Our drawing of campus around a building, for emails. */
export async function GET(_: Request, { params }: Context) {
  const { code } = await params;
  if (!(code in MAP)) return new Response("Not found", { status: 404 });
  const { view, scale } = viewAround(code, [WIDTH / 2, HEIGHT / 2]);
  const pixels = 2 / scale;
  const size = CODE / pixels;
  const codes = Object.keys(MAP)
    .map((other) => ({ other, ...codeSpot(other, size) }))
    .map((spot) => ({
      ...spot,
      x: (spot.x - view.x) * pixels,
      y: (spot.y - view.y) * pixels,
    }))
    .filter(({ other, x, y, largest }) => {
      const isInside = x > CODE * 2 && x < WIDTH - CODE * 2 && y > CODE && y < HEIGHT - CODE;
      return isInside && (largest >= size || other === code);
    });
  const font = await readFile(join(process.cwd(), "src/app/fonts/Archivo-Poster.ttf"));
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: WIDTH,
        height: HEIGHT,
        background: GROUND,
        fontFamily: "Archivo",
      }}
    >
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={[view.x, view.y, view.width, view.height].join(" ")}
      >
        {Object.entries(MAP).map(([other, shape]) => (
          <path key={other} d={shape} fill={other === code ? LIT : WALLS} />
        ))}
      </svg>
      {codes.map(({ other, x, y }) => (
        <div
          key={other}
          style={{
            position: "absolute",
            left: x - 100,
            top: y - CODE * 0.62,
            width: 200,
            display: "flex",
            justifyContent: "center",
            fontSize: CODE,
            lineHeight: 1.2,
            color: other === code ? "#ffffff" : NAMES,
          }}
        >
          {other}
        </div>
      ))}
    </div>,
    {
      width: WIDTH,
      height: HEIGHT,
      fonts: [{ name: "Archivo", data: font, weight: 800 }],
      headers: { "Cache-Control": "public, max-age=604800" },
    },
  );
}
