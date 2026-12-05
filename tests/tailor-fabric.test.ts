import { describe, expect, it } from "vitest";
import { planFabric, type Cut } from "../lib/tailor/model";

const panel = (widthCm: number, lengthCm: number, count = 1): Cut => ({
  name: "Pjesa", note: "", widthCm, lengthCm, count,
});

describe("tailoring fabric estimate", () => {
  it("packs mirrored pieces side by side and rounds the reserve up to 5 cm", () => {
    const plan = planFabric([panel(65, 113, 2), panel(45, 38, 2)], 146, 10);
    expect(plan).toMatchObject({ lengthCm: 151, buyCm: 170 });
    expect(plan?.layout).toHaveLength(4);
    expect(plan?.layout.slice(0, 2).map((piece) => piece.x)).toEqual([0, 65]);
  });

  it("starts another row when both pieces would exceed usable width", () => {
    const plan = planFabric([panel(76, 131, 2), panel(54, 31)], 146, 0);
    expect(plan?.layout.map(({ x, y }) => [x, y])).toEqual([[0, 0], [0, 131], [76, 0]]);
    expect(plan).toMatchObject({ lengthCm: 262, buyCm: 265 });
  });

  it("rejects a piece wider than the fabric even if cross-grain rotation would fit", () => {
    expect(planFabric([panel(157, 60)], 146, 10)).toBeNull();
    expect(planFabric([], 146, 10)).toBeNull();
  });
});
