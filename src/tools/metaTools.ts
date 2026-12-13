/**
 * Meta tools keep the 140+ tool surface reachable without paying for every schema in a small
 * context window. `find_tools` searches names/descriptions, `call_tool` invokes a hidden tool
 * through the exact same audited implementations, and `workspace_info` reports the live policy
 * plus the most recent audit records.
 */

import type { Tool } from '@lmstudio/sdk';
import { tool } from '@lmstudio/sdk';
import { z } from 'zod';

import { getProtectedPatterns, getWorkspaceRoot, getAttachedRoots } from '../sandbox/paths.js';
import { readRecentAudit } from '../audit.js';

type ToolMap = Map<string, Tool>;

export interface ToolProfileConfig {
  profile: 'core' | 'dev' | 'full';
  auditEnabled: boolean;
}

// Names must match the registered tools exactly. Core is the default profile, so this
// list is deliberately small (schema tokens = latency) but covers the two core workflows:
// read/summarize a document at a path, and build a project inside the workspace.
const CORE_TOOLS = new Set([
  // Files
  'list_directory', 'directory_tree', 'read_file', 'read_file_chunked',
  'get_file_metadata', 'save_file', 'append_file', 'apply_patch',
  'replace_text_in_file', 'make_directory', 'find_files', 'ripgrep',
  // Documents and web (fetch/search use the plugin's HTTP client, not a browser)
  'read_document', 'web_search', 'fetch_web_content', 'wikipedia_search',
  // Builds and commands
  'run_in_terminal', 'run_background_command', 'check_background_command',
  // Git and projects
  'git_status', 'git_diff', 'git_log', 'manage_projects', 'change_directory',
  // Memory
  'save_memory', 'memory_recall',
  // Meta tools are always kept, listed here for completeness
  'workspace_info', 'find_tools', 'call_tool',
]);

const DEV_EXCLUDED_PREFIXES = ['browser_', 'database_', 'run_powershell'];

function shouldExpose(name: string, profile: 'core' | 'dev' | 'full'): boolean {
  if (profile === 'full') return true;
  if (profile === 'core') return CORE_TOOLS.has(name);
  return !DEV_EXCLUDED_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/** Build the three meta tools. `getTools` must return the full, already-instrumented set. */
export function registerMetaTools(getTools: () => Tool[], cfg: ToolProfileConfig): Tool[] {
  const findTools = tool({
    name: 'find_tools',
    description: 'Search the full toolbox by keyword and list matching tool names. Use it when the tool you need is not in the current profile, then call it with call_tool.',
    parameters: {
      query: z.string().describe('Keyword such as "pdf", "git", "screenshot" or "test"'),
      limit: z.number().int().min(1).max(50).optional().default(15),
    },
    implementation: async ({ query, limit }: { query: string; limit?: number }) => {
      const q = (query || '').toLowerCase();
      const max = Math.max(1, Math.min(limit ?? 15, 50));
      const matches = getTools()
        .filter((t) => {
          const name = (t.name ?? '').toLowerCase();
          const desc = (t.description ?? '').toLowerCase();
          return name.includes(q) || desc.includes(q) || q.split(/\s+/).every((part) => name.includes(part) || desc.includes(part));
        })
        .slice(0, max)
        .map((t) => ({ name: t.name, description: (t.description ?? '').slice(0, 160) }));
      return { success: true, data: { query, profile: cfg.profile, count: matches.length, tools: matches } };
    },
  });

  const callTool = tool({
    name: 'call_tool',
    description: 'Invoke any toolbox tool by name with a JSON argument object, including tools hidden by the current profile. The call is subject to the same path, network and audit rules.',
    parameters: {
      name: z.string().describe('Exact tool name from find_tools'),
      arguments: z.record(z.unknown()).optional().default({}).describe('Arguments object for the target tool'),
    },
    implementation: async ({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
      if (name === 'call_tool') return { success: false, error: 'call_tool cannot call itself' };
      const target = getTools().find((t) => t.name === name);
      if (!target) return { success: false, error: `Unknown tool: ${name}. Use find_tools to search.` };
      const impl = (target as unknown as { implementation?: (p: Record<string, unknown>, c: unknown) => unknown }).implementation;
      if (typeof impl !== 'function') return { success: false, error: `Tool ${name} has no implementation` };
      try {
        const result = await impl(args ?? {}, undefined);
        return { success: true, data: { tool: name, result } };
      } catch (e) {
        return { success: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
  });

  const workspaceInfo = tool({
    name: 'workspace_info',
    description: 'Report the live sandbox policy (workspace root, attached roots, protected patterns, tool profile, network mode) and the latest audit records.',
    parameters: {
      audit_limit: z.number().int().min(1).max(200).optional().default(20),
    },
    implementation: async ({ audit_limit }: { audit_limit?: number }) => {
      const workspace = getWorkspaceRoot();
      return {
        success: true,
        data: {
          workspace,
          attachedRoots: getAttachedRoots(),
          protectedPatterns: getProtectedPatterns(),
          toolProfile: cfg.profile,
          networkMode: process.env.AGENTIC_NET_MODE ?? 'unknown',
          auditEnabled: cfg.auditEnabled,
          visibleTools: getTools().length,
          recentAudit: readRecentAudit(audit_limit ?? 20),
        },
      };
    },
  });

  return [findTools, callTool, workspaceInfo] as Tool[];
}

/** Apply the profile filter. Meta tools are always kept. */
export function filterByProfile(tools: Tool[], profile: 'core' | 'dev' | 'full'): Tool[] {
  const meta = new Set(['find_tools', 'call_tool', 'workspace_info']);
  return tools.filter((t) => {
    const name = t.name ?? '';
    if (meta.has(name)) return true;
    return shouldExpose(name, profile);
  });
}
