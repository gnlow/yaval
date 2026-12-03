export interface RunOptions {
    args?: unknown[]
    timeoutMs?: number
    memoryMb?: number
}

export async function yaval(
    code: string,
    opts: RunOptions = {},
): Promise<unknown> {
    const { args = [], timeoutMs = 5000, memoryMb = 128 } = opts

    const codeB64 = btoa(code)
    const argsJson = JSON.stringify(args)

    const child = new Deno.Command(Deno.execPath(), {
        args: [
            "run",
            `--v8-flags=--max-old-space-size=${memoryMb}`,
            new URL("./src/runner.ts", import.meta.url).pathname,
            codeB64,
            argsJson,
        ],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
        env: {},
    }).spawn()

    const timer = setTimeout(() => {
        try { child.kill("SIGKILL") } catch { }
    }, timeoutMs)

    try {
        const { code: exitCode, stdout, stderr } = await child.output()

        if (exitCode !== 0) {
            throw new Error(
                `script exited with ${exitCode}: ${new TextDecoder().decode(stderr)}`,
            )
        }

        const out = JSON.parse(new TextDecoder().decode(stdout))
        if (!out.ok) {
            const err = new Error(out.error)
            err.name = out.name ?? "Error"
            throw err
        }
        return out.result
    } finally {
        clearTimeout(timer)
    }
}
