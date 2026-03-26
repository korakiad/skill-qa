export interface TestStep {
  step_no: number;
  action: string;
  expected: string | string[];
}

export interface TestCase {
  id: string;
  title: string;
  preconditions?: string | string[];
  steps: TestStep[];
}

export interface StepResult {
  step_no: number;
  action: string;
  expected: string;
  status: 'pass' | 'fail' | 'blocked';
  actual?: string;
  evidence?: string;
  retries?: number;
}

export interface TestReport {
  case_id: string;
  title: string;
  status: 'pass' | 'fail';
  executed_at: string;
  steps: StepResult[];
}
