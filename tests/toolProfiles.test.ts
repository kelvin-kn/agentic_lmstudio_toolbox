import type { Tool } from '@lmstudio/sdk';

import { filterByProfile } from '../src/tools/metaTools';

const tools = [
  'read_file', 'save_file', 'apply_patch', 'web_search', 'fetch_web_content',
  'run_in_terminal', 'manage_projects', 'save_memory', 'memory_recall',
  'browser_open_page', 'database_query', 'run_powershell', 'generate_chart',
  'find_tools', 'call_tool', 'workspace_info',
].map((name) => ({ name }) as Tool);

function names(profile: 'core' | 'dev' | 'full'): string[] {
  return filterByProfile(tools, profile).map((t) => t.name).sort();
}

describe('tool profiles', () => {
  it('keeps the read/build essentials and meta tools in core', () => {
    const core = names('core');
    expect(core).toEqual(expect.arrayContaining([
      'read_file', 'save_file', 'apply_patch', 'web_search', 'fetch_web_content',
      'run_in_terminal', 'manage_projects', 'save_memory', 'memory_recall',
      'find_tools', 'call_tool', 'workspace_info',
    ]));
    expect(core).not.toContain('browser_open_page');
  });

  it('excludes browser, database and PowerShell families from dev', () => {
    const dev = names('dev');
    expect(dev).toContain('generate_chart');
    expect(dev).not.toContain('browser_open_page');
    expect(dev).not.toContain('database_query');
    expect(dev).not.toContain('run_powershell');
  });

  it('exposes every tool in full', () => {
    expect(names('full')).toHaveLength(tools.length);
  });
});
