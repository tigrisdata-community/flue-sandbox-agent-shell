/**
 * Tigris Agent Shell connector for Flue.
 *
 * Wraps an already-initialized TigrisShell into Flue's SandboxFactory
 * interface. The user owns the shell lifecycle — construct the shell,
 * decide when to flush, and tear it down. Flue just adapts it.
 *
 * @example
 * ```typescript
 * import { createWorkspace, teardownWorkspace } from '@tigrisdata/agent-kit';
 * import { TigrisShell } from '@tigrisdata/agent-shell';
 * import { agentShell } from './connectors/agent-shell';
 *
 * const { data: workspace } = await createWorkspace('agent-workspace-abc', {
 *   ttl: { days: 1 },
 *   enableSnapshots: true,
 *   credentials: { role: 'Editor' },
 * });
 *
 * const shell = new TigrisShell({
 *   accessKeyId: workspace.credentials?.accessKeyId,
 *   secretAccessKey: workspace.credentials?.secretAccessKey,
 *   bucket: workspace.bucket,
 * });
 *
 * const harness = await init({
 *   sandbox: agentShell(shell),
 *   model: 'anthropic/claude-sonnet-4-6',
 * });
 * const session = await harness.session();
 *
 * try {
 *   await session.prompt('write a CSV of fib(10) to /workspace/fib.csv');
 *   await shell.flush();
 * } finally {
 *   await teardownWorkspace(workspace);
 * }
 * ```
 */
import { createSandboxSessionEnv } from '@flue/sdk/sandbox';
import type {
    FileStat,
    SandboxApi,
    SandboxFactory,
    SessionEnv,
} from '@flue/sdk/sandbox';
import type { TigrisShell } from '@tigrisdata/agent-shell';

/**
 * Implements SandboxApi by delegating to the underlying just-bash engine
 * exposed by TigrisShell. File ops route through the shell's MountableFs,
 * which dispatches each path to the appropriate Tigris-backed adapter.
 *
 * Writes stay in the cache until the user calls `shell.flush()`; this
 * connector deliberately never flushes on the user's behalf so failure
 * modes stay atomic.
 */
class AgentShellSandboxApi implements SandboxApi {
    constructor(private shell: TigrisShell) {}

    private get fs() {
        return this.shell.engine.fs;
    }

    async readFile(path: string): Promise<string> {
        return this.fs.readFile(path);
    }

    async readFileBuffer(path: string): Promise<Uint8Array> {
        return this.fs.readFileBuffer(path);
    }

    async writeFile(path: string, content: string | Uint8Array): Promise<void> {
        await this.fs.writeFile(path, content);
    }

    async stat(path: string): Promise<FileStat> {
        const s = await this.fs.stat(path);
        return {
            isFile: s.isFile,
            isDirectory: s.isDirectory,
            isSymbolicLink: s.isSymbolicLink,
            size: s.size,
            mtime: s.mtime,
        };
    }

    async readdir(path: string): Promise<string[]> {
        return this.fs.readdir(path);
    }

    async exists(path: string): Promise<boolean> {
        return this.fs.exists(path);
    }

    async mkdir(path: string, options?: { recursive?: boolean }): Promise<void> {
        await this.fs.mkdir(path, options);
    }

    async rm(
        path: string,
        options?: { recursive?: boolean; force?: boolean },
    ): Promise<void> {
        await this.fs.rm(path, options);
    }

    async exec(
        command: string,
        options?: {
            cwd?: string;
            env?: Record<string, string>;
            timeout?: number;
            signal?: AbortSignal;
        },
    ): Promise<{ stdout: string; stderr: string; exitCode: number }> {
        // just-bash has no native timeout option, so translate `timeout`
        // into an AbortSignal and merge with whatever the caller passed.
        const timeoutSignal =
            typeof options?.timeout === 'number'
                ? AbortSignal.timeout(options.timeout * 1000)
                : undefined;
        const signal =
            options?.signal && timeoutSignal
                ? AbortSignal.any([options.signal, timeoutSignal])
                : (options?.signal ?? timeoutSignal);

        const result = await this.shell.engine.exec(command, {
            cwd: options?.cwd,
            env: options?.env,
            signal,
        });
        return {
            stdout: result.stdout,
            stderr: result.stderr,
            exitCode: result.exitCode,
        };
    }
}

/**
 * Create a Flue sandbox factory from an initialized TigrisShell.
 * The user owns the shell lifecycle; Flue wraps it into a SessionEnv for
 * agent use. Remember to call `shell.flush()` when you want writes to
 * persist to Tigris — the connector deliberately does not flush for you.
 */
export function agentShell(shell: TigrisShell): SandboxFactory {
    return {
        async createSessionEnv({
            cwd,
        }: {
            id: string;
            cwd?: string;
        }): Promise<SessionEnv> {
            const sandboxCwd = cwd ?? shell.engine.getCwd() ?? '/workspace';
            const api = new AgentShellSandboxApi(shell);
            return createSandboxSessionEnv(api, sandboxCwd);
        },
    };
}
