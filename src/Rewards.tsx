import { useQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Coins } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { observeView } from "./audience";

type Rules = FunctionReturnType<typeof api.game.deck>["rewards"];
type Earnings = FunctionReturnType<typeof api.zikak.mine>;

export function RewardRules({ rules }: { rules: Rules }) {
  if (!rules) return null;
  return (
    <p className="rewards">
      <span className="reward-stamp">
        <Coins size={18} aria-hidden="true" />
        {rules.signupPoints} ZIKAK à l’inscription
      </span>
      <span>
        +{rules.bonusPoints} tous les {rules.votesPerBonus} votes
      </span>
    </p>
  );
}

// useQueries garde une erreur de lecture des gains isolée du jeu.
const request = { gains: { query: api.zikak.mine, args: {} } };
export function MyRewards() {
  const { gains } = useQueries(request);
  if (gains instanceof Error) return <p className="rewards">Gains ZIKAK indisponibles</p>;
  return gains && <RewardTotal gains={gains} />;
}

function RewardTotal({ gains }: { gains: Earnings }) {
  const { earned, pending, blocked, enabled, votesToBonus, bonusPoints } = gains;
  const stamp = useRef<HTMLSpanElement>(null);
  const previous = useRef(earned);
  const [credit, setCredit] = useState(0);

  useEffect(() => {
    if (earned > 0) return observeView(stamp.current, "zikak_view");
  }, [earned]);

  useEffect(() => {
    const delta = earned - previous.current;
    previous.current = earned;
    if (delta <= 0) return;
    setCredit(delta);
    const timer = setTimeout(() => setCredit(0), 3500);
    return () => clearTimeout(timer);
  }, [earned]);

  if (!enabled && !earned && !pending && !blocked) return null;
  return (
    <p className="rewards" role="status" aria-atomic="true">
      <span className="reward-stamp" ref={stamp}>
        <Coins size={18} aria-hidden="true" />
        {earned} ZIKAK {earned > 1 ? "gagnés" : "gagné"} ici
      </span>
      {credit > 0 ? (
        <strong>
          +{credit} ZIKAK {credit > 1 ? "crédités" : "crédité"} !
        </strong>
      ) : (
        enabled && (
          <span>
            Encore {votesToBonus} {votesToBonus > 1 ? "votes" : "vote"} pour +{bonusPoints}
          </span>
        )
      )}
      {pending > 0 && <span>{pending} ZIKAK en attente</span>}
      {blocked > 0 && (
        <span>
          {blocked} ZIKAK {blocked > 1 ? "non crédités" : "non crédité"}
        </span>
      )}
    </p>
  );
}
