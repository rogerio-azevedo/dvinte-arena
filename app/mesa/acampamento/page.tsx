import { redirect } from "next/navigation";

// A prévia de acampamento agora exige o contexto de uma campanha com Mestre.
export default function LegacyCampScenePage() {
  redirect("/mesa");
}
