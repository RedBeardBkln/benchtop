// The "Start here" checklist on the Projects page for a new account's owners and admins. Pure, so
// it is unit-testable; the counts come from app/projects/page.tsx.

export type StartHereFacts = {
  ingredients: number
  projects: number
  formulations: number
  aiOn: boolean
  teamLogo: boolean
  members: number
  /** Billing-exempt or free accounts have no plan to choose */
  needsPlan: boolean
  subscribed: boolean
}

export type StartHereStep = {
  id: 'ingredient' | 'project' | 'formulation' | 'ai' | 'logo' | 'team' | 'plan'
  title: string
  text: string
  done: boolean
  optional: boolean
  /** Where the step is done; 'new-project' opens the New project dialog */
  href: string | 'new-project' | null
  action: string
}

export function startHereSteps(f: StartHereFacts): StartHereStep[] {
  const steps: StartHereStep[] = [
    {
      id: 'ingredient', title: 'Add your first ingredient', optional: false, done: f.ingredients > 0,
      text: 'Search USDA FoodData Central, or enter one from a supplier spec sheet. Nutrition, cost and allergens come with it.',
      href: '/ingredients', action: 'Go to Ingredients',
    },
    {
      id: 'project', title: 'Create a project', optional: false, done: f.projects > 0,
      text: 'A project holds one product idea: its formulations, versions and nutrition targets.',
      href: 'new-project', action: 'New project',
    },
    {
      id: 'formulation', title: 'Build a formula and see its label', optional: false, done: f.formulations > 0,
      text: 'In your project, add a formulation and its ingredients by weight. The Nutrition Facts panel, ingredient statement and cost update as you go.',
      href: null, action: '',
    },
    {
      id: 'ai', title: 'Turn on AI with your own key', optional: true, done: f.aiOn,
      text: 'Sous Chef, lab intake and AI research run on your team’s own Claude or OpenAI key. You pay the provider directly. Label and photo reading works without one.',
      href: '/settings/ai', action: 'Add a key',
    },
    {
      id: 'logo', title: 'Add your company logo', optional: true, done: f.teamLogo,
      text: 'It goes on the spec sheets, labels and documents you export.',
      href: '/settings/profile', action: 'Add a logo',
    },
    {
      id: 'team', title: 'Invite your team', optional: true, done: f.members > 1,
      text: 'Teammates work in the same workspace. You choose what each one can see and edit.',
      href: '/settings/team', action: 'Invite someone',
    },
  ]
  if (f.needsPlan) {
    steps.push({
      id: 'plan', title: 'Choose a plan before your trial ends', optional: false, done: f.subscribed,
      text: 'Monthly or yearly, per user. Nothing is charged until the trial is over.',
      href: '/settings/billing', action: 'See billing',
    })
  }
  return steps
}

/** The checklist is shown until every step is done (or the person hides it) */
export const startHereComplete = (steps: StartHereStep[]) => steps.every(s => s.done)
