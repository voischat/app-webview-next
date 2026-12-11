import * as v from 'valibot'
import type { JsonValue } from './json.ts'
import { JsonValueSchema, asJsonObject, decodeField, describeIssues } from './json.ts'

export type McpToolResult = {
  content: McpTextContent[]
  isError?: boolean
}

export type McpTextContent = {
  type: 'text'
  text: string
}

export interface McpTool {
  name: string
  description: string
  inputSchema: JsonValue
  run: (args: Record<string, JsonValue>) => Promise<McpToolResult>
}

export interface McpServerInfo {
  name: string
  version: string
}

const LATEST_PROTOCOL_VERSION = '2025-06-18'

const RpcRequestSchema = v.object({
  jsonrpc: v.literal('2.0'),
  id: v.optional(v.nullable(v.union([v.string(), v.number()]))),
  method: v.string(),
  params: v.optional(JsonValueSchema),
})

const ToolCallParamsSchema = v.object({
  name: v.string(),
  arguments: v.optional(v.record(v.string(), JsonValueSchema)),
})

function rpcResult(id: string | number | null, result: JsonValue): JsonValue {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id: string | number | null, code: number, message: string): JsonValue {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

export function textResult(text: string, isError = false): McpToolResult {
  const result: McpToolResult = { content: [{ type: 'text', text }] }
  if (isError) result.isError = true
  return result
}

export function createMcpHandler(options: {
  serverInfo: McpServerInfo
  tools: McpTool[]
  instructions?: string
}) {
  const toolsByName = new Map(options.tools.map((tool) => [tool.name, tool]))

  return async (raw: JsonValue): Promise<JsonValue | null> => {
    const decoded = v.safeParse(RpcRequestSchema, raw)
    if (!decoded.success)
      return rpcError(null, -32600, `Invalid Request: ${describeIssues(decoded.issues)}`)

    const request = decoded.output
    const { id, method } = request
    if (id === undefined) return null

    if (method === 'initialize') {
      return rpcResult(id, buildInitializeResult(request.params, options))
    }
    if (method === 'ping') return rpcResult(id, {})
    if (method === 'tools/list') {
      return rpcResult(id, { tools: options.tools.map(toToolDescription) })
    }
    if (method === 'tools/call') {
      return rpcResult(id, await callTool(request.params, toolsByName))
    }
    return rpcError(id, -32601, `Method not found: ${method}`)
  }
}

function buildInitializeResult(
  params: JsonValue | undefined,
  options: { serverInfo: McpServerInfo; instructions?: string },
): JsonValue {
  const requested = decodeField(
    v.pipe(v.string(), v.nonEmpty()),
    asJsonObject(params)?.protocolVersion,
  )
  const base = {
    protocolVersion: requested ?? LATEST_PROTOCOL_VERSION,
    capabilities: { tools: {} },
    serverInfo: { name: options.serverInfo.name, version: options.serverInfo.version },
  }
  if (options.instructions === undefined) return base
  return { ...base, instructions: options.instructions }
}

function toToolDescription(tool: McpTool): JsonValue {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }
}

async function callTool(
  params: JsonValue | undefined,
  toolsByName: Map<string, McpTool>,
): Promise<JsonValue> {
  const decoded = v.safeParse(ToolCallParamsSchema, params ?? {})
  if (!decoded.success) {
    return textResult(`Invalid tool arguments: ${describeIssues(decoded.issues)}`, true)
  }
  const tool = toolsByName.get(decoded.output.name)
  if (tool === undefined) {
    return textResult(`Unknown tool: ${decoded.output.name}`, true)
  }
  try {
    return await tool.run(decoded.output.arguments ?? {})
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return textResult(`Tool ${decoded.output.name} failed: ${message}`, true)
  }
}
