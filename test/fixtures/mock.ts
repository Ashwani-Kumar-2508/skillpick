// Opaque word-count sentinels only. No natural language evaluations.
export function mock({ batch, skills }: any) {
  return {
    batch,
    results: skills.map((s: any) => {
      const tokens = (label: string) =>
        Array.from({ length: 10 }, (_, i) =>
          [
            "x",
            "y",
            "z",
            "a",
            "b",
            s.id.replaceAll("/", "").replace("unit", ""),
            label,
            i,
          ].join(" "),
        );
      return {
        id: s.id,
        should_trigger: tokens("p"),
        should_not_trigger: tokens("n"),
      };
    }),
  };
}
