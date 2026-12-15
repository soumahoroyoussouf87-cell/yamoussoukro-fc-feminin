import { SubNav } from "@/components/phase2/sub-nav";

export function SportNav() {
  return (
    <SubNav
      items={[
        { href: "/sport-science/tests-physiques", label: "Tests physiques" },
        { href: "/sport-science/suivi-tests", label: "Suivi des tests" },
        { href: "/sport-science/charges", label: "Charges d'entraînement" },
        { href: "/sport-science/rpe", label: "RPE matchs et séances complémentaires" },
        { href: "/sport-science/gps", label: "Données GPS" },
        { href: "/sport-science/recuperation", label: "Récupération" },
        { href: "/sport-science/pesees", label: "Pesées" },
      ]}
    />
  );
}
