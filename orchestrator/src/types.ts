export type VisualStatus = 'READY' | 'NOT_READY' | 'UNEXPECTED' | 'MISMATCH' | 'ERROR';

export interface VisualCheckResult {
  status: VisualStatus;
  description: string;
  reasoning?: string;
  retries_used: number;
  screenshot: string;
}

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
  visual_check?: VisualCheckResult;
}

export interface TestReport {
  case_id: string;
  title: string;
  status: 'pass' | 'fail';
  executed_at: string;
  steps: StepResult[];
}
