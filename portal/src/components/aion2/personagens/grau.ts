/** Cor da borda pelo grau que a busca oficial informa (o nome do grau fica no title, como veio). */
const CORES: Record<string, string> = {
  Common: "#9aa4ad",
  Special: "#6fcf6f",
  Rare: "#5fa8ff",
  Legend: "#4fd2e0",
  Unique: "#f2b544",
  Epic: "#c07cff",
  Mythic: "#ff6b6b",
};
export const corDoGrau = (g: string) => CORES[g] ?? "#4a5a63";
