import type { WorkflowRun, WorkflowStep } from '@shared/sessionDetail'

export type PhaseSummary = { name: string; steps: WorkflowStep[]; done: number; state: WorkflowStep['state'] }

export type WorkflowSummary = { total: number; done: number; failed: number; running: string[]; phases: PhaseSummary[] }

export function phaseName(phase: string): string {
  const name = phase.includes(':') ? phase.slice(phase.lastIndexOf(':') + 1) : phase
  return name.trim() || 'Steps'
}

const stateOf = (steps: WorkflowStep[]): WorkflowStep['state'] =>
  steps.some((s) => s.state === 'running') ? 'running' : steps.some((s) => s.state === 'error') ? 'error' : 'done'

export function summarizeWorkflow(run: WorkflowRun | null): WorkflowSummary {
  const steps = run?.steps ?? []
  const phases: PhaseSummary[] = []
  for (const st of steps) {
    const last = phases[phases.length - 1]
    if (last && last.name === phaseName(st.phase)) last.steps.push(st)
    else phases.push({ name: phaseName(st.phase), steps: [st], done: 0, state: 'done' })
  }
  for (const ph of phases) {
    ph.done = ph.steps.filter((s) => s.state !== 'running').length
    ph.state = stateOf(ph.steps)
  }
  return {
    total: steps.length,
    done: steps.filter((s) => s.state === 'done').length,
    failed: steps.filter((s) => s.state === 'error').length,
    running: steps.filter((s) => s.state === 'running').map((s) => s.label),
    phases
  }
}
