export interface ParsedEvalArgs {
  listOnly: boolean
  traceEnabled: boolean
  traceDirOverride: string | null
  urlFilter: string | null
  expression: string
}

export function parseEvalArgs(argv: string[]): ParsedEvalArgs
