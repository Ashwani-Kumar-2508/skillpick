import { join } from "node:path";
import { it, expect, vi } from "vitest";
import { fake } from "./fixtures/home";
import { atomic } from "../packages/core/src/store";
import { nativeModels } from "../packages/core/src/native";
import { names } from "../packages/core/src/models";

const create = vi.hoisted(() => vi.fn());
vi.mock("onnxruntime-node", () => ({
  InferenceSession: { create },
  Tensor: class {
    constructor(
      public type: string,
      public data: BigInt64Array,
      public dims: number[],
    ) {}
  },
}));

it("uses the first embedding token, normalizes it and releases partial CPU sessions", async () => {
  const f = fake();
  try {
    for (const name of names)
      atomic(join(f.dir, name, "tokenizer.json"), "same");
    atomic(
      join(f.dir, "cpu.mjs"),
      `export const env={};
    export const AutoTokenizer={from_pretrained:()=>()=>({input_ids:{data:new BigInt64Array([1n]),dims:[1,1]}})}`,
    );
    const data = new Float32Array(768);
    data.set([3, 4]);
    data[384] = 100;
    const release = vi.fn();
    const run = vi.fn(async () => ({
      last_hidden_state: { data },
      logits: { data: [0] },
    }));
    create.mockResolvedValue({ release, run });
    const model = await nativeModels(f.dir, f.dir);
    expect(model).toBeDefined();
    const v = await model!.embed("task");
    expect(v).toHaveLength(384);
    expect(v[0]).toBeCloseTo(0.6);
    expect(v[1]).toBeCloseTo(0.8);
    expect(await model!.rank("task", "description")).toBe(0.5);
    await model!.close();
    await model!.close();
    expect(release).toHaveBeenCalledTimes(2);
    create
      .mockResolvedValueOnce({ run, release })
      .mockRejectedValueOnce(Error("missing"));
    expect(await nativeModels(f.dir, f.dir)).toBeUndefined();
    expect(release).toHaveBeenCalledTimes(3);
    atomic(join(f.dir, names[1], "tokenizer.json"), "different");
    expect(await nativeModels(f.dir, f.dir)).toBeUndefined();
    expect(create).toHaveBeenCalledTimes(4);
  } finally {
    f.cleanup();
  }
});
