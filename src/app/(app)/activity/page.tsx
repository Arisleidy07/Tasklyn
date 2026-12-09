import { redirect } from "next/navigation";

// "Actividad" now lives inside Historial (single place for what happened).
export default function ActivityRedirect() {
  redirect("/history?tab=actividad");
}
