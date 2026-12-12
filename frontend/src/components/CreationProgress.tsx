import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useI18n, type Key } from "../i18n";
import { explorerTx } from "../logic";
import { truncateMiddle } from "../menu";
import { activeStep, applyStep, formatElapsed, isStuck, type StepPhase, type StepStates } from "../progress";
import type { CreateStep } from "../vaultService";

export const CREATE_STEPS: { id: CreateStep; label: Key }[] = [
  { id: "settings", label: "stepSettings" },
  { id: "mint", label: "stepMint" },
  { id: "fund", label: "stepFund" },
];
const ORDER = CREATE_STEPS.map((s) => s.id);

const PHASE_LABEL: Record<Exclude<StepPhase, "done">, Key> = {
  signing: "phSigning", confirming: "phConfirming", preparing: "phPreparing",
};

/** State of one creation run: per-step phases (each with its own clock) and the overall clock. */
export function useCreationProgress() {
  const [steps, setSteps] = useState<StepStates<CreateStep>>({});
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const begin = useCallback(() => { setSteps({}); setStartedAt(Date.now()); setFinishedAt(null); }, []);
  const end = useCallback(() => setFinishedAt(Date.now()), []);
  const onStep = useCallback(
    (step: CreateStep, phase: StepPhase, txHash?: string) => setSteps((p) => applyStep(p, step, phase, txHash, Date.now())),
    [],
  );
  return { steps, startedAt, finishedAt, begin, end, onStep, started: startedAt !== null };
}
export type CreationProgressState = ReturnType<typeof useCreationProgress>;

/** Overall and per-phase clocks, the "Lace is waiting" call-out and the stuck hint. Every timer is real. */
export function CreationProgress({ progress, children }: { progress: CreationProgressState; children?: ReactNode }) {
  const { t } = useI18n();
  const { steps, startedAt, finishedAt } = progress;
  const running = startedAt !== null && finishedAt === null;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  if (startedAt === null) return null;
  const active = running ? activeStep(ORDER, steps) : null;
  const waitingOnLace = active?.state.phase === "signing";
  return (
    <div className="creation" aria-live="polite">
      <div className="creation-head">
        <span className="creation-step">{active ? t("progStep", { n: active.n, total: ORDER.length }) : t(running ? "progWorking" : "progDone")}</span>
        <span className="creation-total">{t("progTotal")} <span className="mono timer">{formatElapsed((finishedAt ?? now) - startedAt)}</span></span>
      </div>
      {waitingOnLace && (
        <div className="lace-waiting" role="status">
          <span className="step-mark" aria-hidden="true" />
          <strong>{t("laceWaitingTitle")}</strong>
          <span>{t("laceWaitingBody")}</span>
        </div>
      )}
      <ol className="steps">
        {CREATE_STEPS.map((st) => {
          const s = steps[st.id];
          const phase = s?.phase ?? "todo";
          const live = running && s && s.phase !== "done";
          return (
            <li key={st.id} className={phase === "preparing" || phase === "confirming" ? `${phase} waiting` : phase}>
              <span className="step-mark" aria-hidden="true" />
              <span className="step-label">{t(st.label)}</span>
              {live && (
                <em className="phase muted">
                  {t(PHASE_LABEL[s.phase as Exclude<StepPhase, "done">])} <span className="mono timer">{formatElapsed(now - s.since)}</span>
                </em>
              )}
              {s?.phase === "done" && s.txHash && <a className="mono" href={explorerTx(s.txHash)} target="_blank" rel="noreferrer">{truncateMiddle(s.txHash, 10, 6)}</a>}
              {live && isStuck(now - s.since) && <p className="stuck-hint">{t("stuckHint")}</p>}
            </li>
          );
        })}
        {children}
      </ol>
    </div>
  );
}
