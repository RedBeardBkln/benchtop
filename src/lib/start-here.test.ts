import { describe, expect, it } from 'vitest'
import { startHereComplete, startHereSteps, type StartHereFacts } from './start-here'

const fresh: StartHereFacts = {
  ingredients: 0, projects: 0, formulations: 0, aiOn: false, teamLogo: false, members: 1, needsPlan: true, subscribed: false,
}

describe('start here checklist', () => {
  it('starts with nothing done and asks for a plan on a paid account', () => {
    const steps = startHereSteps(fresh)
    expect(steps.map(s => s.id)).toEqual(['ingredient', 'project', 'formulation', 'ai', 'logo', 'team', 'plan'])
    expect(steps.some(s => s.done)).toBe(false)
    expect(startHereComplete(steps)).toBe(false)
  })
  it('leaves out the plan step when there is no plan to choose', () => {
    expect(startHereSteps({ ...fresh, needsPlan: false }).map(s => s.id)).not.toContain('plan')
  })
  it('ticks steps off from the account’s data and completes when all are done', () => {
    const steps = startHereSteps({
      ingredients: 3, projects: 1, formulations: 2, aiOn: true, teamLogo: true, members: 2, needsPlan: true, subscribed: true,
    })
    expect(steps.every(s => s.done)).toBe(true)
    expect(startHereComplete(steps)).toBe(true)
  })
})
