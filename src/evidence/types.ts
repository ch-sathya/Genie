export type Fact = {
  id: string;
  artifact: string;
  location: string;
  method: string;
  observation: string;
};
export type Edge = {
  from: string;
  to: string;
  relation: string;
  support: string[];
};
export type Evidence = {
  version: 1;
  id: string;
  artifacts: { id: string; path: string; role: string }[];
  facts: Fact[];
  inferred: Edge[];
  limitations: string[];
  unknowns: string[];
};
