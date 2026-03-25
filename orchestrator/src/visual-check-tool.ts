import { z } from 'zod';
import { defineTool } from '@github/copilot-sdk';

export const classifyTool = defineTool('classify_screenshot', {
  description: 'Classify what the screenshot shows vs the expected outcome of the action. Call this tool with your classification.',
  parameters: z.object({
    reasoning: z.string().describe('Brief reasoning: is the action complete? Is the expected outcome achieved? Is a dialog part of the action flow or unrelated?'),
    status: z.enum(['READY', 'NOT_READY', 'UNEXPECTED', 'MISMATCH']).describe('Classification status'),
    description: z.string().describe('What you actually see in the screenshot — be specific, name what you see'),
  }),
  handler: async (args) => args,
});
