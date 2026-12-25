import { listAideOwnTools } from './aideOwnTools.js';
import { AIDE_TOOL_REGISTRY, modelFacingToolSchema } from './aideToolRegistry.js';

export function createChatCompletionsAideTools(
  capabilities: readonly string[] = [],
  disabledTools: ReadonlySet<string> = new Set(),
  offerSkills = false
) {
  const enabled = new Set(capabilities);
  const materialTools = Object.entries(AIDE_TOOL_REGISTRY)
    .filter(([name, definition]) => enabled.has(definition.capability) && !disabledTools.has(name))
    .map(([name, definition]) => chatTool(name, definition.description, modelFacingToolSchema(definition.inputSchema)));
  const ownTools = listAideOwnTools(offerSkills).map((tool) => chatTool(tool.name, tool.description, tool.inputSchema));
  return [...materialTools, ...ownTools];
}

function chatTool(name: string, description: string, inputSchema: Record<string, unknown>) {
  return {
    function: { description, name, parameters: compatibleToolSchema(inputSchema) },
    type: 'function' as const
  };
}

function compatibleToolSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compatibleToolSchema);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key, entry]) => key !== 'additionalProperties' || entry !== false)
    .map(([key, entry]) => [key, compatibleToolSchema(entry)]));
}
