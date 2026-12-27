export interface Cost {
  cost: { characters: number; parts: number; credits: number; encoding: string } | null;
  cost_problem: string | null;
}

export function formatCost({ characters, parts, credits }: NonNullable<Cost["cost"]>): string {
  const count = (value: number, unit: string) => `${value} ${unit}${value === 1 ? "" : "s"}`;
  return [
    count(characters, "character"),
    `${parts} SMS part${parts === 1 ? "" : "s"}`,
    count(credits, "credit"),
  ].join(" · ");
}
